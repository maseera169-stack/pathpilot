import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Check, Clock3, FileText, TriangleAlert } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../services/api'

export default function FacultyProject() {
  const { id } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async (quiet = false) => {
    try { const result = await api(`/faculty/projects/${id}`); setData(result); setError('') }
    catch (e) { if (!quiet) setError(e.message) }
  }, [id])
  useEffect(() => {
    load()
    const timer = window.setInterval(() => load(true), 30000)
    return () => window.clearInterval(timer)
  }, [load])



  if (error && !data) return <div className="alert alert-error">{error}</div>
  if (!data) return <div className="loading-card">Loading project report…</div>
  const { project, milestones = [], progressUpdates = [], riskAssessments = [], planSuggestions = [], weeklyCheckIns = [], documents = [], agentResults = [], blueprintHistory = [], aiSummary } = data
  return <div className="page-stack">
    <Link to="/faculty" className="back-link"><ArrowLeft size={15}/> Assigned projects</Link>
    {error && <div className="alert alert-error">{error}</div>}
    <div className="faculty-welcome"><div><span className="eyebrow">{project.student?.name || project.student?.email || 'Student'} · STUDENT PROJECT REVIEW</span><h2>{project.title}</h2><p>{project.idea}</p></div><div className="faculty-mark"><span>{project.overallProgress || 0}%</span></div></div>
    <div className="faculty-detail-grid"><section className="form-card"><div className="side-card-heading"><div><div className="eyebrow">AI-GENERATED SUMMARY</div><small className="muted">A read-only view of the student’s latest project activity and decisions.</small></div><span className="badge badge-green">Read-only view</span></div><p className="summary-copy">{aiSummary}</p>{data.summaryStale && <small className="muted">The AI service could not refresh this summary; showing the previous version.</small>}{data.summaryGeneratedAt && <small className="muted">Last updated {String(data.summaryGeneratedAt).slice(0, 10)}</small>}</section><section className="form-card"><div className="eyebrow">PROJECT HEALTH</div><h3>{project.health || 'On Track'}</h3><div className="progress-track"><span style={{ width: `${project.overallProgress || 0}%` }}/></div><p className="muted small">{project.overallProgress || 0}% overall completion</p></section></div>
    <div className="faculty-detail-grid">
      <section className="form-card"><div className="side-card-heading"><div><span className="eyebrow">AI AGENT RESULTS</span><h3>Student's AI analysis history</h3></div><span className="count-badge">{agentResults.length}</span></div>{agentResults.length ? agentResults.map((result, index) => <div className="detail-row" key={result.id || index}><div><b>{String(result.agent || 'AI agent').replaceAll('_', ' ')}</b><small>{result.status || 'Saved result'} · {result.createdAt?.slice?.(0,10) || 'Recorded'}</small><p>{result.summary || result.error || result.outputSummary || (result.result ? JSON.stringify(result.result) : 'Agent result recorded.')}</p></div></div>) : <p className="muted small">No AI agent results recorded yet.</p>}</section>
      <section className="form-card"><div className="eyebrow">PROJECT BLUEPRINT</div><h3>Student-generated blueprint</h3>{project.blueprint ? <pre className="faculty-blueprint">{typeof project.blueprint === 'string' ? project.blueprint : JSON.stringify(project.blueprint, null, 2)}</pre> : <p className="muted small">The student has not generated a blueprint yet.</p>}{blueprintHistory.length > 0 && <small className="muted">Previous blueprint versions saved: {blueprintHistory.length}</small>}</section>
      <section className="form-card"><div className="side-card-heading"><div><span className="eyebrow">GENERATED DOCUMENTS</span><h3>Project documents</h3></div><span className="count-badge">{documents.length}</span></div>{documents.length ? documents.map(document => <div className="detail-row" key={document.id}><FileText size={16}/><div><b>{document.title || document.type || 'Project document'}</b><small>{document.type || 'Document'} · {document.createdAt?.slice?.(0,10) || 'Saved'}</small></div></div>) : <p className="muted small">No documents generated yet.</p>}</section>
    </div>
    <div className="faculty-detail-grid"><section className="form-card"><div className="side-card-heading"><div><span className="eyebrow">MILESTONE STATUS</span><h3>Project plan</h3></div><span className="count-badge">{milestones.length}</span></div>{milestones.length ? milestones.map((milestone, index) => <div className="detail-row" key={milestone.id}><span className={`milestone-number ${milestone.status === 'Completed' ? 'done' : ''}`}>{milestone.status === 'Completed' ? <Check size={13}/> : index + 1}</span><div><b>{milestone.title}</b><small>Week {milestone.week} · {milestone.status} · {milestone.progress || 0}%</small><p>{milestone.deliverables?.join(' · ')}</p>{milestone.challenges && <p><TriangleAlert size={12}/> {milestone.challenges}</p>}</div></div>) : <p className="muted small">No milestones generated yet.</p>}</section>
      <section className="form-card"><div className="eyebrow">RECENT STUDENT UPDATES</div><h3>Progress reports</h3>{progressUpdates.length ? progressUpdates.map(update => <div className="detail-row" key={update.id}><span className="update-dot"><Clock3 size={14}/></span><div><b>{update.week ? `Week ${update.week}` : 'Progress check-in'}</b><small>{update.createdAt?.slice?.(0, 10) || 'Recently submitted'}</small><p>{update.summary}</p>{update.challenges && <p><TriangleAlert size={12}/> Blocker: {update.challenges}</p>}</div></div>) : <p className="muted small">No progress updates have been submitted yet.</p>}</section>
    </div>
    <div className="faculty-detail-grid">
      <section className="form-card"><div className="eyebrow">WEEKLY CHECK-INS</div><h3>Student check-in history</h3>{weeklyCheckIns.length ? weeklyCheckIns.map((item, index) => <div className="detail-row" key={item.id || index}><div><b>{item.week ? `Week ${item.week}` : 'Weekly update'}</b><small>{item.createdAt?.slice?.(0,10) || 'Saved update'}</small><p>{item.summary || item.completedWork || item.notes || 'Check-in submitted.'}</p></div></div>) : <p className="muted small">No weekly check-ins recorded yet.</p>}</section>
      <section className="form-card"><div className="eyebrow">RISK REVIEW</div><h3>Recorded risk assessments</h3>{riskAssessments.length ? riskAssessments.map((item, index) => <div className="detail-row" key={item.id || index}><div><b>{item.summary || 'Risk assessment'}</b><small>{item.createdAt?.slice?.(0,10) || 'Saved assessment'}</small><p>{(item.risks || []).map(r => `${r.severity || 'Risk'}: ${r.description}`).join(' · ')}</p></div></div>) : <p className="muted small">No risk assessments recorded yet.</p>}</section>
      <section className="form-card"><div className="eyebrow">PLAN REVISION</div><h3>Plan suggestions and decisions</h3>{planSuggestions.length ? planSuggestions.map((item, index) => <div className="detail-row" key={item.id || index}><div><b>{item.status || 'Suggestion'}</b><small>{item.createdAt?.slice?.(0,10) || 'Saved suggestion'}</small><p>{item.suggestion?.summary || item.suggestion?.rationale || 'A plan suggestion was recorded.'}</p></div></div>) : <p className="muted small">No plan revisions recorded yet.</p>}</section>
    </div>
  </div>
}
