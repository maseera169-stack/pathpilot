import { Navigate, useNavigate } from 'react-router-dom'
import { BookOpen, GraduationCap, ShieldCheck, Users } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

export default function RoleEntry() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  if (loading) return <div className="screen-loading">Preparing PathPilot…</div>
  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : user.role === 'faculty' ? '/faculty' : '/dashboard'} replace />
  const roles = [
    { id: 'student', title: 'Student', text: 'Plan your project, use AI guidance and follow your progress.', icon: GraduationCap },
    { id: 'faculty', title: 'Faculty', text: 'Review the students assigned to you and follow their work.', icon: Users },
    { id: 'admin', title: 'Administrator', text: 'Manage student and faculty accounts and create assignments.', icon: ShieldCheck },
  ]
  return <main className="role-entry"><header className="role-brand"><span className="role-brand-icon"><BookOpen size={22}/></span><div><b>PathPilot</b><small>PROJECT COMPANION</small></div></header><section className="role-intro"><span className="eyebrow">ONE WORKSPACE · THREE PERSPECTIVES</span><h1>Where would you like to begin?</h1><p>Choose your workspace to continue securely.</p></section><section className="role-cards">{roles.map(({id,title,text,icon:Icon})=><button className="role-card" key={id} onClick={()=>navigate(`/login/${id}`)}><span className="role-card-icon"><Icon size={23}/></span><span className="role-card-copy"><b>{title}</b><small>{text}</small></span><span className="role-card-arrow">→</span></button>)}</section><footer className="role-footer">PathPilot · From idea to outcome</footer></main>
}
