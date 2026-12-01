import { LayoutDashboard, UserRound, Sparkles, ClipboardCheck, FilePlus2, FolderKanban, Bot } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import PortalShell from './PortalShell.jsx';

// Student portal navigation.
const PORTAL = {
  key: 'student', tag: 'Student', loginPath: '/login',
  nav: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/profile', label: 'My Profile', icon: UserRound },
    { to: '/skills', label: 'Skills & Interests', icon: Sparkles },
    { to: '/assessment', label: 'Skill Assessment', icon: ClipboardCheck },
    { to: '/projects/new', label: 'Project Submission', icon: FilePlus2 },
    { to: '/projects', label: 'My Projects', icon: FolderKanban, end: true },
    { to: '/mentor', label: 'AI Mentor', icon: Bot },
  ],
  titles: [['/dashboard', 'Dashboard'], ['/profile', 'My Profile'], ['/skills', 'Skills & Interests'], ['/assessment', 'Skill Assessment'], ['/projects/new', 'Submit Project'], ['/projects', 'My Projects'], ['/mentor', 'AI Mentor']],
};

export default function AppLayout() {
  const { student } = useAuth();
  return <PortalShell portal={PORTAL} user={student} subline={student.usn} />;
}
