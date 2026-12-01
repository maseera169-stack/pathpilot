import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout.jsx';
import TextField from '../components/TextField.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const EMPTY = { name: '', usn: '', email: '', department: '', semester: '', password: '', confirmPassword: '' };

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Enter your full name.';
    if (!form.usn.trim()) e.usn = 'Enter your USN.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = 'Enter a valid college email.';
    if (!form.department.trim()) e.department = 'Enter your department.';
    const s = Number(form.semester);
    if (!Number.isInteger(s) || s < 1 || s > 12) e.semester = 'Semester must be between 1 and 12.';
    if (form.password.length < 8) e.password = 'Use at least 8 characters.';
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) e.password = 'Include a letter and a number.';
    if (form.confirmPassword !== form.password) e.confirmPassword = 'Passwords do not match.';
    return e;
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    setFormError('');
    if (Object.keys(e).length) return;

    setBusy(true);
    try {
      await register(form);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="Register with your college details to get started.">
      <form onSubmit={onSubmit} noValidate>
        {formError && <div className="alert error" role="alert">{formError}</div>}
        <TextField label="Full name" name="name" autoComplete="name" value={form.name} onChange={onChange} error={errors.name} />
        <div className="row">
          <TextField label="USN" name="usn" value={form.usn} onChange={onChange} error={errors.usn} />
          <TextField label="Semester" name="semester" type="number" min="1" max="12" value={form.semester} onChange={onChange} error={errors.semester} />
        </div>
        <TextField label="College email" name="email" type="email" autoComplete="email" value={form.email} onChange={onChange} error={errors.email} />
        <TextField label="Department" name="department" value={form.department} onChange={onChange} error={errors.department} />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" value={form.password} onChange={onChange} error={errors.password} />
        <TextField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" value={form.confirmPassword} onChange={onChange} error={errors.confirmPassword} />
        <button className="btn primary block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="switch">Already registered? <Link to="/login">Sign in</Link></p>
    </AuthLayout>
  );
}
