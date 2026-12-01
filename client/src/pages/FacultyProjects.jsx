import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useDebounced from '../components/useDebounced.js';
import { facultyApi } from '../services/api.js';

export default function FacultyProjects() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const dq = useDebounced(q);

  useEffect(() => { setPage(1); }, [dq]);
  useEffect(() => {
    let live = true;
    facultyApi.projects({ q: dq, page }).then((d) => { if (live) { setData(d); setError(''); } }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [dq, page]);
  const p = data?.pagination;

  return (
    <>
      <Breadcrumbs home={{ label: 'Dashboard', to: '/faculty' }} items={[{ label: 'Submitted Projects' }]} />
      <header className="page-head"><h1>Submitted Projects</h1><p className="muted">Projects students have formally submitted. Drafts stay private to the student.</p></header>
      {error && <div className="alert error" role="alert">{error}</div>}
      <section className="card flush">
        <div className="filters"><div className="search-input"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Search by project title" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" /></div></div>
        {!data && !error && <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }} role="status">Loading…</p>}
        {data && data.projects.length === 0 && <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }}>{dq ? 'No projects match your search.' : 'No projects have been submitted yet.'}</p>}
        {data && data.projects.length > 0 && (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Project</th><th>Student</th><th>Domain</th><th>Technologies</th><th>Analysis</th><th>Submitted</th></tr></thead>
            <tbody>{data.projects.map((x) => (
              <tr key={x.id}>
                <td><strong>{x.title}</strong><div className="muted small">{x.projectType}</div></td>
                <td>{x.student ? <><Link to={`/faculty/students/${x.student.id}`}>{x.student.name}</Link><div className="muted small mono">{x.student.usn}</div></> : '—'}</td>
                <td>{x.domain || '—'}</td><td>{x.preferredTechnologies.join(', ') || '—'}</td><td><StatusBadge value={x.analysisStatus} /></td><td>{new Date(x.submittedAt).toLocaleDateString()}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {p && p.total > 0 && (
          <div className="pager"><span>{p.total} project{p.total > 1 ? 's' : ''} · page {p.page} of {p.pages}</span>
            <span className="actions" style={{ margin: 0 }}>
              <button className="btn ghost sm" disabled={p.page <= 1} onClick={() => setPage(p.page - 1)}>Previous</button>
              <button className="btn ghost sm" disabled={p.page >= p.pages} onClick={() => setPage(p.page + 1)}>Next</button>
            </span></div>
        )}
      </section>
    </>
  );
}
