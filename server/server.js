import 'dotenv/config';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import Blueprint from './models/Blueprint.js';
import { recoverStaleBlueprints } from './services/blueprintRecovery.js';

const secret = process.env.JWT_SECRET;
if (!secret) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and configure it.');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && secret.length < 32) {
  console.error('JWT_SECRET must be at least 32 characters in production.');
  process.exit(1);
}

const port = process.env.PORT || 5000;
connectDB()
  .then(async () => {
    const recovery = await recoverStaleBlueprints({ BlueprintModel: Blueprint });
    if (recovery.recovered) console.warn(`Recovered ${recovery.recovered} stale Blueprint run(s) from a previous server process.`);
    return createApp().listen(port, () => console.log(`PathPilot API on :${port}`));
  })
  .catch((e) => { console.error(e.message); process.exit(1); });
