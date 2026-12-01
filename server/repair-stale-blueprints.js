
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'node:fs/promises';

dotenv.config();

const projectId = new mongoose.Types.ObjectId(
  '6b0a8072d4eea460f5e09507'
);

const targetIds = [
  '6b0ba4c8520c412a40e21414',
  '6b0ba70265c04abec8dca624',
].map(id => new mongoose.Types.ObjectId(id));

const backupPath = `blueprint-backup-${Date.now()}.json`;

try {
  await mongoose.connect(process.env.MONGODB_URI);

  const collection = mongoose.connection.collection('blueprints');

  // Read only the two approved records.
  const records = await collection.find({
    _id: { $in: targetIds },
    projectId,
    status: 'pending',
  }).toArray();

  if (records.length !== 2) {
    throw new Error(
      `Expected exactly 2 pending records; found ${records.length}. No changes made.`
    );
  }

  // Confirm that both records still have the expected unfinished steps.
  for (const record of records) {
    const agents = record.steps?.map(step => ({
      agent: step.agent,
      status: step.status,
    }));

    const expected = {
  feasibility: 'completed',
  scope: 'completed',
  techStack: 'pending',
  timeline: 'pending',
};

const actual = Object.fromEntries(
  (record.steps ?? []).map(step => [step.agent, step.status])
);

if (
  Object.keys(expected).some(agent => actual[agent] !== expected[agent]) ||
  Object.keys(actual).length !== Object.keys(expected).length
) {
  throw new Error(
    `Unexpected step state in Blueprint ${record._id}. No changes made.`
  );
}}
  

  // Save complete original documents before modifying anything.
  await fs.writeFile(
    backupPath,
    JSON.stringify(records, null, 2),
    'utf8'
  );

  console.log(`Backup created: ${backupPath}`);

  // Re-read and conditionally update only the approved records.
  for (const record of records) {
    const result = await collection.updateOne(
      {
        _id: record._id,
        projectId,
        status: 'pending',
        updatedAt: record.updatedAt,
      },
      {
        $set: {
          status: 'failed',
          errorCode: 'STALE_RUN_RECOVERED',
          errorMessage: 'This interrupted generation was closed during database recovery.',
          failedStep: record.steps?.find(
            step => ['pending', 'processing'].includes(step.status)
          )?.agent ?? null,
          completedAt: new Date(),
          'steps.$[unfinished].status': 'skipped',
        },
      },
      {
        arrayFilters: [
          { 'unfinished.status': { $in: ['pending', 'processing'] } },
        ],
      }
    );

    if (result.modifiedCount !== 1) {
      throw new Error(
        `Could not safely update Blueprint ${record._id}. Check database state before continuing.`
      );
    }
  }

  console.log('Repair completed for both approved Blueprint records.');

  const remaining = await collection.find({
    projectId,
    status: { $in: ['pending', 'processing'] },
  }).toArray();

  console.log('Remaining active Blueprints for this project:');
  console.log(JSON.stringify(
    remaining.map(r => ({
      id: r._id,
      version: r.version,
      status: r.status,
    })),
    null,
    2
  ));

} catch (error) {
  console.error('Repair stopped:', error.message);
  console.error('Check the backup file and database before retrying.');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
