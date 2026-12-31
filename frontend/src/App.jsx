import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './routes/ProtectedRoute'
import AppLayout from './layouts/AppLayout'
import Login from './pages/Login'
import RoleEntry from './pages/RoleEntry'
import Dashboard from './pages/Dashboard'
import Profile from './pages/Profile'
import NewProject from './pages/NewProject'
import Project from './pages/Project'
import Mentor from './pages/Mentor'
import Documents from './pages/Documents'
import Faculty from './pages/Faculty'
import Admin from './pages/Admin'
import FacultyProject from './pages/FacultyProject'
import PlanAdjustments from './pages/PlanAdjustments'
import Risks from './pages/Risks'
import SkillAssessment from './pages/SkillAssessment'
import CheckIn from './pages/CheckIn'
import Progress from './pages/Progress'
import Messages from './pages/Messages'
import Companion from './pages/Companion'
import MilestoneThree from './pages/MilestoneThree'
import { useAuth } from './contexts/AuthContext'

function Home() {
  const { user } = useAuth()
  if (user?.role === 'faculty') return <Faculty />
  if (user?.role === 'admin') return <Navigate to="/admin" replace />
  return <Dashboard />
}
export default function App() {
  return <Routes><Route path="/welcome" element={<RoleEntry />} /><Route path="/login" element={<Login />} /><Route path="/login/:role" element={<Login />} /><Route path="/" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}><Route index element={<Home />} /><Route path="dashboard" element={<ProtectedRoute roles={['student']}><Dashboard /></ProtectedRoute>} /><Route path="messages" element={<Messages />} /><Route path="companion" element={<ProtectedRoute roles={['student']}><Companion /></ProtectedRoute>} /><Route path="skill-assessment" element={<Navigate to="/profile" replace />} /><Route path="profile" element={<ProtectedRoute roles={['student']}><Profile /></ProtectedRoute>} /><Route path="projects/new" element={<ProtectedRoute roles={['student']}><NewProject /></ProtectedRoute>} /><Route path="projects/:id" element={<ProjectAccess />} /><Route path="projects/:id/milestone-three" element={<ProtectedRoute roles={['student']}><MilestoneThree /></ProtectedRoute>} /><Route path="projects/:id/mentor" element={<ProtectedRoute roles={['student']}><Mentor /></ProtectedRoute>} /><Route path="projects/:id/check-in" element={<ProtectedRoute roles={['student']}><CheckIn /></ProtectedRoute>} /><Route path="projects/:id/progress" element={<ProtectedRoute roles={['student']}><Progress /></ProtectedRoute>} /><Route path="projects/:id/risks" element={<ProtectedRoute roles={['student']}><Risks /></ProtectedRoute>} /><Route path="projects/:id/documents" element={<ProtectedRoute roles={['student']}><Documents /></ProtectedRoute>} /><Route path="projects/:id/adjust-plan" element={<ProtectedRoute roles={['student']}><PlanAdjustments /></ProtectedRoute>} /><Route path="faculty" element={<ProtectedRoute roles={['faculty']}><Faculty /></ProtectedRoute>} /><Route path="faculty/projects/:id" element={<ProtectedRoute roles={['faculty']}><FacultyProject /></ProtectedRoute>} /><Route path="admin" element={<ProtectedRoute roles={['admin']}><Admin /></ProtectedRoute>} /><Route path="*" element={<Navigate to="/" replace />} /></Route></Routes>
}

function ProjectAccess() { const { user } = useAuth(); return user?.role === 'student' ? <Project /> : <Navigate to="/faculty" replace /> }
