// Usage:
//   npm run check:ai              one tiny real call to your configured LLM provider, with a plain-English diagnosis
//   npm run check:ai -- --models  (Gemini) list the models your key can use, to confirm a free model ID
import 'dotenv/config';
import { getAiConfig, configProblem, generateJson } from '../services/aiService.js';

const cfg = getAiConfig();
const mask = cfg.apiKey ? `set (${cfg.apiKey.length} characters${cfg.provider === 'gemini' ? `, ${cfg.apiKey.startsWith('AIza') ? 'looks like a Google API key' : 'does NOT start with "AIza" like Google API keys usually do'}` : ''})` : '(not set)';
console.log('PathPilot AI check');
console.log(`  provider : ${cfg.provider || '(not set)'}`);
console.log(`  model    : ${cfg.model || '(not set)'}`);
console.log(`  ${cfg.keyName.padEnd(8)} : ${mask}`);
const problem = configProblem(cfg);
if (problem) { console.error(`\n✗ ${problem}`); process.exit(1); }

if (process.argv.includes('--models')) {
  if (cfg.provider !== 'gemini') { console.error('\n--models is only available for the gemini provider.'); process.exit(1); }
  const res = await fetch(`${cfg.baseUrl}/models?pageSize=200`, { headers: { 'x-goog-api-key': cfg.apiKey } }).catch(() => null);
  if (!res || !res.ok) { console.error(`\n✗ Could not list models${res ? ` (HTTP ${res.status})` : ''}. Check GEMINI_API_KEY and your connection.`); process.exit(1); }
  const { models = [] } = await res.json();
  const usable = models.filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
  console.log(`\nModels your key can call with generateContent (${usable.length}):`);
  usable.forEach((m) => console.log(`  ${m}${m === cfg.model ? '   <- currently selected' : ''}`));
  console.log('\nCheck which of these are free of charge at https://ai.google.dev/gemini-api/docs/pricing before changing LLM_MODEL.');
  process.exit(0);
}

const HINTS = {
  AI_AUTH_FAILED: 'The provider rejected the key. Check it was copied completely, has no extra characters, and belongs to the chosen LLM_PROVIDER. (Gemini keys come from https://aistudio.google.com/apikey)',
  AI_RATE_LIMITED: 'Rate limit or quota reached. On the Gemini free tier, wait a minute (per-minute limit) or until midnight Pacific time (daily limit).',
  AI_PROVIDER_ERROR: 'The provider rejected the request. A wrong LLM_MODEL name is the most common cause; run `npm run check:ai -- --models` for Gemini.',
  AI_TIMEOUT: 'No answer in time. Check your internet connection or raise LLM_TIMEOUT_MS.',
  AI_NETWORK: 'Could not reach the provider. Check your internet connection, VPN/proxy and LLM_BASE_URL.',
  AI_BAD_OUTPUT: 'The provider answered but not with usable JSON. Try again, or try a different model.',
};

try {
  const started = Date.now();
  const r = await generateJson({ system: 'You reply with a single JSON object and nothing else.', user: 'Return {"ok": true}.' });
  console.log(`\n✓ Real response received in ${Date.now() - started} ms (attempts: ${r.attempts}). The AI integration works.`);
  console.log(`  parsed reply: ${JSON.stringify(r.data)}`);
} catch (e) {
  console.error(`\n✗ ${e.code || 'ERROR'}${e.status ? ` (HTTP ${e.status})` : ''}: ${e.message}`);
  if (HINTS[e.code]) console.error(`  → ${HINTS[e.code]}`);
  process.exit(1);
}
