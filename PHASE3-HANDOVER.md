# PathPilot Phase 3 — Consolidated Development Handover

## Consolidated review checkpoint

**Starting checkpoint:** `pathpilot-m2-phase3-stage5B28.zip` (Stage 3.5B.28).

This consolidated review covers the four-agent Blueprint lifecycle, server endpoints, frontend integration, task persistence, lease safety/recovery, provider cancellation, retry behavior, and MongoDB integration harness. The Phase 3 implementation is present in the source tree; the environment-dependent verification is not complete until the dedicated MongoDB suites and frontend production build run successfully on a dependency-enabled machine.

### Additional issues found and fixed in the consolidated review

1. `server/test/integration/helpers.js` called `createIntegrationDatabaseName()` and `closeIntegrationHarness()` but did not import them. The real MongoDB integration setup would therefore fail with `ReferenceError` before reaching the tests. Both helpers are now imported from `harnessLifecycle.js`.
2. `blueprintMongoPersistence.test.js` expected the old Task persistence return shape and omitted `createdTaskKeys`. The assertions now match the current persistence contract.
3. The persistence integration fixtures created multiple `pending` Blueprints for one project, conflicting with the production partial unique index that intentionally permits only one active Blueprint per project. The fixtures now default to terminal `completed` records, with explicit active-state coverage in a dedicated test.
4. Added a real-MongoDB integration test for the active-run partial unique index: a second pending/processing Blueprint for the same project is rejected, and a new active run is accepted after the previous run becomes terminal.

### Verification boundary

- Dependency-free server unit/regression tests and client logic tests can run in this environment.
- Five server test files cannot load because the locked Mongoose dependency is not installed.
- The server dependency install cannot complete here: the npm registry is unreachable and the offline cache lacks a locked package (`whatwg-url@14.2.0`).
- MongoDB-backed Blueprint persistence, index, HTTP pipeline and recovery tests have **not** been executed against a real MongoDB service in this environment.
- The frontend production build has **not** been run because client packages are not installed.
- Genuine Gemini/provider quality has **not** been verified with a real provider key. The four-agent MongoDB integration test uses a local stand-in provider and verifies wiring/persistence, not model quality.

### Required final verification on a developer machine

Use a dedicated disposable MongoDB test database, never production. From `server/` run `npm ci`, `npm run verify:deps`, and `npm run test:blueprint-integration`, followed by `npm test`. From `client/` run `npm ci`, `npm test`, and `npm run build`. Then perform a manual authenticated browser test: generate a Blueprint, confirm all four agent outputs and Tasks, refresh/read the saved Blueprint, and confirm a different student receives 404 for the same project/Blueprint. Optional genuine Gemini verification is separate and may consume provider quota. Do not share secrets or `.env` contents.

---

# Latest checkpoint — Stage 3.5B.26: Atomic final Blueprint completion

**Built from:** `pathpilot-m2-phase3-stage5B25.zip`. **Output:** `pathpilot-m2-phase3-stage5B26.zip`.

### Changes
- Updated `server/services/blueprintPersistence.js` so production completion uses `BlueprintModel.updateOne()` with a compare-and-set filter requiring the same Blueprint ID, `status: processing`, and an unexpired `leaseExpiresAt`.
- The final update commits all four validated outputs, all four completed step records, completion metadata, and lease release together.
- If the match fails because recovery or another worker already closed the lease, the persister throws `BLUEPRINT_LEASE_LOST` and does not mutate the in-memory document.
- Updated `server/services/blueprintPipeline.js` to pass its production Blueprint model into the final persister. The test-double document-save fallback remains available for isolated unit tests.
- Added tests for successful atomic completion, rejection after lease loss, and ensuring the pipeline does not write a stale failure state after losing the lease at the final completion boundary.

### Verification actually run
- `node --test test/blueprintPersistence.test.js test/blueprintPipeline.test.js test/taskPersistence.test.js` — **39 passed, 0 failed**.
- `npm test` — **196 passed, 5 failed to load**. The five load failures are due to `mongoose` not being installed in this environment; no executed assertions failed.
- JavaScript syntax checks passed for all modified runtime and test files.
- No MongoDB connection or Gemini request was made. The atomic update has been verified with deterministic model doubles, not a live MongoDB server.

### Files changed from Stage 3.5B.25
- Modified: `server/services/blueprintPersistence.js`, `server/services/blueprintPipeline.js`, `server/test/blueprintPersistence.test.js`, `server/test/blueprintPipeline.test.js`, `PHASE3-HANDOVER.md`, `README.md`.
- No files created or deleted; no dependency or lockfile changes.

### Remaining verification
Run `npm ci`, `npm run verify:deps`, and `npm run test:blueprint-integration` from `server/` with a dedicated disposable `MONGODB_TEST_URI`. This stage closes a finalization race in code but does not claim live MongoDB verification.

---

# PathPilot – Phase 3 (Technology Stack Recommendation Agent) – Handover

## Latest checkpoint — Stage 3.5B.13: MongoDB integration harness lifecycle reliability

**Built from:** `pathpilot-m2-phase3-stage5B12.zip`. **Output:** `pathpilot-m2-phase3-stage5B13.zip`.

### Changes
- Created `server/test/integration/harnessLifecycle.js` with deterministic-testable disposable database naming and explicit resource cleanup.
- Updated `server/test/integration/helpers.js` so setup verifies the actual connected database name, initializes Blueprint and Task indexes as part of the shared harness, and cleans up resources if setup fails.
- Teardown now closes the HTTP server, drops only the exact database allocated by this harness, and disconnects Mongoose. Cleanup failures are surfaced as an `AggregateError` instead of being silently swallowed.
- Created `server/test/harnessLifecycle.test.js` covering ordered cleanup, wrong-database protection, failed drop reporting, disconnect-on-error, and no drop when setup never connected.

### Verification actually run
- `node --test test/harnessLifecycle.test.js test/blueprintIntegrationRunner.test.js` — **16 passed, 0 failed**.
- `npm test` — **156 passed, 5 failed to load**. The five load failures remain caused by missing `mongoose` in this environment; no executed assertions failed.
- The MongoDB-backed integration suites were **not run** because Mongoose and a reachable dedicated MongoDB test server are still unavailable.
- No Gemini request was made.

### Files changed from Stage 3.5B.12
- Created: `server/test/integration/harnessLifecycle.js`
- Created: `server/test/harnessLifecycle.test.js`
- Modified: `server/test/integration/helpers.js`
- Modified: `PHASE3-HANDOVER.md`
- Modified: `README.md`

No production runtime code or dependency declarations were changed. No files were deleted.

### Remaining blocker
Run `npm ci` in `server/` and execute `npm run test:blueprint-integration` with a dedicated disposable `MONGODB_TEST_URI`. The harness is safer now, but this checkpoint does not claim real MongoDB integration passed.

---

## Stage 3.4B – Timeline Agent execution (current checkpoint)

**Built from:** `pathpilot-m2-phase3-stage4A.zip`. **Output:** `pathpilot-m2-phase3-stage4B.zip`. Stage 3.5 and persistence are **not started**.

| File | Change |
| --- | --- |
| `server/prompts/timeline.js` | **Created.** `SYSTEM`, `buildUser(input)`, `stackView(stack)`; built on `prompts/shared.js` like `scope.js` / `techStack.js`. |
| `server/agents/timelineAgent.js` | **Extended (appended + 2 imports + header comment).** Added `buildPrompt`, `gateInput`, `run`, `REQUIRED_STACK_STATUS`. All 3.4A code (`checkInput`, `validate`, `findCycle`, constraints, limits) is unchanged. |
| `server/test/timelineAgent.test.js` | **Extended.** 26 → 43 tests. One 3.4A test was replaced on purpose (see Decisions). |
| `PHASE3-HANDOVER.md` | This section. |

Compared with the uploaded 3.4A ZIP using `diff -r`: exactly these files differ (`timelineAgent.js`, `timelineAgent.test.js`, `PHASE3-HANDOVER.md`) plus the new `prompts/timeline.js`. Everything else (Feasibility/Scope/Tech Stack agents and prompts, `agentRunner.js`, `aiService.js`, `blueprintService.js`, orchestrator, models, fixtures, `client/`) is byte-identical.

### How `run(input, opts)` works
`run` resolves with `{ agent: 'timeline', output, model, provider, attempts, invalidOutputs, gated: false }`.
1. `gateInput` rejects a Tech Stack whose `stackStatus` is not `"recommended"` (a specific message for `"not_recommended"`).
2. `checkInput` (3.4A, unchanged) revalidates feasibility, scope, tech stack (identical to what the Tech Stack validator produces) and the code-computed constraints. Missing, edited, stale or forged upstream data throws `AgentInputError` **before any LLM call**.
3. `agentRunner.runAgent` calls the AI through the shared `aiService`, validates with the unchanged 3.4A `validate`, and sends the validation errors back for corrective retries (default 2). Persistent failure throws `AiError` `AI_BAD_OUTPUT` with `validationErrors`.
Derived fields (`aiGenerated`, `basedOn`, totals, `effortSummary`) are set by code; model-supplied values are ignored.

### Prompt
Covers: role; how to use the three upstream blocks; weekly capacity and per-member limits; MVP priority and the 50% feature rule; dependencies (no cycles, not later weeks); integration/testing/documentation minimum; milestones and completion criteria; only technologies from the stack; full output schema; consistency rules. The Tech Stack result is passed as a compact view (`stackView`: chosen technologies, purpose, skill fit, learning hours) to save tokens. A test checks the prompt mentions every `TIMELINE_LIMITS` number.

### Decisions made (please review)
1. **Replaced test:** the 3.4A test "foundation only: no prompt, run…" forbade `run`, `agentRunner` and `prompts/`. It is replaced (same approach as Stage 3.2) by one that still forbids `aiService`, `mongoose`, `models/`, `blueprintService`, `orchestrator` and `fetch(`, and requires exactly the two new imports.
2. **No gated timeline output:** unlike Scope and Tech Stack, the Timeline agent has no "not planned" result. Unusable upstream data is an input error, as the task required. No status constant was added to the output shape.
3. **`gateInput` is a second line of defence:** `runAgent` also calls `checkInput`, so removing `gateInput` would not fail a test; it exists for the clearer message and a single named gate.
4. **No 3.4A rule was changed or weakened.**

### Tests – what was actually run
- `cd server && npm test` → **237 pass, 0 fail** (220 earlier + 17 net new). `node --test test/timelineAgent.test.js` → **43 pass** (26 from 3.4A, 17 new/replaced-net).
- Every AI call in the tests goes to the stand-in (`test/helpers/standInAi.js`); the stand-in timeline is code-generated. **No Gemini call was made and no quota used. This is mocked testing, not genuine AI testing.**
- Breaking the code on purpose (validation bypassed in the runner call; wrong stack-status constant) made tests fail.
- **Environment limitation:** no network, so `npm install` was impossible. Throwaway stubs of `mongoose` and `dotenv` live **outside** the project (not in the ZIP). No real Mongoose or MongoDB code ran. **Please run `cd server && npm install && npm test` locally and confirm 237 pass.**
- Not run: `npm run test:integration`, any MongoDB or Gemini call.

### Risks / still open
- **No genuine Gemini run of the timeline yet.** The output (weeks x tasks) is large; `aiService` caps Gemini at 8192 output tokens. A 10-week plan may approach that. The prompt asks for compact text, but this must be verified with one real call (a `timeline:try` script was not requested and not created).
- The real Tech Stack Gemini run (3.3A) is still pending.
- Persistence into `Blueprint.outputs.timeline` / Task documents, orchestration and UI: not started (Stage 3.5 / later).

## Earlier checkpoint: Stage 3.4A – Timeline Agent foundation

**Built from:** `pathpilot-m2-phase3-stage3B.zip`. **Output:** `pathpilot-m2-phase3-stage4A.zip`.
**Numbering note:** earlier notes call "Stage 3.4" persistence. At the owner's request 3.4A is the Timeline Agent foundation; persistence has not been started.

| File | Change |
| --- | --- |
| `server/agents/timelineAgent.js` | Created. |
| `server/test/timelineAgent.test.js` | Created (26 tests). |
| `server/test/helpers/timelineFixtures.js` | Created (stand-in timeline generator). |
| `PHASE3-HANDOVER.md` | This section. |

No other file changed. There is **no prompt, `run()`, LLM call, persistence, orchestration or UI** for the timeline.

### Exports
`KEY, NAME, CATEGORIES, ITD_CATEGORIES, TIMELINE_LIMITS, timelineConstraints, inputFromSnapshot(snapshot, feasibility, scope, techStack), buildInput(student, project, feasibility, scope, techStack), checkInput, findCycle, validate(raw, input)`

### Upstream verification
`checkInput` requires `stackStatus: "recommended"`, reuses the Tech Stack input check (feasibility, scope, derived blocks), checks team
capacity arithmetic and that the scope could have been defined, and re-validates the stored stack with the Tech Stack validator,
requiring an identical result. `validate` runs `checkInput` first. A stack stored before the 3.3B rules may now be rejected and need re-running.

### Answer shape expected by `validate`
```
{ summary,
  weeks: [ { week, objective, tasks: [ { taskKey, title, description, phase, category, assigneeMemberId, estimatedHours,
                                          dependsOn[], relatedFeatureIds[], deliverable } ] } ],
  milestones: [ { id: "MS1", name, week, taskKeys[], completionCriteria[] } ],
  completionCriteria[] }
```
Code adds: `week` on each task, `plannedHours`, `projectDurationWeeks`, `totalAvailableHours`, `basedOn`, `aiGenerated`, `effortSummary`.

### Rules
Every week 1..N once, in order, with 1-12 tasks; hours 0.5-80 in 0.5 steps; per-member, weekly and total capacity; real assignees;
dependencies exist, not self, not in a later week, no cycles; only MVP feature ids; each MVP feature has a development task and at
least 50% of its estimate as design/development/integration hours (shared tasks split equally); integration + testing + documentation
>= 15% of capacity with at least one task of each; no integration/testing of a feature before its development week; milestones in
week order referring to tasks due by then.

### Task and Blueprint compatibility (checked against the model source)
- Task fields use the `Task` model's names and limits. The whole output fits `Blueprint.outputs.timeline` (Mixed).
- **For persistence (later):** add `studentId`, `projectId`, `blueprintId`, `blueprintVersion`; resolve `assigneeName` from real
  profile/team data (the agent never sees names). `relatedFeatureIds` is not a Task field: it stays in the Blueprint output only.

### Limits (please review)
- The 50% feature share, 15% minimum, 12 tasks per week and the every-week rule are design choices; adjust `TIMELINE_LIMITS` if needed.
- Stretch features cannot be referenced. Learning tasks are allowed but not required. Assignee skills are not checked.
- Order of work within a single week is expressed only by dependencies.

### Test results
- `npm test`: **220 pass, 0 fail** (194 earlier + 26 new).
- Stand-in data only; `mongoose` and `dotenv/config` replaced by temporary stand-ins outside the project. Model compatibility was
  checked from source text, **not with real Mongoose**. Run `cd server && npm install && npm test` locally.
- Not run: `npm run test:integration`, any MongoDB or Gemini call.

### Next (awaiting approval)
Stage 3.4B (not defined here, not started). Still pending: the real Gemini run for the Tech Stack agent (see 3.3A).

---

# Earlier checkpoint: Stage 3.3B

## Stage 3.3B – Tech Stack recommendation validation

**Built from:** `pathpilot-m2-phase3-stage3A.zip`. **Output:** `pathpilot-m2-phase3-stage3B.zip`.
**Gemini is still unverified:** no real call has been made, and no result of the 3.3A run has been recorded.

| File | Change |
| --- | --- |
| `server/agents/techStackAgent.js` | `checkRecommendation()` called from `validate`; limits exported (`LEARNING_LIMITS`, `COMPLEXITY_LIMITS`, `learningAllowanceHours`). Header comment updated. |
| `server/prompts/techStack.js` | New rules added under CONSISTENCY RULES. |
| `server/test/techStackAgent.test.js` | 14 tests added and one import line; existing tests unchanged. |
| `server/test/helpers/techStackFixtures.js` | Owner-approved: stand-in learning hours shrink to fit team capacity. |
| `PHASE3-HANDOVER.md` | This section. |

`stackStatus`, the gate, `run()`, the output shape and all earlier checks are unchanged. The new rules only add errors,
which go back to the model through the existing corrective retry.

