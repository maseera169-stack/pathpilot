import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Compass } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

// Shared chrome for both portals: espresso header, near-black sidebar, pure-white workspace.
// portal = { key: 'student'|'faculty', tag, nav: [{to,label,icon,end?}], titles: [[pathPrefix, title]], loginPath }
export default function PortalShell({ portal, user, subline }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const mainRef = useRef(null);

  useEffect(() => {
    setOpen(false); // close the drawer after navigating
    const t = portal.titles.find(([p]) => location.pathname.startsWith(p));
    document.title = `${t ? t[1] : 'Not found'} · PathPilot`;
    mainRef.current?.focus({ preventScroll: true }); // screen-reader / keyboard users land on the new page
  }, [location.pathname, portal]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = async () => {
    setSigningOut(true);
    await logout();
    navigate(portal.loginPath, { replace: true });
  };

  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="topbar">
        <div className="brand-slot">
          <button className="icon-btn light menu-btn" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open}><Menu size={22} /></button>
          <Link to="/" className="brand-mini"><span className="logo"><Compass size={18} /></span> PathPilot</Link>
        </div>
        <div className="topbar-right">
          <span className={`portal-tag ${portal.key}`}>{portal.tag}</span>
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
            <span className="who-text"><strong>{user.name}</strong><small>{subline}</small></span>
          </div>
        </div>
      </header>

      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
        <nav>
          <div className="nav-label">{portal.key === 'faculty' ? 'Monitoring' : 'Workspace'}</div>
          {portal.nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={18} aria-hidden="true" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button className="nav-link as-button" onClick={() => setConfirming(true)}><LogOut size={18} aria-hidden="true" /> Logout</button>
        </div>
      </aside>

      <main id="main" className="workspace" tabIndex={-1} ref={mainRef}><Outlet /></main>

      {confirming && (
        <ConfirmDialog
          title="Sign out of PathPilot?"
          message="Your saved profile, skills, assessments and projects stay in your account. You can sign back in at any time."
          confirmLabel="Sign out" busy={signingOut}
          onConfirm={handleLogout} onCancel={() => !signingOut && setConfirming(false)}
        />
      )}
    </div>
  );
}
