// GENUINE GEMINI VERIFICATION of the Technology Stack agent (Phase 3, Stage 3.3A).
// Calls the real agent -> shared agentRunner -> shared aiService, with the Gemini settings in server/.env.
// To save quota ONLY the Tech Stack agent calls Gemini: the project is an invented one from trialIdeas.js, and its
// Feasibility and Scope results are hand-written STAND-IN fixtures (they pass the real validators, but are not AI output).
// So this proves the integration; it does NOT show that the recommended stack is good. Nothing touches MongoDB.
//   npm run techstack:try -- --dry-run      build and check the prompt; NO network call, no key needed
//   npm run techstack:try                   at most 2 Gemini requests (normally 1)
// Options: --only <idea id>   --max-invalid <0-2> corrective retries (default 1)   --net-retries <0-2> transient retries (default 0)
// Exit codes: 0 verified (or dry run) · 1 the call or the validation failed · 2 not run (configuration or arguments)
// Writes server/trial-output/techStack-<time>.json (git-ignored). The API key is never printed or saved.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getAiConfig, configProblem, generateJson } from '../services/aiService.js';
import * as feasibility from '../agents/feasibilityAgent.js';
import * as scope from '../agents/scopeAgent.js';
import * as techStack from '../agents/techStackAgent.js';
import { feasibilityFor, scopeFor } from '../test/helpers/scopeFixtures.js';
import { IDEAS } from './trialIdeas.js';

const GEMINI_HOST = 'generativelanguage.googleapis.com';
const DEFAULT_OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'trial-output');

// A real project context, with STAND-IN upstream results checked by the real Feasibility and Scope validators.
export function trialInput(id = 'lost-found') {
  const idea = IDEAS.find((i) => i.id === id);
  if (!idea) throw new Error(`Unknown idea id: ${id}`);
  const ctx = feasibility.buildInput(idea.student, idea.project);
  const f = feasibility.validate(feasibilityFor('feasible', ctx), ctx);
  if (f.errors.length) throw new Error(`The "${id}" idea cannot be used: ${f.errors[0]}`);
  const scopeInput = scope.buildInput(idea.student, idea.project, f.value);
  if (scope.scopeMode(scopeInput).mode !== 'define') throw new Error(`The "${id}" idea cannot get a defined scope; choose another.`);
  const s = scope.validate(scopeFor(scopeInput), scopeInput);
  if (s.errors.length) throw new Error(`The "${id}" idea cannot be used: ${s.errors[0]}`);
  return techStack.buildInput(idea.student, idea.project, f.value, s.value);
}

// Observes the HTTP exchange without changing it. Records no headers, no request body and no error body.
function observeFetch(realFetch, requests) {
  return async (url, init) => {
    const row = { host: new URL(url).host, status: null };
    requests.push(row);
    const res = await realFetch(url, init);
    row.status = res.status;
    if (res.ok) {
      const body = await res.clone().json().catch(() => null);
      row.finishReason = body?.candidates?.[0]?.finishReason ?? null;
      row.modelVersion = body?.modelVersion ?? null;
      row.responseId = body?.responseId ?? null;
      row.usage = body?.usageMetadata
        ? { promptTokens: body.usageMetadata.promptTokenCount ?? null, outputTokens: body.usageMetadata.candidatesTokenCount ?? null, thoughtTokens: body.usageMetadata.thoughtsTokenCount ?? null }
        : null;
    }
    return res;
  };
}

function parseArgs(args) {
  const o = { dryRun: false, only: 'lost-found', maxInvalid: 1, netRetries: 0 };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--only' && args[i + 1]) o.only = args[++i];
    else if ((a === '--max-invalid' || a === '--net-retries') && /^[0-2]$/.test(args[i + 1] || '')) o[a === '--max-invalid' ? 'maxInvalid' : 'netRetries'] = Number(args[++i]);
    else return { error: `Unknown or incomplete option: ${a}` }; // never guess: a typo must not spend quota
  }
  return o;
}

