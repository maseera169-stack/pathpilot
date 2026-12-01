import rateLimit from 'express-rate-limit';

const num = (v, d) => (Number(v) > 0 ? Number(v) : d);
const base = { standardHeaders: true, legacyHeaders: false };

// Brute-force protection for register / login (per IP).
export const authLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  max: num(process.env.AUTH_RATE_LIMIT_MAX, 20),
  message: { message: 'Too many attempts. Please try again in a few minutes.', code: 'RATE_LIMITED' },
});

// Broad safety net for every API route (per IP).
export const apiLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  max: num(process.env.API_RATE_LIMIT_MAX, 600),
  message: { message: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' },
});

// Per-student limit on starting AI runs (keyed by authenticated identity, so apply after requireAuth).
export const aiRunLimiter = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  max: num(process.env.AI_RATE_LIMIT_MAX, 15),
  keyGenerator: (req) => req.student._id.toString(),
  message: { message: 'You’ve reached the hourly limit for AI analyses. Try again later.', code: 'APP_RATE_LIMITED' },
});
