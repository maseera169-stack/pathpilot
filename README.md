# PathPilot — consolidated Phase 3 Blueprint handover

## Current Phase 3 status

The four-agent Blueprint implementation is present: Feasibility → Scope → Tech Stack → Timeline, with validated outputs, Blueprint persistence, Timeline-to-Task mapping and persistence, authenticated student-owned generation/read APIs, frontend generation/status/results/task display, bounded status polling, duplicate-run protection, lease heartbeat/recovery, stale-worker compare-and-set protection, provider cancellation and retry handling.

**Implementation status:** consolidated code review and dependency-free regression checks have been performed. **External verification is still pending:** this build environment has no installed server/client dependency trees, no reachable npm package cache/registry, and no MongoDB test service or project credentials. Do not treat the in-memory/stand-in tests as proof of real MongoDB behavior or live Gemini response quality.

## Latest consolidated review fixes

- Imported the lifecycle helpers actually used by `test/integration/helpers.js`; without these imports the MongoDB harness would fail during setup with `ReferenceError` once the database test path was reached.
- Updated MongoDB persistence integration expectations to include `createdTaskKeys`, which is part of the current idempotent persistence result contract.
- Made persistence fixture Blueprints terminal by default so multiple test records do not collide with the partial unique index that allows only one `pending`/`processing` Blueprint per project.
- Added a real-MongoDB integration scenario for the partial unique active-Blueprint index: a second active record must be rejected, while a new run is allowed after the prior record becomes terminal.

## Verification commands

From `server/` after installing locked dependencies and configuring a dedicated disposable `MONGODB_TEST_URI`:

```bash
npm ci
npm run verify:deps
npm run test:blueprint-integration
npm test
```

From `client/`:

```bash
npm ci
npm test
npm run build
```

The focused Blueprint integration runner uses a local stand-in AI provider and does not require a paid Gemini key. A separate live-provider check requires a real key configured locally. Never share `.env`, credentials, or full MongoDB connection strings. See `server/BLUEPRINT-LOCAL-SETUP.md` and `PHASE3-HANDOVER.md`.

---

## Latest Blueprint checkpoint — Stage 3.5B.26

Final Blueprint completion now uses an atomic compare-and-set update that requires the worker to still own an unexpired processing lease. The four validated outputs, completed step states, completion timestamp, and lease release are committed together. If stale recovery wins first, the final write is rejected and the pipeline does not overwrite the recovered status.

Focused verification: `cd server && node --test test/blueprintPersistence.test.js test/blueprintPipeline.test.js test/taskPersistence.test.js` (**39 passed**). Full `npm test`: **196 passed, 5 test files could not load because Mongoose is not installed**. Live MongoDB/Gemini verification remains pending. See `PHASE3-HANDOVER.md` for exact scope and results.

## Latest Blueprint integration checkpoint — Stage 3.5B.22
- The MongoDB integration test harness now creates a unique disposable database name, verifies the actual connected database before setup, and initializes Blueprint/Task indexes.
- Teardown reports cleanup errors and drops only the database whose name matches the harness allocation; setup failures also trigger cleanup.
- Run focused lifecycle checks: `cd server && node --test test/harnessLifecycle.test.js test/blueprintIntegrationRunner.test.js`.
- Run real database verification only after installing dependencies and configuring a separate disposable `MONGODB_TEST_URI`: `cd server && npm ci && npm run test:blueprint-integration`.
- This checkpoint has not passed live MongoDB or genuine Gemini verification.

# PathPilot — Phases 1–5

Phase 1: design system, responsive shell, protected routing, register / login / logout.
Phase 2: profile editing, skills / languages / interests with proficiency levels, project-experience text, and real profile-completion on the Dashboard.

Phase 4: Project Intake agent, orchestrator, provider-agnostic LLM service, execution history and the AI Mentor page.

## Run
1. `cd server && cp .env.example .env` — set `JWT_SECRET` (and `MONGODB_URI` if not local). `npm install && npm run dev`
2. `cd client && npm install && npm run dev` — open http://localhost:5173

