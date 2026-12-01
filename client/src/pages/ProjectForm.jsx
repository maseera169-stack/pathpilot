import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BackButton from '../components/BackButton.jsx';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import TextField from '../components/TextField.jsx';
import PlanningFields, { emptyPlanning, planningFromProject, planningToPayload } from '../components/PlanningFields.jsx';
import TagPicker from '../components/TagPicker.jsx';
import { projectApi } from '../services/api.js';

const DOMAINS = ['Web Development', 'AI/ML', 'Cybersecurity', 'Data Science', 'Cloud Computing', 'Computer Vision'];
const TECH_PRESETS = ['React', 'Node.js', 'MongoDB', 'Python', 'SQL', 'TensorFlow', 'Docker'];
const EMPTY = { title: '', description: '', problemStatement: '', domainChoice: '', domainOther: '', preferredTechnologies: [], expectedOutcomes: '', projectType: 'individual', ...emptyPlanning };

const toForm = (p) => {
  const preset = DOMAINS.includes(p.domain);
  return { title: p.title, description: p.description, problemStatement: p.problemStatement, domainChoice: p.domain ? (preset ? p.domain : 'Other') : '',
    domainOther: preset ? '' : p.domain, preferredTechnologies: p.preferredTechnologies, expectedOutcomes: p.expectedOutcomes, projectType: p.projectType, ...planningFromProject(p) };
};
const toPayload = (f, submit) => ({ title: f.title, description: f.description, problemStatement: f.problemStatement,
  domain: f.domainChoice === 'Other' ? f.domainOther : f.domainChoice, preferredTechnologies: f.preferredTechnologies,
  expectedOutcomes: f.expectedOutcomes, projectType: f.projectType, ...planningToPayload(f, f.projectType), submit });

// Same component serves "/projects/new" and "/projects/:id/edit".
export default function ProjectForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(!!id);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (!id) return;
    projectApi.get(id)
      .then(({ project }) => {
        if (project.status !== 'draft') return navigate(`/projects/${id}`, { replace: true });
        setForm(toForm(project));
      })
      .catch((e) => setLoadError(e.message))
      .finally(() => setLoading(false));
  }, [id, navigate]);

  const set = (k) => (v) => { setForm((f) => ({ ...f, [k]: v })); setStatus({ type: '', text: '' }); };
  const onChange = (e) => set(e.target.name)(e.target.value);

  const save = async (submit) => {
    setBusy(submit ? 'submit' : 'draft'); setErrors({}); setStatus({ type: '', text: '' });
    try {
      const payload = toPayload(form, submit);
      const { project } = id ? await projectApi.update(id, payload) : await projectApi.create(payload);
      if (submit) return navigate(`/projects/${project.id}`, { replace: true, state: { notice: 'Project submitted.' } });
      if (!id) return navigate(`/projects/${project.id}/edit`, { replace: true });
      setStatus({ type: 'success', text: 'Draft saved.' });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setStatus({ type: 'error', text: err.message });
    } finally { setBusy(''); }
  };

  const crumbs = [{ label: 'My Projects', to: '/projects' }, { label: id ? 'Edit draft' : 'New project' }];

  return (
    <>
      <Breadcrumbs items={crumbs} />
      <header className="page-head">
        <BackButton fallback="/projects" />
        <h1>{id ? 'Edit draft' : 'Submit a project idea'}</h1>
        <p className="muted">Save a draft any time. A submitted project can’t be edited, so check it before you submit.</p>
      </header>

      {loading && <p className="muted" role="status">Loading…</p>}
      {loadError && <div className="alert error" role="alert">{loadError}</div>}

      {!loading && !loadError && (
        <form className="card form-card wide" onSubmit={(e) => { e.preventDefault(); save(true); }} noValidate>
          {status.text && <div className={`alert ${status.type}`} role={status.type === 'error' ? 'alert' : 'status'}>{status.text}</div>}

          <TextField label="Project title" name="title" value={form.title} onChange={onChange} error={errors.title} maxLength={120} />

          <div className={`field ${errors.description ? 'has-error' : ''}`}>
            <label htmlFor="description">Project description</label>
            <textarea id="description" name="description" rows={5} value={form.description} onChange={onChange} maxLength={3000} aria-invalid={!!errors.description} />
            {errors.description && <p className="field-error">{errors.description}</p>}
          </div>

          <div className={`field ${errors.problemStatement ? 'has-error' : ''}`}>
            <label htmlFor="problemStatement">Problem the project addresses</label>
            <textarea id="problemStatement" name="problemStatement" rows={4} value={form.problemStatement} onChange={onChange} maxLength={2000} aria-invalid={!!errors.problemStatement} />
            {errors.problemStatement && <p className="field-error">{errors.problemStatement}</p>}
          </div>

          <div className="row">
            <div className={`field ${errors.domain ? 'has-error' : ''}`}>
              <label htmlFor="domainChoice">Project domain</label>
              <select id="domainChoice" name="domainChoice" value={form.domainChoice} onChange={onChange}>
                <option value="" disabled>Select a domain</option>
                {DOMAINS.map((d) => <option key={d}>{d}</option>)}
                <option>Other</option>
              </select>
              {form.domainChoice === 'Other' && <input className="mt" name="domainOther" value={form.domainOther} onChange={onChange} maxLength={50} placeholder="Enter your domain" aria-label="Custom domain" />}
              {errors.domain && <p className="field-error">{errors.domain}</p>}
            </div>
            <fieldset className="field radios">
              <legend>Project type</legend>
              {['individual', 'team'].map((t) => (
                <label key={t}><input type="radio" name="projectType" value={t} checked={form.projectType === t} onChange={onChange} /> {t[0].toUpperCase() + t.slice(1)}</label>
              ))}
            </fieldset>
          </div>

          <div className="spaced">
            <TagPicker label="Preferred technologies" hint="Pick or add the tools you’d like to use." presets={TECH_PRESETS}
              items={form.preferredTechnologies} onChange={set('preferredTechnologies')} customPlaceholder="e.g. FastAPI" />
            {errors.preferredTechnologies && <p className="field-error">{errors.preferredTechnologies}</p>}
          </div>

          <div className={`field ${errors.expectedOutcomes ? 'has-error' : ''}`}>
            <label htmlFor="expectedOutcomes">Expected outcomes</label>
            <textarea id="expectedOutcomes" name="expectedOutcomes" rows={4} value={form.expectedOutcomes} onChange={onChange} maxLength={2000} aria-invalid={!!errors.expectedOutcomes} />
            {errors.expectedOutcomes && <p className="field-error">{errors.expectedOutcomes}</p>}
          </div>

          <PlanningFields value={form} onChange={(patch) => { setForm((f) => ({ ...f, ...patch })); setStatus({ type: '', text: '' }); }} projectType={form.projectType} errors={errors} />

          <div className="actions">
            <button type="button" className="btn ghost" disabled={!!busy} onClick={() => save(false)}>{busy === 'draft' ? 'Saving…' : 'Save draft'}</button>
            <button className="btn primary" disabled={!!busy}>{busy === 'submit' ? 'Submitting…' : 'Submit project'}</button>
            <Link to="/projects" className="btn ghost">Cancel</Link>
          </div>
        </form>
      )}
    </>
  );
}
