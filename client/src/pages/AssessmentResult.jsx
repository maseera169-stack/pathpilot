import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import BackButton from '../components/BackButton.jsx';
import { assessmentApi } from '../services/api.js';

export default function AssessmentResult() {
  const { id } = useParams();
  const location = useLocation();
  const [a, setA] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { assessmentApi.get(id).then((d) => setA(d.assessment)).catch((e) => setError(e.message)); }, [id]);

  return (
    <>
      <Breadcrumbs items={[{ label: 'Skill Assessment', to: '/assessment' }, { label: a ? `${a.skill} result` : 'Result' }]} />
      <header className="page-head"><BackButton fallback="/assessment" /></header>
      {error && <div className="alert error" role="alert">{error}</div>}
      {!a && !error && <p className="muted" role="status">Loading…</p>}

      {a && (
        <>
          {location.state?.fresh && <div className="alert success" role="status">Result saved to your account.</div>}
          <section className="card">
            <div className="result-hero">
              <div className="score-ring" style={{ '--p': a.percent }} role="img" aria-label={`${a.percent} percent`}><span>{a.percent}%</span></div>
              <div>
                <p className="eyebrow">{a.skill} assessment</p>
                <h1 style={{ marginBottom: '.4rem' }}>{a.correct} of {a.total} correct</h1>
                <div className="badges"><span className={`badge level-${a.level}`}>Assessed: {a.level}</span><span className="muted small">{new Date(a.createdAt).toLocaleString()}</span></div>
              </div>
            </div>
            <div className="compare">
              <div className="assessed"><small>Assessed level (from this test)</small><strong>{a.level}</strong></div>
              <div className="declared"><small>Self-declared level (your profile)</small><strong>{a.declaredLevel || 'Not declared'}</strong></div>
            </div>
            <p className="muted small" style={{ marginTop: '1rem' }}>Scoring: below 40% is Beginner, 40–74% is Intermediate, 75% and above is Advanced. This is a short check, not a verified certification.</p>
          </section>

          <section className="card">
            <h2>Recommendations</h2>
            <ul className="bullets">{a.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
            <div className="actions" style={{ marginTop: '1rem' }}>
              <Link to={`/assessment/take/${encodeURIComponent(a.skill)}`} className="btn primary">Retake {a.skill}</Link>
              <Link to="/assessment" className="btn ghost">All assessments</Link>
            </div>
          </section>

          <section className="card">
            <h2>Question review</h2>
            {a.review.map((r, i) => (
              <fieldset className="quiz-q" key={r.questionId} style={{ marginTop: '1rem' }}>
                <legend>Question {i + 1} · {r.topic}</legend>
                <p className="qtext">{r.isCorrect ? <CheckCircle2 size={16} style={{ verticalAlign: '-3px', color: 'var(--success)' }} /> : <XCircle size={16} style={{ verticalAlign: '-3px', color: 'var(--error)' }} />} {r.text}</p>
                {r.options.map((opt, idx) => (
                  <div key={idx} className={`option static ${idx === r.correctIndex ? 'right' : idx === r.selected ? 'wrong' : ''}`}>
                    <span>{opt}{idx === r.correctIndex ? ' ✓ correct' : idx === r.selected ? ' · your answer' : ''}</span>
                  </div>
                ))}
              </fieldset>
            ))}
          </section>
        </>
      )}
    </>
  );
}