### Rules now enforced in code
- **Names:** one specific technology; categories ("database", "cloud") and choices ("A or B") rejected.
- **Compatibility:** primary in the right layer; one frontend framework, one backend framework (aiMl may have its own), one main database; companion tools need their base (Mongoose -> MongoDB); GitHub Pages cannot host a server backend.
- **Skill fit:** `team_has_skill` needs a covering skill at Intermediate+; `partial` needs a related skill; declared skills cannot be called a gap or understated; clear contradicting wording in reasons / learning note rejected.
- **Learning:** low 0-15 h, medium 2-40 h, high 10-120 h; 0 h only if the team has the skill (max 15 h, never high); total for primaries <= max(30% of capacity, 10 h).
- **Complexity:** max 1 new high-difficulty primary; max 12 supporting tools; heavy infrastructure only if declared, preferred or in scope.
- **Scope:** mobile, blockchain and payment technology need a matching feature (or a project request not excluded by scope); no ML libraries when AI/ML is irrelevant; `relevant: true` needs an AI-type feature (title ignored).
- **Feature ids:** existing rule kept; plus no repeats, at least one MVP reference, and "feature Mx" mentions in text must exist.

### Limits of these checks (please review)
- The numbers above are design choices made in this stage, not requirements from the project brief. Change them in `LEARNING_LIMITS` / `COMPLEXITY_LIMITS` **and** in the prompt text (a test checks they agree).
- Layer, skill-relation and compatibility checks use a small built-in list. **Unlisted technologies are not judged by it.** Combined names ("Node.js with Express") count as unlisted.
- Wording, AI-evidence and scope-category checks are keyword matching: they can miss cases or reject a valid answer.
- Learning hours of supporting tools are not counted (the schema has none for them).
- Still prompt-only: `preferredTechnologies` and full MVP feature coverage (only one MVP reference is required). Enforcing them needs further changes to the stand-in fixture; needs approval.
- More rules may mean more rejected real answers. `techstack:try` allows one corrective retry by default.

### Test results
- `npm test`: **194 pass, 0 fail** (180 earlier + 14 new). `techStackAgent.test.js` alone: 73.
- Each of the 25 new error checks was disabled one at a time in a throwaway copy; every time at least one test failed.
- All AI answers are hand-written stand-ins. `mongoose` and `dotenv/config` were replaced by temporary stand-ins outside the project (packages could not be installed). **Run `cd server && npm install && npm test` locally.**
- Not run: `npm run test:integration`, any real MongoDB or Gemini call.

### Next
Owner approval needed. Pending: the real run (`npm run techstack:try`, see 3.3A below); then Stage 3.4 (persistence). Neither is started.

---

# Earlier checkpoint: Stage 3.3A

## Stage 3.3A – Gemini integration verification

**Status: verification tooling built and tested with mocks. The genuine Gemini call has NOT been run, so Gemini is still UNVERIFIED.**
The uploaded ZIP has no `server/.env`, and the build environment has network access off.

**Built from:** `pathpilot-m2-phase3-stage2-rebuilt.zip`. **Output:** `pathpilot-m2-phase3-stage3A.zip`.

| File | Change |
| --- | --- |
| `server/scripts/techStackTry.js` | Created. Real Tech Stack agent -> `agentRunner` -> `aiService` -> Gemini, with a request limit. |
| `server/test/techStackTry.test.js` | Created. 8 mocked tests (fake `fetch`). |
| `server/package.json` | One script added: `techstack:try`. No dependency changes. |
| `PHASE3-HANDOVER.md` | This section; the old "Remaining work" entry for 3.3 updated. |

No agent, prompt, service, model, orchestrator, route or frontend file changed.

### Run the genuine verification (on your computer)
1. `cd server && npm install`
2. Create `server/.env` from `.env.example` with `LLM_PROVIDER=gemini` and `GEMINI_API_KEY`. Remove any `LLM_BASE_URL`. Never share or zip this file.
3. `npm test` (expected: 180 pass)
4. `npm run techstack:try -- --dry-run` (no network, no quota)
5. `npm run techstack:try` (normally 1 request, at most 2)

Success is a line starting `✓ VERIFIED`. Exit codes: 0 verified, 1 call/validation failed, 2 not run. Details are saved in
`server/trial-output/techStack-<time>.json` (git-ignored; leave it out of ZIPs).

### What a successful run does and does not prove
- Proves: Gemini answered, and the answer passed parsing and the existing Tech Stack output validation.
- Does not prove: recommendation quality. Feasibility and Scope are hand-written stand-in fixtures (to save quota), and their feature text is generic.
- Does not cover: the live Feasibility -> Scope -> Tech Stack chain, persistence, or the deferred quality rules.
- The script sets `LLM_MAX_RETRIES` for its own run only (default 0, option `--net-retries`), whatever `.env` says.
- If it times out, set `LLM_TIMEOUT_MS=180000`. If it reports `MAX_TOKENS`, keep the output; changing the limit in `aiService.js` needs approval.

### Test results for this checkpoint
- Uploaded 3.2 ZIP, `npm test` with no packages installed: 70 pass, 4 test files failed to load (`mongoose` not installed).
- With temporary stand-ins for `mongoose` and `dotenv/config`, kept outside the project and not in the ZIP:
  uploaded 3.2 = 172/172; this checkpoint = **180/180** (172 existing + 8 new). Real Mongoose, dotenv and MongoDB were not exercised.
- Not run: `npm run test:integration`, `check:ai`, any genuine provider call.

### Next
Run the steps above and report the result. Stage 3.3B (deferred validation rules) and 3.4 are **not started** and need approval.

---

# Earlier checkpoint: Stage 3.2 (REBUILT)

**Checkpoint:** Stage 3.2 (REBUILT) – prompt, scope gate, `run()` through the shared runner, `stackStatus`.
**Built from:** `pathpilot-m2-phase3-stage1.zip` (Stage 3.1). Phases 1 (Feasibility) and 2 (Scope) are untouched.
**Output archive:** `pathpilot-m2-phase3-stage2-rebuilt.zip` (the Stage 3.1 ZIP was not overwritten).

> **This is a rebuild, not a restore.** The original Stage 3.2 archive was lost, so this checkpoint was re-implemented from the
> Stage 3.1 handover plan, following `scopeAgent.js` as the pattern. It is compatible with the Stage 3.1 contract but is not
> byte-identical to the lost version. The earlier report mentioned 181 tests (140 + 41); this rebuild has 172 (140 + 32).
> The difference is in how the tests are split up, not a known missing feature, but nobody has compared the two line by line.

## What Stage 3.2 changed (exactly 3 code files + this note)

| File | Change |
| --- | --- |
| `server/prompts/techStack.js` | **Created.** `SYSTEM` prompt and `buildUser(input)`, built on `prompts/shared.js` (same shape as `prompts/scope.js`). |
| `server/agents/techStackAgent.js` | **Extended.** Added `buildPrompt`, `stackMode`, `gateOutput`, `run`, `STACK_STATUSES`; imports `prompts/techStack.js`, `runAgent`/`AgentInputError` from `services/agentRunner.js`, and `scopeMode`/`gateOutput` from `scopeAgent.js`. One additive line in `validate`: `stackStatus: 'recommended'`. Header comment updated. |
| `server/test/techStackAgent.test.js` | **Extended.** 27 → 59 tests (the old "no wiring" source check was replaced; see below). |
| `PHASE3-HANDOVER.md` | This file. |

Nothing else differs from the Stage 3.1 ZIP (verified with `diff -r`): `blueprintService.js`, models, orchestrator, `aiService.js`,
`agentRunner.js`, Feasibility/Scope agents and prompts, fixtures, and the whole `client/` folder are byte-identical.

### All Stage 3.1 exports are preserved
`KEY, NAME, LAYERS, SKILL_FITS, DIFFICULTIES, COMPATIBILITY_RATINGS, COMPATIBILITY_STATUSES, CONSIDERATION_AREAS, buildSkillInventory, planningConstraints, inputFromSnapshot, buildInput, checkInput, validate` — unchanged behaviour. `checkInput` still **requires a defined scope** (its Stage 3.1 tests are untouched and pass).
The only change to `validate` is the additive `stackStatus: 'recommended'` field, set by code; a model-supplied status is never read.

## How it works

`run(input, opts)` (same contract as `scopeAgent.run`) resolves with `{ agent, output, model, provider, attempts, invalidOutputs, gated }`.

| Scope result | What happens | LLM call |
| --- | --- | --- |
| `defined` | Prompt built, call goes through `agentRunner.runAgent` (schema validation + corrective retries with the errors sent back). Output has `stackStatus: "recommended"`. `gated:false`. | yes |
| `needs_clarification` | Code returns `stackStatus: "not_recommended"` with the scope's clarifying questions. `gated:true`, `attempts:0`, `model/provider:null`. | **no** |
| `not_defined` | Code returns `stackStatus: "not_recommended"` with the scope's `suggestedDirection` and `blockingConcerns`. `gated:true`. | **no** |
| anything else / invalid | `AgentInputError`. | no |

