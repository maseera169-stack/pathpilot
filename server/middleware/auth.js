import jwt from 'jsonwebtoken';
import Student from '../models/Student.js';
import Faculty from '../models/Faculty.js';

export const COOKIE_NAME = 'pp_token';

// Identity and role always come from the verified token, never from request body/params.
// Tokens issued before roles existed carry no role and are treated as student tokens.
function readClaims(req) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return null;
  const { id, role = 'student' } = jwt.verify(token, process.env.JWT_SECRET);
  return { id, role };
}

const needSignIn = (res) => res.status(401).json({ message: 'Please sign in to continue.' });
const expired = (res) => res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
const wrongPortal = (res, who) => res.status(403).json({ message: `This area is only available to ${who} accounts.`, code: 'WRONG_ROLE' });

// Student-only routes (every existing route). A faculty token is refused here.
export async function requireAuth(req, res, next) {
  try {
    const claims = readClaims(req);
    if (!claims) return needSignIn(res);
    if (claims.role !== 'student') return wrongPortal(res, 'student');
    const student = await Student.findById(claims.id);
    if (!student) return res.status(401).json({ message: 'Account no longer exists.' });
    req.student = student;
    next();
  } catch {
    expired(res);
  }
}

// Faculty-only routes. A student token is refused here.
export async function requireFaculty(req, res, next) {
  try {
    const claims = readClaims(req);
    if (!claims) return needSignIn(res);
    if (claims.role !== 'faculty') return wrongPortal(res, 'faculty');
    const faculty = await Faculty.findById(claims.id);
    if (!faculty || !faculty.active) return res.status(401).json({ message: 'Account no longer exists or is disabled.' });
    req.faculty = faculty;
    next();
  } catch {
    expired(res);
  }
}

// For /auth/me only: resolves whichever kind of account the session belongs to.
export async function requireAnyAuth(req, res, next) {
  try {
    const claims = readClaims(req);
    if (!claims) return needSignIn(res);
    if (claims.role === 'faculty') {
      const faculty = await Faculty.findById(claims.id);
      if (!faculty || !faculty.active) return res.status(401).json({ message: 'Account no longer exists or is disabled.' });
      req.faculty = faculty;
    } else if (claims.role === 'student') {
      const student = await Student.findById(claims.id);
      if (!student) return res.status(401).json({ message: 'Account no longer exists.' });
      req.student = student;
    } else return expired(res);
    next();
  } catch {
    expired(res);
  }
}
