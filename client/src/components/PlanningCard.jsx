import { useState } from 'react';
import PlanningFields, { planningFromProject, planningToPayload } from './PlanningFields.jsx';
import { projectApi } from '../services/api.js';

// Shows a project's planning details and lets the owner complete or change them, even after submission.
export default function PlanningCard({ project, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(() => planningFromProject(project));
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const gaps = project.planningGaps || [];

  const start = () => { setValue(planningFromProject(project)); setErrors({}); setStatus({ type: '', text: '' }); setEditing(true); };

  const save = async () => {
    setBusy(true); setErrors({}); setStatus({ type: '', text: '' });
    try {
      const { project: saved } = await projectApi.updatePlanning(project.id, planningToPayload(value, project.projectType));
      onSaved(saved);
      setEditing(false);
      setStatus({ type: 'success', text: 'Planning details saved.' });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setStatus({ type: 'error', text: `Not saved. ${err.message}` });
    } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <div className="between">
        <h2>Planning details</h2>
        {!editing && <button className="btn ghost" onClick={start}>{gaps.length ? 'Add planning details' : 'Edit planning details'}</button>}
      </div>

      {status.text && <div className={`alert ${status.type}`} role={status.type === 'error' ? 'alert' : 'status'}>{status.text}</div>}

      {!editing && (
        <>
          {gaps.length > 0 && <div className="alert notice" role="status">Still needed to build a project plan: {gaps.join(', ')}.</div>}
          <dl className="details">
            <div><dt>Weeks available</dt><dd>{project.totalWeeks ?? '—'}</dd></div>
            <div><dt>Your hours per week</dt><dd>{project.ownerHoursPerWeek ?? '—'}</dd></div>
          </dl>
          {project.projectType === 'team' && (
            project.teamMembers.length ? (
              <ul className="bullets">
                {project.teamMembers.map((m) => (
                  <li key={m.name}><strong>{m.name}</strong> · {m.hoursPerWeek} h/week · {m.skills.length ? m.skills.map((s) => `${s.name} (${s.level})`).join(', ') : 'no skills listed'}</li>
                ))}
              </ul>
            ) : <p className="muted">No teammates added yet.</p>
          )}
        </>
      )}

      {editing && (
        <>
          <PlanningFields value={value} onChange={(patch) => setValue((v) => ({ ...v, ...patch }))} projectType={project.projectType} errors={errors} />
          <div className="actions">
            <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save planning details'}</button>
            <button className="btn ghost" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </>
      )}
    </section>
  );
}
