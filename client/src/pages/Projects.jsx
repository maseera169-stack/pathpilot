import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { projectApi } from '../services/api.js';

export default function Projects() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { projectApi.list().then(setData).catch((e) => setError(e.message)); }, []);

  return (
    <>
      <Breadcrumbs items={[{ label: 'My Projects' }]} />
      <header className="page-head">
        <div className="between full">
          <h1>My Projects</h1>
          <Link to="/projects/new" className="btn primary"><FilePlus2 size={16} /> New project</Link>
        </div>
        {data && <p className="muted">{data.counts.total} total · {data.counts.submitted} submitted · {data.counts.drafts} draft</p>}
      </header>

      {error && <div className="alert error" role="alert">{error}</div>}
      {!data && !error && <p className="muted" role="status">Loading projects…</p>}

      {data && data.projects.length === 0 && (
        <section className="card empty">
          <h2>No projects yet</h2>
          <p className="muted">Submit your first project idea to get started. You can save it as a draft and finish later.</p>
          <Link to="/projects/new" className="btn primary">Submit your first project</Link>
        </section>
      )}

      {data && data.projects.length > 0 && (
        <ul className="plist">
          {data.projects.map((p) => (
            <li key={p.id} className="card">
              <div className="between">
                <h2><Link to={`/projects/${p.id}`}>{p.title}</Link></h2>
                <div className="badges"><StatusBadge value={p.status} />{p.status === 'submitted' && <StatusBadge value={p.analysisStatus} />}</div>
              </div>
              <p className="muted small">{[p.domain, p.projectType === 'team' ? 'Team' : 'Individual'].filter(Boolean).join(' · ')} · Updated {new Date(p.updatedAt).toLocaleDateString()}</p>
              <div className="actions">
                <Link to={`/projects/${p.id}`} className="btn ghost">Open</Link>
                {p.status === 'draft' && <Link to={`/projects/${p.id}/edit`} className="btn ghost">Continue editing</Link>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
