import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

// items: [{ label, to? }] — the last item is the current page.
export default function Breadcrumbs({ items, home = { label: 'Dashboard', to: '/dashboard' } }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <Link to={home.to}>{home.label}</Link>
      {items.map((item, i) => (
        <span key={item.label} className="crumb">
          <ChevronRight size={14} aria-hidden="true" />
          {item.to && i < items.length - 1 ? <Link to={item.to}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}
