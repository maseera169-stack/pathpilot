import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth, homeFor } from '../context/AuthContext.jsx';

function Splash() {
  return <div className="splash" role="status" aria-live="polite">Loading…</div>;
}

// role: 'student' | 'faculty'. Signed out → that portal's login. Signed in with the other role → their own home.
export function ProtectedRoute({ role = 'student' }) {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!session) return <Navigate to={role === 'faculty' ? '/faculty/login' : '/login'} replace state={{ from: location.pathname }} />;
  if (session.role !== role) return <Navigate to={homeFor(session.role)} replace />;
  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { session, loading } = useAuth();
  if (loading) return <Splash />;
  if (session) return <Navigate to={homeFor(session.role)} replace />;
  return <Outlet />;
}
