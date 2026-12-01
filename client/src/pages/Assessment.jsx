import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, History } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import BackButton from '../components/BackButton.jsx';
import { assessmentApi } from '../services/api.js';

const fmt = (d) => new Date(d).toLocaleString();
const Level = ({ value }) => (value ? <span className={`badge level-${value}`}>{value}</span> : <span className="muted">—</span>);

// Lists every assessable skill (from the server's question bank) plus the student's saved attempts.
export default function Assessment() {
  const [skills, setSkills] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    assessmentApi.skills().then((d) => setSkills(d.skills)).catch((e) => setError(e.message));
    assessmentApi.history().then((d) => setHistory(d.assessments)).catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <Breadcrumbs items={[{ label: 'Skill Assessment' }]} />
      <header className="page-head">
        <BackButton fallback="/dashboard" />
        <h1>Skill Assessment</h1>
        <p className="muted">Answer a short set of questions per skill. Your result is scored on the server, saved to your account, and shown separately from your self-declared level. It is a quick check, not a certification.</p>
      </header>

      {error && <div className="alert error" role="alert">{error}</div>}
      {!skills && !error && <p className="muted" role="status">Loading…</p>}

      {skills && (
        <div className="skill-grid">
          {skills.map((s) => (
            <article className="skill-card" key={s.skill}>
              <h3>{s.skill}</h3>
              <p>{s.description}</p>
              <div className="badges">
                {s.last ? <><Level value={s.last.level} /><span className="muted small">{s.last.percent}% · {s.attempts} attempt{s.attempts > 1 ? 's' : ''}</span></> : <span className="muted small">Not assessed yet</span>}
              </div>
              {s.declaredLevel && <span className="muted small">Self-declared: {s.declaredLevel}</span>}
              <Link to={`/assessment/take/${encodeURIComponent(s.skill)}`} className={`btn ${s.last ? 'ghost' : 'primary'} sm`}>
                <ClipboardCheck size={15} /> {s.last ? 'Retake' : 'Start'} · {s.questionCount} questions
              </Link>
            </article>
          ))}
        </div>
      )}

      {history && (
        <section className={`card flush ${history.length === 0 ? 'empty' : ''}`}>
          <div className="card-head"><h2><History size={16} style={{ verticalAlign: '-2px' }} /> Assessment history</h2></div>
          {history.length === 0 ? (
            <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }}>No assessments yet. Pick a skill above to take your first one.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Skill</th><th>Date</th><th className="num">Score</th><th>Assessed level</th><th>Self-declared</th><th /></tr></thead>
                <tbody>
                  {history.map((a) => (
                    <tr key={a.id}>
                      <td><strong>{a.skill}</strong></td><td>{fmt(a.createdAt)}</td>
                      <td className="num">{a.correct}/{a.total} · {a.percent}%</td>
                      <td><Level value={a.level} /></td><td><Level value={a.declaredLevel} /></td>
                      <td><Link to={`/assessment/result/${a.id}`}>View</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
