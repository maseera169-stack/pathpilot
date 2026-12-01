import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

// Goes back one step in the app's history. `location.key === 'default'` means this page was the
// first entry (direct link / refresh), so going back would leave PathPilot — use the fallback route instead.
export default function BackButton({ fallback = '/dashboard', label = 'Back' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = () => (location.key !== 'default' ? navigate(-1) : navigate(fallback, { replace: true }));
  return <button type="button" className="back-btn" onClick={goBack}><ArrowLeft size={16} aria-hidden="true" /> {label}</button>;
}