## Notes
- JWT is stored in an httpOnly cookie (not localStorage); the Vite dev server proxies `/api` so the cookie is same-origin.
Phase 3: project submission (draft / submit), My Projects, project detail, and real project data on the Dashboard.

- Projects: `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/:id`. Ownership is enforced in every query via the authenticated student; other students' projects return 404. Only drafts can be edited or deleted.
- `analysisStatus` stays `not_started` until the Phase 4 orchestrator exists.
- Skills are self-declared: stored as entered, never scored or verified.
- API: `GET/PUT /api/profile`, `PUT /api/profile/skills` (identity comes from the auth cookie, never from the request).
- Tests: `cd server && npm test` (validation + completion logic).
- `server/agents`, `server/orchestrator`, `server/services` are empty placeholders for Phase 4.

## Milestone 2 — Phase 2: Scope Definition Agent
- Agent: `server/agents/scopeAgent.js` (prompt in `server/prompts/scope.js`). It receives the **validated** Feasibility result and defines objective, problem, target users, MVP / stretch / out-of-scope features, measurable success criteria, assumptions, constraints and a time allocation (MVP ≈ 70% of the team's real hours). Too-vague, not-feasible or unknown-time-budget projects get a clarification / "no scope defined" result instead of an invented scope (no LLM call).
- Storage: `server/services/blueprintService.js` runs Feasibility then Scope as steps of a `Blueprint` and saves them to `outputs.feasibility` / `outputs.scope`.
- Genuine Gemini checks (run locally, need your key in `server/.env`): `npm run scope:try` (no database) and `npm run blueprint:try -- <projectId> --yes` (stores a Blueprint in your database).
- Tests: `npm test` (logic tests, stand-in model answers) and `npm run test:integration` (real database, stand-in provider).

## Latest development checkpoint

Stage 3.5B.5 adds resilient Blueprint status refresh, bounded polling, transient read retries, and protection against duplicate generation clicks while a Blueprint is already running. Stage 3.5B.7 adds opt-in MongoDB-backed Blueprint/Task integration tests. See `PHASE3-HANDOVER.md` for exact changes, tests, and environment limitations.


## Blueprint MongoDB integration tests (Stage 3.5B.7)

Run against a **dedicated test MongoDB instance**, never production:

```bash
cd server
MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run test:integration
```

The Blueprint/Task integration suite creates and drops a uniquely named test database. It checks real Mongoose persistence, unique indexes, authenticated read ownership, retry safety, and cleanup after a simulated partial insert failure. See `PHASE3-HANDOVER.md` for exact coverage and environment limitations.

## Blueprint live-verification preflight

Before running the opt-in MongoDB integration suite, configure a dedicated test environment with separate `MONGODB_URI` and `MONGODB_TEST_URI`, a test-only `JWT_SECRET`, and a valid test AI provider key. From `server/`, run:

```bash
npm ci
npm run verify:blueprint-env
npm run test:integration
npm test
```

The preflight checks configuration only; it does not connect to MongoDB or call the AI provider. The integration harness blocks production mode, refuses the same application/test database target, and blocks remote MongoDB targets unless `MONGODB_TEST_ALLOW_REMOTE=1` is explicitly set for a disposable database whose name contains `test`, `testing`, `ci`, or `integration`. Do not use production credentials or data for these tests. Install client dependencies separately with `cd client && npm ci` before running the frontend tests/build.

## Blueprint live verification status (Stage 3.5B.9)

The current build environment could not install server dependencies (registry timeout; offline npm cache missing `whatwg-url@14.2.0`) and has no MongoDB service or test credentials configured. The environment preflight correctly blocks live verification. See `server/BLUEPRINT-LIVE-VERIFICATION.md` for the exact results and safe local run sequence. MongoDB/Gemini live verification is still pending.

### Focused MongoDB-backed Blueprint integration runner

From `server/`, after installing dependencies and configuring a dedicated disposable test database:

```bash
npm run test:blueprint-integration
```

The focused runner first performs a read-only MongoDB reachability probe against `MONGODB_TEST_URI`; it then runs the three Blueprint integration suites only if the safety checks and connection probe succeed. The probe does not write to or drop the database.

This command checks that Mongoose is installed, refuses production mode, requires an explicit `MONGODB_TEST_URI` database name, and applies the existing test-database safety policy before running only the Blueprint persistence, four-agent HTTP pipeline, and stale-recovery integration suites. It uses a local stand-in LLM provider in the four-agent pipeline test; it does not require or consume a paid AI-provider key. The integration suites create and drop their own uniquely named test databases, so never configure the test URI to point at production data.

### Blueprint integration probe cleanup

The `npm run test:blueprint-integration` preflight treats failure to close its temporary MongoDB connection as a verification failure. If both connection and close operations fail, both errors are retained for diagnosis; the probe does not write to or drop the database.

### Dependency installation diagnostics (Stage 3.5B.15)

From `server/`, run `npm run verify:deps` after `npm ci`. This checks that direct dependency declarations in `package.json` match the root dependency declarations in `package-lock.json` and that every direct dependency can actually be imported. It performs no installation and makes no network requests. A directory existing under `node_modules` is not considered sufficient if its package entry point cannot load.

### Blueprint generation concurrency protection

The Blueprint model enforces at most one `pending` or `processing` Blueprint per project with a MongoDB partial unique index. A concurrent generation request receives a safe `409 BLUEPRINT_ALREADY_RUNNING` response. Before deploying this index to an existing database, audit and resolve duplicate active Blueprint records as documented in `server/BLUEPRINT-LIVE-VERIFICATION.md`.

### Stale Blueprint recovery

Blueprint generation now maintains a five-minute processing lease and renews it every 30 seconds while an AI agent is running. On server startup, expired pending/processing Blueprint runs are marked failed with a safe `STALE_RUN` message; downstream pending steps are marked skipped. Recovery does not automatically re-run AI calls. Older active records without `leaseExpiresAt` are not automatically changed and should be reviewed manually before rollout.

### Blueprint stale-recovery integration tests

The focused MongoDB-backed Blueprint test command now includes persistence, the four-agent HTTP pipeline, and stale-lease recovery:

```bash
cd server
npm ci
# Configure MONGODB_TEST_URI to a dedicated disposable MongoDB database/server.
npm run test:blueprint-integration
```

The recovery suite verifies expired-lease recovery, preservation of future (renewed) leases, and concurrent recovery idempotency. It is skipped unless `MONGODB_TEST_URI` is configured and has not been run against a live MongoDB instance in environments without the required dependency/database.

## Blueprint live database verification

For local dependency installation, a dedicated MongoDB test database, and the exact commands to run the Blueprint persistence, four-agent pipeline, and stale-recovery integration suites, see [`server/BLUEPRINT-LOCAL-SETUP.md`](server/BLUEPRINT-LOCAL-SETUP.md). The MongoDB-backed suites must be executed on a machine with server dependencies installed and a separate disposable MongoDB test service. The four-agent integration test uses a local fake AI provider; it does not require a live Gemini key.


### Blueprint task rollback and finalization safety (Stage 3.5B.21)

Task persistence now returns `createdTaskKeys` separately from all `taskKeys`. If the final Blueprint save fails, compensating cleanup deletes only Task rows created by that specific invocation; matching rows that already existed are preserved. The pipeline also clears `leaseExpiresAt` before the final Blueprint persistence call, so the completed status and released processing lease are stored together in the same final Blueprint document save.


### Stage 3.5B.22 — Blueprint lifecycle lease race protection
- Pipeline heartbeats now renew the processing lease using an atomic compare-and-set update that requires the Blueprint to remain `processing` with a non-expired lease.
- If recovery has already closed the lease, the worker stops without writing stale agent output or step state. A final lease check after each agent closes the timer-tick completion race.
- The API reports safe `409 BLUEPRINT_RUN_INTERRUPTED` or `503 BLUEPRINT_HEARTBEAT_UNAVAILABLE` responses rather than exposing internal persistence details.
- Verification: focused server tests **21/21 passed**; client tests **7/7 passed**; full server suite **187 passed, 5 unable to load** because Mongoose is not installed. Real MongoDB verification remains pending.

### Latest Blueprint lifecycle checkpoint

Stage 3.5B.23 extends the processing lease heartbeat across Timeline Task persistence. If the worker loses its lease during Task writes, it compensates only the Task rows created by that invocation and does not save stale Blueprint state over recovery. See `PHASE3-HANDOVER.md` for exact test results and the remaining real-MongoDB verification requirement.

### Stage 3.5B.24 — Abort-aware Task persistence

When a Blueprint heartbeat detects lease loss or heartbeat persistence failure, it now aborts the guarded operation. Timeline Task persistence checks that signal around each database lookup and create. If a write was already in flight when cancellation arrived, its newly created row is tracked before the cancellation check so the pipeline can compensate only that invocation's new Task rows. Existing matching Tasks are preserved. This is cooperative cancellation; it does not forcibly cancel an already-issued MongoDB operation.

Verification in this environment: focused server suite **90/90 passed**; client suite **7/7 passed**; full server suite **193 passed, 5 could not load** because Mongoose is missing. Real MongoDB integration remains pending. See `PHASE3-HANDOVER.md` for the complete record.

### Stage 3.5B.25 — Actual integration execution status

The existing integration harness was executed rather than expanded with additional mock tests. In this workspace, `npm ci --no-audit --no-fund` timed out. The dependency readiness check confirmed that package manifest and lockfile direct dependencies match, but all nine direct server dependencies are unavailable to import. The integration runner correctly stopped before database access because Mongoose and `MONGODB_TEST_URI` are unavailable. Focused server lifecycle/persistence/runner/environment tests passed **52/52** and client tests passed **7/7**. No MongoDB-backed or live AI-provider execution is claimed. On a network-enabled development machine, configure a separate disposable test database and run `npm ci`, `npm run verify:deps`, and `npm run test:blueprint-integration` from `server/`. See `PHASE3-HANDOVER.md` and `server/BLUEPRINT-LOCAL-SETUP.md`.

### Blueprint lifecycle safety

Blueprint agent-step progress, gated states, and failure states are persisted only while the worker still owns an unexpired processing lease. These intermediate writes use an atomic MongoDB compare-and-set update so recovery cannot be overwritten by a stale worker after a heartbeat succeeds. See `PHASE3-HANDOVER.md` for the Stage 3.5B.27 change and its test/verification status.

### Stage 3.5B.28 — Abort AI provider work when Blueprint lease is lost

The Blueprint heartbeat's `AbortSignal` now flows through each agent, the shared agent runner, and the AI provider client. If recovery closes a Blueprint's processing lease, the active provider `fetch` is aborted, corrective agent calls are prevented, and any transient-error retry wait is interrupted. The original lease-loss reason is preserved rather than being converted into a timeout/network error. The normal provider timeout remains distinct.

The AI retry handler also distinguishes an absent `Retry-After` response header from an explicit zero-second value. This prevents `Number(null) === 0` from unintentionally bypassing exponential backoff when a provider omits the header.

Verification: focused server suite **77/77 passed**; client suite **7/7 passed**; full server suite **201 passed, 5 could not load** because Mongoose is not installed. The MongoDB integration runner was executed and correctly stopped because `MONGODB_TEST_URI` and Mongoose are unavailable; it made no database connection or destructive operation. Real MongoDB and live AI-provider verification remain pending. See `PHASE3-HANDOVER.md` for details.


## Acceptance-readiness regression update

The pure Blueprint status helpers and shared Blueprint/Task enum constants are separated from Mongoose model initialization. The Mongoose models continue to consume and re-export the same constants, while agent and status unit tests no longer import database models just to read enum values or test pure functions.

Latest dependency-free test results from the consolidated acceptance-readiness checkpoint:
- Server: `npm test` — **360 passed, 0 failed**.
- Client: `npm test` — **7 passed, 0 failed**.
- Server JavaScript syntax checks — passed.

These are unit/regression results only. MongoDB-backed integration, Mongoose model/index verification, the Vite production build, and genuine AI-provider execution remain pending until dependencies and a dedicated test database are available.

## Phase 4A.1 — Project Intake duplicate-run race protection

The Project Intake orchestration now has a database-enforced concurrency guard. A partial unique MongoDB index allows only one `pending` or `processing` AgentExecution per project. The orchestrator still performs an early active-run check for a fast, friendly response, but it now also translates a duplicate-key collision from the index into the same safe `409 ALREADY_RUNNING` response. This closes the race where two simultaneous requests could both pass the read check and launch duplicate AI calls.

Verification in the current dependency-light workspace: `cd server && npm test` (**362 passed**); `cd client && npm test` (**7 passed**); all server JavaScript files pass `node --check`. The new simultaneous-request regression is included in the MongoDB-backed `server/test/integration/acceptance.test.js` and still requires the dedicated disposable MongoDB integration environment to execute. This is code-level hardening, not proof of a live MongoDB index build.

### Phase 4A.2 — Atomic Project Intake worker claiming

Project Intake background workers now claim a pending execution with one atomic MongoDB `findOneAndUpdate` transition to `processing`. If the same execution callback is delivered twice, only the first callback can claim it; later callbacks return without making an AI-provider call. A MongoDB-backed acceptance test triggers the same pending execution twice concurrently and asserts one successful claim and one provider call.

Verification in this workspace: server unit tests **362 passed, 0 failed**; modified-file and full server JavaScript syntax checks passed. The duplicate-worker acceptance test is included in `npm run test:integration` but remains unexecuted here because Mongoose and a dedicated disposable `MONGODB_TEST_URI` are unavailable. This is implementation and unit-test verification, not live MongoDB sign-off.


## Phase 4 — Project Intake and AI Mentor implementation status

The Phase 4 feature set defined above is implemented in this checkpoint:

- **Project Intake agent:** builds a privacy-minimised snapshot from the authenticated student's saved profile and submitted project; excludes student name, USN, email and credentials; validates the structured response before persistence.
- **Orchestrator:** verifies project ownership and submitted status, checks AI configuration, prevents concurrent active runs at the database index, creates a versioned execution record, atomically claims pending work, and updates project analysis status.
- **Provider-agnostic LLM service:** supports Gemini, OpenAI-compatible chat completions, and Anthropic messages; uses JSON output, bounded retries, request timeout/cancellation, safe provider error mapping, and does not log prompts, provider responses, or API keys.
- **Execution history:** authenticated, student-scoped list/detail endpoints; versioned records retain an input snapshot and validated output; list responses omit large/private snapshot and output fields; history is shown in the AI Mentor page.
- **AI Mentor page:** shows submitted projects, AI configuration status, run action, in-progress polling, execution history, selected historical results, and structured analysis output.

### Phase 4A.3 — Lifecycle recovery race hardening

- Stale pending executions are recovered based on their creation time; stale processing executions are recovered based on `startedAt`, not merely record creation time.
- Recovery uses a conditional update against the exact stale state and updates the parent project's status only when it actually reaps the execution.
- Worker completion now uses a conditional `processing`-state update instead of saving a stale Mongoose document. If recovery has already marked the execution failed, a late provider response cannot overwrite the terminal failure or change the project status back to completed.
- Updated the MongoDB acceptance test fixture to back-date `startedAt` for an orphaned processing execution.

### Verification status — do not confuse implementation with live acceptance

- The full Phase 4 code path and UI are present in this archive, and the lifecycle race fix is implemented.
- Static syntax checks are run on all server JavaScript files and client JavaScript/JSX files where the local Node parser supports them.
- Unit and client test suites require their npm dependencies. This extracted workspace does not include `node_modules`, so dependency-backed suites and the Vite production build cannot be truthfully reported as run here.
- MongoDB-backed acceptance tests require `npm ci` and a dedicated disposable `MONGODB_TEST_URI`. They have not been run against a live MongoDB server in this workspace.
- Genuine AI-provider verification requires the user to configure their own provider key locally. No API key is included in this ZIP and no live provider request is claimed.

Before calling Phase 4 externally accepted, run the commands in the **Phase 4 local verification** section of `PHASE3-HANDOVER.md`. Keep using a disposable test database, never the production database.

## Milestone 2 Phase 1 — Feasibility Agent gap correction

The Feasibility Agent now accepts an empty project description and/or problem statement as an unclear-intake state. These fields are passed to the existing genuine AI service so the agent can return the required `too_vague` verdict and clarifying questions, rather than rejecting the request as malformed before assessment. The project title and structural team inputs remain required. The prompt explicitly instructs the agent not to guess when project text is missing.

Verification in this workspace: `cd server && node --test test/feasibilityAgent.test.js` — **14 passed, 0 failed**; `cd server && npm test` — **364 passed, 0 failed**. These are automated unit tests using stand-in responses for agent behavior, not genuine Gemini integration tests. Live Gemini and database acceptance remain pending.

## Milestone 2 Phase 2 — Scope Definition Agent capacity-integrity hardening

The existing Scope Definition Agent already consumes the validated Feasibility result, defines project objectives/users/MVP/stretch/out-of-scope items/success criteria, and deterministically enforces the 60–80% MVP allocation band (target 70%), the integration/testing/documentation reserve, and total-hour limits. Phase 2 review found that its input validator trusted the supplied `team.totalCapacityHours` and `timeBudget` values rather than proving they still matched the Stage 1 weekly capacity and week count. The validator now recomputes the total from `weeklyCapacityHours × totalWeeks`, verifies `capacityKnown`, rejects negative capacity values, and requires the supplied time budget to exactly match the system-calculated budget. This prevents an altered input snapshot from inflating the hours available to the scope generator.

Verification in this workspace: `cd server && node --test test/scopeAgent.test.js` — **30 passed, 0 failed**; `cd server && npm test` — **365 passed, 0 failed**. These tests use stand-in responses for deterministic agent logic; no genuine Gemini call is claimed. MongoDB and live-provider acceptance remain pending.

## Milestone 2 Phase 4 — Timeline Planning Agent verification

The existing Timeline Planning Agent was inspected and verified against the Milestone 2 requirements. It consumes validated Feasibility, Scope and Technology Stack outputs plus the Stage 1 team-member capacity snapshot. Its deterministic validator enforces real member assignments, per-member weekly hours, team weekly and total capacity, valid task categories and descriptions, MVP development coverage, integration/testing/documentation effort, and valid acyclic task dependencies. It also validates week-by-week plans, milestones and completion criteria. No Timeline Agent source changes were needed in this phase because these requirements were already implemented.

Verification in this workspace: `cd server && node --test test/timelineAgent.test.js` — **43 passed, 0 failed**; `cd server && npm test` — **365 passed, 0 failed**; server JavaScript syntax checks passed. These tests use stand-in responses for deterministic logic and retry behavior. They are not genuine Gemini integration tests. A genuine Gemini Timeline call, MongoDB persistence and student UI acceptance remain pending later phases / external verification.


## Milestone 2 — Phase 5: Sequential Orchestration

The four-agent Blueprint pipeline is wired through `server/services/blueprintPipeline.js` and invoked by the authenticated Blueprint controller. It runs Feasibility → Scope → Tech Stack → Timeline in order, constructs each downstream input from the immutable project snapshot plus the preceding validated outputs, records per-step status/attempt/error metadata, stops downstream work after a gated or failed step, and uses the existing shared agent runner for bounded validation retries. Processing leases, heartbeat cancellation, safe error messages, and task-write compensation are retained.

Phase 5 verification added explicit regression coverage that proves each agent receives only the required validated upstream outputs and that a Feasibility failure prevents all downstream calls. These are deterministic unit tests with stand-in agent responses, not genuine Gemini integration tests.


### Milestone 2 — Phase 6: Database Persistence

The existing Blueprint and Task persistence services were audited and retained. A task-batch ownership consistency guard now rejects mixed student IDs, project IDs, or Blueprint versions before any database reads/writes. Existing validation also checks Blueprint association, required Task fields, schema limits, unique task keys, and dependency references/cycles. Task writes are idempotent; partial standalone writes are compensated; newly-created rows are removed if final Blueprint completion fails. Blueprint completion uses an atomic live-lease compare-and-set and stores all four validated outputs, per-agent step metadata, status/timestamps, and provider/model metadata. The existing read API scopes both Blueprint and Task queries to the authenticated student.

Unit tests use database stand-ins. Live MongoDB persistence, indexes, and transaction behavior still require execution against a dedicated test database.


## Milestone 2 — Phase 7: API and Student UI Integration

The existing authenticated Blueprint API and student-facing UI were audited and verified. `server/routes/projectRoutes.js` exposes authenticated project-scoped routes to run a Blueprint, retrieve the latest Blueprint, and retrieve a specific Blueprint version. The run controller enforces project ownership, submitted status, planning completeness, and AI configuration before starting the four-agent pipeline. Read queries are scoped to the authenticated student and project, and response serializers omit private input snapshots and internal provider diagnostics.

On the client, `blueprintApi` calls the project-scoped endpoints with cookie credentials. `BlueprintPanel` is mounted in `ProjectDetail` for submitted projects and displays per-agent progress, validated outputs, generated Task rows, errors, polling, and manual refresh. The older Project Intake AI Mentor workflow remains separate and unchanged.

Phase 7 focused verification: all 7 client tests passed; 14 Blueprint controller/read-controller tests passed. Full browser-driven acceptance and live MongoDB/Gemini verification remain part of Phase 8/9, not claimed by these tests.


## Milestone 2 — Phase 8: End-to-End Acceptance Testing

**Status: automated regression suites passed; genuine Gemini + MongoDB end-to-end acceptance is blocked pending local credentials/dependencies.**

The existing `server/scripts/trialIdeas.js` contains 14 diverse project-intake fixtures covering simple/feasible ideas, ambitious ideas, vague ideas, limited data availability, insufficient time, missing student skills, prompt-injection text, and incomplete planning profiles. These are input fixtures only; their `expect` values are author estimates, not ground truth, and no fixture is represented as a real AI result.

Verification executed against this checkpoint:
- `cd server && npm test`: **368 passed, 0 failed, 0 skipped**. These are unit tests using stand-in responses; they are not genuine Gemini integration tests.
- `cd client && npm test`: **7 passed, 0 failed, 0 skipped**.
- Server JavaScript syntax: **124 files checked, 0 syntax failures**.
- ZIP integrity: passed.
- `cd server && npm run test:blueprint-integration`: blocked safely because `MONGODB_TEST_URI` is not configured and Mongoose is not installed. The runner confirmed that no database connection or destructive operation was attempted.
- `cd server && npm run test:integration`: could not load dependency-backed integration suites because packages including `mongoose` and `bcryptjs` are not installed.
- `cd client && npm run build`: could not execute because the Vite binary is unavailable/permission denied in this extracted environment.

No genuine Gemini calls were made, no real MongoDB records were created or inspected, and no browser-driven student UI acceptance was performed in this workspace. Therefore the 14 scenarios are prepared but have **not** been executed as real AI end-to-end tests. Do not treat Phase 8 as fully accepted until the local run below is completed.

### Required local Phase 8 run

1. Install dependencies separately in `server/` and `client/` with `npm ci`.
2. Configure Gemini credentials privately in `server/.env`; never share the key.
3. Configure `MONGODB_TEST_URI` to a dedicated disposable MongoDB database. Do not use production.
4. Run the Blueprint MongoDB integration runner and the server integration suite.
5. Execute genuine Gemini calls for the 14 `trialIdeas.js` cases through a controlled trial runner or the existing real-provider scripts, recording actual verdicts and outcomes without treating fixture expectations as truth.
6. Verify saved Blueprint versions and Task rows in the test database, including student ownership and failure cases.
7. Run the client production build and manually verify generation, progress, results, Tasks and history in the student UI.

No application source code was changed in Phase 8; only this verification record and the handover were updated.


## Phase 8 integration-test isolation follow-up

The first local full integration run exposed test-fixture lifecycle problems, not a reason to weaken MongoDB's unique active-run indexes:
- Acceptance test 17g now waits for its restarted Project Intake execution to reach a terminal state before test 17h inserts another execution for the same project.
- The legacy Feasibility → Scope integration suite now releases its intentionally partial Blueprint active-run lock in `afterEach`, using only that suite's isolated disposable database.
- The Project/Blueprint model suite now marks model-only fixture Blueprints terminal after verifying their pending/processing defaults, so later fixtures can test the intended unique version and Task indexes.

These are test-only changes. Production duplicate-run protections and model indexes are unchanged.
