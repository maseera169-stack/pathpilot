import { useCallback, useEffect, useRef, useState } from 'react';
import { blueprintApi } from '../services/api.js';
import {
  blueprintPollDelay,
  canGenerateBlueprint,
  isBlueprintInProgress,
  shouldRetryBlueprintRead,
} from '../services/blueprintLifecycle.js';

const AGENTS = [
  ['feasibility', 'Feasibility'],
  ['scope', 'Project scope'],
  ['techStack', 'Technology stack'],
  ['timeline', 'Timeline'],
];
const STEP_LABELS = { pending: 'Waiting', processing: 'Running', completed: 'Completed', failed: 'Failed', skipped: 'Skipped' };
const MAX_POLL_ATTEMPTS = 12;
const pretty = (value) => JSON.stringify(value, null, 2);

export default function BlueprintPanel({ project }) {
  const [record, setRecord] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pollAttempt, setPollAttempt] = useState(0);
  const requestVersion = useRef(0);
  const activeProjectId = useRef(project.id);
  activeProjectId.current = project.id;
  const projectId = project.id;

  const refresh = useCallback(async ({ background = false } = {}) => {
    const version = ++requestVersion.current;
    if (background) setRefreshing(true);
    else setLoading(true);
    setError('');
    let lastError;
    try {
      for (let attempt = 0; attempt <= 2; attempt += 1) {
        try {
          const result = await blueprintApi.latest(projectId);
          if (requestVersion.current !== version) return;
          setRecord(result.blueprint || null);
          setTasks(Array.isArray(result.tasks) ? result.tasks : []);
          return;
        } catch (err) {
          lastError = err;
          if (err.status === 404) {
            if (requestVersion.current === version) {
              setRecord(null);
              setTasks([]);
              setPollAttempt(0);
            }
            return;
          }
          if (!shouldRetryBlueprintRead(err, attempt)) throw err;
          await new Promise((resolve) => window.setTimeout(resolve, 500 * (attempt + 1)));
          if (requestVersion.current !== version) return;
        }
      }
      throw lastError;
    } catch (err) {
      if (requestVersion.current === version) setError(err.message || 'Could not load the Blueprint.');
    } finally {
      if (requestVersion.current === version) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    setRecord(null);
    setTasks([]);
    setPollAttempt(0);
    setNotice('');
    refresh();
    return () => { requestVersion.current += 1; };
  }, [refresh]);

  useEffect(() => {
    if (!isBlueprintInProgress(record?.status) || pollAttempt >= MAX_POLL_ATTEMPTS || running) return undefined;
    const timer = window.setTimeout(() => {
      setPollAttempt((attempt) => attempt + 1);
      refresh({ background: true });
    }, blueprintPollDelay(pollAttempt));
    return () => window.clearTimeout(timer);
  }, [record?.status, pollAttempt, running, refresh]);

  useEffect(() => {
    if (pollAttempt >= MAX_POLL_ATTEMPTS && isBlueprintInProgress(record?.status)) {
      setNotice('Generation is taking longer than expected. You can refresh the status to check again.');
    }
  }, [pollAttempt, record?.status]);

  const generate = async () => {
    if (!canGenerateBlueprint(project, record, running, loading)) return;
    setRunning(true);
    setError('');
    setNotice('');
    setPollAttempt(0);
    try {
      const result = await blueprintApi.run(projectId);
      if (activeProjectId.current !== projectId) return;
      setRecord(result.blueprint || null);
      setTasks(Array.isArray(result.tasks) ? result.tasks : []);
      setPollAttempt(0);
      setNotice(result.needsInput
        ? 'The Blueprint needs additional information. Review the agent status and update your planning details before trying again.'
        : result.blueprint?.status === 'completed'
          ? 'Your Blueprint has been generated successfully.'
          : 'The generation request finished. The status will refresh automatically while agents are running.');
    } catch (err) {
      if (activeProjectId.current !== projectId) return;
      setError(err.message || 'Blueprint generation failed.');
      // A failed HTTP response may still follow a persisted failed/gated Blueprint.
      await refresh({ background: true });
    } finally {
      setRunning(false);
    }
  };

  const outputs = record?.outputs || {};
  const canGenerate = canGenerateBlueprint(project, record, running, loading);
  const pollingPaused = pollAttempt >= MAX_POLL_ATTEMPTS && isBlueprintInProgress(record?.status);

  return (
    <section className="card blueprint-panel" aria-labelledby="blueprint-heading">
      <div className="between">
        <div>
          <h2 id="blueprint-heading">AI project Blueprint</h2>
          <p className="muted small">A four-agent plan covering feasibility, scope, technology choices and timeline.</p>
        </div>
        {record?.status && <span className={`badge ${record.status === 'completed' ? 'ok' : record.status === 'failed' ? 'bad' : 'neutral'}`}>{record.status.replaceAll('_', ' ')}</span>}
      </div>

      {error && <div className="alert error" role="alert">{error}</div>}
      {notice && <div className="alert success" role="status">{notice}</div>}
      {loading && <p className="muted" role="status">Checking your latest Blueprint…</p>}
      {refreshing && <p className="muted small" role="status">Refreshing Blueprint status…</p>}

      {!loading && !record && (
        <div>
          {project.status !== 'submitted'
            ? <p className="muted">Submit this project before generating its Blueprint.</p>
            : (project.planningGaps || []).length > 0
              ? <p className="muted">Complete the planning details above before generating your Blueprint.</p>
              : <p className="muted">No Blueprint has been generated for this project yet.</p>}
        </div>
      )}

      {record && (
        <>
          <p className="muted small">Version {record.version} · Updated {record.updatedAt ? new Date(record.updatedAt).toLocaleString() : '—'}</p>
          {record.errorMessage && <div className="alert notice" role="status">{record.errorMessage}</div>}
          <div className="blueprint-steps" aria-label="Agent progress">
            {AGENTS.map(([key, label]) => {
              const step = (record.steps || []).find((item) => item.agent === key);
              const status = step?.status || (outputs[key] ? 'completed' : 'pending');
              return (
                <div className="blueprint-step" key={key}>
                  <div className="between"><strong>{label}</strong><span className={`badge ${status === 'completed' ? 'ok' : status === 'failed' ? 'bad' : 'neutral'}`}>{STEP_LABELS[status] || status}</span></div>
                  {step?.errorMessage && <p className="muted small">{step.errorMessage}</p>}
                </div>
              );
            })}
          </div>
          <div className="blueprint-outputs">
            {AGENTS.map(([key, label]) => outputs[key] && (
              <details className="blueprint-output" key={key}>
                <summary>{label} results</summary>
                <pre className="prewrap blueprint-json">{pretty(outputs[key])}</pre>
              </details>
            ))}
          </div>
          {tasks.length > 0 && (
            <div className="blueprint-tasks">
              <h3>Generated task timeline ({tasks.length})</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Week</th><th>Task</th><th>Assignee</th><th>Hours</th><th>Status</th></tr></thead>
                  <tbody>{tasks.map((task) => (
                    <tr key={task.id || task.taskKey}>
                      <td>{task.week}</td><td><strong>{task.title}</strong>{task.description && <div className="muted small">{task.description}</div>}</td>
                      <td>{task.assigneeName || '—'}</td><td>{task.estimatedHours ?? '—'}</td><td>{task.status || 'pending'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          )}
          {record.status === 'needs_input' && <p className="muted">More project information is needed. Update your planning details and generate a new Blueprint when ready.</p>}
          {pollingPaused && <p className="muted small">Automatic status checks are paused. Use Refresh status to continue checking.</p>}
        </>
      )}

      <div className="actions">
        <button className="btn primary" type="button" onClick={generate} disabled={!canGenerate}>
          {running ? 'Generating Blueprint…' : record ? 'Generate new Blueprint' : 'Generate Blueprint'}
        </button>
        <button className="btn ghost" type="button" onClick={() => { setPollAttempt(0); refresh({ background: Boolean(record) }); }} disabled={loading || refreshing || running}>Refresh status</button>
      </div>
      {running && <p className="muted small" role="status">The four agents are running. Please keep this page open until the request finishes.</p>}
      {isBlueprintInProgress(record?.status) && <p className="muted small" role="status">Status checks are automatic while generation is in progress.</p>}
    </section>
  );
}
