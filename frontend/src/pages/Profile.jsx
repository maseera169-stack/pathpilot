import { useEffect, useState } from 'react'
import { Plus, Save, Trash2, UserRound, Code2, Compass, FolderKanban } from 'lucide-react'
import { api, json } from '../services/api'

const blank = {
  rollNumber: '', department: '', year: '', program: '', bio: '', github: '',
  interests: '', skills: [], previousProjectExperience: '', previousProjects: []
}

export default function Profile() {
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [newSkill, setNewSkill] = useState('')
  const [newSkillLevel, setNewSkillLevel] = useState('Intermediate')
  const [projectDraft, setProjectDraft] = useState({ title: '', description: '', technologies: '', learning: '' })

  useEffect(() => {
    api('/profile')
      .then(result => setForm({
        ...blank,
        ...result.profile,
        skills: Array.isArray(result.profile?.skills) ? result.profile.skills : [],
        previousProjects: Array.isArray(result.profile?.previousProjects) ? result.profile.previousProjects : []
      }))
      .catch(e => setError(e.message))
      .finally(() => setBusy(false))
  }, [])

  const change = (key, value) => setForm(current => ({ ...current, [key]: value }))

  function addSkill() {
    const name = newSkill.trim()
    if (!name) return
    if (form.skills.some(item => item.name.toLowerCase() === name.toLowerCase())) {
      setError('That skill is already in your list.')
      return
    }
    change('skills', [...form.skills, { name, level: newSkillLevel }])
    setNewSkill('')
    setError('')
  }

  function addProject() {
    if (!projectDraft.title.trim()) {
      setError('Enter a project name before adding it.')
      return
    }
    change('previousProjects', [...form.previousProjects, {
      title: projectDraft.title.trim(),
      description: projectDraft.description.trim(),
      technologies: projectDraft.technologies.split(',').map(x => x.trim()).filter(Boolean),
      learning: projectDraft.learning.trim()
    }])
    setProjectDraft({ title: '', description: '', technologies: '', learning: '' })
    setError('')
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const result = await api('/profile', json('PUT', form))
      setForm(current => ({ ...blank, ...result.profile, assignedFaculty: current.assignedFaculty || [], skills: result.profile.skills || [], previousProjects: result.profile.previousProjects || [] }))
      setMessage('Your skills and interests have been saved.')
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  if (busy) return <div className="loading-card">Loading your profile…</div>

  return <div className="page-stack narrow-page skills-profile-page">
    <div className="page-intro">
      <div className="intro-icon"><UserRound size={19}/></div>
      <div>
        <h2>Skills & interests</h2>
        <p>Tell PathPilot what you know, what you want to explore and what you have built. You can update this profile at any time.</p>
      </div>
    </div>
    {error && <div className="alert alert-error">{error}</div>}
    {message && <div className="alert alert-success">{message}</div>}

    <form className="form-card" onSubmit={save}>
      <section className="skills-profile-section">
        <div className="skills-section-heading"><span className="skills-section-icon"><Code2 size={18}/></span><div><h3>What you are good at</h3><p>Add skills you have practised and choose your current comfort level.</p></div></div>
        <div className="profile-skill-adder">
          <label className="field"><span>Skill or technology</span><input value={newSkill} onChange={e => setNewSkill(e.target.value)} placeholder="e.g. Python, React, research, teamwork"/></label>
          <label className="field"><span>Experience level</span><select value={newSkillLevel} onChange={e => setNewSkillLevel(e.target.value)}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label>
          <button type="button" className="button button-secondary" onClick={addSkill}><Plus size={15}/> Add skill</button>
        </div>
        {form.skills.length > 0 ? <div className="profile-skill-list">{form.skills.map((skill, index) => <div className="profile-skill-row" key={`${skill.name}-${index}`}><b>{skill.name}</b><span>{skill.level}</span><button type="button" className="icon-button" aria-label={`Remove ${skill.name}`} onClick={() => change('skills', form.skills.filter((_, i) => i !== index))}><Trash2 size={14}/></button></div>)}</div> : <p className="skills-empty-note">No skills added yet. Add the tools, subjects or abilities you are comfortable with.</p>}
      </section>

      <section className="skills-profile-section">
        <div className="skills-section-heading"><span className="skills-section-icon"><Compass size={18}/></span><div><h3>What interests you</h3><p>List the domains you enjoy or would like to learn more about.</p></div></div>
        <label className="field"><span>Areas of interest</span><textarea rows="3" maxLength="500" value={form.interests || ''} onChange={e => change('interests', e.target.value)} placeholder="e.g. Artificial intelligence, web development, cybersecurity, healthcare technology, data science"/></label>
      </section>

      <section className="skills-profile-section">
        <div className="skills-section-heading"><span className="skills-section-icon"><FolderKanban size={18}/></span><div><h3>Projects you have worked on</h3><p>Keep a record of your previous work, the technologies used and what you learned.</p></div></div>
        <div className="previous-project-editor">
          <label className="field"><span>Project name</span><input value={projectDraft.title} onChange={e => setProjectDraft(v => ({ ...v, title: e.target.value }))} placeholder="e.g. Student attendance tracker"/></label>
          <label className="field"><span>What did you build?</span><textarea rows="2" value={projectDraft.description} onChange={e => setProjectDraft(v => ({ ...v, description: e.target.value }))} placeholder="Briefly describe the problem and your contribution."/></label>
          <label className="field"><span>Technologies used</span><input value={projectDraft.technologies} onChange={e => setProjectDraft(v => ({ ...v, technologies: e.target.value }))} placeholder="e.g. Python, Flask, MongoDB"/></label>
          <label className="field"><span>What did you learn?</span><textarea rows="2" value={projectDraft.learning} onChange={e => setProjectDraft(v => ({ ...v, learning: e.target.value }))} placeholder="Mention a skill, challenge or lesson you gained."/></label>
          <button type="button" className="button button-secondary" onClick={addProject}><Plus size={15}/> Add previous project</button>
        </div>
        {form.previousProjects.length > 0 && <div className="previous-project-list">{form.previousProjects.map((project, index) => <article className="previous-project-item" key={`${project.title}-${index}`}><div><h4>{project.title}</h4><button type="button" className="icon-button" aria-label={`Remove ${project.title}`} onClick={() => change('previousProjects', form.previousProjects.filter((_, i) => i !== index))}><Trash2 size={14}/></button></div>{project.description && <p>{project.description}</p>}{project.technologies?.length > 0 && <small>Used: {project.technologies.join(', ')}</small>}{project.learning && <small>Learned: {project.learning}</small>}</article>)}</div>}
        <label className="field"><span>Additional project experience (optional)</span><textarea rows="2" maxLength="2000" value={form.previousProjectExperience || ''} onChange={e => change('previousProjectExperience', e.target.value)} placeholder="Anything else about your project or internship experience."/></label>
      </section>

      <section className="skills-profile-section">
        <div className="skills-section-heading"><span className="skills-section-icon"><UserRound size={18}/></span><div><h3>Your assigned faculty mentor</h3><p>Your administrator's student–faculty mapping appears here.</p></div></div>
        {form.assignedFaculty?.length ? form.assignedFaculty.map(person => <div className="profile-skill-row" key={person.uid}><b>{person.name}</b><span>{person.email}</span></div>) : <p className="skills-empty-note">No faculty mentor has been assigned yet.</p>}
      </section>

      <section className="skills-profile-section">
        <div className="skills-section-heading"><span className="skills-section-icon"><UserRound size={18}/></span><div><h3>About you</h3><p>Optional academic and contact details.</p></div></div>
        <div className="field-grid">
          <Field label="Department" value={form.department} onChange={value => change('department', value)} placeholder="e.g. Computer Science"/>
          <Field label="Program" value={form.program} onChange={value => change('program', value)} placeholder="e.g. B.Tech"/>
          <label className="field"><span>Academic year</span><select value={form.year} onChange={e => change('year', e.target.value)}><option value="">Select year</option>{[1,2,3,4,5].map(year => <option key={year} value={year}>Year {year}</option>)}</select></label>
          <Field label="GitHub profile" value={form.github} onChange={value => change('github', value)} placeholder="https://github.com/you"/>
        </div>
        <label className="field"><span>Short introduction</span><textarea rows="2" maxLength="1000" value={form.bio || ''} onChange={e => change('bio', e.target.value)} placeholder="A little about your academic goals or the kind of work you enjoy."/></label>
      </section>

      <div className="form-actions"><span className="muted small">Your profile helps Path Companion tailor project-related guidance.</span><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : <><Save size={15}/> Save profile</>}</button></div>
    </form>
  </div>
}

function Field({ label, value, onChange, placeholder = '' }) {
  return <label className="field"><span>{label}</span><input value={value || ''} onChange={e => onChange(e.target.value)} placeholder={placeholder}/></label>
}
