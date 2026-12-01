import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Compass, ArrowLeft } from 'lucide-react';

// Illustration: the stages PathPilot guides a project through. Purely decorative, no data.
function JourneyArt() {
  const stages = ['Idea', 'Scope', 'Plan', 'Build', 'Document'];
  return (
    <svg viewBox="0 0 420 300" className="journey" role="img" aria-label="A path through five project stages">
      <path d="M30 240 C 110 240, 90 150, 170 150 S 250 80, 330 80 S 390 60, 395 40" fill="none" stroke="#806B59" strokeWidth="2" strokeDasharray="5 6" />
      {[[30, 240], [120, 190], [200, 140], [290, 90], [395, 40]].map(([x, y], i) => (
        <g key={stages[i]}>
          <circle cx={x} cy={y} r={i === 0 ? 8 : 6} fill={i === 0 ? '#B99C83' : '#514037'} stroke="#B99C83" strokeWidth="2" />
          <text x={x} y={y + 26} textAnchor="middle" fill="#E7D9D1" fontSize="13" fontFamily="Inter, sans-serif">{stages[i]}</text>
        </g>
      ))}
    </svg>
  );
}

// portal: 'student' | 'faculty' — changes the heading copy only; both share one look.
export default function AuthLayout({ title, subtitle, children, portal = 'student' }) {
  useEffect(() => { document.title = `${title} · PathPilot`; }, [title]);
  return (
    <div className="auth">
      <section className="auth-brand">
        <Link to="/" className="brand"><span className="logo"><Compass size={18} /></span> PathPilot</Link>
        <div>
          <h1>{portal === 'faculty' ? 'See how every student project is progressing.' : 'Your academic project journey, guided intelligently.'}</h1>
          <JourneyArt />
        </div>
        <p className="muted-on-dark">AI-Based Multi-Agent Academic Project Mentoring System</p>
      </section>
      <section className="auth-form">
        <div className="auth-card">
          <Link to="/" className="back-home"><ArrowLeft size={14} /> Back to home</Link>
          <div className="portal-switch" aria-label="Choose portal">
            <Link to="/login" className={portal === 'student' ? 'on' : ''}>Student</Link>
            <Link to="/faculty/login" className={portal === 'faculty' ? 'on' : ''}>Faculty</Link>
          </div>
          <h2>{title}</h2>
          <p className="subtitle">{subtitle}</p>
          {children}
        </div>
      </section>
    </div>
  );
}
