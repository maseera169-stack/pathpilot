import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import BackButton from '../components/BackButton.jsx';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import TextField from '../components/TextField.jsx';
import useUnsavedWarning from '../components/useUnsavedWarning.js';
import { profileApi } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Profile() {
  const { updateStudent } = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ name: '', department: '', semester: '' });
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    profileApi.get()
      .then(({ profile }) => { setProfile(profile); setForm({ name: profile.name, department: profile.department, semester: String(profile.semester) }); })
      .catch((e) => setStatus({ type: 'error', text: e.message }));
  }, []);

  const onChange = (e) => { setForm((f) => ({ ...f, [e.target.name]: e.target.value })); setStatus({ type: '', text: '' }); };
  const dirty = profile && (form.name !== profile.name || form.department !== profile.department || Number(form.semester) !== profile.semester);

  useUnsavedWarning(!!dirty);
  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true); setErrors({}); setStatus({ type: '', text: '' });
    try {
      const { profile: saved } = await profileApi.updateAcademic(form);
      setProfile(saved);
      setForm({ name: saved.name, department: saved.department, semester: String(saved.semester) });
      updateStudent({ name: saved.name, department: saved.department, semester: saved.semester });
      setStatus({ type: 'success', text: 'Profile saved.' });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setStatus({ type: 'error', text: err.message });
    } finally { setBusy(false); }
  };

  return (
    <>
      <Breadcrumbs items={[{ label: 'My Profile' }]} />
      <header className="page-head">
        <BackButton fallback="/dashboard" />
        <h1>My Profile</h1>
        <p className="muted">Your academic details. Skills and interests are managed under <Link to="/skills">Skills &amp; Interests</Link>.</p>
      </header>

      {!profile && !status.text && <p className="muted" role="status">Loading profile…</p>}
      {!profile && status.type === 'error' && <div className="alert error" role="alert">{status.text}</div>}

      {profile && (
        <form className="card form-card" onSubmit={onSubmit} noValidate>
          {status.text && <div className={`alert ${status.type}`} role={status.type === 'error' ? 'alert' : 'status'}>{status.text}</div>}
          <TextField label="Full name" name="name" value={form.name} onChange={onChange} error={errors.name} />
          <div className="row">
            <TextField label="Department" name="department" value={form.department} onChange={onChange} error={errors.department} />
            <TextField label="Semester" name="semester" type="number" min="1" max="12" value={form.semester} onChange={onChange} error={errors.semester} />
          </div>
          <div className="row">
            <TextField label="USN" name="usn" value={profile.usn} readOnly disabled />
            <TextField label="College email" name="email" value={profile.email} readOnly disabled />
          </div>
          <p className="muted small">USN and email identify your account and can’t be changed here.</p>
          <div className="actions">
            <button className="btn primary" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save changes'}</button>
            <Link to="/dashboard" className="btn ghost">Return to Dashboard</Link>
          </div>
        </form>
      )}
    </>
  );
}
