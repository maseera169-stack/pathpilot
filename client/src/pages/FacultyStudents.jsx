import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import useDebounced from '../components/useDebounced.js';
import { facultyApi } from '../services/api.js';

export default function FacultyStudents() {
  const [q, setQ] = useState('');
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const dq = useDebounced(q);

  useEffect(() => { setPage(1); }, [dq, department, semester]);
  useEffect(() => {
    let live = true;
    facultyApi.students({ q: dq, department, semester, page }).then((d) => { if (live) { setData(d); setError(''); } }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [dq, department, semester, page]);

  const p = data?.pagination;
  return (
    <>
      <Breadcrumbs home={{ label: 'Dashboard', to: '/faculty' }} items={[{ label: 'Student Directory' }]} />
      <header className="page-head"><h1>Student Directory</h1><p className="muted">Search registered students and open their profile, skills, assessments and submitted projects.</p></header>
      {error && <div className="alert error" role="alert">{error}</div>}

      <section className="card flush">
        <div className="filters">
          <div className="search-input"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Search by name, email or USN" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search students" /></div>
          <select value={department} onChange={(e) => setDepartment(e.target.value)} aria-label="Filter by department">
            <option value="">All departments</option>{data?.departments.map((d) => <option key={d}>{d}</option>)}
          </select>
          <select value={semester} onChange={(e) => setSemester(e.target.value)} aria-label="Filter by semester">
            <option value="">All semesters</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Semester {n}</option>)}
          </select>
        </div>
        {!data && !error && <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }} role="status">Loading…</p>}
        {data && data.students.length === 0 && <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }}>{p.total === 0 && !dq && !department && !semester ? 'No students have registered yet.' : 'No students match these filters.'}</p>}
        {data && data.students.length > 0 && (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Name</th><th>USN</th><th>Department</th><th>Sem</th><th className="num">Skills</th><th className="num">Projects</th><th /></tr></thead>
            <tbody>{data.students.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.name}</strong><div className="muted small">{s.email}</div></td><td className="mono">{s.usn}</td><td>{s.department}</td><td>{s.semester}</td>
                <td className="num">{s.skillCount}</td><td className="num">{s.submittedProjects}</td><td><Link to={`/faculty/students/${s.id}`} className="btn ghost sm">View</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {p && p.total > 0 && (
          <div className="pager">
            <span>{p.total} student{p.total > 1 ? 's' : ''} · page {p.page} of {p.pages}</span>
            <span className="actions" style={{ margin: 0 }}>
              <button className="btn ghost sm" disabled={p.page <= 1} onClick={() => setPage(p.page - 1)}>Previous</button>
              <button className="btn ghost sm" disabled={p.page >= p.pages} onClick={() => setPage(p.page + 1)}>Next</button>
            </span>
          </div>
        )}
      </section>
    </>
  );
}