**`not_recommended` output shape** (mirrors Scope's gate): `stackStatus, aiGenerated:false, basedOn{feasibilityVerdict, feasibilityScore, scopeStatus, mvpFeatureCount:0}, explanation, clarifyingQuestions[], suggestedDirection, blockingConcerns[]`, and `summary, frontend, backend, database, aiMl, deployment, aiMlRelevance, compatibility, implementationConsiderations, skillSummary` all **`null`**.
**The Timeline agent must check `stackStatus` before reading any of those sections.**

### Forged / stale upstream data (checked in `run()` only, before any LLM call)
- A gated scope must be **exactly** what `scopeAgent.scopeMode` + `scopeAgent.gateOutput` produce for this feasibility result and team (key-order-insensitive comparison). Edited text, extra fields, a flipped status, or a gate result from a different verdict are rejected.
- A scope marked `defined` is rejected if the Scope agent could not have defined it (for example, the team's time budget is unknown).
- `skillInventory` and `planningConstraints` must be the code-computed blocks on the gated path too.
- Unknown `scopeStatus` values (`bogus`, `null`, a number) are input errors.

### Prompt
`SYSTEM` covers: role, how to use `defined_scope` and `feasibility_assessment`, skill rules (`team_has_skill` / `partial` / `skill_gap`, only declared skills, levels never stated by the model), time/learning guidance, AI/ML decided from actual scope features (not the title), quality rules, the full output schema, and consistency rules. Derived fields (`aiGenerated`, `basedOn`, `skillSummary`, `stackStatus`) are explicitly not requested. Student text is embedded through `dataBlock`, so it cannot close a data block.

## Decisions made (please review)
1. **Test changed on purpose:** the Stage 3.1 test "has no LLM, database or orchestration wiring" forbade `agentRunner` and `prompts/` imports. It is replaced by one that still forbids `aiService`, `mongoose`, `models/`, `blueprintService`, `orchestrator` and `fetch(`, and requires exactly the two new imports.
2. **`stackStatus` set inside `validate`** (like Scope's `scopeStatus`), so any caller of `validate` gets it.
3. **Gate wording** carries over Scope's questions/concerns instead of generating new ones, so no content is invented.
4. **`run()` uses an internal `checkRunInput`** (not exported) that wraps `checkInput` rather than editing it.

## Tests – what was actually run
- `cd server && npm test` → **172 pass, 0 fail** (140 existing + 32 net new). `node --test test/techStackAgent.test.js` → 59 pass.
- Every LLM call in the tests goes to the stand-in (`test/helpers/standInAi.js`). **No Gemini call was made and no API quota was used.** All new tests are labelled `[stand-in]`.
- The new tests were also checked by deliberately breaking the code in a throwaway copy (removing the forged-scope check, the gate short-circuit, `stackStatus`, and the stale-defined check): each break made tests fail.
- **Environment limitation:** the sandbox had no network, so `npm install` was impossible. To let model files load, a throwaway stub of `mongoose` was placed **outside** the project folder (it is not in the ZIP and nothing in the project was changed for it). No real Mongoose or MongoDB code ran. **Please run `cd server && npm install && npm test` locally and confirm 172 pass.**
- **Not run:** `npm run test:integration` (needs real MongoDB), `npm run check:ai`, `npm run scope:try`, `npm run blueprint:try`, any genuine-provider call.

## Remaining work (not started – awaiting your approval)
- **Stage 3.3 (3.3A tooling now built, see top; genuine run still pending):** verify Gemini locally, make one real Tech Stack call, check the real answer fits the output limits (`aiService.js` caps: Gemini 8192, Anthropic 3000 – untouched; the schema is large and the prompt embeds the full feasibility and scope results), and implement the deferred deterministic rules.
- **Stage 3.4:** persistence into `Blueprint.outputs.techStack` and a `blueprintService.js` step (the `techStack` slot and agent key already exist in the model).
- **Stage 3.5:** integration testing with real MongoDB, broader testing, packaging.
- Timeline agent and dashboard integration remain later work.

### Still prompt-only (not enforced in code yet – Stage 3.3)
Rejecting generic technology recommendations; checking learning hours against capacity; ensuring every MVP feature is covered; honouring `preferredTechnologies` (or explaining why not).

## Known untouched oddities
`README.md` is still the Milestone 1 text (it says `agents/`, `orchestrator/`, `services/` are empty placeholders). Not edited, per the change-control rules.

## Stage 3.5A.1 – Timeline-to-Task mapping (current checkpoint)

**Checkpoint:** `pathpilot-m2-phase3-stage5A1.zip`, built from `pathpilot-m2-phase3-stage4B.zip`.

### Implementation
- Added `server/services/taskMapper.js`, a pure function `mapTimelineToTasks(timeline, context)` that flattens the validated timeline's weekly tasks into objects matching the existing `Task` schema fields.
- The caller supplies persisted `studentId`, `projectId`, `blueprintId`, `blueprintVersion`, and `memberNames`. In production, `memberNames` should come from `buildTeam(student, project).names`; names are never inferred from AI output.
- The mapper checks required IDs, positive Blueprint version, task key uniqueness, assignee-name resolution, week consistency, title, estimated hours and dependency shape.
- `relatedFeatureIds` are deliberately not copied because the existing `Task` schema has no such field; feature references remain in `Blueprint.outputs.timeline`.
- No database writes, Mongoose model changes, orchestrator changes or frontend changes were made.

### Files changed
- Created `server/services/taskMapper.js`.
- Created `server/test/taskMapper.test.js`.
- Updated `PHASE3-HANDOVER.md`.

### Tests and environment
- The new mapper tests are pure Node.js tests and do not require Mongoose, MongoDB, Gemini or network access.
- Full project tests could not be run in this environment because this ZIP does not include `node_modules` and dependencies are not installed. Do not interpret the focused test result as a full-suite result.
- No genuine Gemini call or MongoDB integration test was performed.

### Next
Stage 3.5A.2 – map the four validated agent outputs into the existing Blueprint data structure. Await explicit approval before starting.

## Stage 3.5A.2 – Blueprint agent-output mapping (current checkpoint)

**Checkpoint:** `pathpilot-m2-phase3-stage5A2.zip`, built from `pathpilot-m2-phase3-stage5A1.zip`.

### Implementation
- Added `server/services/blueprintMapper.js`, a pure mapper from the four complete agent-run result envelopes to the existing `Blueprint.outputs` shape.
- Requires the expected agent key, a non-gated result, and an object output for each of `feasibility`, `scope`, `techStack`, and `timeline`.
- Applies pipeline eligibility checks: feasibility must be `feasible` or `feasible_with_changes`; scope must be `defined` with at least one MVP feature; Tech Stack must be `recommended`; Timeline must contain at least one week.
- Deep-clones each output so callers cannot mutate the source agent result through the mapped object.
- Returns only the four existing `Blueprint.outputs` keys. No Blueprint model, persistence, orchestrator, API or frontend changes were made.

### Files changed
- Created `server/services/blueprintMapper.js`.
- Created `server/test/blueprintMapper.test.js`.
- Updated `PHASE3-HANDOVER.md`.

### Testing
- Focused mapper tests and the Stage 3.5A.1 task-mapper tests were run separately; see checkpoint report for exact results.
- No Gemini call or MongoDB integration test was performed. This is pure mapping logic only.

### Next
Stage 3.5A.3 – Blueprint persistence. Await explicit approval before starting.

## Stage 3.5A.3 – Blueprint persistence helper (current checkpoint)

**Checkpoint:** `pathpilot-m2-phase3-stage5A3.zip`, built from `pathpilot-m2-phase3-stage5A2.zip`.

### Implementation
- Added `server/services/blueprintPersistence.js` with `persistBlueprintAgentResults(blueprint, agentResults)`.
- The helper validates all four agent result envelopes through the existing `blueprintMapper` before mutating the Blueprint document.
- It verifies that the Blueprint has all four expected step entries, then assigns the complete `outputs` object, marks all four steps completed, records attempts/invalid-output counts, clears prior safe error fields and marks the Blueprint `completed`.
- It calls `blueprint.save()` once so all four outputs and step-state changes are persisted together in one MongoDB document write. It does not create Tasks, create Blueprint records, invoke agents, add API routes, or change schemas.
- A failed `save()` is propagated to the caller. The database write is a single-document save; no multi-document transaction is required for this operation.

### Files changed
- Created `server/services/blueprintPersistence.js`.
- Created `server/test/blueprintPersistence.test.js`.
- Updated `PHASE3-HANDOVER.md`.

### Tests and verification
- Focused tests: `node --test test/blueprintPersistence.test.js test/blueprintMapper.test.js test/taskMapper.test.js` → **22 passed, 0 failed**.
- Full unit command `npm test` → **100 passed, 5 failed**. All five failures are test-file load failures caused by the `mongoose` package not being installed in this environment. The package is declared in `server/package.json`; dependencies were not installed here. No application assertion failure was reported among the 100 executed tests.
- The persistence tests use a small in-memory Blueprint-document stand-in. They verify the helper's mutation and single `save()` call, not a live MongoDB write.
- No genuine Gemini call, real Mongoose validation, or MongoDB integration test was performed.

### Limitations / next
- This helper persists results onto an already-created, hydrated Blueprint document. It does not create the Blueprint or fetch it by ownership; callers must supply the correct document.
- This stage does not connect the helper to the agent pipeline or `blueprintService.js` execution flow. That integration is a later approved chunk.
- Next recommended micro-stage: **Stage 3.5A.4 – Task database persistence**, after approval.

## Stage 3.5A.4 – Task database persistence helper (current checkpoint)

**Built from:** `pathpilot-m2-phase3-stage5A3.zip`. **Output:** `pathpilot-m2-phase3-stage5A4.zip`.

### Implementation
- Added `server/services/taskPersistence.js` with `persistBlueprintTasks({ TaskModel, tasks, blueprintId, session })`.
- The helper accepts Task-model-compatible objects (normally produced by `mapTimelineToTasks`) and verifies every task belongs to the target Blueprint, task keys are unique, and required inputs are present before writing.
- Existing rows with the same `(blueprintId, taskKey)` are treated as idempotent only when their persisted task data matches. Conflicting data is rejected rather than silently overwritten.
- When a caller supplies a Mongoose session, the helper attaches it to lookups and creates; the caller remains responsible for starting/committing/aborting the transaction.
- Without a session, the helper writes sequentially and, if a later write fails, deletes only rows created during that invocation. Previously existing matching rows are preserved. If cleanup also fails, an `AggregateError` reports both failures.
- The helper uses the existing Task model's unique `(blueprintId, taskKey)` index for race protection. It does not import or instantiate the model itself; the caller injects `TaskModel`.
- No Task/Blueprint schema, orchestrator, `blueprintService.js`, API, or frontend changes were made. This helper is not yet wired into the production Blueprint flow.

### Files changed
- Created `server/services/taskPersistence.js`.
- Created `server/test/taskPersistence.test.js`.
- Updated `PHASE3-HANDOVER.md`.

### Tests and verification
- Focused persistence/mapping tests: `node --test test/taskMapper.test.js test/taskPersistence.test.js test/blueprintMapper.test.js test/blueprintPersistence.test.js` → **30 passed, 0 failed**.
- Full unit command `npm test` → **108 passed, 5 failed**. All five failures are test-file load failures because `mongoose` is not installed in this environment. No assertion failures were reported among the 108 tests that ran.
- Task persistence tests use an in-memory TaskModel stand-in. They verify idempotency, conflict rejection, compensation cleanup, input validation and session forwarding; they do **not** prove a real MongoDB write or transaction.
- No real MongoDB integration, Gemini call, or end-to-end pipeline test was performed.

### Limitations / next
- The caller must provide a real Task model, mapped tasks and the correct Blueprint ID. The helper does not fetch or authorize the Blueprint.
- Transaction lifecycle and standalone-vs-replica-set capability detection remain the caller's responsibility. If a transaction is supplied, the caller must abort it on error.
- The standalone compensation path is best-effort if the database itself is unavailable during cleanup; cleanup failure is surfaced explicitly.
- Next recommended micro-stage: **Stage 3.5A.5 – persistence safety and validation tests / integration checks**, after approval.

## Stage 3.5A.5 – Task persistence safety and dependency validation (current checkpoint)

**Built from:** `pathpilot-m2-phase3-stage5A4.zip`. **Output:** `pathpilot-m2-phase3-stage5A5.zip`.

### Implementation
- Strengthened `server/services/taskPersistence.js` so the persistence boundary independently checks the existing Task schema's required fields and key limits before touching the database.
- Rejects empty batches, missing student/project/assignee identifiers, invalid Blueprint versions, overlong/blank titles, unsupported categories, invalid week/hour values, malformed dependency arrays and duplicate dependencies.
- Validates that every dependency points to another task in the same submitted Blueprint batch, and rejects self-dependencies and circular dependency chains before any database lookup or write.
- Retained the existing idempotent matching-row behavior, conflict rejection, optional session forwarding, and standalone compensating cleanup.
- Added tests for empty batches, missing dependencies, self-dependencies, cycles, schema-boundary values and combined write/cleanup failures.
- No schema, production pipeline, API, frontend or unrelated project files were changed.

### Files changed
- Modified `server/services/taskPersistence.js`.
- Modified `server/test/taskPersistence.test.js`.
- Updated `PHASE3-HANDOVER.md`.

### Tests and verification
- Focused tests: `node --test test/taskMapper.test.js test/taskPersistence.test.js test/blueprintMapper.test.js test/blueprintPersistence.test.js` → **35 passed, 0 failed**.
- Full `npm test` → **113 passed, 5 failed**. The five failures are test-file load failures because `mongoose` is not installed in this environment; the dependency is declared in `server/package.json`. The five affected test files cannot load their Mongoose models. No executed assertion failed.
- The persistence tests use an in-memory fake Task model. No real MongoDB, transaction, concurrency/race, Mongoose validation or end-to-end test was performed.

### Important behavior / limitation
- The persistence helper now requires a non-empty, self-contained task batch. A task dependency must refer to a task in that same batch. This matches the intended full Timeline-to-Task persistence operation; callers must not pass partial subsets.
- The optional MongoDB session lifecycle remains the caller's responsibility. Without a session, cleanup remains best-effort if the database also fails during cleanup.

### Next
Stage 3.5B should begin by reviewing the actual Blueprint orchestration/service boundary and designing a small, tested integration point that calls the existing agent runner, Blueprint persistence helper and Task mapper/persistence helper in the correct order. Do not expose new routes or change frontend behavior until the service integration is verified.

## Stage 3.5B.1 – Four-agent Blueprint pipeline service integration (current checkpoint)

**Built from:** `pathpilot-m2-phase3-stage5A5.zip`. **Output:** `pathpilot-m2-phase3-stage5B1.zip`.

### Implementation
- Added `server/services/blueprintPipeline.js` with `executeFourAgentBlueprint(...)`, a service-level integration point for the four existing validated agents.
- Runs Feasibility → Scope → Tech Stack → Timeline in dependency order, deriving each downstream input from the same stored `Blueprint.inputSnapshot` and the preceding validated output.
- Records per-step processing/completion/failure state and stores each validated output in its existing Blueprint output slot.
- Stops when an upstream agent returns a gated result; marks downstream steps `skipped` and the Blueprint `needs_input` rather than pretending the pipeline completed. Added `needs_input` to the Blueprint status enum.
- On successful four-agent execution, resolves task assignee names from real student/team records using `buildTeam`, maps the validated Timeline output to Task documents, persists Tasks, then persists the complete four-agent Blueprint output set.
- If final Blueprint persistence fails after new Tasks were created, attempts to remove only the newly created task keys. Persistence failures are recorded with safe user-facing error text; if cleanup also fails, both errors are retained in an `AggregateError` for diagnostics.
- Keeps the existing two-agent `runFeasibilityAndScope` path unchanged. This stage adds the service integration point but does not yet connect it to an HTTP route, controller, background job or frontend.

### Files changed
- Created `server/services/blueprintPipeline.js`.
- Created `server/test/blueprintPipeline.test.js`.
- Modified `server/models/Blueprint.js` to add the already-approved `needs_input` status.
- Updated `PHASE3-HANDOVER.md`.

### Testing and verification
- Focused command: `node --test test/blueprintPipeline.test.js test/taskMapper.test.js test/taskPersistence.test.js test/blueprintMapper.test.js test/blueprintPersistence.test.js` → **40 passed, 0 failed**.
- Full `npm test` → **118 passed, 5 failed**. The five failures are test-file load failures because Mongoose is not installed in this execution environment; the package is declared in `server/package.json`. No executed assertions failed.
- Pipeline tests use injected agent/model/persistence stand-ins. They verify agent order, downstream input flow, gated-stop behavior, safe failure state, ownership guard, task persistence invocation and cleanup after final Blueprint-save failure.
- No real Gemini call, live MongoDB write, Mongoose schema validation, transaction, API request or end-to-end browser test was performed.

### Limitations / next
- A caller must create and authorize the Blueprint, then call `executeFourAgentBlueprint` with the real Task model. The service itself does not create the Blueprint or expose an endpoint.
- The existing two-agent endpoint remains the active production path until a later stage deliberately wires the new service into a controller/route and adds API-level tests.
- Next recommended micro-stage: **Stage 3.5B.2 – Connect the four-agent pipeline to the authenticated Blueprint execution endpoint**, preserving project ownership and existing API behavior.

## Stage 3.5B.2 – Authenticated Blueprint execution endpoint (current checkpoint)

**Built from:** `pathpilot-m2-phase3-stage5B1.zip`. **Output:** `pathpilot-m2-phase3-stage5B2.zip`.

### Implementation
- Added `POST /api/projects/:id/blueprints/run` to the existing authenticated student project routes.
- Added `server/controllers/blueprintController.js` to connect the existing project/Blueprint creation service, four-agent `executeFourAgentBlueprint` pipeline, and real Mongoose `Task` model.
- Added a dependency-injected controller core (`blueprintControllerCore.js`) so request-boundary behavior can be tested without requiring a live database or AI provider.
- The controller validates the project ID, queries the project using both its ID and the authenticated student's ID, requires the project to be submitted, and refuses to start until required planning fields are complete.
- AI configuration is checked before creating a Blueprint. The existing per-student `aiRunLimiter` is applied after `requireAuth` on this route.
- On execution, the controller creates a versioned Blueprint from the student's own project and calls the four-agent pipeline with the actual Task model. The response includes Blueprint status, step states, validated outputs, generated tasks and the `needsInput` flag.
- The response deliberately excludes the private `inputSnapshot`. Student identity is taken only from the verified authentication middleware; request-body `studentId` is not accepted.
- The existing project CRUD routes and existing two-agent execution path are unchanged. No frontend changes were made.

### API usage
- Method: `POST`
- Path: `/api/projects/:projectId/blueprints/run`
- Authentication: existing student httpOnly session cookie.
- Request body: not required.
- Success response: HTTP 200 with `blueprint`, `tasks`, and `needsInput`.
- Expected rejections: 404 for invalid/not-owned projects; 409 for draft projects or missing planning details; 503 when AI configuration is unavailable. Agent/pipeline failures are represented by the persisted Blueprint status and safe error fields in the response.

### Files changed
- Created `server/controllers/blueprintController.js`.
- Created `server/controllers/blueprintControllerCore.js`.
- Created `server/test/blueprintController.test.js`.
- Modified `server/routes/projectRoutes.js`.
- Updated `PHASE3-HANDOVER.md`.

### Tests and verification
- Focused command: `node --test test/blueprintController.test.js test/blueprintPipeline.test.js test/taskMapper.test.js test/taskPersistence.test.js test/blueprintMapper.test.js test/blueprintPersistence.test.js` → **46 passed, 0 failed**.
- Full `npm test` → **124 passed, 5 failed**. All five failures are test-file load failures caused by Mongoose not being installed in this execution environment. Mongoose remains declared in `server/package.json`; the five affected test files cannot import their model dependencies. No executed assertions failed.
- Controller-core tests verify authenticated ownership query construction, invalid ID handling, submitted-project requirement, planning completeness, AI configuration guard, pipeline invocation and response privacy.
- JavaScript syntax checks passed for all changed JavaScript files.
- No live MongoDB request, real Gemini/API request, or browser/frontend integration test was performed.

### Limitations / next
- The endpoint currently runs the four agents during the HTTP request and returns after the pipeline finishes. It is not yet a background job; a long provider response/retry sequence may keep the request open. A later stage should consider durable background execution/status polling before frontend rollout.
- The endpoint is wired in the backend but no client button or results view has been added.
- Because Mongoose is unavailable in this execution environment, the actual Express route, Mongoose model operations, and live database writes could not be exercised here. Install the declared dependencies and run the MongoDB integration suite before deployment.
- Next recommended micro-stage: **Stage 3.5B.3 – Blueprint read/status API and integration tests**, including safe retrieval of the latest Blueprint and its Tasks by authenticated project owner.

## Stage 3.5B.3 – Authenticated Blueprint read/status API (current checkpoint)

**Built from:** `pathpilot-m2-phase3-stage5B2.zip`. **Output:** `pathpilot-m2-phase3-stage5B3.zip`.

### Implementation
- Added `server/controllers/blueprintReadController.js` and injectable `blueprintReadControllerCore.js` to retrieve a student's saved Blueprint and its Tasks without invoking agents or modifying stored data.
- Added `GET /api/projects/:id/blueprints/latest` to retrieve the latest Blueprint for the authenticated student and project, ordered by version then creation time descending.
- Added `GET /api/projects/:id/blueprints/:blueprintId` to retrieve one specific Blueprint, scoped to the authenticated student and project.
- Both endpoints use the existing `requireAuth` middleware inherited from the project router. Project ID and optional Blueprint ID are validated before database access.
- Blueprint lookup is constrained by `projectId` and `req.student._id`; Task lookup is independently constrained by `blueprintId`, `projectId`, and `req.student._id`. A missing or non-owned Blueprint returns the same 404 response.
- Tasks are returned in week/task-key order. The response uses explicit field allowlists for both Blueprint and Task data. It does not expose the Blueprint `inputSnapshot`, provider/model diagnostics, or unrecognized internal Task fields.
- The endpoint returns current Blueprint status/step/output state, so clients can refresh while a synchronous generation request is running or after it has finished. No polling UI or frontend changes were made.
- The existing generation endpoint and project CRUD behavior are unchanged.

### API usage
- Latest Blueprint: `GET /api/projects/:projectId/blueprints/latest`
- Specific Blueprint: `GET /api/projects/:projectId/blueprints/:blueprintId`
- Authentication: existing student httpOnly session cookie.
- Success response: HTTP 200 with `{ blueprint, tasks }`.
- Invalid IDs, missing Blueprint, or Blueprint outside the authenticated student's project scope return HTTP 404.

### Files changed
- Created `server/controllers/blueprintReadController.js`.
- Created `server/controllers/blueprintReadControllerCore.js`.
- Created `server/test/blueprintReadController.test.js`.
- Modified `server/routes/projectRoutes.js`.
- Updated `PHASE3-HANDOVER.md`.

### Tests and verification
- Focused command: `node --test test/blueprintReadController.test.js test/blueprintController.test.js test/blueprintPipeline.test.js test/taskMapper.test.js test/taskPersistence.test.js test/blueprintMapper.test.js test/blueprintPersistence.test.js` → **52 passed, 0 failed**.
- Full `npm test` → **130 passed, 5 failed**. The five failures are test-file load failures because Mongoose is not installed in this execution environment; Mongoose remains declared in `server/package.json`. No executed test assertion failed.
- Read-controller tests verify latest and specific retrieval, ownership scoping, invalid ID rejection, task ordering, empty task results, and response field allowlisting.
- No real MongoDB query, authenticated HTTP request, or frontend/browser integration test was performed.

### Limitations / next
- The new API is backend-only; the frontend does not yet display Blueprint status, outputs or Tasks.
- The generation endpoint still runs all agents in the HTTP request. The read endpoint can return the current persisted status, but this stage does not introduce a durable background queue or automatic polling.
- Install the declared server dependencies and run the full test/integration suite against a test MongoDB before deployment.
- Next recommended micro-stage: **Stage 3.5B.4 – Frontend Blueprint status and results integration**, beginning with inspection of the current project detail/dashboard client flow and adding a safe loading/error/status/results view without changing existing project submission behavior.

## Stage 3.5B.4 – Student frontend Blueprint integration (current checkpoint)

**Built from:** `pathpilot-m2-phase3-stage5B3.zip`. **Output:** `pathpilot-m2-phase3-stage5B4.zip`.

### Implementation
- Added `client/src/components/BlueprintPanel.jsx` and mounted it on the existing submitted-project detail page. Draft projects retain their existing edit/delete behavior and do not show the Blueprint generation panel.
- Added client API methods for the existing authenticated endpoints: `POST /api/projects/:id/blueprints/run`, `GET /api/projects/:id/blueprints/latest`, and `GET /api/projects/:id/blueprints/:blueprintId`.
- The panel loads the latest Blueprint on page entry, handles the expected 404 as “no Blueprint yet”, and exposes a manual status refresh action.
- Added a Generate Blueprint action. It is disabled for draft projects, incomplete planning details, while loading, and while a generation request is active. The request uses the existing cookie-authenticated fetch wrapper; no student ID or auth token is added by the client.
- Displays Blueprint version/status, per-agent progress and safe step errors, expandable output sections for each available agent, and a week-ordered task table from the read API.
- On generation errors, the panel attempts a latest-Blueprint refresh because the server may already have persisted a failed or gated run before returning an error.
- Added responsive styling and accessible status/error announcements. Existing project submission, planning save, and legacy AI analysis controls were not replaced.
- Added a small Node test suite for the client API wrappers.

### Files changed
- Created `client/src/components/BlueprintPanel.jsx`.
- Created `client/test/blueprintApi.test.js`.
- Modified `client/src/services/api.js`.
- Modified `client/src/pages/ProjectDetail.jsx`.
- Modified `client/src/styles/theme.css`.
- Modified `client/package.json` to add `npm test`.
- Updated `PHASE3-HANDOVER.md`.

### Tests and verification
- Client tests: `cd client && npm test` → **3 passed, 0 failed**.
- JSX/JavaScript syntax transpilation checks passed for `BlueprintPanel.jsx`, `ProjectDetail.jsx`, and `services/api.js` using the installed TypeScript compiler's transpile parser.
- Server full suite: `cd server && npm test` → **130 passed, 5 failed**. The five failures are test-file load failures because Mongoose is not installed in this execution environment; no executed assertions failed. Mongoose remains declared in `server/package.json`.
- Client production build was **not run**: client dependencies are not installed, and an offline `npm ci` attempt could not complete because the npm cache lacks a required package. No network/package installation was performed.
- No live browser session, real MongoDB request, or real Gemini call was performed. The three client tests verify request URLs, methods, cookie credentials and response pass-through; they do not replace browser end-to-end testing.

### Limitations / next
- Blueprint generation still runs synchronously inside the HTTP request. The UI indicates that the user should keep the page open and provides manual refresh, but this stage does not implement background jobs or automatic polling.
- The agent output sections currently show the validated structured JSON so that no output fields are silently omitted. A later UI refinement can render agent-specific presentation cards after the final schemas are stabilized.
- Install client and server dependencies, run the production build, and test the full flow in a browser against a test MongoDB and configured AI provider before deployment.
- Next recommended micro-stage: **Stage 3.5B.5 – Blueprint frontend resilience and lifecycle polish**, including handling slow/abandoned generation requests, safe retry UX, and UI tests for status/error/empty states.

---

# Stage 3.5B.5 – Frontend Blueprint resilience and lifecycle improvements

**Built from:** `pathpilot-m2-phase3-stage5B4.zip`. **Output:** `pathpilot-m2-phase3-stage5B5.zip`.

## What changed

| File | Change |
| --- | --- |
| `client/src/services/blueprintLifecycle.js` | **Created.** Pure lifecycle helpers for active statuses, bounded polling backoff, retry eligibility, and safe generation eligibility. |
| `client/test/blueprintLifecycle.test.js` | **Created.** Four focused tests for lifecycle decisions and retry behavior. |
| `client/src/components/BlueprintPanel.jsx` | **Updated.** Adds bounded automatic status polling, capped backoff, transient read retries, duplicate-run prevention while a Blueprint is pending/processing, manual refresh recovery, and protection against stale responses after project changes/unmount. |
| `client/src/services/api.js` | **Updated.** Allows request signals to be passed through the shared request wrapper and Blueprint latest-read method; existing callers remain compatible. |
| `PHASE3-HANDOVER.md` | This section. |

## Runtime behavior

- The panel automatically checks status while the latest Blueprint is `pending` or `processing`.
- Poll intervals back off from 2 seconds to a 10-second cap, and automatic polling pauses after 12 checks. The student can resume checks using **Refresh status**.
- Latest-Blueprint reads retry at most twice after network errors, HTTP 429, or server-side 5xx errors. Authorization and other client errors are not retried.
- Generation is blocked while a Blueprint is already pending/processing, preventing an accidental duplicate run from the panel.
- A request-version guard prevents older project/read responses from overwriting the current panel after navigation or a newer refresh.
- Existing authenticated cookie behavior and server API routes are unchanged.

## Tests actually run

- `cd client && npm test` → **7 passed, 0 failed** (3 existing API tests + 4 new lifecycle tests).
- `cd server && npm test` → **130 passed, 5 failed to load**. All five load failures are due to missing `mongoose` in this offline environment (`scopeAgent`, `techStackAgent`, `timelineAgent`, and model-dependent test files). No executed server assertions failed.
- Client production build was **not run** because the client dependencies (including Vite/React) are not installed in this environment. No network package installation was attempted.
- No live browser, MongoDB, or Gemini end-to-end test was performed.

## Scope and limitations

- This stage improves the frontend lifecycle only. It does not turn the synchronous Blueprint generation endpoint into a background job; polling is defensive support for pending/processing responses and future asynchronous execution.
- Browser navigation does not cancel an already-running server-side generation request. The stale-response guard only prevents old responses from updating the newly displayed panel.
- Automatic polling is bounded to avoid indefinite background requests; users can manually refresh after it pauses.
- Real API and database behavior still requires local dependency installation and an authenticated end-to-end run.

---

# Stage 3.5B.6 – Blueprint end-to-end flow contract verification

**Built from:** `pathpilot-m2-phase3-stage5B5.zip`. **Output:** `pathpilot-m2-phase3-stage5B6.zip`.

## Implementation

- Added `server/test/blueprintFlow.integration.test.js` to exercise the generation controller, the real four-agent pipeline coordinator, and the Blueprint read controller together through injected in-memory model/service dependencies.
- Added a successful-flow scenario: authenticated project ownership check → all four agents in dependency order → task persistence boundary → completed Blueprint response → subsequent read response containing all four outputs and the generated Task.
- Added a gated-flow scenario: the pipeline stops after the gated agent, returns `needs_input`, and does not persist Timeline Tasks.
- Added an agent-failure scenario: downstream agents and task persistence do not run, and private provider/internal error text is not returned to the client.
- Added a read-ownership scenario confirming another student's Blueprint is hidden with 404 and Tasks are not queried.
- Tests use injected in-memory stand-ins. They do not require Mongoose, MongoDB, Gemini credentials, or a running Express server.

## Files changed

- Created `server/test/blueprintFlow.integration.test.js`.
- Updated `PHASE3-HANDOVER.md`.

No production runtime code, schemas, routes, or frontend files were changed in this verification stage. No files were deleted.

## Tests actually run

- Focused server Blueprint/persistence suite: **39 passed, 0 failed**.
- Full server suite (`npm test`): **134 passed, 5 failed to load**. All five load failures are due to the `mongoose` package not being installed in this offline execution environment. Mongoose remains declared in `server/package.json`; no executed assertion failed.
- Client suite (`npm test`): **7 passed, 0 failed**.
- No real MongoDB, real authenticated HTTP/browser session, or live Gemini call was performed. The new flow tests verify the controller/service contract with injected fakes and must not be represented as production database end-to-end verification.

## Remaining verification before deployment

1. Install server and client dependencies from their lockfiles in the project environment.
2. Run the full server and client test suites.
3. Run integration tests against a disposable test MongoDB, including unique indexes, Mongoose validation, task cleanup, and ownership filters.
4. Configure a test AI provider and run one authenticated browser flow from Generate Blueprint through read-back of outputs and Tasks.
5. Verify long-running generation behavior and HTTP timeout handling; the current endpoint still executes synchronously in the request.

## Next recommended stage

**Stage 3.5B.7 – MongoDB-backed integration test harness**, beginning with a safe isolated test database setup and tests for Blueprint/Task model persistence, indexes, ownership queries, and failure cleanup. Do not call that stage complete until it has actually run against MongoDB.


# Stage 3.5B.7 – MongoDB-backed Blueprint and Task integration test coverage

**Built from:** `pathpilot-m2-phase3-stage5B6.zip`. **Output:** `pathpilot-m2-phase3-stage5B7.zip`.

## Implementation

- Added `server/test/integration/blueprintMongoPersistence.test.js`, an opt-in integration suite using the existing `MONGODB_TEST_URI` harness and a uniquely named disposable database per test file.
- The suite creates real Student and Project records through the authenticated HTTP API, then writes Blueprint and Task documents through the actual Mongoose models and `persistBlueprintTasks` service.
- Verifies persisted Blueprint outputs and Task rows can be read back through the authenticated Blueprint read endpoint.
- Verifies another student cannot read the Blueprint or its Tasks.
- Verifies the actual unique indexes reject duplicate Blueprint versions and duplicate Task keys within one Blueprint.
- Verifies an idempotent retry preserves student task progress (`in_progress`) rather than overwriting it.
- Simulates a failure on the second insert while the first insert is a real MongoDB write, then verifies compensating cleanup removes only the rows created by that attempt.
- Verifies Mongoose rejects invalid Blueprint status, Task category, and Task hour values.

## How to run against MongoDB

Use a dedicated local/test MongoDB server and run from `server/`:

```bash
MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
```

The harness chooses a unique database name for the suite and drops that database during teardown. Do not point `MONGODB_TEST_URI` at a production database.

## Files changed

- Created `server/test/integration/blueprintMongoPersistence.test.js`.
- Updated `PHASE3-HANDOVER.md`.
- Updated `README.md` with the integration-test command and environment requirement.

No production application code, models, routes, or frontend files were changed. No files were deleted.

## Verification and limitations

- `node --check server/test/integration/blueprintMongoPersistence.test.js` → passed (syntax check).
- The MongoDB integration suite was **not executed against a database** in this environment: `server/node_modules` is absent, Mongoose is not installed here, and no `MONGODB_TEST_URI`/MongoDB service is available. These are authored integration tests, not a claim of a successful live database run.
- The existing in-memory Blueprint flow and persistence tests remain separate and do not substitute for the MongoDB suite.
- No genuine Gemini/provider call was performed.

## Next recommended stage

**Stage 3.5B.8 – Live Environment Verification and Operational Readiness**, starting by installing the lockfile dependencies in the user's development environment, running this integration suite against a dedicated test MongoDB, then performing one authenticated browser run with a configured test AI provider. Record actual outputs and fix any failures before treating the Blueprint feature as deployment-ready.

# Stage 3.5B.8 – Live verification preflight and integration safety gate

**Built from:** `pathpilot-m2-phase3-stage5B7.zip`. **Output:** `pathpilot-m2-phase3-stage5B8.zip`.

## Implementation

- Added `server/scripts/blueprintEnvironment.js` with pure configuration inspection and MongoDB test-target safety validation.
- Added `server/scripts/verifyBlueprintEnvironment.js` and `npm run verify:blueprint-env`. The command checks the application MongoDB URI, a separate test MongoDB URI, JWT secret, AI provider selection/key, and refuses production mode. It reports configuration status without printing credentials.
- Added a fail-closed MongoDB test-target policy: local MongoDB is allowed by default; remote test clusters require explicit `MONGODB_TEST_ALLOW_REMOTE=1` and a database name containing `test`, `testing`, `ci`, or `integration`; the test target cannot equal the configured application database.
- Applied the same target-safety check in the MongoDB integration harness before connecting or dropping its uniquely named test database.
- Added `npm run test:blueprint-env` and six dependency-free tests for valid configuration, missing settings, same-target rejection, remote-target blocking, remote database naming, and production-mode refusal.
- Documented the preflight and run order in this handover and README.

## Files changed

Created:
- `server/scripts/blueprintEnvironment.js`
- `server/scripts/verifyBlueprintEnvironment.js`
- `server/test/blueprintEnvironment.test.js`

Modified:
- `server/package.json`
- `server/test/integration/helpers.js`
- `PHASE3-HANDOVER.md`
- `README.md`

No files were deleted. No application runtime routes, controllers, models, or frontend behavior were changed.

## Tests actually run

- `cd server && npm run test:blueprint-env` → **6 passed, 0 failed**.
- `node --check` on both new scripts, the new test, the integration helper, and the existing MongoDB integration test → **all syntax checks passed**.
- `cd server && npm test` → **140 passed, 5 failed to load**. All five failures are the existing Mongoose-dependent test files failing to import because `mongoose` is not installed in this execution environment. No executed assertions failed.
- `npm run verify:blueprint-env` → **correctly blocked**: this environment has no `MONGODB_URI`, `MONGODB_TEST_URI`, `JWT_SECRET`, or real `GEMINI_API_KEY`. It made no database connection or AI request.
- `server/node_modules` is absent, no MongoDB service/test URI is configured, and no provider key is available here. The live MongoDB integration suite and real Gemini/browser flow therefore remain **not run**.

## Run sequence in a configured development environment

1. Install dependencies from the committed lockfiles: `cd server && npm ci`; separately run `cd client && npm ci`.
2. Configure a dedicated test `.env` with separate `MONGODB_URI` and `MONGODB_TEST_URI`, a test-only `JWT_SECRET`, and a test AI provider key. Never use production credentials or databases for integration tests.
3. Run `npm run verify:blueprint-env` from `server/`.
4. Run `npm run test:integration` from `server/` against the dedicated disposable MongoDB test target.
5. Run `npm test` in both server and client, then perform one authenticated browser test from Blueprint generation through persisted read-back.

The preflight validates configuration only; it does not claim the database is reachable or the AI key is accepted. The integration harness uses a uniquely named database and drops only that generated database during teardown. Keep `MONGODB_TEST_ALLOW_REMOTE` unset unless a remote disposable test cluster is intentionally being used.

## Verification status and next work

Stage 3.5B.8 delivers a safe, executable readiness gate, **not live-environment sign-off**. Live MongoDB and AI verification are blocked until dependencies, a dedicated MongoDB test service, and a test provider key are supplied in the user's development environment.

Next: run the documented verification sequence in that environment, fix any genuine integration failures, and only then mark the Blueprint workflow operationally verified.

# Stage 3.5B.9 – Dependency installation attempt and live-verification blocker record

**Built from:** `pathpilot-m2-phase3-stage5B8.zip`. **Output:** `pathpilot-m2-phase3-stage5B9.zip`.

## Work performed

- Inspected the exact Stage 3.5B.8 archive and confirmed both server and client lockfiles are included.
- Attempted a clean server dependency install with `npm ci --ignore-scripts --no-audit --no-fund`; it timed out while reaching the npm registry.
- Retried in offline mode; npm reported `ENOTCACHED` for the lockfile tarball `whatwg-url@14.2.0`. This confirms the local npm cache is insufficient to complete installation.
- Checked for local MongoDB executables and runtime configuration. No `mongod`/`mongosh`, MongoDB URI, JWT test secret, or Gemini key is available in this environment.
- Ran the Blueprint environment tests and client tests that do not require the unavailable server dependencies.
- Ran the Blueprint environment preflight; it correctly failed closed and made no database or AI requests.
- Added `server/BLUEPRINT-LIVE-VERIFICATION.md` with exact observed blockers and reproducible commands for the developer's configured environment.

## Results actually observed

- Server environment tests: **6 passed, 0 failed** (`node --test test/blueprintEnvironment.test.js`).
- Client tests: **7 passed, 0 failed** (`node --test test/*.test.js`).
- Preflight: **blocked as expected** for missing `MONGODB_URI`, `MONGODB_TEST_URI`, `JWT_SECRET`, and `GEMINI_API_KEY`.
- Dependency installation: **not completed**; online attempt timed out and offline attempt failed with `ENOTCACHED`.
- MongoDB integration suite: **not run**.
- Full server suite: **not run in this stage** because Mongoose could not be installed.
- Client production build: **not run** because client dependencies are not installed.
- Real Gemini call and authenticated end-to-end browser test: **not run**.

## Files changed

Created:
- `server/BLUEPRINT-LIVE-VERIFICATION.md` — records observed environment limits and the exact local verification sequence.

Modified:
- `PHASE3-HANDOVER.md` — records Stage 3.5B.9, results, and limitations.
- `README.md` — adds a pointer to the live-verification runbook.

No production code, models, routes, or frontend source files were changed. No files were deleted. The prior Stage 3.5B.8 checkpoint is unchanged.

## Next required action

Run the documented sequence in `server/BLUEPRINT-LIVE-VERIFICATION.md` from a developer environment with npm registry access (or a populated npm cache), a separate disposable MongoDB test database, and locally configured test secrets/provider credentials. Do not mark Blueprint live verification complete until the real integration suite and authenticated browser flow have actually succeeded.

# Stage 3.5B.11 – Focused MongoDB Blueprint integration runner

**Built from:** `pathpilot-m2-phase3-stage5B10.zip`. **Output:** `pathpilot-m2-phase3-stage5B11.zip`.

## Implementation

- Added `server/scripts/blueprintIntegrationRunner.js`, a dependency-light planner that validates the integration test target before any database connection is attempted.
- Added `server/scripts/runBlueprintIntegration.js` and `npm run test:blueprint-integration` to run only the two MongoDB-backed Blueprint suites: `blueprintMongoPersistence.test.js` and `blueprintPipeline.test.js`.
- The runner refuses production mode, missing `MONGODB_TEST_URI`, missing Mongoose, an application/test database collision, remote test targets unless explicitly allowed by the existing safety policy, and URIs without an explicit disposable database name.
- The focused pipeline suite uses a local stand-in LLM provider, so it does not need a real Gemini/OpenAI key or spend provider quota.
- Added seven dependency-free unit tests for the runner's safety and execution-plan decisions.
- Documented the focused command in README.

## Files changed

Created:
- `server/scripts/blueprintIntegrationRunner.js`
- `server/scripts/runBlueprintIntegration.js`
- `server/test/blueprintIntegrationRunner.test.js`

Modified:
- `server/package.json` – added `test:blueprint-integration`.
- `README.md` – documented the focused runner.
- `PHASE3-HANDOVER.md` – this stage record.

No production application runtime code, models, routes, or frontend source files were changed. No files were deleted. Existing lockfiles were not changed because no dependency was added.

## Tests actually run

- `node --test test/blueprintIntegrationRunner.test.js test/blueprintEnvironment.test.js` → **13 passed, 0 failed**.
- `node --check` on the two new scripts, runner module, and test file → **all passed**.
- `npm run test:blueprint-integration` → **blocked as expected before any database connection**: this environment has no `MONGODB_TEST_URI` and Mongoose is not installed. No database operation was attempted.
- Real MongoDB integration tests and the authenticated four-agent HTTP/database flow therefore remain **not run**.

## Next required action

In the configured development environment, install server dependencies (`npm ci`), set `MONGODB_TEST_URI` to a dedicated disposable database distinct from `MONGODB_URI`, then run `npm run test:blueprint-integration`. Review actual failures and fix production integration code only when the real test output demonstrates a defect. The command uses a local fake provider for the four-agent orchestration test and does not require a live AI-provider key.

# Stage 3.5B.12 – MongoDB reachability probe before integration execution

**Built from:** `pathpilot-m2-phase3-stage5B11.zip`. **Output:** `pathpilot-m2-phase3-stage5B12.zip`.

## Implementation

- Added `probeBlueprintMongoConnection()` to the focused integration runner. It opens an isolated Mongoose connection to the explicitly configured `MONGODB_TEST_URI`, waits for server selection, and closes that connection in a `finally` block.
- The probe performs no inserts, updates, index creation, database drops, or other writes. It is a connectivity check only.
- Updated `runBlueprintIntegration.js` to run the connection probe after static safety checks and before spawning either MongoDB integration suite.
- Connection failures now stop the runner before the suites start and report a concise error category without printing the URI or credentials.
- Added tests for successful connect/close, failed server selection with guaranteed close, and missing URI rejection before connection creation.

## Files changed

Created: none.

Modified:
- `server/scripts/blueprintIntegrationRunner.js`
- `server/scripts/runBlueprintIntegration.js`
- `server/test/blueprintIntegrationRunner.test.js`
- `PHASE3-HANDOVER.md`
- `README.md`

No production routes, controllers, models, frontend code, dependencies, or lockfiles were changed. No files were deleted.

## Tests actually run

- `node --test test/blueprintIntegrationRunner.test.js test/blueprintEnvironment.test.js` → **16 passed, 0 failed**.
- `node --check` on both runner scripts → **passed**.
- `npm run test:blueprint-integration` → **blocked before connection** because `MONGODB_TEST_URI` is not configured and Mongoose is not installed. The runner made no database connection or destructive operation.
- `npm test` → **150 passed, 5 failed to load**. All five failures are Mongoose import failures because `server/node_modules` is absent. No executed assertions failed.
- Client tests (`node --test test/*.test.js`) → **7 passed, 0 failed**.
- Real MongoDB-backed suites remain **not run**. No Gemini request or browser end-to-end run was performed.

## Next required action

In the configured development environment, install dependencies from `server/package-lock.json`, configure a separate disposable `MONGODB_TEST_URI`, then run `npm run test:blueprint-integration`. The runner now verifies that MongoDB is reachable before executing the two suites. Do not interpret a successful connectivity probe as proof that persistence tests passed; both integration suites must complete successfully for that sign-off.

# Stage 3.5B.14 – MongoDB probe cleanup error visibility

**Built from:** `pathpilot-m2-phase3-stage5B13.zip`. **Output:** `pathpilot-m2-phase3-stage5B14.zip`.

## Implementation

- Hardened `probeBlueprintMongoConnection()` so it no longer suppresses errors from closing its temporary Mongoose connection.
- A successful connection followed by a close failure now fails the preflight with a clear cleanup error.
- If both server selection and connection close fail, the function preserves both original errors in an `AggregateError` rather than hiding the cleanup failure behind the initial connection error.
- The probe still performs no database writes or destructive operations.
- Added regression tests for close failure after a successful connection and for simultaneous connection/close failures.

## Files changed

Modified:
- `server/scripts/blueprintIntegrationRunner.js`
- `server/test/blueprintIntegrationRunner.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No production routes, controllers, models, frontend code, dependencies, or lockfiles were changed. No files were deleted.

## Tests actually run

- `node --test test/blueprintIntegrationRunner.test.js test/blueprintEnvironment.test.js test/harnessLifecycle.test.js` → **24 passed, 0 failed**.
- `node --check scripts/blueprintIntegrationRunner.js` and `node --check test/blueprintIntegrationRunner.test.js` → **passed**.
- Client tests (`node --test test/*.test.js`) → **7 passed, 0 failed**.
- Full server suite (`node --test test/*.test.js`) → **158 passed, 5 failed to load**. The five test files fail at module loading because `mongoose` is not installed (`ERR_MODULE_NOT_FOUND`); no executed assertions failed.
- `npm run test:blueprint-integration` → **blocked before connecting** because `MONGODB_TEST_URI` is unset and Mongoose is absent. The runner explicitly reported that no database connection or destructive operation was attempted.
- Real MongoDB persistence tests, live provider calls, and browser end-to-end verification remain **not run**.

## Next required action

Use an environment with npm registry access or a populated npm cache to run `npm ci` from `server/`, configure a dedicated disposable `MONGODB_TEST_URI` distinct from `MONGODB_URI`, and run `npm run test:blueprint-integration`. Do not treat passing preflight unit tests or the connectivity probe as proof of database persistence; the actual MongoDB-backed suites must pass.

# Stage 3.5B.15 – Dependency installation diagnostics

**Built from:** `pathpilot-m2-phase3-stage5B14.zip`. **Output:** `pathpilot-m2-phase3-stage5B15.zip`.

## Implementation

- Added `server/scripts/dependencyReadiness.js` to compare direct dependency declarations in `package.json` and the root package entry in `package-lock.json`, then dynamically import every direct dependency.
- Added `server/scripts/verifyDependencies.js` and `npm run verify:deps` to produce a clear report of dependencies that are missing or present only as incomplete/unloadable package directories.
- Added dependency-free unit tests for matching/mismatching lockfiles, successful imports, failed imports, and combined readiness decisions.
- The check does not install packages, access the network, read `.env` values, or connect to MongoDB.

## Files changed

Created:
- `server/scripts/dependencyReadiness.js`
- `server/scripts/verifyDependencies.js`
- `server/test/dependencyReadiness.test.js`

Modified:
- `server/package.json` – added `verify:deps`.
- `README.md` – documented the dependency diagnostic.
- `PHASE3-HANDOVER.md` – this stage record.

No production routes, controllers, models, frontend code, or dependency versions were changed. No files were deleted. `package-lock.json` remains unchanged because no dependency was added or upgraded.

## Tests actually run

- `node --test test/dependencyReadiness.test.js test/blueprintIntegrationRunner.test.js test/blueprintEnvironment.test.js test/harnessLifecycle.test.js` → **29 passed, 0 failed**.
- `node --check scripts/dependencyReadiness.js`, `node --check scripts/verifyDependencies.js`, and `node --check test/dependencyReadiness.test.js` → **passed**.
- Manifest/lockfile direct dependency comparison → **matched**.
- `npm ci --no-audit --no-fund` → **timed out** in this environment. The interrupted installation left an incomplete `node_modules` tree; for example, a `mongoose` directory exists but its package entry point cannot be imported. No successful installation is claimed.
- `npm run verify:deps` → expected failure, identifying packages that cannot be imported from the incomplete installation.
- `npm run test:blueprint-integration` → blocked because `MONGODB_TEST_URI` is not configured and Mongoose cannot be loaded. No database connection or destructive operation was attempted.
- Real MongoDB persistence tests, live provider calls, and browser end-to-end verification remain **not run**.

## Next required action

In a developer environment with npm registry access or a complete npm cache, run `cd server && npm ci && npm run verify:deps`. Only after that command passes, configure a dedicated disposable `MONGODB_TEST_URI` and run `npm run test:blueprint-integration`. Do not use production database credentials or data for this test.

# Stage 3.5B.16 – Concurrent Blueprint generation protection

**Built from:** `pathpilot-m2-phase3-stage5B15.zip`. **Output:** `pathpilot-m2-phase3-stage5B16.zip`.

## Implementation

- Added a partial unique MongoDB index on `Blueprint.projectId` for only `pending` and `processing` records. This makes MongoDB the cross-process authority that prevents two active generations for the same project, including simultaneous requests from separate server instances.
- Kept the existing unique `(projectId, version)` index and gave it an explicit stable name.
- Updated Blueprint creation to distinguish an active-run duplicate from a version-number collision. An active run now returns HTTP 409 `BLUEPRINT_ALREADY_RUNNING` rather than incorrectly incrementing the version and attempting another active run.
- Added a small duplicate-key classifier that supports MongoDB `keyPattern` metadata and named-index messages.
- Terminal statuses (`completed`, `failed`, `needs_input`) are outside the partial index, so a later generation can be started after the prior run has ended.
- The existing integration harness calls `model.init()` for the Blueprint model, which builds/validates indexes before its integration requests run.

## Deployment note / existing-data check

The new unique partial index cannot be built if the database already contains more than one `pending`/`processing` Blueprint for the same project. Before deploying the index to a database with existing records, inspect active duplicates and resolve them deliberately; this change does not delete or rewrite existing records. The integration test harness creates a fresh disposable database and initializes model indexes as part of setup.

## Files changed

Created:
- `server/utils/blueprintDuplicateError.js`
- `server/test/blueprintDuplicateError.test.js`

Modified:
- `server/models/Blueprint.js` – active-run partial unique index and named version index.
- `server/services/blueprintService.js` – explicit active-run conflict handling.
- `PHASE3-HANDOVER.md` – this stage record.
- `server/BLUEPRINT-LIVE-VERIFICATION.md` – index rollout and duplicate audit instructions.

No files were deleted. No dependencies or lockfiles changed.

## Tests actually run

- Focused dependency-free server tests (`blueprintDuplicateError`, dependency readiness, Blueprint environment, integration runner, harness lifecycle) → **35 passed, 0 failed**.
- Full server suite → **168 passed, 5 failed to load**. The five files fail at module loading because the incomplete `node_modules` tree does not contain a loadable Mongoose package (`ERR_MODULE_NOT_FOUND`); no executed assertions failed.
- Client tests → **7 passed, 0 failed**.
- `node --check` for modified/new JavaScript files → **passed**.
- `npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=15000` → **timed out** in this environment. No successful dependency installation is claimed.
- Real MongoDB index creation, concurrent HTTP request behavior, and end-to-end persistence → **not run** because Mongoose and a dedicated MongoDB test URI remain unavailable.

## Next required action

Install server dependencies in a network-enabled development environment (`cd server && npm ci`), configure a disposable `MONGODB_TEST_URI`, then run `npm run test:blueprint-integration`. The real database suite must verify that the partial unique index builds and that simultaneous generation requests produce one active Blueprint and one safe HTTP 409 response. Before applying the index to an existing database, audit duplicate active Blueprints per project and resolve them without automatic deletion.

# Stage 3.5B.17 – Stale Blueprint recovery and active-run lease

**Built from:** `pathpilot-m2-phase3-stage5B16.zip`. **Output:** `pathpilot-m2-phase3-stage5B17.zip`.

## Implementation

- Added `heartbeatAt` and `leaseExpiresAt` to the Blueprint schema. Newly created Blueprints receive a five-minute initial lease.
- The four-agent pipeline renews the lease every 30 seconds while an agent call is in flight. A heartbeat persistence error is surfaced to the pipeline instead of silently allowing the run to continue as if its lease were healthy.
- Terminal outcomes (`completed`, `failed`, `needs_input`, and persistence failure) clear `leaseExpiresAt` so completed work is never treated as active.
- Added `recoverStaleBlueprints()`. It finds only `pending`/`processing` records whose lease has expired, marks an in-flight step failed and unstarted steps skipped, and stores a safe `STALE_RUN` message.
- Recovery uses compare-and-set semantics (`_id`, observed status, and observed lease expiry) so a concurrent heartbeat that renews the lease wins instead of being overwritten by recovery.
- Server startup runs stale recovery after MongoDB connects and model indexes initialize, before the HTTP listener starts.
- No automatic retry or re-execution occurs. A recovered Blueprint is marked failed and the student can start a new generation through the existing endpoint. This avoids accidentally duplicating AI calls or Task writes after an uncertain crash point.

## Files changed

Created:
- `server/services/blueprintRecovery.js`
- `server/test/blueprintRecovery.test.js`

Modified:
- `server/models/Blueprint.js` – lease timestamps.
- `server/services/blueprintService.js` – initial lease on creation.
- `server/services/blueprintPipeline.js` – periodic heartbeat and lease clearing at terminal outcomes.
- `server/server.js` – startup recovery after database connection.
- `server/test/blueprintPipeline.test.js` – heartbeat behavior and failure tests.
- `PHASE3-HANDOVER.md` and `README.md`.

No files were deleted. No dependency or lockfile changes were made.

## Tests actually run

- Focused tests: `node --test test/blueprintRecovery.test.js test/blueprintPipeline.test.js` → **10 passed, 0 failed**.
- Full server suite: `npm test` → **174 passed, 5 failed to load**. The five test files fail at module loading because Mongoose is not installed in this environment (`ERR_MODULE_NOT_FOUND`); no executed assertions failed.
- Client suite: `npm test` → **7 passed, 0 failed**.
- `node --check` for the modified/new server JavaScript files → **passed**.
- Real MongoDB startup recovery, heartbeat persistence, and compare-and-set behavior remain **not run** because Mongoose and a configured MongoDB test database are unavailable here.

## Operational notes / limitations

- The lease is five minutes and the heartbeat interval is 30 seconds. The heartbeat runs while each AI agent call is in flight; pipeline database writes also update the Blueprint between steps.
- Startup recovery only handles records that have an explicit expired `leaseExpiresAt`. Older active Blueprint records created before this stage have no lease and are intentionally not auto-failed because their liveness cannot be determined safely. Audit those legacy records manually before rollout.
- Recovery marks a stale run failed; it does not resume an agent midway. This is deliberate until the pipeline can prove idempotent resume semantics across agent calls and task persistence.
- The startup recovery query itself requires MongoDB availability. If recovery fails, startup fails rather than silently serving with potentially stuck active runs.

## Next required action

Install dependencies in a network-enabled environment (`cd server && npm ci`), configure a dedicated disposable `MONGODB_TEST_URI`, then add/run MongoDB-backed tests for lease renewal and concurrent stale recovery. Verify that an expired lease is recovered, a renewed lease is left untouched, and server restart does not disturb a genuinely active generation.

# Stage 3.5B.18 – MongoDB-backed stale recovery verification

**Built from:** `pathpilot-m2-phase3-stage5B17.zip`. **Output:** `pathpilot-m2-phase3-stage5B18.zip`.

## Implementation

- Added `server/test/integration/blueprintRecovery.test.js`, a real-MongoDB integration suite using the existing isolated disposable-database harness.
- Verifies that an expired processing lease is atomically recovered to `failed`, the in-flight step becomes `failed`, pending downstream steps become `skipped`, and the lease is cleared.
- Verifies that a future lease (representing a live heartbeat) is not selected or changed by recovery.
- Verifies that two concurrent recovery invocations can transition the same expired record only once.
- Added the recovery suite to the focused `test:blueprint-integration` runner.
- Updated the runner's suite-list test to expect all three MongoDB-backed Blueprint suites.

## Files changed

Created:
- `server/test/integration/blueprintRecovery.test.js`

Modified:
- `server/scripts/blueprintIntegrationRunner.js` – include the recovery suite.
- `server/test/blueprintIntegrationRunner.test.js` – assert the three-suite plan.
- `PHASE3-HANDOVER.md` and `README.md`.

No production application code, dependencies, or lockfiles changed. No files were deleted.

## Tests actually run

- `node --test test/blueprintRecovery.test.js test/blueprintIntegrationRunner.test.js test/harnessLifecycle.test.js` → **21 tests: 20 passed, 1 initially failed** because the suite-count assertion still expected two suites after adding the third. The assertion was updated to three.
- Re-run after correction: `node --test test/blueprintRecovery.test.js test/blueprintIntegrationRunner.test.js test/harnessLifecycle.test.js` → **21 passed, 0 failed**.
- The MongoDB-backed integration file is syntax-checked but **not executed against MongoDB** in this environment because Mongoose is not installed and `MONGODB_TEST_URI` is not configured. Its tests are therefore not counted as passed.

## Remaining verification

In a network-enabled development environment, run `cd server && npm ci`, configure a disposable `MONGODB_TEST_URI`, then run `npm run test:blueprint-integration`. This stage adds genuine DB integration coverage but does not claim that the DB scenarios have passed until that command runs successfully.

# Stage 3.5B.19 – Local MongoDB verification handoff and dependency-install diagnosis

**Built from:** `pathpilot-m2-phase3-stage5B18.zip`. **Output:** `pathpilot-m2-phase3-stage5B19.zip`.

## Work completed

- Added `server/BLUEPRINT-LOCAL-SETUP.md`, a developer-facing setup and execution guide for installing exact lockfile dependencies, starting a dedicated local MongoDB test service, configuring a private local `.env`, running the three MongoDB-backed suites, and optionally checking a live AI provider.
- Clarified that the integration pipeline uses a local fake provider and does not require a Gemini key or consume provider quota. A real key is needed only for the separate live-provider check.
- Documented safe troubleshooting for npm registry connectivity errors and redaction requirements for logs.
- No production application code, package manifest, or lockfile was changed.

## Execution attempt and environment findings (2026-11-30)

- Node.js `v22.16.0`, npm `10.9.2`.
- `npm ci --no-audit --no-fund --fetch-retries=0 --fetch-timeout=20000` was attempted. It failed with npm's `Exit handler never called` after registry requests returned `EAI_AGAIN` for `registry.npmjs.org`. This is a DNS/network access failure in this environment; installation did not complete.
- `npm run verify:deps` confirmed that the package manifest and lockfile direct dependencies match, but all nine direct server dependencies are missing/unloadable after the interrupted install.
- No local `mongod` or Docker executable was available; `MONGODB_TEST_URI` is not configured.
- `npm run test:blueprint-integration` correctly stopped before opening a connection or performing destructive operations, reporting missing `MONGODB_TEST_URI` and Mongoose.

## Tests actually executed

- `node --test test/blueprintIntegrationRunner.test.js test/harnessLifecycle.test.js test/blueprintEnvironment.test.js` → **24 passed, 0 failed**.
- `npm test` in `client/` → **7 passed, 0 failed**.
- `npm test` in `server/` → **174 passed, 5 test files failed to load** because Mongoose is unavailable (`ERR_MODULE_NOT_FOUND`). No executed assertion failed.
- `node --check` on the MongoDB integration test files and integration runner → passed.
- Real MongoDB persistence, four-agent HTTP pipeline, recovery integration, and live AI-provider calls → **not run**.

## Files changed

Created:
- `server/BLUEPRINT-LOCAL-SETUP.md`

Modified:
- `PHASE3-HANDOVER.md`
- `README.md`

No files were deleted. No production code or dependencies were changed.

## Required next action

Run the instructions in `server/BLUEPRINT-LOCAL-SETUP.md` on the developer's computer. The immediate blocker is npm registry connectivity/dependency installation plus a reachable isolated MongoDB service. Continue production-code fixes only after the real integration suites execute and expose an actionable failure. Do not count the MongoDB suites as passed until they run against MongoDB.


# Stage 3.5B.21 – Blueprint task rollback and finalization safety

**Built from:** `pathpilot-m2-phase3-stage5B20.zip`. **Output:** `pathpilot-m2-phase3-stage5B21.zip`.

## Review findings and fixes

A static review of the final four-agent pipeline found two related persistence-safety issues:

1. `persistBlueprintTasks()` returned all task keys but did not separately identify the rows created during the current invocation. If the subsequent final Blueprint save failed, the pipeline's compensating cleanup could delete matching Task rows that had existed before this invocation and were only accepted as idempotent matches.
2. The pipeline saved the completed Blueprint outputs first and cleared `leaseExpiresAt` in a second save afterward. If that second save failed, the Blueprint could already be completed while retaining a processing lease.

The implementation now:

- Returns `createdTaskKeys` alongside `created`, `existing`, and `taskKeys` from task persistence.
- Uses only `createdTaskKeys` for the pipeline's compensating deletion. Previously existing, idempotently matched Tasks are preserved.
- Clears `leaseExpiresAt` before calling the final Blueprint persistence helper, so the completed outputs/status and released lease are included in the same final Blueprint save.
- Removes the unnecessary post-completion save.
- Adds regression tests for mixed existing/new Task cleanup and atomic finalization/lease release.

## Files changed

Modified:
- `server/services/taskPersistence.js`
- `server/services/blueprintPipeline.js`
- `server/test/taskPersistence.test.js`
- `server/test/blueprintPipeline.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No files were deleted. No dependencies or lockfiles changed.

## Tests actually run

- Focused persistence/pipeline suite: `node --test test/taskPersistence.test.js test/blueprintPipeline.test.js test/blueprintPersistence.test.js test/blueprintMapper.test.js test/taskMapper.test.js` → **44 passed, 0 failed**.
- Full server suite: `npm test` → **182 passed, 5 test files failed to load** because Mongoose is not installed (`ERR_MODULE_NOT_FOUND`). No executed assertions failed.
- Client suite: `npm test` → **7 passed, 0 failed**.
- Real MongoDB integration tests remain **not run**; the current environment still lacks installed Mongoose and a configured dedicated MongoDB test service.

## Next required verification

After installing dependencies in a network-enabled development environment, run the focused MongoDB-backed integration command against a dedicated disposable test database. Confirm task rollback behavior and final lease release against actual MongoDB before deployment.

# Stage 3.5B.22 – Blueprint lifecycle lease race protection

**Built from:** `pathpilot-m2-phase3-stage5B21.zip`. **Output:** `pathpilot-m2-phase3-stage5B22.zip`.

## Lifecycle review findings and fixes

A review of generation, heartbeat, recovery, and HTTP error handling found a race between a slow agent worker and stale-run recovery: heartbeat renewal used `blueprint.save()`, which was not conditional on the Blueprint still being in `processing` with an unexpired lease. A stale worker could therefore attempt to revive a record after recovery had already marked it failed. There was also a narrow completion race if recovery expired the lease just before an agent returned, ahead of the next scheduled heartbeat.

The implementation now:

- Renews the lease with an atomic compare-and-set `BlueprintModel.updateOne()` filter requiring the same Blueprint ID, `status: 'processing'`, and an unexpired current lease.
- Treats a zero-match update as lease loss. The pipeline immediately stops and does not save stale step/output state over the recovered record.
- Performs a final lease ownership check immediately after each agent call, closing the race before the next timer tick.
- Distinguishes lost ownership from heartbeat database failures. Both stop stale pipeline writes; the HTTP boundary returns a safe `409 BLUEPRINT_RUN_INTERRUPTED` for lease loss and a safe `503 BLUEPRINT_HEARTBEAT_UNAVAILABLE` when heartbeat persistence cannot be confirmed.
- Retains a save-based fallback only for lightweight in-memory test doubles. Production Mongoose documents use the atomic model update.

## Files changed

Modified:
- `server/services/blueprintPipeline.js`
- `server/controllers/blueprintControllerCore.js`
- `server/test/blueprintPipeline.test.js`
- `server/test/blueprintController.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No files were deleted. No dependencies or lockfiles changed.

## Tests actually run

- Focused lifecycle/controller tests: `node --test test/blueprintPipeline.test.js test/blueprintController.test.js` → **21 passed, 0 failed**.
- Full server suite: `npm test` → **187 passed, 5 test files failed to load** because Mongoose is not installed (`ERR_MODULE_NOT_FOUND`). No executed assertion failed.
- Client suite: `npm test` → **7 passed, 0 failed**.
- JavaScript syntax checks for the modified runtime files → passed.
- Real MongoDB integration and live AI-provider execution → **not run**; this environment still lacks Mongoose installation and a dedicated reachable MongoDB test URI.

## Remaining verification

Run `npm ci` in `server/` in a network-enabled development environment, then execute `npm run test:blueprint-integration` against a disposable dedicated `MONGODB_TEST_URI`. The new compare-and-set behavior must still be verified against real MongoDB before production deployment.

# Stage 3.5B.23 – Blueprint lifecycle regression review and task-persistence lease protection

**Built from:** `pathpilot-m2-phase3-stage5B22.zip`. **Output:** `pathpilot-m2-phase3-stage5B23.zip`.

## Review finding and fix

The lifecycle review found that the pipeline renewed its processing lease while an AI agent was running, but did not renew it during Timeline Task persistence. Task persistence performs sequential database reads/writes and could outlast the lease. If stale-run recovery closed the lease during that phase, the old worker could enter its generic persistence-error handler and save stale failure state over the recovered Blueprint.

The pipeline now:

- Runs Timeline Task persistence inside the same periodic, atomic lease-heartbeat guard used for long-running agent calls.
- Retains the task persistence result so that, if the final ownership check detects lease loss after task writes, only Task rows created by this invocation can be compensated.
- Immediately rethrows lease-loss and heartbeat-persistence errors after compensation. It does not save a stale failure/completion state over the record that recovery may already have closed.
- Continues to clear the lease in the final Blueprint save on the normal success path.

## Files changed

Modified:
- `server/services/blueprintPipeline.js`
- `server/test/blueprintPipeline.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No files were deleted. No dependencies or lockfiles changed. No frontend files changed.

## Tests actually run

- Focused Blueprint lifecycle/persistence/controller suite: **67 passed, 0 failed**.
- Dedicated pipeline suite: **15 passed, 0 failed**.
- Client suite: **7 passed, 0 failed**.
- Full server suite: **190 passed; 5 test files could not load** because `mongoose` is not installed (`ERR_MODULE_NOT_FOUND`). The affected files are `blueprintService.test.js`, `feasibilityAgent.test.js`, `scopeAgent.test.js`, `techStackAgent.test.js`, and `timelineAgent.test.js`.
- `node --check` for the modified pipeline and test file: passed.
- Real MongoDB integration and live AI-provider execution: **not run**. The environment still lacks installed Mongoose and a configured dedicated MongoDB test service.

## Remaining verification

Install dependencies from the server lockfile in a network-enabled development environment, then run `npm run test:blueprint-integration` with a disposable, isolated `MONGODB_TEST_URI`. Confirm the lease renewal during actual Task writes and stale-recovery race behavior against MongoDB before deployment.

# Stage 3.5B.24 – Abort-aware Task persistence after Blueprint lease loss

**Built from:** `pathpilot-m2-phase3-stage5B23.zip`. **Output:** `pathpilot-m2-phase3-stage5B24.zip`.

## Review finding and fix

Stage 3.5B.23 kept the Blueprint lease alive during Task persistence and compensated new Task rows after a lease-loss result. However, the Task persistence loop itself did not receive a cancellation signal. If a heartbeat detected that recovery had closed the lease, an in-flight persistence operation could continue querying and creating later Task rows until the entire batch completed; only then would the pipeline compensate.

The pipeline now creates an `AbortController` for each heartbeat-guarded operation and aborts it as soon as an atomic heartbeat detects lease loss or heartbeat persistence failure. The Task persistence helper accepts the optional signal and checks it before each database lookup, after each lookup, and immediately before and after each create. If a create was already in flight when cancellation arrived, its key is recorded before the cancellation check so the existing compensation path can remove only rows created by that invocation. Existing matching Task rows remain untouched.

Agent execution remains compatible: existing agent callbacks may ignore the optional work context. This is cooperative cancellation for Task persistence; an already-issued MongoDB operation cannot be forcibly interrupted by AbortSignal, so the helper checks immediately after it resolves and compensates any completed new write.

## Files changed

Modified:
- `server/services/blueprintPipeline.js`
- `server/services/taskPersistence.js`
- `server/test/blueprintPipeline.test.js`
- `server/test/taskPersistence.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No files were deleted. No dependencies or lockfiles changed. No frontend files changed.

## Tests actually run

- Focused Blueprint/persistence/controller/environment suite: **90 passed, 0 failed**.
- Client suite: **7 passed, 0 failed**.
- Full server suite: **193 passed, 5 failed to load**. The five load failures remain `ERR_MODULE_NOT_FOUND` for `mongoose` in `blueprintService.test.js`, `feasibilityAgent.test.js`, `scopeAgent.test.js`, `techStackAgent.test.js`, and `timelineAgent.test.js`.
- JavaScript syntax checks for modified runtime and test files: passed.
- Real MongoDB integration and live AI-provider execution: **not run**. Mongoose is not installed in this environment and no dedicated MongoDB test service is configured.

## Remaining verification

Install server dependencies with `npm ci` in a network-enabled development environment, configure a separate disposable `MONGODB_TEST_URI`, and run `npm run test:blueprint-integration`. The new AbortSignal checks and compensation behavior have been tested with deterministic in-memory model doubles, not yet against a live MongoDB server.

# Stage 3.5B.25 – Real MongoDB integration execution attempt

**Built from:** `pathpilot-m2-phase3-stage5B24.zip`. **Output:** `pathpilot-m2-phase3-stage5B25.zip`.

## Execution performed

This checkpoint prioritizes execution of the existing integration harness rather than adding more simulated tests.

- Attempted `npm ci --no-audit --no-fund` from `server/`; the command timed out in this environment.
- Ran `node scripts/verifyDependencies.js`; package manifest and lockfile direct dependencies match, but all nine direct server dependencies were unavailable to import: `bcryptjs`, `cookie-parser`, `cors`, `dotenv`, `express`, `express-rate-limit`, `helmet`, `jsonwebtoken`, and `mongoose`.
- Ran `node scripts/runBlueprintIntegration.js`; it safely stopped before connecting or performing destructive operations because `MONGODB_TEST_URI` is not configured and Mongoose is not installed.
- Ran focused in-memory Blueprint lifecycle/persistence/runner/environment tests: `node --test test/blueprintPipeline.test.js test/taskPersistence.test.js test/blueprintRecovery.test.js test/blueprintIntegrationRunner.test.js test/blueprintEnvironment.test.js` → **52 passed, 0 failed**.
- Ran the client suite: `npm test` from `client/` → **7 passed, 0 failed**.

## Production code changes

No production code or test logic was changed in this checkpoint. The purpose was to execute the existing verification path and record the actual blocker accurately. No dependencies or lockfiles were modified. The interrupted install's partial `node_modules` directory is excluded from the checkpoint archive.

## Verification status

- Focused server tests: **52 passed, 0 failed**.
- Client tests: **7 passed, 0 failed**.
- Dependency manifest/lockfile consistency: passed.
- Direct dependency import readiness: blocked; 9/9 direct dependencies unavailable.
- MongoDB integration suites: **not run**; missing Mongoose and `MONGODB_TEST_URI`.
- Live Gemini/provider verification: **not run**.

No real MongoDB result is claimed. No live AI-provider result is claimed.

## Required next action

Run the following from `server/` on a network-enabled development machine with a dedicated disposable MongoDB test database configured. Do not point `MONGODB_TEST_URI` at production data:

```bash
npm ci
npm run verify:deps
npm run test:blueprint-integration
```

If `npm ci` fails, preserve the exact npm error (with credentials and registry tokens redacted). Once dependencies are installed, the integration runner must complete against the isolated test database before the Blueprint persistence, four-agent HTTP pipeline, and stale-recovery behavior can be considered MongoDB-verified.

# Stage 3.5B.27 – Lease-guarded intermediate Blueprint progress writes

**Built from:** `pathpilot-m2-phase3-stage5B26.zip`. **Output:** `pathpilot-m2-phase3-stage5B27.zip`.

## Review finding and fix

The pipeline already used an atomic live-lease check for heartbeat renewal and final Blueprint completion. However, after a successful heartbeat, the worker still persisted each agent's completed output/step state, gated `needs_input` state, and ordinary failure state through `blueprint.save()`. Recovery could close the lease in the gap between heartbeat and that document save, allowing the stale hydrated document to overwrite the recovered record.

Added a lease-guarded intermediate progress writer. In production it uses `BlueprintModel.updateOne()` with a compare-and-set filter requiring the same Blueprint to remain `processing` and its lease to be unexpired at the time MongoDB applies the update. It writes the current step list, output snapshot, provider/model metadata, status/error fields, and lease timestamps together. A zero-match result raises `BlueprintLeaseLostError`; the worker does not proceed to another agent or save stale state. The in-memory document-save fallback remains for lightweight unit-test doubles that do not provide a model update method.

Applied this guarded writer to step-start, agent-result, gated `needs_input`, agent-failure, and task-persistence-failure transitions. Initial transition from the newly-created pending Blueprint into processing remains the initial document save; heartbeat renewal and final completed-state persistence retain their existing atomic compare-and-set behavior.

Added a regression test for the precise race where the step-start update and final heartbeat succeed, recovery closes the lease immediately afterward, and the subsequent agent-result write must be rejected.

## Files changed

Modified:
- `server/services/blueprintPipeline.js`
- `server/test/blueprintPipeline.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No files were deleted. No dependencies or lockfiles changed. No frontend files changed.

## Tests actually run

- Focused Blueprint lifecycle/persistence/controller/environment suite: **69 passed, 0 failed**.
- Dedicated pipeline suite: **18 passed, 0 failed** (included in the focused run; 18 tests in `blueprintPipeline.test.js`).
- Client suite: **7 passed, 0 failed**.
- Full server suite: **197 passed; 5 test files could not load** because `mongoose` is not installed (`ERR_MODULE_NOT_FOUND`). The affected files remain `blueprintService.test.js`, `feasibilityAgent.test.js`, `scopeAgent.test.js`, `techStackAgent.test.js`, and `timelineAgent.test.js`.
- `node --check` for the modified pipeline and test file: passed.
- Real MongoDB integration and live AI-provider execution: **not run**. The environment still lacks installed Mongoose and a configured dedicated MongoDB test service.

## Remaining verification

Install dependencies from the server lockfile in a network-enabled development environment, configure a disposable isolated `MONGODB_TEST_URI`, and run `npm run test:blueprint-integration`. The new intermediate progress compare-and-set writes must still be verified against MongoDB's actual update behavior and index configuration before deployment.

# Stage 3.5B.28 – Propagate Blueprint lease cancellation into AI provider calls

**Built from:** `pathpilot-m2-phase3-stage5B27.zip`. **Output:** `pathpilot-m2-phase3-stage5B28.zip`.

## Review findings and fixes

The Stage 3.5B.24 cancellation signal was passed into Timeline Task persistence, but the four-agent execution callback discarded the `AbortSignal` supplied by `withBlueprintHeartbeat`. Consequently, when a heartbeat detected lease loss while an AI agent was waiting on a provider response, the worker would eventually reject its pipeline operation but the outbound HTTP request could continue until the provider responded or its independent timeout elapsed. `runAgent` and `aiService.generateJson` also had no signal-aware retry cancellation.

This stage threads the processing signal from the Blueprint heartbeat through `agent.run`, `runAgent`, `generateJson`, and the provider `fetch`. A lease-loss signal now aborts the in-flight provider request, prevents corrective agent calls, and interrupts transient-error backoff waits. The caller's cancellation reason is preserved (including `BLUEPRINT_LEASE_LOST`) rather than being misreported as a provider timeout or network error. The normal AI request timeout remains distinct and continues to produce `AI_TIMEOUT`.

A second issue was found in retry handling: `Headers.get('retry-after')` returns `null` when the provider did not send that header, but `Number(null)` evaluates to zero. That accidentally converted the default exponential retry backoff into an immediate retry for responses without a `Retry-After` header. The parser now treats an absent or blank header as missing and only accepts a finite, non-negative numeric value when the header is actually present. Explicit `Retry-After: 0` remains supported.

## Files changed

Modified:
- `server/services/blueprintPipeline.js`
- `server/services/agentRunner.js`
- `server/services/aiService.js`
- `server/test/blueprintPipeline.test.js`
- `server/test/agentRunner.test.js`
- `server/test/aiService.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No files were deleted. No dependencies or lockfiles changed. No frontend files changed.

## Tests actually run

- Focused AI, agent-runner, Blueprint pipeline, Blueprint persistence, Task persistence, and recovery suite: **77 passed, 0 failed**.
- Client suite: **7 passed, 0 failed**.
- Full server suite: **201 passed; 5 test files could not load** because `mongoose` is not installed (`ERR_MODULE_NOT_FOUND`). The five affected files are `blueprintService.test.js`, `feasibilityAgent.test.js`, `scopeAgent.test.js`, `techStackAgent.test.js`, and `timelineAgent.test.js`.
- `node --check` for all modified runtime and test JavaScript files: passed.
- `npm run test:blueprint-integration`: correctly stopped before connecting because `MONGODB_TEST_URI` is not configured and Mongoose is not installed. The runner reported that no database connection or destructive operation was attempted.
- Real MongoDB integration and live AI-provider verification: **not run**.

## Remaining verification

The cancellation path is verified using local HTTP provider stand-ins and deterministic tests, not a real Gemini/OpenAI/Anthropic account. The MongoDB-backed persistence, unique indexes, atomic lease compare-and-set behavior, and end-to-end HTTP pipeline still require execution with installed server dependencies and a dedicated disposable `MONGODB_TEST_URI`. Do not point the integration harness at production data. From `server/`, run `npm ci`, `npm run verify:deps`, then `npm run test:blueprint-integration` in a network-enabled environment.

## Consolidated Phase 3 review — 2026-11-30

### Actual checks run from the consolidated workspace

- `cd server && npm test`: **201 passed, 5 failed to load**. The five load failures are `blueprintService.test.js`, `feasibilityAgent.test.js`, `scopeAgent.test.js`, `techStackAgent.test.js`, and `timelineAgent.test.js`; each is blocked by `ERR_MODULE_NOT_FOUND: mongoose`. No executed assertion failed.
- `cd client && npm test`: **7 passed, 0 failed**.
- `find server -name '*.js' ... | node --check`: all server JavaScript files passed syntax checking.
- `cd server && npm run test:blueprint-integration`: correctly blocked before database connection because `MONGODB_TEST_URI` is unset and Mongoose is unavailable. The runner explicitly reported that no database connection or destructive operation was attempted.
- `cd server && npm run verify:deps`: package manifest and lockfile direct dependencies match; all nine declared server dependencies are missing/unloadable in this workspace.
- `cd client && npm run build`: not run successfully because Vite is not installed (`vite: not found`).
- `npm ci --offline --ignore-scripts --no-audit --no-fund` in `server/`: blocked because the npm cache does not contain the locked `whatwg-url@14.2.0` package (`ENOTCACHED`).

### Final status interpretation

The Phase 3 implementation and dependency-free regression coverage are consolidated in this checkpoint. The newly corrected MongoDB harness and active-index integration test are ready for execution, but cannot be proven here without installing the lockfile dependencies and connecting a dedicated disposable MongoDB service. The client production bundle likewise still requires `npm ci` in `client/`. No genuine Gemini request was made. Treat Phase 3 as **implementation-complete, external verification-pending**, not as fully production-verified.


# Acceptance-readiness improvement — make dependency-free tests genuinely dependency-free

**Built from:** consolidated `pathpilot-m2-phase3-complete.zip`.  
**Output:** `pathpilot-m2-phase3-acceptance-ready.zip`.

## Review finding

The full server unit-test command was reporting five load failures even though those five suites test agent rules and pure Blueprint status helpers. Their imports pulled in Mongoose-backed model modules only to read shared enum constants or pure helper functions. That made otherwise dependency-free unit tests unnecessarily dependent on the database library and obscured the real test status.

## Changes

Created two small, framework-free constants modules:
- `server/models/blueprintConstants.js` — shared Blueprint statuses, agent keys, and step statuses.
- `server/models/taskConstants.js` — shared Task categories and statuses.

The Mongoose models import these shared constants and re-export the same named exports, preserving the existing model-module API and ensuring their schema enums still use the same arrays.

Extracted `deriveStatus` and `safeStepError` into `server/services/blueprintStatus.js`. `blueprintService.js` imports and re-exports these helpers, preserving its existing public exports. The pure `blueprintService` unit tests now import the helper-only module and no longer load the Mongoose-backed service.

Updated the four agent test files and the Blueprint service test to import only framework-free constants/helpers. This does not replace or mock the production models; it removes unnecessary model imports from tests that do not exercise database behavior.

## Files changed

Created:
- `server/models/blueprintConstants.js`
- `server/models/taskConstants.js`
- `server/services/blueprintStatus.js`

Modified:
- `server/models/Blueprint.js`
- `server/models/Task.js`
- `server/services/blueprintService.js`
- `server/test/blueprintService.test.js`
- `server/test/feasibilityAgent.test.js`
- `server/test/scopeAgent.test.js`
- `server/test/techStackAgent.test.js`
- `server/test/timelineAgent.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No files were deleted. No package manifests or lockfiles were changed.

## Tests actually run in this workspace

- `cd server && npm test`: **360 passed, 0 failed, 0 skipped**. This includes the five suites that previously failed to load solely because their tests imported Mongoose-backed modules unnecessarily.
- `cd client && npm test`: **7 passed, 0 failed**.
- `find server -name '*.js' ... | node --check`: all server JavaScript files passed syntax checking.
- The full server test command now runs without Mongoose because the ordinary unit-test suites no longer require model imports. This does **not** prove that Mongoose model construction or MongoDB behavior works.
- Real MongoDB integration remains unrun: this workspace still has no installed Mongoose dependency or configured dedicated `MONGODB_TEST_URI`.
- Client production build remains unrun because Vite is not installed in this workspace.
- No genuine Gemini request was made.

## Status

This improves the reliability and clarity of the local regression signal: all dependency-free server and client unit tests now pass. It does not change the external-verification status. MongoDB-backed integration, Mongoose model/index behavior, the production frontend build, and genuine provider execution remain required before declaring Phase 3 fully verified.

# Phase 4A.1 — Project Intake duplicate-run race protection

**Built from:** `pathpilot-m2-phase3-acceptance-ready.zip`.

## Review finding

The Project Intake orchestrator checked for an active execution with `findOne()` and then inserted a new execution. Two simultaneous HTTP requests could both pass the read check before either insert became visible, potentially starting duplicate AI calls and duplicate charges. The earlier sequential duplicate-run test did not exercise this race.

## Changes

- Added the partial unique index `one_active_agent_execution_per_project` on `AgentExecution.projectId`, covering only `pending` and `processing` executions. Terminal executions remain available as history and do not block a later run.
- Kept the preflight active-run query for a quick conflict response.
- Added a narrow duplicate-key classifier that only maps a MongoDB `E11000` collision on the active `projectId` index to `409 ALREADY_RUNNING`. Other duplicate-key failures continue to surface rather than being incorrectly hidden.
- Added a unit test for active-index collision classification and for not misclassifying unrelated unique-index errors.
- Added a MongoDB-backed HTTP acceptance test that launches two requests concurrently and expects exactly one `202`, one `409 ALREADY_RUNNING`, and exactly one provider call.

## Files changed

Created:
- `server/utils/agentExecutionDuplicateError.js`
- `server/test/agentExecutionDuplicateError.test.js`

Modified:
- `server/models/AgentExecution.js`
- `server/orchestrator/agentOrchestrator.js`
- `server/test/integration/acceptance.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No dependencies or lockfiles changed. No files were deleted.

## Tests actually run in this workspace

- `cd server && npm test`: **362 passed, 0 failed**.
- `cd client && npm test`: **7 passed, 0 failed**.
- `node --check` across all server JavaScript files: passed.
- The new concurrent HTTP/MongoDB regression test was added but **not executed here**, because this workspace does not have Mongoose installed or a configured disposable `MONGODB_TEST_URI`. It is part of the full integration suite: run `npm run test:integration` from `server/` with a safe disposable `MONGODB_TEST_URI` to execute it.
- No live MongoDB index build or live AI-provider request was performed.

## Verification still required

In `server/`, install dependencies with `npm ci`, configure a dedicated disposable `MONGODB_TEST_URI` that is not the application database, and run `npm run test:blueprint-integration`. Confirm the new index is built and the concurrent-request test passes against the actual MongoDB server before treating this race as externally verified.

# Phase 4A.2 — Atomic Project Intake worker claiming

**Built from:** `pathpilot-m2-phase4A1.zip`.

## Review finding

Phase 4A.1 prevents two HTTP requests from creating active executions for the same project. However, the background worker function itself still loaded an execution by ID and then saved it as `processing`. If the same worker callback were ever delivered twice (for example, by a future retrying scheduler or multi-worker runner), both callbacks could load the `pending` row and each invoke the AI provider.

## Changes

- Replaced the worker's read-then-save transition with a single MongoDB `findOneAndUpdate` that matches only `{ _id, executionStatus: 'pending' }` and atomically changes it to `processing` while setting `startedAt`.
- The worker returns without doing any work when the atomic claim returns no document. A second callback therefore cannot call the provider or overwrite the first worker's result.
- Exported the worker entry point as `executeProjectIntakeExecution` so the integration suite can directly exercise duplicate delivery.
- Added MongoDB-backed acceptance test 17h: two simultaneous worker triggers target one pending execution; exactly one claims it, the execution completes, and the fake provider receives exactly one call.

## Files changed

- `server/orchestrator/agentOrchestrator.js`
- `server/test/integration/acceptance.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

No dependencies, lockfiles, schemas, or frontend files changed. No files were deleted.

## Verification actually run in this workspace

- `cd server && npm test`: **362 passed, 0 failed**.
- `node --check` for the modified orchestrator and integration acceptance test: passed.
- Full server JavaScript syntax checks: passed.
- Client unit tests: run separately for this checkpoint; see README/checkpoint report.
- The new duplicate-worker test is part of the MongoDB-backed integration suite and cannot run here without Mongoose and a dedicated disposable `MONGODB_TEST_URI`. No live database or provider test is claimed.

## Status and next

The worker transition is now atomic at the database boundary in code. Live MongoDB behavior remains to be verified on the user's development machine. Next recommended stage: harden execution lifecycle recovery so stale detection and worker claiming cannot race, and make status transitions consistent when an execution is interrupted.


# Phase 4 consolidated completion checkpoint

## Scope from the project README

Phase 4 consists of the Project Intake agent, orchestrator, provider-agnostic LLM service, execution history, and AI Mentor page. The Phase 4A.1 and Phase 4A.2 checkpoints already supplied concurrency protections; this consolidated checkpoint retains those changes and includes the lifecycle race correction below.

## Phase 4A.3 — Stale execution recovery and terminal-write race

### Findings

The earlier recovery query used `createdAt` for both pending and processing executions. A processing execution should be judged by its actual `startedAt`. More importantly, the worker loaded a Mongoose document and later called `save()`. If stale recovery marked that execution failed while the provider request was still in flight, the worker's later `save()` could overwrite the recovered terminal state.

### Changes

- Stale pending rows are selected by old `createdAt`.
- Stale processing rows are selected by old `startedAt`.
- Recovery conditionally updates only rows that are still in the matching stale state.
- Parent Project status is updated only when the execution row was actually changed by recovery.
- Worker completion conditionally updates only an execution that remains `processing`; it cannot overwrite a row already reaped as failed.
- Updated acceptance fixture 17g to back-date `startedAt` for a processing orphan.

### Files modified

- `server/orchestrator/agentOrchestrator.js`
- `server/test/integration/acceptance.test.js`
- `README.md`
- `PHASE3-HANDOVER.md`

## Phase 4 feature checklist

| Requirement | Implementation location |
|---|---|
| Project Intake agent and validated structured output | `server/agents/projectIntakeAgent.js` |
| Provider-agnostic LLM service | `server/services/aiService.js` |
| Orchestration, versioning, active-run protection, worker claim and recovery | `server/orchestrator/agentOrchestrator.js`, `server/models/AgentExecution.js` |
| Authenticated run/status/history APIs | `server/routes/agentRoutes.js`, `server/controllers/agentController.js` |
| Execution history persistence | `server/models/AgentExecution.js` |
| Student-facing AI Mentor, polling, history and results | `client/src/pages/AiMentor.jsx`, `client/src/components/AnalysisResult.jsx` |

## Local Phase 4 verification

From `server/`:

```bash
npm ci
npm test
MONGODB_TEST_URI='<dedicated-disposable-test-database-uri>' npm run test:integration
```

From `client/`:

```bash
npm ci
npm test
npm run build
```

For live AI verification, configure a provider key in the local `server/.env` file and run a real analysis from the AI Mentor page. Do not send API keys, `.env` files, passwords, or full database connection strings in chat. The integration suite uses a local fake provider; it does not require a paid AI key.

## Verification boundary

This checkpoint is a consolidated implementation checkpoint, not a claim of externally completed acceptance. The current extraction has no `node_modules`, no live MongoDB test service/URI, and no user-supplied AI key. Therefore npm suites, Vite build, MongoDB integration, and genuine provider execution must be run in the user's local environment before Phase 4 can be marked fully verified.


# Milestone 2 — Phase 1: Feasibility Agent

## Objective

Audit, correct and test only the existing Feasibility Analysis Agent while preserving the other three agents and the existing Milestone 1/Stage 1 application.

## Review finding

`Project.description` and `Project.problemStatement` are optional fields in the existing Project model and default to empty strings. However, `feasibilityAgent.checkInput()` previously required both to be non-empty. This rejected incomplete project ideas before the Feasibility Agent could perform its specified `too_vague` assessment and ask clarifying questions.

## Changes

- `server/agents/feasibilityAgent.js`: allow empty description and problem statement while retaining the required project title, project type, team structure, and numeric planning context checks.
- `server/prompts/feasibility.js`: explicitly instruct the agent that missing project description/problem statement is an unclear-intake condition, not a malformed request; use `too_vague` and ask clarifying questions when context is insufficient.
- `server/test/feasibilityAgent.test.js`: added tests that blank project text passes input validation and reaches the agent, and that structurally invalid inputs are still rejected.
- `README.md`: recorded the Phase 1 outcome and verification boundary.

No changes were made to Scope, Technology Stack, Timeline, the orchestrator, database models, APIs, or frontend. No Milestone 3 features were added. The existing `aiService.js` was not replaced or modified; the Feasibility Agent continues to use the shared `runAgent` and configured provider service.

## Verification actually run

- Focused Feasibility Agent suite: **14 passed, 0 failed**.
- Full server unit suite: `npm test` — **364 passed, 0 failed**.
- Syntax checks for all three modified JavaScript files: passed.
- The automated agent tests use stand-in AI responses to test schemas, deterministic validation, prompt construction, and retry wiring. They are not genuine Gemini calls.
- Genuine Gemini execution and MongoDB persistence are not claimed as tested in this environment.

## Phase status

**Phase 1 implementation and unit verification completed.** Phase 2 is recorded below; do not proceed to Phase 3 until the user approves.


# Milestone 2 — Phase 2: Scope Definition Agent

## Objective

Audit, harden and test only the existing Scope Definition Agent while preserving the completed Feasibility Agent and all other application functionality.

## Existing implementation confirmed

The Scope Definition Agent already has its own prompt, input/output validation, verdict gating, and execution through the shared `agentRunner`/existing `aiService`. It consumes a validated Feasibility result and real project/team context. It does not define a scope when feasibility is `too_vague` or `not_feasible`, or when the time budget is unknown/too small. For defined scopes, it requires project objectives, target users, MVP and stretch features, out-of-scope items, measurable success criteria, assumptions, constraints, and feasibility alignment. MVP effort is constrained to 60–80% of available team hours (target 70%), with at least 15% reserved for integration, testing and documentation; all totals are checked by code.

## Review finding and correction

Before this phase, `checkInput()` checked that capacity values were numeric but did not verify that the total hours and the supplied `timeBudget` were consistent with the Stage 1 team values. A caller could therefore supply an inflated total or forged budget and potentially obtain a scope that exceeded the actual team capacity.

Changes made:
- `server/agents/scopeAgent.js`: reject negative capacity values; verify `totalCapacityHours === weeklyCapacityHours × totalWeeks`; verify `capacityKnown` is consistent with weeks and weekly capacity; and verify the supplied `timeBudget` exactly matches the deterministic `timeBudget()` calculation.
- `server/test/scopeAgent.test.js`: added regression coverage for altered total capacity, forged total/MVP budget values, negative weekly capacity, and inconsistent `capacityKnown`.
- `README.md` and this handover: record Phase 2 changes and verification boundary.

No changes were made to Feasibility, Technology Stack, Timeline, orchestration, persistence, APIs, or frontend. The existing `aiService.js` was not modified or replaced. No Milestone 3 features were added.

## Verification actually run

- Focused Scope Agent suite: **30 passed, 0 failed**.
- Full server unit suite: `npm test` — **365 passed, 0 failed**.
- Tests use stand-in responses for agent logic and do not count as genuine Gemini integration tests.
- Genuine Gemini execution and MongoDB persistence were not run in this workspace.

## Phase status

**Phase 2 implementation and unit verification completed.** Await user approval before starting Phase 3 — Technology Stack Recommendation Agent.

# Milestone 2 — Phase 4: Timeline Planning Agent

## Objective

Verify only the existing Timeline Planning Agent against the Milestone 2 timeline requirements, preserving Feasibility, Scope and Technology Stack and all other application functionality.

## Audit result

The existing `server/agents/timelineAgent.js` and `server/prompts/timeline.js` already implement the required fourth independent agent. It receives the original project context, validated Feasibility/Scope/Technology Stack outputs, and Stage 1 team-member/capacity information. `timelineConstraints()` derives the authoritative constraints in code; `checkInput()` revalidates upstream outputs and team capacity; `validate()` checks the structured week-by-week result; and `run()` uses the existing shared `agentRunner` / `aiService` with bounded corrective retries.

The deterministic validator enforces:
- Every project week is represented exactly once, in order.
- Every task has a title, description, phase, valid category, estimated hours, deliverable and one real `assigneeMemberId` from the Stage 1 team.
- Per-member weekly allocation, total weekly team allocation and whole-project hours never exceed declared capacity.
- No task is assigned to a nonexistent member; zero-capacity members cannot be assigned work through the per-member cap.
- Dependencies must exist, cannot point to the task itself or a later week, cannot repeat, and cannot form cycles.
- MVP features receive development tasks and minimum feature effort; integration, testing and documentation are present and meet the reserved minimum hours.
- Milestones and completion criteria are structurally and chronologically consistent.
- Model-supplied derived totals are ignored; code computes accepted totals and summaries.

`server/services/taskMapper.js` already maps validated timeline tasks into the existing Task model shape, including student/project/blueprint IDs, blueprint version, task key, description, category, week, real member assignment, estimated hours, dependencies and deliverable. No new database fields or models were introduced in this phase.

## Files reviewed
- `server/agents/timelineAgent.js`
- `server/prompts/timeline.js`
- `server/services/taskMapper.js`
- `server/models/Task.js`
- `server/models/Blueprint.js`
- `server/test/timelineAgent.test.js`
- `server/test/helpers/timelineFixtures.js`

## Changes

No Timeline Agent source changes were necessary: the required behavior was already present in the Phase 3 baseline. This phase adds only this audit/verification record to `README.md` and `PHASE3-HANDOVER.md`. No other agent, orchestration, persistence, API or frontend behavior was changed.

## Verification actually run

- Focused Timeline Agent suite: `cd server && node --test test/timelineAgent.test.js` — **43 passed, 0 failed**.
- Full server unit suite: `cd server && npm test` — **365 passed, 0 failed**.
- All server JavaScript syntax checks — passed.
- Timeline tests are explicitly labelled stand-in tests. No genuine Gemini Timeline call, MongoDB-backed persistence test or student-interface acceptance test was performed in this phase.

## Phase status

**Phase 4 implementation already present; audit and automated unit verification completed.** Await user approval before Phase 5 — Sequential Orchestration.


## Milestone 2 — Phase 5: Sequential Orchestration (2026-11-30)

**Status: sequential orchestration implementation verified; targeted regression coverage added.**

The existing `server/services/blueprintPipeline.js` is the four-agent orchestrator used by `server/controllers/blueprintController.js` through `blueprintControllerCore.js`. The older `server/orchestrator/agentOrchestrator.js` remains the separate legacy Project Intake workflow and was not replaced.

The Phase 5 audit confirmed:
- Strict execution order: Feasibility → Scope → Tech Stack → Timeline.
- Each downstream agent input is built from the immutable stored input snapshot and the validated outputs of its required predecessors.
- Per-step status, attempt counts, invalid-output counts, timestamps, and safe error information are tracked on the Blueprint.
- Gated results stop later agents and return `needs_input`; failures mark later steps skipped and do not create Tasks.
- Each agent continues to use its independent `run()` implementation and shared bounded validation retry mechanism.
- Processing lease heartbeat, cancellation propagation, stale-worker protection, safe failure handling, and compensating cleanup are retained.

Added two regression tests in `server/test/blueprintPipeline.test.js`:
1. Assert exact validated Feasibility/Scope/Tech Stack outputs are passed to dependent agents, and the stored input snapshot remains unchanged.
2. Assert a Feasibility failure stops all downstream agent calls and creates no Tasks.

No agent prompts, AI service, database models, API contracts, frontend files, or Milestone 3 functionality were changed. Test fixtures are stand-ins and do not count as genuine Gemini integration tests.


## Milestone 2 — Phase 6: Database Persistence (2026-11-30)

**Status: persistence implementation audited and hardened; live MongoDB verification pending.**

Reviewed the existing `Blueprint` and `Task` schemas, `blueprintPersistence.js`, `taskPersistence.js`, `blueprintPipeline.js`, `blueprintControllerCore.js`, and `blueprintReadControllerCore.js`.

Confirmed existing behavior:
- Blueprint records store authenticated `studentId`, `projectId`, project title, per-project version, immutable input snapshot, four validated outputs, per-agent steps, status, failure information, timestamps, provider, and model.
- Timeline output is mapped into individual Task documents with student/project/Blueprint IDs, Blueprint version, task key, title/description, category, week, resolved team assignee, estimated hours, dependencies, and deliverable.
- Task persistence validates task fields, Blueprint association, unique task keys, dependency references, self-dependencies, cycles, and existing schema limits before writing.
- Task writes are idempotent; conflicting existing rows are rejected; partial writes are compensated; later Blueprint completion failure removes only rows created by that invocation.
- Blueprint completion atomically checks the live processing lease before storing all four outputs and completed step metadata.
- Blueprint and Task reads enforce ownership using the authenticated student ID in both database queries.

Phase 6 hardening: `server/services/taskPersistence.js` now rejects a task batch that mixes `studentId`, `projectId`, or `blueprintVersion`, even if each row has a matching Blueprint ID. Added regression coverage in `server/test/taskPersistence.test.js`. No schema/API changes were necessary.

No live MongoDB connection was available during this phase. Therefore persistence behavior is covered by deterministic unit tests, but actual MongoDB writes, unique-index creation, and end-to-end retrieval remain pending external verification. Unit fixtures are not genuine AI integration tests.


## Milestone 2 — Phase 7: API and Frontend Integration (2026-11-30)

**Status: existing API and student-facing Blueprint integration audited; focused tests passed.**

No application source changes were required because the Phase 7 integration was already present in the Phase 6 checkpoint.

Backend:
- `server/routes/projectRoutes.js` mounts authenticated `POST /:id/blueprints/run`, `GET /:id/blueprints/latest`, and `GET /:id/blueprints/:blueprintId`.
- `blueprintControllerCore.js` scopes generation to `req.student._id`, requires a submitted project and complete planning details, checks AI configuration, then calls the existing four-agent pipeline.
- `blueprintReadControllerCore.js` scopes Blueprint and Task reads by project and authenticated student, returns latest or requested version, and serializes only safe fields.
- The older Project Intake `agentOrchestrator.js` / `AgentExecution` routes remain independent.

Frontend:
- `client/src/services/api.js` exposes `blueprintApi.run`, `.latest`, and `.get`; requests include cookie credentials.
- `client/src/components/BlueprintPanel.jsx` loads latest saved Blueprint, triggers generation, polls active execution status with bounded backoff, allows manual refresh, displays per-agent status and outputs, and renders persisted Task rows.
- `client/src/pages/ProjectDetail.jsx` mounts `BlueprintPanel` for submitted projects.
- Existing Stage 1 project submission and planning details are retained.

Verification executed:
- `node --test client/test/*.test.js`: **7 passed, 0 failed**.
- `node --test server/test/blueprintController.test.js server/test/blueprintReadController.test.js`: **14 passed, 0 failed**.
- Full browser/UI and live MongoDB/Gemini acceptance are not claimed here; they remain Phase 8/9 verification items.
- No production source files, models, prompts, APIs, or Milestone 3 features were changed.


# Milestone 2 — Phase 8: End-to-End Testing (2026-11-30)

**Status: automated regression verification completed; live end-to-end acceptance remains blocked.**

## Diverse trial inputs present

`server/scripts/trialIdeas.js` contains 14 input fixtures:
1. `lost-found` — simple, feasible campus lost-and-found portal.
2. `seat-booking` — simple library seat booking.
3. `mess-sentiment` — data-dependent sentiment dashboard.
4. `self-driving` — overambitious self-driving/custom-LLM idea.
5. `national-health` — broad national hospital platform.
6. `ai-education` — vague AI education idea.
7. `smart-city` — vague smart-city idea.
8. `tulu-translation` — limited-data translation idea.
9. `two-week-shop` — project exceeding a short time budget.
10. `timetable-solver` — constraint-solving project with very limited time.
11. `rust-game` — requires skills the student lacks.
12. `zk-voting` — advanced blockchain/zero-knowledge skill gap.
13. `prompt-injection` — adversarial prompt-injection text in project fields.
14. `incomplete-profile` — incomplete planning/profile data.

These are fixtures for genuine-provider trial runs, not model outputs. The fixture `expect` arrays are rough author guesses, not ground truth.

## Verification actually run on the Phase 7 checkpoint

- `cd server && npm test`: **368 passed, 0 failed, 0 skipped**. All are deterministic unit tests; agent fixtures use stand-in responses.
- `cd client && npm test`: **7 passed, 0 failed, 0 skipped**.
- Server JavaScript syntax: **124 files checked, 0 failures**.
- `cd server && npm run test:blueprint-integration`: blocked because `MONGODB_TEST_URI` is unset and Mongoose is not installed. The safety runner confirmed no database connection or destructive operation was attempted.
- `cd server && npm run test:integration`: dependency-backed integration suites could not load because `mongoose` and `bcryptjs` are missing from this extracted environment.
- `cd client && npm run build`: Vite build could not run; the Vite executable is unavailable/permission denied.
- ZIP integrity: passed.

## Acceptance not yet demonstrated

No genuine Gemini call was made for any of the 14 fixtures. No MongoDB Blueprint/Task persistence or ownership verification was performed against a live test database. No browser-driven student UI acceptance was performed. Therefore Phase 8 is **not fully accepted** despite the unit test pass counts.

## Required external completion

On the user's development machine:
1. Run `npm ci` in both `server/` and `client/`.
2. Configure the existing Gemini provider key privately in `server/.env`.
3. Configure `MONGODB_TEST_URI` to a disposable test database only.
4. Run `npm run test:blueprint-integration` and `npm run test:integration` from `server/`.
5. Run genuine Gemini trials for all 14 fixture ideas, recording actual outputs and validation/persistence outcomes; fixture `expect` fields are not truth.
6. Verify Blueprint version records, Task rows, authenticated ownership, failure handling and the student UI.
7. Run `npm run build` from `client/`.

No application source files, database models, API contracts, prompts, or Milestone 3 features were changed during Phase 8.


## Phase 8 integration-test isolation follow-up

The first local full integration run exposed test-fixture lifecycle problems, not a reason to weaken MongoDB's unique active-run indexes:
- Acceptance test 17g now waits for its restarted Project Intake execution to reach a terminal state before test 17h inserts another execution for the same project.
- The legacy Feasibility → Scope integration suite now releases its intentionally partial Blueprint active-run lock in `afterEach`, using only that suite's isolated disposable database.
- The Project/Blueprint model suite now marks model-only fixture Blueprints terminal after verifying their pending/processing defaults, so later fixtures can test the intended unique version and Task indexes.

These are test-only changes. Production duplicate-run protections and model indexes are unchanged.
