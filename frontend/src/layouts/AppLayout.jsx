import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { BookOpen, Bot, ClipboardList, LayoutDashboard, LogOut, Menu, MessageCircle, UserRound, Users, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useState } from 'react'

export default function AppLayout() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const links = user?.role === 'faculty'
    ? [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }, { to: '/faculty', label: 'Assigned students', icon: Users }, { to: '/messages', label: 'Messages', icon: MessageCircle }]
    : user?.role === 'admin'
      ? [{ to: '/admin', label: 'User management', icon: Users }, { to: '/messages', label: 'Messages', icon: MessageCircle }]
      : [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }, { to: '/profile', label: 'Skills & interests', icon: UserRound }, { to: '/projects/new', label: 'New project idea', icon: BookOpen }, { to: '/companion', label: 'Path Companion', icon: Bot }, { to: '/messages', label: 'Messages', icon: MessageCircle }]
  const title = (location.pathname === '/messages' || location.pathname === '/companion') ? (location.pathname === '/messages' ? 'People messaging' : 'Path Companion') : location.pathname.includes('/skill-assessment') ? 'Skill assessment' : location.pathname.includes('/mentor') ? 'Path Companion' : location.pathname.includes('/documents') ? 'Documentation' : location.pathname.includes('/risks') ? 'Risk management' : location.pathname.includes('/projects/') ? 'Project workspace' : location.pathname === '/profile' ? 'My profile' : 'Workspace'
  return <div className="app-shell">
    <button className="mobile-menu" onClick={() => setOpen(!open)} aria-label="Toggle navigation">{open ? <X /> : <Menu />}</button>
    {open && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><BookOpen size={19} /></div><div><strong>PathPilot</strong><span>PROJECT COMPANION</span></div></div>
      <div className="workspace-switch"><span className="switch-dot" /> PathPilot Studio <span className="chevron">⌄</span></div>
      <p className="nav-label">YOUR SPACE</p>
      <nav>{links.map(({ to, label, icon: Icon }) => <NavLink onClick={() => setOpen(false)} key={to} end={to === '/'} to={to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={17} /><span>{label}</span>{to === '/projects/new' && <span className="nav-plus">+</span>}</NavLink>)}</nav>
      {user?.role === 'student' && <><p className="nav-label nav-label-spaced">PROJECT JOURNEY</p><div className="nav-hint"><ClipboardList size={16}/><span>Ideas, decisions and deliverables<br/><small>Your next step starts here</small></span></div></>}
      <div className="sidebar-bottom"><div className="user-card"><div className="avatar">{(user?.name || user?.email || 'U')[0].toUpperCase()}</div><div className="user-copy"><strong>{user?.name || 'Welcome'}</strong><span>{user?.role || 'student'}</span></div><button className="icon-button" onClick={logout} title="Sign out"><LogOut size={16}/></button></div><div className="sidebar-foot">A clearer route from idea to outcome <span>✳</span></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div><span className="eyebrow">{title.toUpperCase()}</span><h1>{title}</h1></div><div className="topbar-right"><span className="status-pill"><span className="status-dot"/>All systems ready</span><div className="avatar avatar-small">{(user?.name || user?.email || 'U')[0].toUpperCase()}</div></div></header><div className="page-content"><Outlet /></div></main>
  </div>
}
