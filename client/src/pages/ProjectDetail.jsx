import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import BackButton from '../components/BackButton.jsx';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import PlanningCard from '../components/PlanningCard.jsx';
import BlueprintPanel from '../components/BlueprintPanel.jsx';
import { agentApi, projectApi } from '../services/api.js';

const fmt = (d) => (d ? new Date(d).toLocaleString() : '—');

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [project, setProject] = useState(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState(undefined); // undefined = loading, null = none

  useEffect(() => { projectApi.get(id).then(({ project }) => setProject(project)).catch((e) => setError(e.message)); }, [id]);

  useEffect(() => {
    if (project?.status !== 'submitted') return;
    agentApi.list({ projectId: id, limit: 1 }).then(({ executions }) => setLatest(executions[0] || null)).catch(() => setLatest(null));
  }, [project?.status, id]);

  const remove = async () => {
    setBusy(true);
    try { await projectApi.remove(id); navigate('/projects', { replace: true }); }
    catch (e) { setError(e.message); setConfirming(false); }
    finally { setBusy(false); }
  };

  const crumbs = [{ label: 'My Projects', to: '/projects' }, { label: project?.title || 'Project' }];

  return (
    <>
      <Breadcrumbs items={crumbs} />
      <header className="page-head">
        <BackButton fallback="/projects" label="Back" />
        {project && <h1>{project.title}</h1>}
      </header>

      {error && <div className="alert error" role="alert">{error}</div>}
      {!project && !error && <p className="muted" role="status">Loading…</p>}
      {location.state?.notice && project && <div className="alert success" role="status">{location.state.notice}</div>}

      {project && (
        <>
          <section className="card">
            <div className="badges"><StatusBadge value={project.status} />{project.status === 'submitted' && <StatusBadge value={project.analysisStatus} />}</div>
            <dl className="details">
              <div><dt>Domain</dt><dd>{project.domain || '—'}</dd></div>
              <div><dt>Project type</dt><dd>{project.projectType === 'team' ? 'Team' : 'Individual'}</dd></div>
              <div><dt>Created</dt><dd>{fmt(project.createdAt)}</dd></div>
              <div><dt>Last updated</dt><dd>{fmt(project.updatedAt)}</dd></div>
              {project.submittedAt && <div><dt>Submitted</dt><dd>{fmt(project.submittedAt)}</dd></div>}
            </dl>
          </section>

          <Section title="Description" text={project.description} />
          <Section title="Problem the project addresses" text={project.problemStatement} />
          <section className="card">
            <h2>Preferred technologies</h2>
            {project.preferredTechnologies.length ? <ul className="tags">{project.preferredTechnologies.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="muted">None added.</p>}
          </section>
          <Section title="Expected outcomes" text={project.expectedOutcomes} />
          <PlanningCard project={project} onSaved={setProject} />
          {project.status === 'submitted' && <BlueprintPanel project={project} />}

          <section className="card">
            <h2>AI analysis</h2>
            {project.status !== 'submitted' && <p className="muted">Submit this project to run an AI analysis.</p>}
            {project.status === 'submitted' && latest === undefined && <p className="muted" role="status">Checking analysis status…</p>}
            {project.status === 'submitted' && latest === null && <p className="muted">No analysis has been run for this project yet.</p>}
            {latest && (
              <p className="muted">Latest analysis: v{latest.version}, <StatusBadge value={latest.executionStatus} /> · {new Date(latest.createdAt).toLocaleString()}</p>
            )}
            {project.status === 'submitted' && latest !== undefined && (
              <Link to={latest ? `/mentor?project=${project.id}&execution=${latest.id}` : `/mentor?project=${project.id}`} className="btn ghost inline-btn">
                {latest ? 'Open in AI Mentor' : 'Run analysis in AI Mentor'}
              </Link>
            )}
          </section>

          <div className="actions">
            {project.status === 'draft' && <Link to={`/projects/${project.id}/edit`} className="btn primary">Continue editing</Link>}
            {project.status === 'draft' && !confirming && <button className="btn ghost" onClick={() => setConfirming(true)}>Delete draft</button>}
            {confirming && (<>
              <button className="btn danger" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Confirm delete'}</button>
              <button className="btn ghost" onClick={() => setConfirming(false)}>Keep draft</button>
            </>)}
            <Link to="/dashboard" className="btn ghost">Return to Dashboard</Link>
          </div>
        </>
      )}
    </>
  );
}

function Section({ title, text }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {text ? <p className="prewrap">{text}</p> : <p className="muted">Not provided yet.</p>}
    </section>
  );
}
