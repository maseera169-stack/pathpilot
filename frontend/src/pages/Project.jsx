
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  FileText,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Target,
  TriangleAlert
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { api, json } from '../services/api'

export default function Project() {
  const { id } = useParams()

  const [project, setProject] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [planning, setPlanning] = useState(false)
  const [planError, setPlanError] = useState('')
  const [expanded, setExpanded] = useState('')
  const [notice, setNotice] = useState('')

  const blueprint = project?.blueprint

  async function load() {
    try {
      const p = await api(`/projects/${id}`)
      setProject(p.project)
      setPlanError(p.project.planningError || '')
      return p.project
    } catch (e) {
      setError(e.message)
      return null
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load().then(p => {
      if (p?.planningStatus === 'pending') {
        generate()
      }
    })
  }, [id])

  async function generate() {
    const retry = project?.planningStatus === 'partial'

    if (
      blueprint &&
      !retry &&
      !window.confirm(
        'Replace the current project brief with a newly generated version?'
      )
    ) {
      return
    }

    setPlanning(true)
    setPlanError('')

    try {
      await api(
        retry
          ? `/projects/${id}/plan/retry`
          : `/projects/${id}/plan`,
        json(
          'POST',
          retry ? {} : { confirmReplace: !!blueprint }
        )
      )

      await load()
    } catch (e) {
      setPlanError(e.message)
      await load()
    } finally {
      setPlanning(false)
    }
  }

  if (loading) {
    return <div className="loading-card">Opening your project…</div>
  }

  if (error && !project) {
    return <div className="alert alert-error">{error}</div>
  }

  if (!project) return null

  return (
    <div className="page-stack">
      <Link to="/" className="back-link">
        <ArrowLeft size={15} />
        All projects
      </Link>

      {error && <div className="alert alert-error">{error}</div>}

      {notice && (
        <div className="alert alert-success">
          {notice}
          <button onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}

      <section className="project-hero">
        <div className="project-hero-copy">
          <span className="story-kicker">
            <span className="status-dot" />
            {project.status || 'Project workspace'}
          </span>

          <h2>{project.title}</h2>
          <p>{project.idea}</p>

          <div className="hero-meta">
            <span>
              <Target size={14} />
              {project.domain || 'Academic project'}
            </span>

            <span>
              <Clock3 size={14} />
              {project.overallProgress || 0}% complete
            </span>
          </div>
        </div>
      </section>

      <div className="project-layout">
        <div className="project-main">
          <div className="section-heading">
            <div>
              <span className="eyebrow">PROJECT DESIGN BRIEF</span>
              <h2>The thinking behind your project</h2>
            </div>

            {blueprint && (
              <span className="badge badge-green">
                <Check size={13} />
                Ready
              </span>
            )}
          </div>

          {!blueprint ? (
            <div className="empty-card blueprint-empty">
              <div className="empty-icon">
                <Sparkles size={22} />
              </div>

              <h3>Build a clear path forward</h3>

              <p>
                Shape the problem, test the approach and establish a
                practical direction before development begins.
              </p>

              {planError && (
                <div className="alert alert-error">{planError}</div>
              )}

              <button
                className="button button-primary"
                onClick={generate}
                disabled={planning}
              >
                {planning ? (
                  <>
                    <span className="spinner" />
                    Planning your project…
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    {project.planningStatus === 'partial'
                      ? 'Resume blueprint generation'
                      : 'Generate blueprint'}
                  </>
                )}
              </button>

              <small className="muted">
                Uses your profile and project idea · Groq AI
              </small>
            </div>
          ) : (
            <div className="blueprint-card blueprint-sections">
              <Accordion
                title="Feasibility & readiness"
                id="feasibility"
                expanded={expanded}
                setExpanded={setExpanded}
              >
                <p>{blueprint.feasibility?.technicalFeasibility}</p>

                <div className="mini-stats">
                  <span>
                    <small>Complexity</small>
                    <b>{blueprint.feasibility?.complexity || '—'}</b>
                  </span>

                  <span>
                    <small>Difficulty</small>
                    <b>{blueprint.feasibility?.expectedDifficulty || '—'}</b>
                  </span>

                  <span>
                    <small>Time estimate</small>
                    <b>
                      {blueprint.feasibility?.timeEstimateWeeks || '—'} weeks
                    </b>
                  </span>
                </div>

                <Bullet
                  title="Challenges"
                  items={blueprint.feasibility?.challenges}
                />
              </Accordion>

              <Accordion
                title="Problem definition"
                id="scope"
                expanded={expanded}
                setExpanded={setExpanded}
              >
                <p>{blueprint.problemStatement}</p>

                <Bullet title="Objectives" items={blueprint.objectives} />
                <Bullet title="Core features" items={blueprint.coreFeatures} />
                <Bullet
                  title="Project boundaries"
                  items={blueprint.boundaries}
                />
              </Accordion>

              <Accordion
                title="Technical approach"
                id="technology"
                expanded={expanded}
                setExpanded={setExpanded}
              >
                <div className="recommendation-list">
                  {Object.entries(blueprint.technology || {})
                    .filter(([key]) => key !== 'recommendations')
                    .map(([key, val]) => (
                      <div className="recommendation" key={key}>
                        <span>
                          {key.replace(/([A-Z])/g, ' $1')}
                        </span>

                        <b>
                          {Array.isArray(val)
                            ? val.map(x => x.name).join(', ')
                            : typeof val === 'object'
                              ? val?.name
                              : val}
                        </b>

                        <small>
                          {Array.isArray(val)
                            ? val.map(x => x.reasoning).join(' ')
                            : typeof val === 'object'
                              ? val?.reasoning
                              : ''}
                        </small>
                      </div>
                    ))}
                </div>

                <Bullet
                  title="Why this stack"
                  items={(blueprint.technology?.recommendations || []).map(
                    x => `${x.name}: ${x.reasoning}`
                  )}
                />
              </Accordion>

              <Accordion
                title="Constraints to plan for"
                id="risks"
                expanded={expanded}
                setExpanded={setExpanded}
              >
                <div className="risk-list">
                  {(blueprint.risks?.risks || []).map((r, i) => (
                    <div className="risk-item" key={i}>
                      <div>
                        <TriangleAlert size={15} />
                        <b>{r.description}</b>
                        <span className="badge badge-orange">
                          {r.severity}
                        </span>
                      </div>

                      <p>{r.mitigation}</p>

                      <small>
                        {r.category} · Likelihood: {r.probability}
                      </small>
                    </div>
                  ))}
                </div>
              </Accordion>

              <button
                className="button button-secondary regen-button"
                onClick={generate}
                disabled={planning}
              >
                <RefreshCw size={14} />
                {planning
                  ? 'Regenerating…'
                  : project.planningStatus === 'partial'
                    ? 'Resume replacement'
                    : 'Regenerate blueprint'}
              </button>

              {planError && (
                <div className="alert alert-error">{planError}</div>
              )}
            </div>
          )}
        </div>

        <section className="project-action-hub">
          <div className="section-heading">
            <div>
              <span className="eyebrow">WORK AREAS</span>
              <h2>Move the project forward</h2>
              <p className="muted">
                Each area has its own workspace. Open the one that
                matches what you need to do next.
              </p>
            </div>
          </div>

          <div className="project-action-grid">
            <Link
              className="project-action-card action-checkin"
              to={`/projects/${id}/check-in`}
            >
              <span className="project-action-icon">
                <Clock3 size={20} />
              </span>
              <b>Weekly Check-in</b>
              <small>
                Log what moved ahead, what slowed you down and what comes next.
              </small>
              <span className="project-action-link">
                Write this week’s update <ArrowRight size={14} />
              </span>
            </Link>

            <Link
              className="project-action-card action-progress"
              to={`/projects/${id}/progress`}
            >
              <span className="project-action-icon">
                <Target size={20} />
              </span>
              <b>Progress Overview</b>
              <small>
                See completed work, current momentum and items that need attention.
              </small>
              <span className="project-action-link">
                Review project movement <ArrowRight size={14} />
              </span>
            </Link>

            <Link
              className="project-action-card action-documents"
              to={`/projects/${id}/documents`}
            >
              <span className="project-action-icon">
                <FileText size={20} />
              </span>
              <b>Document Studio</b>
              <small>
                Prepare a synopsis, methodology or progress document from your project.
              </small>
              <span className="project-action-link">
                Create a document <ArrowRight size={14} />
              </span>
            </Link>

            <Link
              className="project-action-card action-risks"
              to={`/projects/${id}/risks`}
            >
              <span className="project-action-icon">
                <TriangleAlert size={20} />
              </span>
              <b>Risk Review</b>
              <small>
                Identify possible blockers and review practical ways to reduce their impact.
              </small>
              <span className="project-action-link">
                Explore project risks <ArrowRight size={14} />
              </span>
            </Link>

            <Link
              className="project-action-card action-plan"
              to={`/projects/${id}/adjust-plan`}
            >
              <span className="project-action-icon">
                <RefreshCw size={20} />
              </span>
              <b>Plan Revision</b>
              <small>
                Rework priorities and timing when the project takes a different direction.
              </small>
              <span className="project-action-link">
                Review the plan <ArrowRight size={14} />
              </span>
            </Link>

            <Link
              className="project-action-card action-companion"
              to={`/projects/${id}/mentor`}
            >
              <span className="project-action-icon">
                <MessageCircle size={20} />
              </span>
              <b>Path Companion</b>
              <small>
                Talk through a technical choice, an obstacle or the next decision for this project.
              </small>
              <span className="project-action-link">
                Start a project conversation <ArrowRight size={14} />
              </span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}

function Accordion({ title, id, expanded, setExpanded, children }) {
  const open = expanded === id

  return (
    <section className={`accordion ${open ? 'accordion-open' : ''}`}>
      <button
        className="accordion-toggle"
        onClick={() => setExpanded(open ? '' : id)}
        aria-expanded={open}
      >
        <span>{title}</span>
        <ChevronDown size={17} />
      </button>

      {open && (
        <div className="accordion-body">
          {children}
        </div>
      )}
    </section>
  )
}

function Bullet({ title, items = [] }) {
  if (!items?.length) return null

  return (
    <div className="bullet-block">
      <h4>{title}</h4>
      <ul>
        {items.map((x, i) => (
          <li key={i}>
            {typeof x === 'string' ? x : JSON.stringify(x)}
          </li>
        ))}
      </ul>
    </div>
  )
}
