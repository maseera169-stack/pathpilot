import { useEffect, useState } from 'react'
import {
  ArrowLeft, ArrowRight, Bot, CalendarCheck, FileText, Gauge,
  ShieldAlert, Sparkles, CheckCircle2, Clock3, RefreshCw,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../services/api'
import '../styles/milestone-three.css'

const tools = [
  {
    key: 'mentor', title: 'Path Companion', tag: 'GUIDANCE',
    description: 'Ask questions using your project context, milestones and saved project files.',
    detail: 'Project-aware chat',
    href: 'mentor', Icon: Bot,
  },
  {
    key: 'checkin', title: 'Weekly check-in', tag: 'REFLECTION',
    description: 'Record what you completed, explain blockers and agree on next steps.',
    detail: 'Structured weekly review',
    href: 'check-in', Icon: CalendarCheck,
  },
  {
    key: 'progress', title: 'Progress and plan', tag: 'DELIVERY',
    description: 'Update milestone work, review project health and consider suggested plan changes.',
    detail: 'Milestone-level tracking',
    href: 'progress', Icon: Gauge,
  },
  {
    key: 'risks', title: 'Risk review', tag: 'EARLY WARNING',
    description: 'Review blueprint risks, reported challenges and refreshed mitigation suggestions.',
    detail: 'Risk and mitigation register',
    href: 'risks', Icon: ShieldAlert,
  },
  {
    key: 'documents', title: 'Project documents', tag: 'OUTPUTS',
    description: 'Generate, preview and export project documents from your project information.',
    detail: 'Synopsis, methodology and reports',
    href: 'documents', Icon: FileText,
  },
]

export default function MilestoneThree() {
  const { id } = useParams()
  const [project, setProject] = useState(null)
  const [overview, setOverview] = useState(null)
  const [riskData, setRiskData] = useState(null)
  const [checkins, setCheckins] = useState(null)
  const [documents, setDocuments] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    const results = await Promise.allSettled([
      api(`/projects/${id}`),
      api(`/projects/${id}/progress-overview`),
      api(`/projects/${id}/risks`),
      api(`/projects/${id}/checkins`),
      api(`/projects/${id}/documents`),
    ])
    const [p, o, r, c, d] = results
    if (p.status === 'fulfilled') setProject(p.value.project)
    if (o.status === 'fulfilled') setOverview(o.value.overview)
    if (r.status === 'fulfilled') setRiskData(r.value)
    if (c.status === 'fulfilled') setCheckins(c.value)
    if (d.status === 'fulfilled') setDocuments(d.value.documents || [])
    const failed = results.find(item => item.status === 'rejected')
    if (failed) setError(failed.reason?.message || 'Some project information could not be loaded.')
    setLoading(false)
  }

  useEffect(() => { load() }, [id])

  const latestAssessment = riskData?.assessments?.[0]
  const latestDocument = [...(documents || [])].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0]
  const values = {
    mentor: 'Ready to ask',
    checkin: checkins?.activeCheckInId ? 'In progress' : `${checkins?.checkIns?.length || 0} completed`,
    progress: overview ? `${overview.overallProgress ?? 0}% complete` : 'Open roadmap',
    risks: riskData ? `${latestAssessment?.risks?.length ?? riskData.risks?.length ?? 0} identified` : 'Open risk review',
    documents: `${documents?.length || 0} saved`,
  }

  if (loading && !project) return <div className="loading-card">Preparing your project toolkit…</div>

  return <div className="page-stack milestone-three-page">
    <Link to={`/projects/${id}`} className="back-link"><ArrowLeft size={15}/> Back to project workspace</Link>
    <section className="m3-hero">
      <div className="m3-hero-copy">
        <span className="m3-kicker"><Sparkles size={14}/> MILESTONE 3 · PROJECT EXECUTION</span>
        <h2>Turn your plan into steady progress.</h2>
        <p>Use one connected workspace to get guidance, report progress, manage risks and prepare project deliverables.</p>
        <div className="m3-project-name">{project?.title || 'Your project'}</div>
      </div>
      <div className="m3-hero-art" aria-hidden="true">
        <div className="m3-orbit m3-orbit-one"/><div className="m3-orbit m3-orbit-two"/>
        <div className="m3-art-core"><CheckCircle2 size={35}/></div>
        <span className="m3-art-node node-one"><Bot size={17}/></span>
        <span className="m3-art-node node-two"><Gauge size={17}/></span>
        <span className="m3-art-node node-three"><ShieldAlert size={17}/></span>
      </div>
    </section>

    {error && <div className="alert alert-error">{error} <button className="button button-secondary" onClick={load}><RefreshCw size={13}/> Retry</button></div>}

    <section className="m3-summary-grid">
      <div className="m3-summary-card"><span>PROJECT HEALTH</span><strong>{overview?.health || project?.health || 'Not assessed'}</strong><small>{overview?.overallProgress ?? project?.overallProgress ?? 0}% overall progress</small></div>
      <div className="m3-summary-card"><span>MILESTONES</span><strong>{overview?.milestones?.length ?? 0}</strong><small>{overview?.milestones?.filter(m => m.status === 'Completed').length ?? 0} completed so far</small></div>
      <div className="m3-summary-card"><span>WEEKLY REVIEWS</span><strong>{checkins?.checkIns?.length ?? 0}</strong><small>{checkins?.activeCheckInId ? 'A check-in is in progress' : `Current project week ${checkins?.currentWeek ?? '—'}`}</small></div>
      <div className="m3-summary-card"><span>RISK SIGNALS</span><strong>{riskData?.risks?.length ?? 0}</strong><small>{riskData?.reportedChallenges?.length ?? 0} reported challenges</small></div>
    </section>

    {(latestAssessment?.summary || latestDocument) && <section className="m3-latest-grid">
      {latestAssessment?.summary && <article className="m3-latest-card">
        <span className="m3-latest-label"><ShieldAlert size={14}/> LATEST RISK REVIEW</span>
        <p>{latestAssessment.summary}</p>
        <small>{latestAssessment.risks?.length || 0} risks in the latest assessment</small>
      </article>}
      {latestDocument && <article className="m3-latest-card">
        <span className="m3-latest-label"><FileText size={14}/> LATEST SAVED DOCUMENT</span>
        <p>{latestDocument.title || 'Project document'}</p>
        <small>{latestDocument.type?.replace(/-/g, ' ') || 'Generated document'}</small>
      </article>}
    </section>}

    <div className="m3-section-heading"><div><span className="eyebrow">YOUR EXECUTION TOOLS</span><h3>Milestone 3 workspace</h3><p>Each tool uses the information already saved for this project.</p></div><span className="m3-section-count">05 TOOLS</span></div>
    <section className="m3-tools-grid">
      {tools.map(({ key, title, tag, description, detail, href, Icon }, index) => (
        <Link className={`m3-tool-card m3-tool-${key}`} key={key} to={`/projects/${id}/${href}`}>
          <div className="m3-tool-top"><span className="m3-tool-icon"><Icon size={20}/></span><span className="m3-tool-number">0{index + 1}</span></div>
          <span className="m3-tool-tag">{tag}</span>
          <h3>{title}</h3>
          <p>{description}</p>
          <div className="m3-tool-bottom"><span>{values[key]}</span><span className="m3-open-link">Open tool <ArrowRight size={15}/></span></div>
          <small className="m3-tool-detail">{detail}</small>
        </Link>
      ))}
    </section>
    <div className="m3-footnote"><CheckCircle2 size={16}/> Your project plan and recorded work stay connected across these tools.</div>
  </div>
}
