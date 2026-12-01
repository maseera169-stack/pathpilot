// Verifies the REAL database your .env points at.  npm run db:check [-- --roundtrip]
//   • shows the host/database that receives data   • counts documents per collection
//   • confirms stored passwords are bcrypt hashes  • confirms unique indexes exist
//   • --roundtrip: writes a throw-away student, reads it back, deletes it
import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Student from '../models/Student.js';
import Faculty from '../models/Faculty.js';
import Project from '../models/Project.js';
import SkillAssessment from '../models/SkillAssessment.js';
import AgentExecution from '../models/AgentExecution.js';

if (!process.env.MONGODB_URI) { console.error('✗ MONGODB_URI is not set.'); process.exit(1); }
let bad = 0;
const ok = (m) => console.log(`✓ ${m}`);
const no = (m) => { bad++; console.log(`✗ ${m}`); };

await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
const info = await mongoose.connection.db.admin().serverInfo();
ok(`Connected: host=${mongoose.connection.host} database="${mongoose.connection.name}" (MongoDB ${info.version})`);
if (mongoose.connection.name === 'test') no('Database is the default "test" — add the database name to MONGODB_URI.');

const models = { Student, Faculty, Project, SkillAssessment, AgentExecution };
for (const m of Object.values(models)) await m.init();
for (const [n, m] of Object.entries(models)) console.log(`  ${n.padEnd(16)} collection "${m.collection.name}": ${await m.countDocuments()} documents`);

for (const [label, M] of [['student', Student], ['faculty', Faculty]]) {
  const docs = await M.find().select('+passwordHash').lean();
  const nonHash = docs.filter((d) => !/^\$2[aby]\$\d{2}\$/.test(d.passwordHash || ''));
  nonHash.length ? no(`${nonHash.length} ${label} record(s) do NOT hold a bcrypt hash`) : ok(`All ${docs.length} ${label} password(s) are bcrypt hashes`);
}
const idx = (await Student.collection.indexes()).filter((i) => i.unique).map((i) => Object.keys(i.key)[0]);
['email', 'usn'].every((k) => idx.includes(k)) ? ok('Unique indexes on students.email and students.usn') : no(`Missing unique student indexes (found: ${idx.join(', ') || 'none'})`);
const orphans = await Project.countDocuments({ studentId: { $nin: await Student.distinct('_id') } });
orphans ? no(`${orphans} project(s) reference a missing student`) : ok('Every project belongs to an existing student');

if (process.argv.includes('--roundtrip')) {
  const tag = `dbcheck-${Date.now()}`;
  const s = await Student.create({ name: 'DB Check', usn: tag.toUpperCase(), email: `${tag}@example.test`, department: 'Check', semester: 1, passwordHash: await bcrypt.hash('Check1234', 10) });
  const back = await Student.findById(s._id).select('+passwordHash');
  back && (await bcrypt.compare('Check1234', back.passwordHash)) ? ok('Round trip: student written, read back, password verified') : no('Round trip failed');
  await Student.deleteOne({ _id: s._id });
}
await mongoose.disconnect();
process.exit(bad ? 1 : 0);
