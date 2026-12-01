import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout.jsx';
import TextField from '../components/TextField.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function FacultyLogin() {
  const { facultyLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.email.trim()) next.email = 'Enter your faculty email.';
    if (!form.password) next.password = 'Enter your password.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await facultyLogin(form);
      const from = location.state?.from;
      navigate(from && from.startsWith('/faculty') ? from : '/faculty', { replace: true });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout portal="faculty" title="Faculty sign in" subtitle="Faculty accounts are created by your administrator.">
      <form onSubmit={onSubmit} noValidate>
        {formError && <div className="alert error" role="alert">{formError}</div>}
        <TextField label="Faculty email" name="email" type="email" autoComplete="email" value={form.email} onChange={onChange} error={errors.email} />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" value={form.password} onChange={onChange} error={errors.password} />
        <button className="btn primary block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to faculty portal'}</button>
      </form>
      <p className="switch">No faculty account yet? Ask your administrator to provision one.</p>
    </AuthLayout>
  );
}
