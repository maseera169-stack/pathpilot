import { Plus, Trash2 } from 'lucide-react';
import TagPicker from './TagPicker.jsx';

export const MAX_TEAMMATES = 6;
const SKILL_SUGGESTIONS = ['React', 'Node.js', 'MongoDB', 'Python', 'SQL', 'Git', 'Machine Learning'];

let counter = 0;
const nextKey = () => `member-${++counter}`; // client-only key so list editing is stable; never sent to the server

export const emptyPlanning = { totalWeeks: '', ownerHoursPerWeek: '', teamMembers: [] };

export const planningFromProject = (p) => ({
  totalWeeks: p.totalWeeks ?? '',
  ownerHoursPerWeek: p.ownerHoursPerWeek ?? '',
  teamMembers: (p.teamMembers || []).map((m) => ({ _k: nextKey(), name: m.name, hoursPerWeek: m.hoursPerWeek, skills: m.skills || [] })),
});

const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

// Only the fields the server accepts; teammates are dropped for Individual projects.
export const planningToPayload = (pl, projectType) => ({
  totalWeeks: num(pl.totalWeeks),
  ownerHoursPerWeek: num(pl.ownerHoursPerWeek),
  teamMembers: projectType === 'team'
    ? pl.teamMembers.map((m) => ({ name: m.name, hoursPerWeek: m.hoursPerWeek === '' ? '' : Number(m.hoursPerWeek), skills: m.skills }))
    : [],
});

// value = { totalWeeks, ownerHoursPerWeek, teamMembers }. onChange receives the changed keys.
export default function PlanningFields({ value, onChange, projectType, errors = {} }) {
  const setMate = (key, patch) => onChange({ teamMembers: value.teamMembers.map((m) => (m._k === key ? { ...m, ...patch } : m)) });
  const addMate = () => onChange({ teamMembers: [...value.teamMembers, { _k: nextKey(), name: '', hoursPerWeek: '', skills: [] }] });
  const removeMate = (key) => onChange({ teamMembers: value.teamMembers.filter((m) => m._k !== key) });

  return (
    <fieldset className="planning">
      <legend>Planning details</legend>
      <p className="muted small">Used to build a realistic weekly plan around the time and people you actually have. You can also add or change these later from the project page.</p>

      <div className="row">
        <div className={`field ${errors.totalWeeks ? 'has-error' : ''}`}>
          <label htmlFor="totalWeeks">Weeks available for the project</label>
          <input id="totalWeeks" type="number" inputMode="numeric" min="1" max="52" step="1" value={value.totalWeeks}
            onChange={(e) => onChange({ totalWeeks: e.target.value })} aria-invalid={!!errors.totalWeeks} />
          {errors.totalWeeks && <p className="field-error">{errors.totalWeeks}</p>}
        </div>
        <div className={`field ${errors.ownerHoursPerWeek ? 'has-error' : ''}`}>
          <label htmlFor="ownerHoursPerWeek">Your hours per week</label>
          <input id="ownerHoursPerWeek" type="number" inputMode="numeric" min="1" max="60" step="1" value={value.ownerHoursPerWeek}
            onChange={(e) => onChange({ ownerHoursPerWeek: e.target.value })} aria-invalid={!!errors.ownerHoursPerWeek} />
          {errors.ownerHoursPerWeek && <p className="field-error">{errors.ownerHoursPerWeek}</p>}
        </div>
      </div>
      <p className="muted small">You are the project owner. Your skills are taken from your profile
        (<a href="/skills" target="_blank" rel="noreferrer">Skills &amp; Interests</a>), so keep that page up to date.</p>

      {projectType === 'team' && (
        <div className="spaced">
          <h3>Teammates</h3>
          <p className="muted small">Enter each teammate yourself. They don’t need a PathPilot account.</p>
          {value.teamMembers.map((m, i) => (
            <div className="member-box" key={m._k}>
              <div className="member-head">
                <strong>Teammate {i + 1}</strong>
                <button type="button" className="icon-btn" onClick={() => removeMate(m._k)} aria-label={`Remove teammate ${i + 1}`}><Trash2 size={16} /></button>
              </div>
              <div className="row">
                <div className="field">
                  <label htmlFor={`${m._k}-name`}>Name</label>
                  <input id={`${m._k}-name`} value={m.name} maxLength={60} onChange={(e) => setMate(m._k, { name: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor={`${m._k}-hours`}>Hours per week</label>
                  <input id={`${m._k}-hours`} type="number" inputMode="numeric" min="1" max="60" step="1" value={m.hoursPerWeek}
                    onChange={(e) => setMate(m._k, { hoursPerWeek: e.target.value })} />
                </div>
              </div>
              <TagPicker label={`Skills of ${m.name.trim() || `teammate ${i + 1}`}`} hint="Select their skills and set a level for each." presets={SKILL_SUGGESTIONS} withLevel
                items={m.skills} onChange={(skills) => setMate(m._k, { skills })} customPlaceholder="e.g. Flutter" />
            </div>
          ))}
          {value.teamMembers.length < MAX_TEAMMATES && (
            <button type="button" className="btn ghost" onClick={addMate}><Plus size={16} /> Add teammate</button>
          )}
          {errors.teamMembers && <p className="field-error">{errors.teamMembers}</p>}
        </div>
      )}
    </fieldset>
  );
}
