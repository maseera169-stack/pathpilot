import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bot } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import AnalysisResult from '../components/AnalysisResult.jsx';
import { agentApi, projectApi } from '../services/api.js';

const ACTIVE = ['pending', 'processing'];

export default function AiMentor() {
  const [params, setParams] = useSearchParams();
  const projectId = params.get('project') || '';
  const executionId = params.get('execution') || '';

  const [projects, setProjects] = useState(null); // submitted projects only
  const [ai, setAi] = useState(null);
  const [history, setHistory] = useState([]);
  const [current, setCurrent] = useState(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  // Initial data: submitted projects + AI configuration status.
  useEffect(() => {
    projectApi.list().then(({ projects }) => setProjects(projects.filter((p) => p.status === 'submitted'))).catch((e) => setError(e.message));
    agentApi.status().then(setAi).catch(() => setAi({ configured: false, message: 'Could not check AI configuration.' }));
  }, []);

  // Default to the first submitted project (replace, so Back doesn't loop).
  useEffect(() => {
    if (projects?.length && !projects.some((p) => p.id === projectId)) setParams({ project: projects[0].id }, { replace: true });
  }, [projects, projectId, setParams]);

  const loadHistory = useCallback(async () => {
    if (!projectId) return [];
    const { executions } = await agentApi.list({ projectId });
    setHistory(executions);
    return executions;
  }, [projectId]);

  // Load history for the selected project; open the newest run unless one is already selected.
  useEffect(() => {
    if (!projectId || !projects?.some((p) => p.id === projectId)) return;
    setCurrent(null);
    loadHistory().then((list) => {
      if (!executionId && list[0]) setParams({ project: projectId, execution: list[0].id }, { replace: true });
    }).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, projects]);

  // Load the selected execution.
  useEffect(() => {
    if (!executionId) { setCurrent(null); return; }
    agentApi.get(executionId).then(({ execution }) => setCurrent(execution)).catch((e) => { setCurrent(null); setError(e.message); });
  }, [executionId]);

  // Poll while the agent is genuinely running; stop on any terminal state.
  const active = current && ACTIVE.includes(current.executionStatus);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(async () => {
      try {
        const { execution } = await agentApi.get(executionId);
        setCurrent(execution);
        if (!ACTIVE.includes(execution.executionStatus)) loadHistory();
      } catch (e) { setError(e.message); }
    }, 2500);
    return () => clearInterval(t);
  }, [active, executionId, loadHistory]);

  const run = async () => {
    setStarting(true); setError('');
    try {
      const { execution } = await agentApi.run(projectId);
      await loadHistory();
      setParams({ project: projectId, execution: execution.id });
    } catch (e) { setError(e.message); }
    finally { setStarting(false); }
  };

  const selectProject = (e) => { setCurrent(null); setHistory([]); setError(''); setParams({ project: e.target.value }); };
  const busy = starting || active || history.some((h) => ACTIVE.includes(h.executionStatus));

  return (
    <>
      <Breadcrumbs items={[{ label: 'AI Mentor' }]} />
      <header className="page-head">
        <h1>AI Mentor</h1>
        <p className="muted">Run the Project Intake agent on a submitted project. It reads your saved profile and project at the time you run it.</p>
      </header>

      {ai && !ai.configured && <div className="alert error" role="alert"><strong>AI isn’t configured.</strong> {ai.message}</div>}
      {error && <div className="alert error" role="alert">{error}</div>}
      {!projects && !error && <p className="muted" role="status">Loading…</p>}

      {projects && projects.length === 0 && (
        <section className="card empty">
          <h2>No submitted projects</h2>
          <p className="muted">The AI Mentor analyses submitted projects. Submit a project idea first.</p>
          <Link to="/projects/new" className="btn primary">Submit a project</Link>
        </section>
      )}

      {projects && projects.length > 0 && (
        <>
          <section className="card toolbar">
            <div className="field">
              <label htmlFor="project">Project</label>
              <select id="project" value={projectId} onChange={selectProject}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </div>
            <button className="btn primary" onClick={run} disabled={busy || !projectId || (ai && !ai.configured)}>
              <Bot size={16} /> {busy ? 'Analysis in progress…' : history.length ? 'Run a new analysis' : 'Run analysis'}
            </button>
          </section>

          {history.length > 0 && (
            <section className="card">
              <h2>Analysis history</h2>
              <ul className="history">
                {history.map((h) => (
                  <li key={h.id} className={h.id === executionId ? 'sel' : ''}>
                    <button className="linklike" onClick={() => setParams({ project: projectId, execution: h.id })} aria-current={h.id === executionId}>
                      v{h.version} · {new Date(h.createdAt).toLocaleString()}
                    </button>
                    <StatusBadge value={h.executionStatus} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {history.length === 0 && !error && <section className="card empty"><h2>No analysis yet</h2><p className="muted">Run an analysis to get AI-generated suggestions for this project.</p></section>}
          {current && <AnalysisResult execution={current} />}
        </>
      )}
    </>
  );
}
