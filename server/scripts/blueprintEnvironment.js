/** Pure environment validation shared by the CLI preflight and tests. */
export function assertSafeTestMongoUri(testUri, appUri, allowRemote = false) {
  let testUrl;
  try { testUrl = new URL(testUri); } catch { throw new Error('MONGODB_TEST_URI must be a valid MongoDB URL.'); }
  if (!['mongodb:', 'mongodb+srv:'].includes(testUrl.protocol)) throw new Error('MONGODB_TEST_URI must use mongodb:// or mongodb+srv://.');
  if (appUri) {
    let appUrl;
    try { appUrl = new URL(appUri); } catch { throw new Error('MONGODB_URI must be a valid MongoDB URL.'); }
    if (testUrl.protocol === appUrl.protocol && testUrl.host === appUrl.host && decodeURIComponent(testUrl.pathname) === decodeURIComponent(appUrl.pathname)) {
      throw new Error('MONGODB_TEST_URI must not target the same host and database as MONGODB_URI.');
    }
  }
  const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  const local = localHosts.has(testUrl.hostname);
  if (!local && !allowRemote) throw new Error('Remote MONGODB_TEST_URI is blocked by default. Set MONGODB_TEST_ALLOW_REMOTE=1 only for a dedicated disposable test cluster.');
  if (!local && allowRemote) {
    const dbName = decodeURIComponent(testUrl.pathname.replace(/^\//, '').split('/')[0] || '').toLowerCase();
    if (!/(test|testing|ci|integration)/.test(dbName)) throw new Error('Remote test database name must visibly include test, testing, ci, or integration.');
  }
  return { local, database: decodeURIComponent(testUrl.pathname.replace(/^\//, '').split('/')[0] || '') };
}

export function inspectBlueprintEnvironment(env = process.env) {
  const errors = [];
  const warnings = [];
  for (const key of ['MONGODB_URI', 'MONGODB_TEST_URI', 'JWT_SECRET']) {
    if (!String(env[key] ?? '').trim()) errors.push(`${key} is required.`);
  }
  const provider = String(env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  if (!['gemini', 'openai', 'anthropic'].includes(provider)) {
    errors.push('LLM_PROVIDER must be gemini, openai, or anthropic.');
  } else {
    const keyName = provider === 'gemini' ? 'GEMINI_API_KEY' : 'LLM_API_KEY';
    const key = String(env[keyName] ?? '').trim();
    if (!key || /^(your[-_ ]?|replace[-_ ]?)/i.test(key)) errors.push(`${keyName} must contain a real provider key before live AI verification.`);
  }
  if (env.MONGODB_TEST_URI) {
    try {
      const safety = assertSafeTestMongoUri(env.MONGODB_TEST_URI, env.MONGODB_URI, env.MONGODB_TEST_ALLOW_REMOTE === '1');
      if (!safety.local) warnings.push('Remote test database explicitly allowed; verify it is disposable before running integration tests.');
    } catch (error) { errors.push(error.message); }
  }
  if (String(env.JWT_SECRET || '').length < 32) warnings.push('JWT_SECRET is shorter than 32 characters; use a dedicated test secret of at least 32 characters.');
  if (env.NODE_ENV === 'production') errors.push('Refusing verification while NODE_ENV=production.');
  return { ok: errors.length === 0, errors, warnings, provider };
}
