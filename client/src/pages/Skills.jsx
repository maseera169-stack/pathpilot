import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import BackButton from '../components/BackButton.jsx';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import TagPicker from '../components/TagPicker.jsx';
import useUnsavedWarning from '../components/useUnsavedWarning.js';
import { profileApi } from '../services/api.js';

const SKILL_PRESETS = ['React', 'Node.js', 'MongoDB', 'Machine Learning', 'SQL', 'Git'];
const LANG_PRESETS = ['Python', 'JavaScript', 'Java', 'C++', 'TypeScript'];
const INTEREST_PRESETS = ['Web Development', 'AI/ML', 'Cybersecurity', 'Data Science', 'Cloud Computing', 'Computer Vision'];

const pick = (p) => ({ skills: p.skills, programmingLanguages: p.programmingLanguages, interests: p.interests, projectExperience: p.projectExperience });

export default function Skills() {
  const [saved, setSaved] = useState(null);   // last version stored in MongoDB
  const [data, setData] = useState(null);     // what is on screen
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    profileApi.get()
      .then(({ profile }) => { setSaved(pick(profile)); setData(pick(profile)); })
      .catch((e) => setStatus({ type: 'error', text: e.message }));
  }, []);

  const dirty = useMemo(() => saved && JSON.stringify(saved) !== JSON.stringify(data), [saved, data]);
  useUnsavedWarning(!!dirty);
  const set = (key) => (value) => { setData((d) => ({ ...d, [key]: value })); setStatus({ type: '', text: '' }); };

  const missingLevel = data && [...data.skills, ...data.programmingLanguages].find((i) => !i.level);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (missingLevel) return setStatus({ type: 'error', text: `Choose a proficiency level for ${missingLevel.name}.` });
    setBusy(true); setStatus({ type: '', text: '' });
    try {
      const { profile } = await profileApi.updateSkills(data);
      setSaved(pick(profile)); setData(pick(profile));
      setStatus({ type: 'success', text: 'Skills and interests saved.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally { setBusy(false); }
  };

  return (
    <>
      <Breadcrumbs items={[{ label: 'Skills & Interests' }]} />
      <header className="page-head">
        <BackButton fallback="/dashboard" />
        <h1>Skills &amp; Interests</h1>
        <p className="muted">These levels are self-declared: PathPilot doesn’t score or verify them. To get a scored result, take a <Link to="/assessment">skill assessment</Link>; assessed and self-declared levels are always shown separately.</p>
      </header>

      {!data && !status.text && <p className="muted" role="status">Loading…</p>}
      {!data && status.type === 'error' && <div className="alert error" role="alert">{status.text}</div>}

      {data && (
        <form onSubmit={onSubmit} noValidate>
          {status.text && <div className={`alert ${status.type}`} role={status.type === 'error' ? 'alert' : 'status'}>{status.text}</div>}

          <div className="card">
            <TagPicker label="Technical skills" hint="Select the skills you have and set your level for each." presets={SKILL_PRESETS} withLevel
              items={data.skills} onChange={set('skills')} customPlaceholder="e.g. Docker" />
          </div>
          <div className="card">
            <TagPicker label="Programming languages" hint="Rate your experience with each language." presets={LANG_PRESETS} withLevel
              items={data.programmingLanguages} onChange={set('programmingLanguages')} customPlaceholder="e.g. Go" />
          </div>
          <div className="card">
            <TagPicker label="Areas of interest" hint="Domains you’d like your project to lean towards." presets={INTEREST_PRESETS}
              items={data.interests} onChange={set('interests')} customPlaceholder="e.g. Robotics" />
          </div>
          <div className="card">
            <div className="field">
              <label htmlFor="exp">Previous academic or personal projects</label>
              <textarea id="exp" rows={5} maxLength={2000} value={data.projectExperience} onChange={(e) => set('projectExperience')(e.target.value)}
                placeholder="Briefly describe what you built, the tools you used and your role." />
              <p className="muted small">{data.projectExperience.length}/2000</p>
            </div>
          </div>

          <div className="actions">
            <button className="btn primary" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save changes'}</button>
            <Link to="/dashboard" className="btn ghost">Return to Dashboard</Link>
          </div>
        </form>
      )}
    </>
  );
}
