// tone: sage | rose | lavender | caramel — coordinated muted accents.
export default function StatCard({ icon: Icon, tone = 'sage', value, label }) {
  return (
    <div className="stat">
      <span className={`tile ${tone}`} aria-hidden="true"><Icon size={22} /></span>
      <div><strong>{value}</strong><span>{label}</span></div>
    </div>
  );
}
