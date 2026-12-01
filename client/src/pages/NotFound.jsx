import { Link } from 'react-router-dom';
import { useAuth, homeFor } from '../context/AuthContext.jsx';

// Works for signed-in and signed-out visitors, inside or outside a portal shell.
export default function NotFound() {
  const { role, loading } = useAuth();
  const home = role ? homeFor(role) : '/';
  return (
    <main className="auth-form" style={{ minHeight: '100%' }}>
      <section className="card empty" style={{ maxWidth: 480 }}>
        <p className="eyebrow">Error 404</p>
        <h1>Page not found</h1>
        <p className="muted">The page you’re looking for doesn’t exist or has moved.</p>
        {!loading && <Link to={home} className="btn primary">{role ? 'Return to your dashboard' : 'Go to the home page'}</Link>}
      </section>
    </main>
  );
}
