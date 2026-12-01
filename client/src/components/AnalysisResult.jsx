import StatusBadge from './StatusBadge.jsx';

const CLARITY = { clear: 'Clear', partially_clear: 'Partially clear', unclear: 'Unclear' };
const ALIGN = { strong: 'Strong', moderate: 'Moderate', weak: 'Weak', insufficient_information: 'Not enough information' };
const fmt = (d) => (d ? new Date(d).toLocaleString() : '—');

function List({ items, empty }) {
  return items.length ? <ul className="bullets">{items.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="muted">{empty}</p>;
}

// Renders exactly what the agent returned and was validated and stored in MongoDB.
export default function AnalysisResult({ execution }) {
  const o = execution.output;
  return (
    <>
      <section className="card">
        <div className="between">
          <h2>{execution.projectTitle}</h2>
          <StatusBadge value={execution.executionStatus} />
        </div>
        <dl className="details meta">
          <div><dt>Analysis version</dt><dd>v{execution.version}</dd></div>
          <div><dt>Execution ID</dt><dd className="mono">{String(execution.id).slice(-8)}</dd></div>
          <div><dt>Created</dt><dd>{fmt(execution.createdAt)}</dd></div>
          <div><dt>Completed</dt><dd>{fmt(execution.completedAt)}</dd></div>
          {execution.model && <div><dt>Model</dt><dd>{execution.model}</dd></div>}
        </dl>
      </section>

      {(execution.executionStatus === 'pending' || execution.executionStatus === 'processing') && (
        <section className="card" role="status" aria-live="polite">
          <h2>{execution.executionStatus === 'pending' ? 'Waiting to start…' : 'Analysing your project…'}</h2>
          <p className="muted">The agent is working with your saved profile and project. This usually takes under a minute.</p>
        </section>
      )}

      {execution.executionStatus === 'failed' && (
        <div className="alert error" role="alert"><strong>Analysis failed.</strong> {execution.errorMessage || 'Something went wrong.'}</div>
      )}

      {o && (
        <>
          <div className="alert notice">These results are AI-generated suggestions based on what you declared. They aren’t verified facts, so use them as a starting point for discussion with your guide.</div>

          <section className="card">
            <h2>Project understanding</h2>
            <p className="prewrap">{o.projectSummary}</p>
            <h3>Problem being addressed</h3>
            <p className="prewrap">{o.problemUnderstanding}</p>
            <h3>How clear is the idea? <span className="badge neutral">{CLARITY[o.projectClarity.rating]}</span></h3>
            <p className="prewrap">{o.projectClarity.explanation}</p>
          </section>

          <section className="card">
            <h2>Student skill alignment <span className="badge neutral">{ALIGN[o.skillAlignment.rating]}</span></h2>
            <p className="prewrap">{o.skillAlignment.explanation}</p>
            <h3>Existing strengths</h3>
            <List items={o.existingStrengths} empty="No strengths could be identified from the declared profile." />
          </section>

          <section className="card">
            <h2>Missing skills</h2>
            {o.missingSkills.length ? (
              <ul className="bullets">{o.missingSkills.map((m, i) => <li key={i}><strong>{m.skill}</strong> — {m.reason}</li>)}</ul>
            ) : <p className="muted">No missing skills were identified.</p>}
          </section>

          <section className="card"><h2>Technical observations</h2><List items={o.technicalConsiderations} empty="None." /></section>
          <section className="card"><h2>Questions to clarify</h2><List items={o.clarifyingQuestions} empty="No open questions." /></section>
          <section className="card"><h2>Recommended next steps</h2><List items={o.nextSteps} empty="None." /></section>
        </>
      )}
    </>
  );
}
