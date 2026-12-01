const LABELS = {
  draft: 'Draft', submitted: 'Submitted',
  not_started: 'Analysis not started', pending: 'Analysis pending', processing: 'Analysis running', completed: 'Analysis complete', failed: 'Analysis failed',
};
const TONE = { draft: 'warn', submitted: 'ok', not_started: 'neutral', pending: 'neutral', processing: 'neutral', completed: 'ok', failed: 'bad' };

export default function StatusBadge({ value }) {
  return <span className={`badge ${TONE[value] || 'neutral'}`}>{LABELS[value] || value}</span>;
}
