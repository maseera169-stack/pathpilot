import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, FolderKanban, FileCheck2, ClipboardCheck, Bot, FilePen } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { facultyApi } from '../services/api.js';
import StatCard from '../components/StatCard.jsx';
import BarList from '../components/BarList.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const date = (d) => new Date(d).toLocaleDateString();

// Basic overview. Every figure comes from MongoDB via /api/faculty/overview.
export default function FacultyDashboard() {
  const { faculty } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { facultyApi.overview().then(setData).catch((e) => setError(e.message)); }, []);
  const t = data?.totals;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{faculty.department} · {faculty.employeeId}</p>
        <h1>Welcome, {faculty.name}</h1>
        <p className="muted">A live overview of registered students and their projects.</p>
      </header>
      {error && <div className="alert error" role="alert">{error}</div>}
      {!data && !error && <p className="muted" role="status">Loading…</p>}

      {data && (
        <>
          <div className="stats">
            <StatCard icon={Users} tone="sage" value={t.students} label="Registered students" />
            <StatCard icon={FileCheck2} tone="rose" value={t.submittedProjects} label="Submitted projects" />
            <StatCard icon={FilePen} tone="lavender" value={t.draftProjects} label="Projects in draft" />
            <StatCard icon={ClipboardCheck} tone="caramel" value={t.assessments} label="Assessments taken" />
            <StatCard icon={Bot} tone="sage" value={t.completedAnalyses} label="AI analyses completed" />
          </div>

          <div className="grid-2">
            <section className="card">
              <h2>Students by department</h2>
              {data.departments.length ? <BarList items={data.departments.map((d) => ({ label: d.department, value: d.count }))} /> : <p className="muted">No students have registered yet.</p>}
            </section>
            <section className="card">
              <h2>Most common skills</h2>
              {data.topSkills.length ? <BarList items={data.topSkills.map((s) => ({ label: s.name, value: s.students }))} /> : <p className="muted">No students have recorded skills yet.</p>}
            </section>
          </div>

          <section className="card flush">
            <div className="card-head"><h2>Recent registrations</h2><Link to="/faculty/students" className="btn ghost sm">Student directory</Link></div>
            {data.recentStudents.length === 0 ? <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }}>No students yet.</p> : (
              <div className="table-wrap"><table className="data">
                <thead><tr><th>Name</th><th>USN</th><th>Department</th><th>Sem</th><th>Registered</th></tr></thead>
                <tbody>{data.recentStudents.map((s) => (
                  <tr key={s.id}><td><Link to={`/faculty/students/${s.id}`}>{s.name}</Link></td><td className="mono">{s.usn}</td><td>{s.department}</td><td>{s.semester}</td><td>{date(s.createdAt)}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </section>

          <section className="card flush">
            <div className="card-head"><h2>Recent project submissions</h2><Link to="/faculty/projects" className="btn ghost sm">All projects</Link></div>
            {data.recentProjects.length === 0 ? <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }}>No projects have been submitted yet.</p> : (
              <div className="table-wrap"><table className="data">
                <thead><tr><th>Project</th><th>Student</th><th>Domain</th><th>Analysis</th><th>Submitted</th></tr></thead>
                <tbody>{data.recentProjects.map((p) => (
                  <tr key={p.id}><td><strong>{p.title}</strong></td><td>{p.student ? <Link to={`/faculty/students/${p.student.id}`}>{p.student.name}</Link> : '—'}</td><td>{p.domain || '—'}</td><td><StatusBadge value={p.analysisStatus} /></td><td>{date(p.submittedAt)}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
    </>
  );
}
