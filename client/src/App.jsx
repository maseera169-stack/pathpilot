import { Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from './components/RouteGuards.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import FacultyLayout from './layouts/FacultyLayout.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import FacultyLogin from './pages/FacultyLogin.jsx';
import Dashboard from './pages/Dashboard.jsx';
import AiMentor from './pages/AiMentor.jsx';
import NotFound from './pages/NotFound.jsx';
import Profile from './pages/Profile.jsx';
import Skills from './pages/Skills.jsx';
import Assessment from './pages/Assessment.jsx';
import AssessmentTake from './pages/AssessmentTake.jsx';
import AssessmentResult from './pages/AssessmentResult.jsx';
import Projects from './pages/Projects.jsx';
import ProjectForm from './pages/ProjectForm.jsx';
import ProjectDetail from './pages/ProjectDetail.jsx';
import FacultyDashboard from './pages/FacultyDashboard.jsx';
import FacultyStudents from './pages/FacultyStudents.jsx';
import FacultyStudentDetail from './pages/FacultyStudentDetail.jsx';
import FacultyProjects from './pages/FacultyProjects.jsx';

export default function App() {
  return (
    <Routes>
      {/* Public pages. Anyone already signed in is sent to their own portal. */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/faculty/login" element={<FacultyLogin />} />
      </Route>

      {/* Student portal: student sessions only. */}
      <Route element={<ProtectedRoute role="student" />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="/assessment" element={<Assessment />} />
          <Route path="/assessment/take/:skill" element={<AssessmentTake />} />
          <Route path="/assessment/result/:id" element={<AssessmentResult />} />
          <Route path="/projects/new" element={<ProjectForm />} />
          <Route path="/projects/:id/edit" element={<ProjectForm />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/mentor" element={<AiMentor />} />
        </Route>
      </Route>

      {/* Faculty portal: faculty sessions only (the server enforces the same on every API call). */}
      <Route element={<ProtectedRoute role="faculty" />}>
        <Route element={<FacultyLayout />}>
          <Route path="/faculty" element={<FacultyDashboard />} />
          <Route path="/faculty/students" element={<FacultyStudents />} />
          <Route path="/faculty/students/:id" element={<FacultyStudentDetail />} />
          <Route path="/faculty/projects" element={<FacultyProjects />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
