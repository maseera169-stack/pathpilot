import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { GraduationCap, Hash, Mail, Building2 } from 'lucide-react';
import Breadcrumbs from '../components/Breadcrumbs.jsx';
import BackButton from '../components/BackButton.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { facultyApi } from '../services/api.js';

const Level = ({ value }) => (value ? <span className={`badge level-${value}`}>{value}</span> : <span className="muted">—</span>);
const Group = ({ title, items }) => items.length > 0 && (
  <div className="group"><h3>{title}</h3><ul className="tags">{items.map((t) => <li key={t}>{t}</li>)}</ul></div>
);

export default function FacultyStudentDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { facultyApi.student(id).then(setData).catch((e) => setError(e.message)); }, [id]);
  const s = data?.student;

  return (
    <>
      <Breadcrumbs home={{ label: 'Dashboard', to: '/faculty' }} items={[{ label: 'Student Directory', to: '/faculty/students' }, { label: s?.name || 'Student' }]} />
      <header className="page-head"><BackButton fallback="/faculty/students" />{s && <h1>{s.name}</h1>}</header>
      {error && <div className="alert error" role="alert">{error}</div>}
      {!data && !error && <p className="muted" role="status">Loading…</p>}

      {data && (
        <>
          <section className="card">
            <h2>Academic background</h2>
            <dl className="details">
              {[[Hash, 'USN', s.usn], [Mail, 'College email', s.email], [Building2, 'Department', s.department], [GraduationCap, 'Semester', s.semester]].map(([Icon, label, value]) => (
                <div key={label}><dt><Icon size={16} /> {label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          </section>

          <section className="card">
            <h2>Skills &amp; interests <span className="muted small">(self-declared)</span></h2>
            {s.skills.length + s.programmingLanguages.length + s.interests.length === 0 && <p className="muted">This student hasn’t recorded any skills yet.</p>}
            <Group title="Technical skills" items={s.skills.map((x) => `${x.name} · ${x.level}`)} />
            <Group title="Programming languages" items={s.programmingLanguages.map((x) => `${x.name} · ${x.level}`)} />
            <Group title="Areas of interest" items={s.interests} />
          </section>

          <section className="card flush">
            <div className="card-head"><h2>Skill assessments</h2></div>
            {data.assessments.length === 0 ? <p className="muted" style={{ padding: '1.25rem 1.5rem', margin: 0 }}>No assessments taken yet.</p> : (
              <div className="table-wrap"><table className="data">
                <thead><tr><th>Skill</th><th>Date</th><th className="num">Score</th><th>Assessed</th><th>Self-declared</th></tr></thead>
                <tbody>{data.assessments.map((a) => (
                  <tr key={a.id}><td><strong>{a.skill}</strong></td><td>{new Date(a.createdAt).toLocaleString()}</td><td className="num">{a.correct}/{a.total} · {a.percent}%</td><td><Level value={a.level} /></td><td><Level value={a.declaredLevel} /></td></tr>
                ))}</tbody>
              </table></div>
            )}
          </section>

          <section className="card">
            <h2>Submitted projects</h2>
            <p className="muted small">Drafts are private to the student and are not shown here.</p>
            {data.projects.length === 0 && <p className="muted">No projects submitted yet.</p>}
            <ul className="plist">
              {data.projects.map((p) => (
                <li key={p.id} className="card" style={{ boxShadow: 'none', marginTop: '.75rem' }}>
                  <div className="between"><h3 style={{ margin: 0 }}>{p.title}</h3><StatusBadge value={p.analysisStatus} /></div>
                  <p className="muted small">{p.domain || 'No domain'} · {p.projectType} · submitted {new Date(p.submittedAt).toLocaleDateString()}</p>
                  {p.description && <p className="prewrap">{p.description}</p>}
                  {p.problemStatement && <><h3>Problem statement</h3><p className="prewrap">{p.problemStatement}</p></>}
                  {p.preferredTechnologies.length > 0 && <ul className="tags">{p.preferredTechnologies.map((t) => <li key={t}>{t}</li>)}</ul>}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
