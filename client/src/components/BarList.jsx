// Horizontal bar chart drawn from live counts: items = [{ label, value }].
export default function BarList({ items, unit = '' }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="bars">
      {items.map((i) => (
        <li key={i.label}>
          <span>{i.label}</span>
          <span className="track" aria-hidden="true"><span className="fill" style={{ width: `${(i.value / max) * 100}%` }} /></span>
          <span className="val">{i.value}{unit}</span>
        </li>
      ))}
    </ul>
  );
}
