// GENUINE LLM TRIAL for the Feasibility agent. Makes real calls to the provider configured in server/.env.
//   npm run agents:try -- --list                 list the sample ideas
//   npm run agents:try -- --dry-run              show the exact prompt for the first idea; NO network call, NO cost
//   npm run agents:try -- --only lost-found      run one idea (comma-separate several)
//   npm run agents:try                           run all ideas (one call each, plus corrective retries)
// Options: --delay <ms> pause between ideas (default 4000, friendly to free-tier per-minute limits)  --limit <n> first n ideas
// Writes server/trial-output/feasibility-<time>.json. The API key is never printed or saved.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAiConfig, configProblem } from '../services/aiService.js';
import { buildInput, buildPrompt, run } from '../agents/feasibilityAgent.js';
import { IDEAS } from './trialIdeas.js';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i === -1 ? d : args[i + 1]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The trial feeds fixture students/projects through the SAME context builder the application uses.
const toContext = (i) => buildInput(i.student, i.project);

let ideas = IDEAS;
if (opt('only')) { const ids = opt('only').split(','); ideas = IDEAS.filter((i) => ids.includes(i.id)); const bad = ids.filter((id) => !IDEAS.some((i) => i.id === id)); if (bad.length) { console.error(`Unknown idea id(s): ${bad.join(', ')}. Use --list.`); process.exit(1); } }
if (opt('limit')) ideas = ideas.slice(0, Number(opt('limit')));

if (flag('list')) { for (const i of IDEAS) console.log(`${i.id.padEnd(20)} ${i.category}`); process.exit(0); }

if (flag('dry-run')) {
  const { system, user } = buildPrompt(toContext(ideas[0]));
  console.log(`DRY RUN: nothing was sent to any AI provider.\nIdea: ${ideas[0].id}\n\n===== SYSTEM =====\n${system}\n\n===== USER =====\n${user}`);
  process.exit(0);
}

const cfg = getAiConfig();
const problem = configProblem(cfg);
if (problem) { console.error(`✗ ${problem}`); process.exit(2); }
console.log(`GENUINE LLM TRIAL: provider=${cfg.provider} model=${cfg.model} ideas=${ideas.length}\n`);

const results = [];
for (const [n, idea] of ideas.entries()) {
  const input = toContext(idea);
  const t0 = Date.now();
  const row = { id: idea.id, category: idea.category, expectedVerdicts: idea.expect, input };
  try {
    const r = await run(input);
    Object.assign(row, { output: r.output, attempts: r.attempts, invalidOutputs: r.invalidOutputs, model: r.model, provider: r.provider });
    const v = r.output.verdict;
    const match = idea.expect.length ? (idea.expect.includes(v) ? 'as expected' : `UNEXPECTED (guess was ${idea.expect.join('/')})`) : 'manual review';
    console.log(`✓ ${idea.id.padEnd(20)} ${v.padEnd(22)} score=${String(r.output.feasibilityScore).padStart(3)}  calls=${r.attempts} invalid=${r.invalidOutputs}  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${match}`);
  } catch (e) {
    Object.assign(row, { error: { code: e.code || e.name, message: e.message, validationErrors: e.validationErrors }, attempts: e.attempts, invalidOutputs: e.invalidOutputs });
    console.log(`✗ ${idea.id.padEnd(20)} FAILED ${e.code || e.name}: ${e.message}`);
    if (e.validationErrors) console.log(`    last validation errors: ${e.validationErrors.slice(0, 3).join(' | ')}`);
    if (e.code === 'AI_AUTH_FAILED' || e.code === 'AI_NOT_CONFIGURED') { results.push(row); console.log('Stopping: fix the API key/configuration first.'); break; }
  }
  results.push(row);
  if (n < ideas.length - 1) await sleep(Number(opt('delay', 4000)));
}

const ok = results.filter((r) => r.output);
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'trial-output');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `feasibility-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify({ mode: 'live-genuine-llm', agent: 'feasibility', provider: cfg.provider, model: cfg.model, ranAt: new Date().toISOString(), results }, null, 2));
const tally = ok.reduce((m, r) => ((m[r.output.verdict] = (m[r.output.verdict] || 0) + 1), m), {});
console.log(`\n${ok.length}/${results.length} produced a valid result. Verdicts: ${JSON.stringify(tally)}. Corrective retries used: ${results.reduce((s, r) => s + (r.invalidOutputs || 0), 0)}.`);
console.log(`Saved: ${file}\nReview the outputs yourself: the "expected" labels are guesses, not ground truth.`);
