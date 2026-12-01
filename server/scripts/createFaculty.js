// Provision a faculty account. There is deliberately no public faculty registration.
//   npm run create-faculty -- --name "Dr. A Rao" --email a.rao@college.edu --employeeId FAC001 --department "Computer Science"
// The password is read from FACULTY_PASSWORD or prompted for (hidden), so it never lands in shell history.
import 'dotenv/config';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import Faculty from '../models/Faculty.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
const fail = (m) => { console.error(`✗ ${m}`); process.exit(1); };

function promptHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

const { name, email, employeeId, department } = args;
if (!name || !email || !employeeId || !department) fail('Required: --name, --email, --employeeId, --department');
if (!process.env.MONGODB_URI) fail('MONGODB_URI is not set.');
const password = process.env.FACULTY_PASSWORD || (await promptHidden('Password (min 8 chars, letter + number): '));
if (password.length < 8 || Buffer.byteLength(password) > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
  fail('Password must be 8–72 bytes and include a letter and a number.');

await mongoose.connect(process.env.MONGODB_URI);
await Faculty.init(); // build the unique indexes BEFORE inserting, otherwise a duplicate can slip in
try {
  const faculty = await Faculty.create({ name, email, employeeId, department, passwordHash: await bcrypt.hash(password, 12) });
  console.log(`✓ Faculty created in database "${mongoose.connection.name}", collection "faculties"`);
  console.log(`  id=${faculty._id} employeeId=${faculty.employeeId} email=${faculty.email}`);
} catch (e) {
  fail(e.code === 11000 ? 'A faculty account with that email or employee ID already exists.' : e.message);
} finally {
  await mongoose.disconnect();
}
