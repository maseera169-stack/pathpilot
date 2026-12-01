// GENUINE LLM TRIAL for the Feasibility -> Scope chain. Makes real calls to the provider configured in server/.env (Gemini).
// Nothing is read from or written to MongoDB: the invented students/projects in trialIdeas.js go through the same context
// builders the application uses. For each idea the Feasibility agent runs first; its VALIDATED result is the Scope agent's input.
//   npm run scope:try -- --list                 list the sample ideas
//   npm run scope:try -- --dry-run              show the exact Scope prompt for the first idea; NO network call, NO cost
//   npm run scope:try                           run the brief suite (8 ideas covering feasible / ambitious / limited skills / tight time / vague / not feasible)
//   npm run scope:try -- --all                  run every idea in trialIdeas.js
//   npm run scope:try -- --only lost-found      run one idea (comma-separate several)
// Options: --delay <ms> pause between ideas (default 4000, friendly to free-tier per-minute limits)  --limit <n> first n ideas  --full print each scope
// Writes server/trial-output/scope-<time>.json. The API key is never printed or saved.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAiConfig, configProblem } from '../services/aiService.js';
import * as feasibility from '../agents/feasibilityAgent.js';
import * as scope from '../agents/scopeAgent.js';
import { IDEAS } from './trialIdeas.js';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i === -1 ? d : args[i + 1]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BRIEF = ['lost-found', 'national-health', 'rust-game', 'two-week-shop', 'timetable-solver', 'ai-education', 'self-driving', 'incomplete-profile'];

let ideas = flag('all') ? IDEAS : IDEAS.filter((i) => BRIEF.includes(i.id));
if (opt('only')) { const ids = opt('only').split(','); const bad = ids.filter((id) => !IDEAS.some((i) => i.id === id)); if (bad.length) { console.error(`Unknown idea id(s): ${bad.join(', ')}. Use --list.`); process.exit(1); } ideas = IDEAS.filter((i) => ids.includes(i.id)); }
if (opt('limit')) ideas = ideas.slice(0, Number(opt('limit')));
if (flag('list')) { for (const i of IDEAS) console.log(`${i.id.padEnd(20)} ${i.category}${BRIEF.includes(i.id) ? '   [brief suite]' : ''}`); process.exit(0); }

if (flag('dry-run')) {
  // The real Scope prompt needs a feasibility result, which only the LLM can produce. This preview uses a clearly marked PLACEHOLDER.
  const { feasibilityFor } = await import('../test/helpers/scopeFixtures.js');
  const i = ideas[0];
  const ctx = feasibility.buildInput(i.student, i.project);
  const input = scope.buildInput(i.student, i.project, feasibilityFor('feasible_with_changes', ctx));
  const { system, user } = scope.buildPrompt(input);
  console.log(`DRY RUN: nothing was sent to any AI provider.\nIdea: ${i.id}\nNOTE: the <feasibility_assessment> block below is a PLACEHOLDER fixture, not a real analysis. A real run uses the Feasibility agent's validated output.\n\n===== SYSTEM =====\n${system}\n\n===== USER =====\n${user}`);
  process.exit(0);
}

const cfg = getAiConfig();
const problem = configProblem(cfg);
if (problem) { console.error(`✗ ${problem}`); process.exit(2); }
const customBase = process.env.LLM_BASE_URL;
console.log(`GENUINE LLM TRIAL (Feasibility -> Scope): provider=${cfg.provider} model=${cfg.model} ideas=${ideas.length}`);
if (customBase) console.log(`⚠ LLM_BASE_URL is set (${new URL(customBase).host}): requests may NOT be going to the real provider.`);
console.log('');

const results = [];
for (const [n, idea] of ideas.entries()) {
  const t0 = Date.now();
  const row = { id: idea.id, category: idea.category };
  try {
    const fInput = feasibility.buildInput(idea.student, idea.project);
    const f = await feasibility.run(fInput);
    Object.assign(row, { feasibilityInput: fInput, feasibility: f.output, feasibilityCalls: f.attempts, feasibilityInvalid: f.invalidOutputs });
    const sInput = scope.buildInput(idea.student, idea.project, f.output);
    const s = await scope.run(sInput);
    Object.assign(row, { scopeInput: sInput, scope: s.output, scopeCalls: s.attempts, scopeInvalid: s.invalidOutputs, gated: s.gated, model: f.model || s.model, provider: f.provider || s.provider });
    const o = s.output, t = o.timeAllocation;
    const detail = o.scopeStatus === 'defined'
      ? `MVP ${o.mvpFeatures.length} features ${t.mvpHours}h (${t.mvpPercent}% of ${t.totalAvailableHours}h), stretch ${o.stretchFeatures.length}, out-of-scope ${o.outOfScope.length}, criteria ${o.successCriteria.length}`
      : `${s.gated ? 'no LLM call' : ''} ${o.clarifyingQuestions.length ? `${o.clarifyingQuestions.length} question(s)` : ''}`.trim();
    console.log(`✓ ${idea.id.padEnd(19)} feasibility=${f.output.verdict.padEnd(21)} scope=${o.scopeStatus.padEnd(19)} calls=${f.attempts}+${s.attempts} invalid=${f.invalidOutputs}+${s.invalidOutputs} ${((Date.now() - t0) / 1000).toFixed(1)}s  ${detail}`);
    if (flag('full')) console.log(JSON.stringify(o, null, 2));
  } catch (e) {
    Object.assign(row, { error: { code: e.code || e.name, message: e.message, validationErrors: e.validationErrors } });
    console.log(`✗ ${idea.id.padEnd(19)} FAILED ${e.code || e.name}: ${e.message}`);
    if (e.validationErrors) console.log(`    last validation errors: ${e.validationErrors.slice(0, 3).join(' | ')}`);
    if (e.code === 'AI_AUTH_FAILED' || e.code === 'AI_NOT_CONFIGURED') { results.push(row); console.log('Stopping: fix the API key/configuration first.'); break; }
  }
  results.push(row);
  if (n < ideas.length - 1) await sleep(Number(opt('delay', 4000)));
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'trial-output');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `scope-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify({ mode: customBase ? 'custom-base-url (not confirmed genuine)' : 'live-genuine-llm', chain: 'feasibility -> scope', provider: cfg.provider, model: cfg.model, ranAt: new Date().toISOString(), results }, null, 2));
const ok = results.filter((r) => r.scope);
const tally = ok.reduce((m, r) => ((m[r.scope.scopeStatus] = (m[r.scope.scopeStatus] || 0) + 1), m), {});
console.log(`\n${ok.length}/${results.length} produced a valid result. Scope statuses: ${JSON.stringify(tally)}. Corrective retries used: ${results.reduce((s, r) => s + (r.feasibilityInvalid || 0) + (r.scopeInvalid || 0), 0)}.`);
console.log(`Saved: ${file}\nReview the outputs yourself: whether a scope is sensible is a human judgement.${customBase ? '\n⚠ LLM_BASE_URL was set, so this run does NOT prove the real provider works.' : ''}`);
