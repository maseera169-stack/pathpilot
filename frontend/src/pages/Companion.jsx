import { useEffect, useState } from 'react'
import { ArrowRight, Bot, MessageCircle, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'

export default function Companion(){
 const [projects,setProjects]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 useEffect(()=>{api('/projects').then(r=>setProjects(r.projects||[])).catch(e=>setError(e.message)).finally(()=>setLoading(false))},[])
 return <div className="page-stack companion-home">
  <section className="companion-welcome"><span className="companion-orbit"><Bot size={28}/></span><div><span className="eyebrow">YOUR AI PROJECT GUIDE</span><h2>Think it through with Path Companion.</h2><p>Ask questions, work through technical obstacles and decide what to tackle next. Choose a project to give your mentor the right context.</p></div></section>
  <div className="section-heading"><div><span className="eyebrow">START A SESSION</span><h2>Choose a project</h2></div><Link className="text-link" to="/messages"><MessageCircle size={15}/> Message people instead</Link></div>
  {error&&<div className="alert alert-error">{error}</div>}
  {loading?<div className="loading-card">Finding your projects…</div>:projects.length?<div className="companion-project-list">{projects.map((p,i)=><Link className="companion-project" to={`/projects/${p.id}/mentor`} key={p.id}><span className="companion-project-number">{String(i+1).padStart(2,'0')}</span><span className="companion-project-copy"><b>{p.title}</b><small>{p.domain||'Academic project'} · {p.overallProgress||0}% complete</small></span><span className="companion-project-cta">Open AI mentor <ArrowRight size={15}/></span></Link>)}</div>:<div className="empty-card"><Sparkles size={22}/><h3>Your first conversation starts with a project</h3><p>Create a project and Path Companion can guide you using its details.</p><Link className="button button-primary" to="/projects/new">Create a project</Link></div>}
 </div>
}
