# PathPilot Blueprint local verification setup

This guide is for running the real MongoDB-backed Blueprint tests on the developer's machine. It does not require sharing database passwords or AI keys in chat.

## 1. Use a local development copy

Extract the latest checkpoint ZIP into a new project folder. Keep the previous ZIP files as backups. Do not copy `node_modules` from another project version.

Open PowerShell (Windows) or a terminal (macOS/Linux) at the project root.

## 2. Install locked dependencies

Run the commands separately so an error is easy to identify:

```powershell
cd server
npm ci
npm run verify:deps
```

Then install the frontend packages:

```powershell
cd ../client
npm ci
npm test
npm run build
```

If `npm ci` fails with `EAI_AGAIN`, `ENOTFOUND`, `ETIMEDOUT`, or a registry DNS/network error, the issue is connectivity to the npm registry, not a test assertion. Check internet access, VPN/proxy settings, and the configured npm registry, then retry. Do not delete `package-lock.json` or replace `npm ci` with an unpinned install.

## 3. Start a dedicated local MongoDB test service

Install/start MongoDB Community Server locally, or use an explicitly disposable test cluster. Do not use the production database. For a local MongoDB server listening on the default port, the test URI can be:

```text
mongodb://127.0.0.1:27017/pathpilot_integration
```

The harness creates a uniquely named database under this server for each integration test file and drops only that generated database at teardown. The base URI must still name a clearly disposable database.

## 4. Configure server environment locally

Copy `server/.env.example` to `server/.env`. Keep `.env` private and do not commit or upload it. Add/update these settings using local values:

```dotenv
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/pathpilot
MONGODB_TEST_URI=mongodb://127.0.0.1:27017/pathpilot_integration
JWT_SECRET=replace-with-a-random-test-secret-at-least-32-characters
LLM_PROVIDER=gemini
GEMINI_API_KEY=
```

The four-agent MongoDB integration test uses a local fake AI provider, so it does **not** consume Gemini quota and does not need `GEMINI_API_KEY`. A real key is required only for a separate live-provider check. Never paste secrets into chat or put them in the ZIP.

## 5. Run the real MongoDB-backed suites

From `server/`:

```powershell
npm run test:blueprint-integration
```

This runner checks Mongoose, verifies that the test target is separate and disposable, probes MongoDB, and then runs the three real MongoDB suites serially:

- Blueprint and Task persistence/indexes/idempotency/cleanup
- Authenticated four-agent API pipeline using a local fake provider
- Expired, active, and concurrent stale-lease recovery

The harness drops the unique generated database after each suite. If teardown reports an error, inspect MongoDB and remove only the exact generated `pathpilot_test_<timestamp>_<suffix>` database after confirming it is disposable.

Then run the complete server suite:

```powershell
npm test
```

## 6. Optional real AI-provider check

Only after database tests pass, configure a valid provider key locally and run:

```powershell
npm run verify:blueprint-env
npm run check:ai
```

This makes an external provider request and may consume quota. It is separate from the fake-provider MongoDB integration suite.

## 7. What to share for troubleshooting

Share only the command name, pass/fail summary, and redacted error output. Replace host credentials, usernames, passwords, API keys, tokens, and full connection strings with `[REDACTED]`. Never share `.env`.
