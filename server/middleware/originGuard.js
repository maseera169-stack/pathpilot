// Defence-in-depth against cross-site requests: the auth cookie is SameSite=Lax, and on top of that
// any state-changing request that carries an Origin header must come from our own front-end.
export function originGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  const allowed = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  if (origin && origin !== allowed) return res.status(403).json({ message: 'Request origin not allowed.' });
  next();
}
