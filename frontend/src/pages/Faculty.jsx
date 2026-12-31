import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, BookOpen, Check, CircleAlert, Clock3, FolderKanban, Search, Users, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'

export default function Faculty() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [lastUpdated, setLastUpdated] = useState(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true)
    try {
      const result = await api('/faculty/dashboard')
      setData(result)
      setError('')
      setLastUpdated(new Date())
    } catch (e) { setError(e.message) }
    finally { setRefreshing(false) }
  }, [])

  useEffect(() => {
    load()
    const timer = window.setInterval(() => load(true), 30000)
    return () => window.clearInterval(timer)
  }, [load])

  const students = useMemo(() => {
    const byId = new Map()
    for (const project of (data?.projects || [])) {
      for (const student of (project.students || [])) {
        if (!student.uid) continue
        if (!byId.has(student.uid)) byId.set(student.uid, { ...student, projects: [] })
        byId.get(student.uid).projects.push(project)
      }
    }
    return [...byId.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  }, [data])

  const filteredStudents = students.filter(student => {
    const haystack = `${student.name} ${student.email} ${student.projects.map(p => `${p.title} ${p.idea}`).join(' ')}`.toLowerCase()
    return haystack.includes(query.toLowerCase())
  })

  if (error && !data) return <div className="alert alert-error">{error}<button className="button button-secondary" onClick={() => load()}>Retry</button></div>
  if (!data) return <div className="loading-card">Loading your assigned students…</div>

  return <div className="page-stack">
    <div className="faculty-welcome"><div><span className="eyebrow">FACULTY OVERVIEW</span><h2>Your student workspace</h2><p>Monitor only the students and projects assigned to your faculty account.</p></div><div className="faculty-mark"><Users size={23}/></div></div>
    <div className="stats-grid faculty-stats">
      <Stat icon={Users} label="Assigned students" value={data.summary.assignedStudents} color="blue"/>
      <Stat icon={FolderKanban} label="Assigned projects" value={data.summary.assignedProjects} color="blue"/>
      <Stat icon={BookOpen} label="In progress" value={data.summary.inProgress} color="green"/>
      <Stat icon={Check} label="Completed" value={data.summary.completed} color="green"/>
      <Stat icon={Clock3} label="Delayed" value={data.summary.delayed} color="orange"/>
      <Stat icon={CircleAlert} label="At risk" value={data.summary.atRisk} color="orange"/>
    </div>
    <div className="section-heading"><div><span className="eyebrow">YOUR STUDENTS</span><h2>Assigned student list</h2><small className="muted">Student visibility is restricted to your faculty assignments.</small></div><div className="faculty-tools"><label className="search-box"><Search size={15}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search students or projects"/></label><button className="button button-secondary" onClick={() => load()} disabled={refreshing}><RefreshCw size={14}/>{refreshing ? 'Refreshing…' : 'Refresh'}</button></div></div>
    {error && <div className="alert alert-error">{error}</div>}
    {filteredStudents.length === 0 ? <div className="empty-card"><div className="empty-icon"><Users size={22}/></div><h3>{students.length ? 'No matching students' : 'No students assigned yet'}</h3><p>{students.length ? 'Try another search.' : 'Ask your administrator to assign projects to your faculty account.'}</p></div> :
      <div className="faculty-student-list">{filteredStudents.map(student => <section className="form-card faculty-student-card" key={student.uid}>
        <div className="faculty-student-heading"><div className="student-avatar">{(student.name || 'S')[0].toUpperCase()}</div><div><h3>{student.name || 'Student'}</h3><small className="muted">{student.email}</small></div><span className="count-badge">{student.projects.length} project{student.projects.length === 1 ? '' : 's'}</span></div>
        {student.projects.map(project => project.id.startsWith('student-') ? <div className="faculty-project-card faculty-student-project" key={project.id}><div className="faculty-project-info"><span className="eyebrow">STUDENT ACCOUNT</span><h3>No project submitted yet</h3><p>This student is assigned to you. Their project will appear here when they create one.</p></div></div> : <Link className="faculty-project-card faculty-student-project" to={`/faculty/projects/${project.id}`} key={project.id}>
          <div className="faculty-project-info"><span className="eyebrow">PROJECT WORKSPACE</span><h3>{project.title}</h3><p>{project.idea}</p><div className="faculty-progress"><div className="progress-track"><span style={{ width: `${Math.max(0, Math.min(100, Number(project.overallProgress) || 0))}%` }}/></div><small>{project.overallProgress || 0}% complete</small></div></div>
          <div className="faculty-project-end"><span className={`badge ${['At Risk', 'Needs Attention'].includes(project.health) ? 'badge-orange' : 'badge-green'}`}>{project.health || 'On Track'}</span><ArrowRight size={17}/></div>
        </Link>)}
      </section>)}</div>}
    <small className="muted">Last refreshed: {lastUpdated ? lastUpdated.toLocaleTimeString() : '—'} · Dashboard checks for updates every 30 seconds while open.</small>
  </div>
}

function Stat({ icon: Icon, label, value, color }) { return <div className="stat-card"><div className={`stat-icon ${color}`}><Icon size={18}/></div><span>{label}</span><strong>{value}</strong><small>Assigned to you</small></div> }