export async function main(args = [], { log = console.log, outDir = DEFAULT_OUT } = {}) {
  const o = parseArgs(args);
  if (o.error) { log(`✗ ${o.error}`); return 2; }
  let input;
  try { input = trialInput(o.only); } catch (e) { log(`✗ ${e.message}`); return 2; }

  if (o.dryRun) {
    const { system, user } = techStack.buildPrompt(input);
    const errors = techStack.checkInput(input);
    log(`DRY RUN: nothing was sent to any AI provider. Idea: ${o.only}`);
    log(`Input check: ${errors.length ? errors.join('; ') : 'passed'}. Prompt size: system ${system.length} + user ${user.length} characters.`);
    return errors.length ? 1 : 0;
  }

  const cfg = getAiConfig();
  const problem = configProblem(cfg);
  if (problem) { log(`✗ NOT RUN: ${problem}`); return 2; }
  if (cfg.provider !== 'gemini') { log(`✗ NOT RUN: this verification is for Gemini, but LLM_PROVIDER is "${cfg.provider}".`); return 2; }
  let host = null, protocol = null;
  try { ({ host, protocol } = new URL(cfg.baseUrl)); } catch { /* reported below */ }
  if (host !== GEMINI_HOST || protocol !== 'https:') { log(`✗ NOT RUN: LLM_BASE_URL does not point to https://${GEMINI_HOST}, so a result would not prove that Gemini works. Remove it from server/.env.`); return 2; }

  const maxRequests = (1 + o.maxInvalid) * (1 + o.netRetries);
  log(`GENUINE GEMINI VERIFICATION (Tech Stack agent): model=${cfg.model} idea=${o.only}, at most ${maxRequests} request(s)`);
  log('Upstream Feasibility and Scope results are STAND-IN fixtures; only the Tech Stack answer comes from Gemini.');

  const requests = [], rejected = [];
  // The shared runner and service do all the work; this wrapper only notes what the validator thought of each answer.
  const ai = {
    generateJson: async (prompt) => {
      const r = await generateJson(prompt);
      const { errors } = techStack.validate(r.data, input);
      if (errors.length) rejected.push(errors);
      return r;
    },
  };
  const realFetch = globalThis.fetch;
  const previousRetries = process.env.LLM_MAX_RETRIES;
  process.env.LLM_MAX_RETRIES = String(o.netRetries); // aiService reads this at call time; restored below
  globalThis.fetch = observeFetch(realFetch, requests);
  let result = null, error = null;
  const started = Date.now();
  try {
    result = await techStack.run(input, { ai, maxInvalid: o.maxInvalid });
  } catch (e) {
    error = { code: e.code || e.name, status: e.status ?? null, message: e.message, validationErrors: e.validationErrors };
  } finally {
    globalThis.fetch = realFetch;
    if (previousRetries === undefined) delete process.env.LLM_MAX_RETRIES; else process.env.LLM_MAX_RETRIES = previousRetries;
  }

  requests.forEach((r, i) => log(`  request ${i + 1}: HTTP ${r.status ?? 'no response'}${r.finishReason ? `, finishReason=${r.finishReason}` : ''}${r.usage ? `, tokens prompt=${r.usage.promptTokens} output=${r.usage.outputTokens} thoughts=${r.usage.thoughtTokens ?? 0}` : ''}`));
  rejected.forEach((errs, i) => log(`  rejected answer ${i + 1}: ${errs.length} validation error(s), first: ${errs.slice(0, 3).join(' | ')}`));
  const truncated = requests.some((r) => r.finishReason === 'MAX_TOKENS');

  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `techStack-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({
    mode: 'live-gemini (tech stack only)', upstream: 'stand-in fixtures, not AI output', verified: !!result, truncated,
    idea: o.only, model: cfg.model, ranAt: new Date().toISOString(), durationMs: Date.now() - started,
    requests, rejectedAnswers: rejected, input, result, error,
  }, null, 2));

  if (result) {
    const s = result.output;
    log(`✓ VERIFIED: a Gemini answer passed the Tech Stack output validation (calls=${result.attempts}, rejected=${result.invalidOutputs}).`);
    log(`  stackStatus=${s.stackStatus}; ${techStack.LAYERS.filter((l) => s[l]).map((l) => `${l}=${s[l].primary.technology}`).join(', ')}`);
  } else {
    log(`✗ NOT VERIFIED: ${error.code}${error.status ? ` (HTTP ${error.status})` : ''}: ${error.message}`);
    if (error.code === 'AI_TIMEOUT') log('  → The answer is large. Set LLM_TIMEOUT_MS=180000 in server/.env and run again.');
  }
  if (truncated) log('⚠ Gemini stopped at the output token limit (MAX_TOKENS). The limit was not changed; that needs a separate approval.');
  log(`Saved: ${file}`);
  return result ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await import('dotenv/config'); // same convention as the other scripts: server/.env
  process.exitCode = await main(process.argv.slice(2));
}
