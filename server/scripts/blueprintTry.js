// END-TO-END with your real data: runs Feasibility -> Scope for one of YOUR submitted projects with the real provider (Gemini),
// and stores a NEW Blueprint (outputs.feasibility and outputs.scope) in the database named by MONGODB_URI.
//   npm run blueprint:try -- <projectId> --yes       run it (writes one new Blueprint document; uses real LLM calls)
//   npm run blueprint:try -- <projectId> --show      also print the stored scope
// The project must be submitted. Find its id in the browser address bar on the project page (…/projects/<id>) or in MongoDB.
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import Project from '../models/Project.js';
import Student from '../models/Student.js';
import Blueprint from '../models/Blueprint.js';
import { getAiConfig, configProblem } from '../services/aiService.js';
import { runFeasibilityAndScope } from '../services/blueprintService.js';

const args = process.argv.slice(2);
const projectId = args.find((a) => !a.startsWith('--'));
if (!projectId) { console.error('Usage: npm run blueprint:try -- <projectId> --yes [--show]'); process.exit(1); }
if (!args.includes('--yes')) {
  console.error(`This will make real LLM calls and write a new Blueprint document for project ${projectId} to the database in MONGODB_URI.\nRun again with --yes to continue.`);
  process.exit(1);
}
const problem = configProblem(getAiConfig());
if (problem) { console.error(`✗ ${problem}`); process.exit(2); }

try {
  await connectDB();
  const project = mongoose.isValidObjectId(projectId) ? await Project.findById(projectId) : null;
  if (!project) throw new Error('Project not found in this database.');
  const student = await Student.findById(project.studentId);
  console.log(`Project "${project.title}" (${project.status}); running Feasibility then Scope…`);
  const bp = await runFeasibilityAndScope({ student, projectId });
  const doc = await Blueprint.findById(bp._id).lean();
  console.log(`\nBlueprint ${doc._id} version ${doc.version} status=${doc.status} provider=${doc.provider} model=${doc.model}`);
  for (const s of doc.steps) console.log(`  ${s.agent.padEnd(12)} ${s.status.padEnd(10)} calls=${s.attempts} invalid=${s.invalidOutputs}${s.errorCode ? `  ${s.errorCode}: ${s.errorMessage}` : ''}`);
  const f = doc.outputs.feasibility, sc = doc.outputs.scope;
  if (f) console.log(`\nfeasibility: ${f.verdict} (score ${f.feasibilityScore})`);
  if (sc) {
    console.log(`scope: ${sc.scopeStatus}${sc.aiGenerated ? '' : ' (no LLM call: declined by the feasibility gate)'}`);
    if (sc.scopeStatus === 'defined') console.log(`  MVP ${sc.mvpFeatures.length} features, ${sc.timeAllocation.mvpHours}h = ${sc.timeAllocation.mvpPercent}% of ${sc.timeAllocation.totalAvailableHours}h; stretch ${sc.stretchFeatures.length}; out-of-scope ${sc.outOfScope.length}; success criteria ${sc.successCriteria.length}`);
    else console.log(`  ${sc.explanation}`);
    if (args.includes('--show')) console.log(JSON.stringify(sc, null, 2));
  }
  console.log(`\nCheck it in MongoDB: collection "blueprints", _id ${doc._id}, field outputs.scope`);
  process.exitCode = doc.steps.some((s) => s.status === 'failed') ? 1 : 0;
} catch (e) {
  console.error(`✗ ${e.code || e.name}: ${e.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
