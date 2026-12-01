import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Student from '../models/Student.js';
import Faculty from '../models/Faculty.js';
import { COOKIE_NAME } from '../middleware/auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('pathpilot-dummy-password', 12);
const str = (v) => (typeof v === 'string' ? v : '');

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

const issueToken = (res, user, role = 'student') => {
  const token = jwt.sign({ id: user._id, role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
  res.cookie(COOKIE_NAME, token, cookieOptions());
};

const publicStudent = (s) => ({
  id: s._id,
  role: 'student',
  name: s.name,
  usn: s.usn,
  email: s.email,
  department: s.department,
  semester: s.semester,
  createdAt: s.createdAt,
});

const publicFaculty = (f) => ({
  id: f._id,
  role: 'faculty',
  name: f.name,
  employeeId: f.employeeId,
  email: f.email,
  department: f.department,
  createdAt: f.createdAt,
});

export async function register(req, res) {
  const body = req.body || {};
  // Only plain strings are accepted — objects/arrays (e.g. {"$gt": ""}) are treated as missing.
  const name = str(body.name).trim(), usn = str(body.usn).trim(), email = str(body.email).trim();
  const department = str(body.department).trim(), password = str(body.password), confirmPassword = str(body.confirmPassword);
  const sem = typeof body.semester === 'number' || typeof body.semester === 'string' ? Number(body.semester) : NaN;
  const errors = {};

  if (!name) errors.name = 'Enter your full name.'; else if (name.length > 100) errors.name = 'Name is too long.';
  if (!usn) errors.usn = 'Enter your USN.'; else if (usn.length > 30) errors.usn = 'USN is too long.';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) errors.email = 'Enter a valid college email.';
  if (!department) errors.department = 'Enter your department.'; else if (department.length > 100) errors.department = 'Department is too long.';
  if (!Number.isInteger(sem) || sem < 1 || sem > 12) errors.semester = 'Semester must be between 1 and 12.';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
  else if (Buffer.byteLength(password) > 72) errors.password = 'Password is too long (maximum 72 bytes).';
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.password = 'Password must include a letter and a number.';
  if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match.';

  if (Object.keys(errors).length)
    return res.status(400).json({ message: 'Please fix the highlighted fields.', errors });

  const normEmail = email.toLowerCase();
  const normUsn = usn.toUpperCase();

  const existing = await Student.findOne({ $or: [{ email: normEmail }, { usn: normUsn }] });
  if (existing) {
    const field = existing.email === normEmail ? 'email' : 'usn';
    return res.status(409).json({
      message: 'An account with these details already exists.',
      errors: { [field]: field === 'email' ? 'This email is already registered.' : 'This USN is already registered.' },
    });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const student = await Student.create({
    name,
    usn: normUsn,
    email: normEmail,
    department,
    semester: sem,
    passwordHash,
  });

  issueToken(res, student);
  res.status(201).json({ student: publicStudent(student) });
}

export async function login(req, res) {
  const email = str(req.body?.email).trim().toLowerCase();
  const password = str(req.body?.password);
  if (!email || !password) return res.status(400).json({ message: 'Enter your email and password.' });

  const student = await Student.findOne({ email }).select('+passwordHash');
  // Always run one bcrypt compare, and use one message for unknown email / wrong password,
  // so neither the response nor its timing reveals which emails are registered.
  const matches = await bcrypt.compare(password, student ? student.passwordHash : DUMMY_HASH);
  if (!student || !matches) return res.status(401).json({ message: 'Incorrect email or password.' });

  issueToken(res, student);
  res.json({ student: publicStudent(student) });
}

export function logout(_req, res) {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
  res.json({ message: 'Signed out.' });
}

export async function facultyLogin(req, res) {
  const email = str(req.body?.email).trim().toLowerCase();
  const password = str(req.body?.password);
  if (!email || !password) return res.status(400).json({ message: 'Enter your email and password.' });

  const faculty = await Faculty.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, faculty ? faculty.passwordHash : DUMMY_HASH);
  if (!faculty || !matches || !faculty.active) return res.status(401).json({ message: 'Incorrect email or password.' });

  issueToken(res, faculty, 'faculty');
  res.json({ faculty: publicFaculty(faculty) });
}

export function me(req, res) {
  if (req.faculty) return res.json({ faculty: publicFaculty(req.faculty) });
  res.json({ student: publicStudent(req.student) });
}
