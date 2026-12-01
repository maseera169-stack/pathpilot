import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import BackButton from '../components/BackButton.jsx';
import { assessmentApi } from '../services/api.js';

export default function AssessmentTake() {
  const { skill } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setData(null); setAnswers({});
    assessmentApi.questions(skill).then(setData).catch((e) => setError(e.message));
  }, [skill]);

  const total = data?.questions.length || 0;
  const done = Object.keys(answers).length;

  const submit = async (e) => {
    e.preventDefault();
    if (done < total) return setError(`Answer all ${total} questions before submitting (${total - done} left).`);
    setBusy(true); setError('');
    try {
      const { assessment } = await assessmentApi.submit(data.skill, answers);
      navigate(`/assessment/result/${assessment.id}`, { replace: true, state: { fresh: true } });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <>
      <Breadcrumbs items={[{ label: 'Skill Assessment', to: '/assessment' }, { label: skill }]} />
      <header className="page-head">
        <BackButton fallback="/assessment" />
        <h1>{skill} assessment</h1>
        <p className="muted">One answer per question. Your score is calculated when you submit, and the result is saved to your account.</p>
      </header>

      {error && <div className="alert error" role="alert">{error}</div>}
      {!data && !error && <p className="muted" role="status">Loading questions…</p>}

      {data && (
        <form onSubmit={submit} noValidate className="form-card wide">
          <div className="quiz-progress">
            <div className="between"><strong>{done} of {total} answered</strong><span className="muted small">{Math.round((done / total) * 100)}%</span></div>
            <div className="meter" role="progressbar" aria-valuenow={done} aria-valuemin="0" aria-valuemax={total} aria-label="Questions answered" style={{ margin: '.5rem 0 0' }}><span style={{ width: `${(done / total) * 100}%` }} /></div>
          </div>
          {data.questions.map((q, i) => (
            <fieldset className="quiz-q" key={q.id}>
              <legend>Question {i + 1} · {q.topic}</legend>
              <p className="qtext">{q.text}</p>
              {q.options.map((opt, idx) => (
                <label key={idx} className={`option ${answers[q.id] === idx ? 'selected' : ''}`}>
                  <input type="radio" name={q.id} checked={answers[q.id] === idx} onChange={() => setAnswers((a) => ({ ...a, [q.id]: idx }))} />
                  <span>{opt}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="actions">
            <button className="btn primary" disabled={busy}>{busy ? 'Scoring…' : 'Submit answers'}</button>
          </div>
        </form>
      )}
    </>
  );
}
