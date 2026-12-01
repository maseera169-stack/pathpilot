import { LayoutDashboard, Users, FolderKanban } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import PortalShell from './PortalShell.jsx';

// Faculty portal navigation (basic overview — advanced monitoring arrives in Milestone 4).
const PORTAL = {
  key: 'faculty', tag: 'Faculty', loginPath: '/faculty/login',
  nav: [
    { to: '/faculty', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/faculty/students', label: 'Student Directory', icon: Users },
    { to: '/faculty/projects', label: 'Submitted Projects', icon: FolderKanban },
  ],
  titles: [['/faculty/students', 'Student Directory'], ['/faculty/projects', 'Submitted Projects'], ['/faculty', 'Faculty Dashboard']],
};

export default function FacultyLayout() {
  const { faculty } = useAuth();
  return <PortalShell portal={PORTAL} user={faculty} subline={faculty.employeeId} />;
}
