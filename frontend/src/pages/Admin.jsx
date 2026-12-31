import { useEffect, useState } from 'react'
import { Check, Shield, Trash2, Users, X } from 'lucide-react'
import { api, json } from '../services/api'
import { useAuth } from '../contexts/AuthContext'

export default function Admin() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState([])
  const [facultyRequests, setFacultyRequests] = useState([])
  const [assignments, setAssignments] = useState([])
  const [facultyId, setFacultyId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    try {
      const [userData, assignmentData, requestData] = await Promise.all([
        api('/admin/users'), api('/admin/assignments'), api('/admin/faculty-requests')
      ])
      setUsers(userData.users || [])
      setAssignments(assignmentData.assignments || [])
      setFacultyRequests(requestData.requests || [])
      setError('')
    } catch (e) { setError(e.message) }
  }
  useEffect(() => { load(); const timer = window.setInterval(load, 15000); return () => window.clearInterval(timer) }, [])

  async function review(id, decision) {
    setBusy(true); setError('')
    try { await api(`/admin/faculty-requests/${id}/review`, json('POST', { decision })); setNotice(`Faculty request ${decision.toLowerCase()}.`); await load() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  async function assign(event) {
    event.preventDefault(); setBusy(true); setError('')
    try { await api('/admin/assignments', json('POST', { facultyId, studentId })); setNotice('Faculty assignment saved. It is now visible to the student and faculty member.'); setFacultyId(''); setStudentId(''); await load() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  async function removeAssignment(id) {
    setBusy(true); setError('')
    try { await api(`/admin/assignments/${id}`, { method: 'DELETE' }); setNotice('Faculty assignment removed.'); await load() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  async function role(uid, value) {
    setError('')
    try { await api(`/admin/users/${uid}/role`, json('PATCH', { role: value })); setNotice('User role updated.'); await load() }
    catch (e) { setError(e.message) }
  }
  const pending = facultyRequests.filter(item => item.status === 'PENDING')
  const faculty = users.filter(item => item.role === 'faculty' && item.facultyAccessRequestStatus === 'APPROVED')
  const students = users.filter(item => item.role === 'student')

  return <div className="page-stack">
    <div className="faculty-welcome"><div><span className="eyebrow">ADMIN · USER MANAGEMENT</span><h2>Manage people and faculty access</h2><p>Review faculty access requests, manage account roles and connect students with faculty mentors.</p></div><div className="faculty-mark"><Shield size={22}/></div></div>
    {error && <div className="alert alert-error">{error}</div>}{notice && <div className="alert alert-success">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
    <section className="form-card"><div className="side-card-heading"><div><span className="eyebrow">FACULTY ACCESS</span><h3>Faculty registration requests</h3></div><span className="count-badge">{pending.length} pending</span></div>
      {pending.length ? pending.map(item => <div className="detail-row" key={item.id}><span className="update-dot"><Users size={14}/></span><div><b>{item.name}</b><small>{item.email} · Requested {item.createdAt?.slice?.(0,10) || 'recently'}</small></div><button className="button button-secondary" disabled={busy} onClick={() => review(item.id, 'REJECTED')}><X size={14}/> Reject</button><button className="button button-primary" disabled={busy} onClick={() => review(item.id, 'APPROVED')}><Check size={14}/> Approve</button></div>) : <p className="muted">No faculty requests are waiting for review.</p>}
    </section>
    <section className="form-card"><div className="side-card-heading"><div><span className="eyebrow">STUDENT–FACULTY MAPPING</span><h3>Assign a faculty mentor</h3></div><span className="count-badge">{assignments.length} mappings</span></div>
      <form className="admin-assign" onSubmit={assign}><label className="field"><span>Faculty member</span><select required value={facultyId} onChange={e => setFacultyId(e.target.value)}><option value="">Choose approved faculty</option>{faculty.map(item => <option value={item.uid} key={item.uid}>{item.name || item.email}</option>)}</select></label><label className="field"><span>Student</span><select required value={studentId} onChange={e => setStudentId(e.target.value)}><option value="">Choose student</option>{students.map(item => <option value={item.uid} key={item.uid}>{item.name || item.email} · {item.email}</option>)}</select></label><p className="muted">The mapping is shared with both accounts. Faculty can view assigned students; students can see their assigned mentor in their profile.</p><button className="button button-primary" disabled={busy || !faculty.length || !students.length}><Check size={15}/> Save mapping</button></form>
      {assignments.length ? assignments.map(item => <div className="detail-row" key={item.id}><span className="update-dot"><Users size={14}/></span><div><b>{item.faculty} → {item.student}</b><small>{item.project || 'All student projects'}</small></div><button className="icon-button" title="Remove mapping" disabled={busy} onClick={() => removeAssignment(item.id)}><Trash2 size={15}/></button></div>) : <p className="muted">No student–faculty mappings yet.</p>}
    </section>
    <section className="form-card"><div className="side-card-heading"><div><span className="eyebrow">REGISTERED ACCOUNTS</span><h3>User management</h3></div><span className="count-badge">{users.length} users</span></div>
      {users.length ? <div className="table-wrap"><table><thead><tr><th>User</th><th>Email</th><th>Role</th><th>Access</th></tr></thead><tbody>{users.map(item => <tr key={item.uid}><td>{item.name || '—'}</td><td>{item.email}</td><td><select value={item.role} disabled={item.uid === currentUser?.uid} onChange={e => role(item.uid, e.target.value)}><option value="student">Student</option>{item.role === 'faculty' && <option value="faculty">Faculty</option>}<option value="admin">Admin</option></select></td><td>{item.role === 'faculty' ? item.facultyAccessRequestStatus || 'Approved' : 'Active'}</td></tr>)}</tbody></table></div> : <p className="muted">No accounts found.</p>}
      <small className="muted">Faculty accounts become active only after an administrator approves their registration request. Your own admin role is locked.</small>
    </section>
  </div>
}
