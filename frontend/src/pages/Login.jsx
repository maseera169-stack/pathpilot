import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, Check, Sparkles } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

const emptyProfile = {
  rollNumber: '', department: '', program: '', year: '', bio: '', interests: '',
  github: '', previousProjectExperience: '', skills: [], programmingLanguages: [],
}

export default function Login() {
  const { user, login, register, authError, logout } = useAuth()
  const { role = 'student' } = useParams()
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [profile, setProfile] = useState(emptyProfile)
  const [requestFaculty, setRequestFaculty] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : user.role === 'faculty' ? '/faculty' : '/dashboard'} replace />

  const changeProfile = (key, value) => setProfile(current => ({ ...current, [key]: value }))
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true)
    try {
      if (mode === 'register') { const facultyRequest = role === 'faculty' || requestFaculty;
        await register({ name, email, password, role: facultyRequest ? 'faculty' : 'student', requestFacultyAccess: facultyRequest, profile: facultyRequest ? { universityId: profile.universityId || '' } : profile });
        if (facultyRequest) { logout(); setMode('login'); setNotice('Request submitted successfully. Your Faculty account is waiting for administrator approval. You can sign in after the administrator approves it.'); } }
      else { const signedIn = await login({ email, password, requestedRole: role }); if (signedIn.role !== role) { logout(); throw new Error(`This account is not registered as a ${role}. Please choose the correct workspace.`) } }
    } catch (e) { setError(e.message || 'The request could not be completed.') }
    finally { setBusy(false) }
  }

  const field = (label, key, props = {}) => <label className="field"><span>{label}</span><input required value={profile[key]} onChange={event => changeProfile(key, event.target.value)} {...props}/></label>

  return <div className="auth-screen"><section className="auth-story"><div className="brand brand-light"><div className="brand-mark"><BookOpen size={19}/></div><div><strong>PathPilot</strong><span>PROJECT COMPANION</span></div></div><div className="story-content"><span className="story-kicker"><Sparkles size={15}/> A BETTER WAY TO BUILD</span><h1>Make your next<br/><em>project step count.</em></h1><p>A focused workspace for planning research, reviewing progress and turning academic ideas into completed work.</p><div className="story-checks"><span><Check size={16}/> A clear project direction</span><span><Check size={16}/> Updates that stay connected</span><span><Check size={16}/> Guidance when you need it</span></div></div><div className="story-bottom">Small steps. Meaningful outcomes. <span>✳</span></div></section>
    <section className={`auth-form-wrap ${mode === 'register' ? 'auth-form-wrap-register' : ''}`}><div className={`auth-form ${mode === 'register' ? 'auth-form-register' : ''}`}><div className="auth-mobile-brand"><div className="brand-mark"><BookOpen size={19}/></div><strong>PathPilot</strong></div><span className="eyebrow">WELCOME TO PATHPILOT</span><h2>{mode === 'login' ? `Sign in as ${role.charAt(0).toUpperCase() + role.slice(1)}` : 'Create your PathPilot account'}</h2><p className="muted">{mode === 'login' ? `Access your ${role} workspace securely.` : 'Create your account with your name, university email and password. You can add academic details later if needed.'}</p>
      {authError && <div className="alert alert-error">{authError}</div>}{error && <div className="alert alert-error">{error}</div>}{notice && <div className="alert alert-success">{notice}</div>}
      <form onSubmit={submit}>
        {mode === 'register' && <label>Your name<input required maxLength={120} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Aisha Kumar"/></label>}
        {mode === 'register' && role === 'faculty' && <label>University ID<input required maxLength={80} value={profile.universityId || ''} onChange={event => changeProfile('universityId', event.target.value)} placeholder="Enter your university/staff ID"/></label>}
        <label>University email<input required type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@university.edu"/></label>
        <label>Password<input required minLength={8} maxLength={72} type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters"/></label>
        {mode === 'register' && role === 'faculty' && <div className="alert alert-warning">Your account will be submitted for administrator approval. You can sign in to the Faculty workspace after approval.</div>}
        {mode === 'register' && role === 'student' && <>
          <div className="signup-section-heading"><span>01</span><div><b>Academic details</b><small>Required to personalize project guidance</small></div></div>
          <div className="field-grid signup-profile-grid">
            {field('Roll number', 'rollNumber', { maxLength: 40, placeholder: 'e.g. 24CS102' })}
            {field('Department', 'department', { maxLength: 120, placeholder: 'e.g. Computer Science' })}
            {field('Program', 'program', { maxLength: 120, placeholder: 'e.g. B.Tech' })}
            <label className="field"><span>Academic year</span><select required value={profile.year} onChange={event => changeProfile('year', event.target.value)}><option value="">Select year</option>{[1, 2, 3, 4, 5].map(year => <option key={year} value={year}>{`Year ${year}`}</option>)}</select></label>
          </div>
          <label className="field"><span>Short bio</span><textarea required maxLength={1000} rows="2" value={profile.bio} onChange={event => changeProfile('bio', event.target.value)} placeholder="What do you enjoy learning?"/></label>

          
          <label className="field"><span>Previous project experience <small>(optional)</small></span><textarea maxLength={2000} rows="2" value={profile.previousProjectExperience} onChange={event => changeProfile('previousProjectExperience', event.target.value)} placeholder="Projects you have worked on"/></label>
          <label className="field"><span>GitHub profile <small>(optional)</small></span><input maxLength={250} value={profile.github} onChange={event => changeProfile('github', event.target.value)} placeholder="https://github.com/you"/></label>
          <label className="toggle-setting"><input type="checkbox" checked={requestFaculty} onChange={event => setRequestFaculty(event.target.checked)}/><span>Request Faculty access (requires admin approval)</span></label>
        </>}
        <button className="button button-primary button-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={16}/></button>
      </form>
      <p className="auth-toggle">{mode === 'login' ? 'New to PathPilot?' : 'Already have an account?'} <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setNotice('') }}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></p><div className="auth-note"><Link to="/">← Choose a different workspace</Link><br/><br/>Use the same sign-in page for every role. PathPilot opens the Student, Faculty or Admin workspace based on your approved account access.</div></div></section></div>
}
