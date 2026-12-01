# Blueprint live verification — Stage 3.5B.9

## Result in the ChatGPT build environment

**Live verification is blocked; it has not passed.** The project source and lockfiles are present, but this environment cannot currently install the locked packages or reach a MongoDB test service.

Observed on 2026-11-30:

- Node.js: `v22.16.0`; npm: `10.9.2`.
- `npm ci --ignore-scripts --no-audit --no-fund` in `server/` timed out while attempting to reach the npm registry.
- `npm ci --offline --ignore-scripts --no-audit --no-fund` failed because the cache does not contain the locked `whatwg-url@14.2.0` tarball (`ENOTCACHED`).
- No `mongod` or `mongosh` executable is available.
- No `MONGODB_URI`, `MONGODB_TEST_URI`, `JWT_SECRET`, or `GEMINI_API_KEY` environment variable is configured.
- The preflight returned four expected blockers and made no database or AI calls.

## Tests actually executed in this stage

- `cd server && node --test test/blueprintEnvironment.test.js` — **6 passed, 0 failed**.
- `cd client && node --test test/*.test.js` — **7 passed, 0 failed**.
- `cd server && node scripts/verifyBlueprintEnvironment.js` — **blocked as expected** by missing environment configuration; no external calls were made.

The MongoDB integration suite, full server suite, frontend production build, and real Gemini request were **not run** in this stage. Do not interpret the two dependency-free test suites as proof of MongoDB or AI connectivity.

## Run this in the developer's own environment

1. Use the project copy from this checkpoint and install the exact lockfile dependencies:

   ```bash
   cd server
   npm ci
   cd ../client
   npm ci
   ```

2. Create `server/.env` locally. Do not commit or upload this file. Configure:
   - `MONGODB_URI` — the application's development database.
   - `MONGODB_TEST_URI` — a separate disposable test MongoDB target; never point this at production.
   - `JWT_SECRET` — a test-only secret of at least 32 characters.
   - `GEMINI_API_KEY` — a valid key only if running genuine Gemini verification.

3. From `server/`, run:

   ```bash
   npm run verify:blueprint-env
   npm run test:integration
   npm test
   ```

4. From `client/`, run:

   ```bash
   npm test
   npm run build
   ```

5. Perform a manual authenticated browser test with a disposable student/project: generate a Blueprint, confirm all four agent results, confirm Tasks are persisted, refresh/read the Blueprint, and verify a second student cannot access it.

The integration test harness creates a uniquely named database beneath the configured test URI and drops that database at teardown. Keep the test URI isolated. Do not provide secrets in chat; configure them locally and share only redacted command output if help is needed.

## Stage status

This checkpoint records the attempted dependency installation and verified environment blockers. It does not change production application code and does not claim live verification. Continue with actual integration fixes only after the above environment prerequisites are available.

## Stage 3.5B.16 — active-generation index rollout

Blueprint now has a partial unique index named `one_active_blueprint_per_project` on `{ projectId: 1 }`, applying only while `status` is `pending` or `processing`. This prevents concurrent active generation across multiple server processes. The existing `{ projectId: 1, version: 1 }` unique index is named `unique_blueprint_project_version`.

Before applying the new index to a database that already contains Blueprint records, audit for duplicate active records. In `mongosh`, run:

```javascript
db.blueprints.aggregate([
  { $match: { status: { $in: ["pending", "processing"] } } },
  { $group: { _id: "$projectId", count: { $sum: 1 }, blueprintIds: { $push: "$_id" } } },
  { $match: { count: { $gt: 1 } } }
]);
```

If this returns rows, review them and decide which run is genuinely active before creating the unique index. Do not blindly delete records. After resolving duplicates, create the index (or let Mongoose `model.init()` create it where automatic index creation is enabled):

```javascript
db.blueprints.createIndex(
  { projectId: 1 },
  {
    unique: true,
    name: "one_active_blueprint_per_project",
    partialFilterExpression: { status: { $in: ["pending", "processing"] } }
  }
);
```

The focused integration harness initializes model indexes against its newly created disposable test database. A live database test is still required to verify index creation and concurrent HTTP requests.
