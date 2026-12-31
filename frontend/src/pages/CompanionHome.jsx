import { useEffect, useState } from 'react'
import { Bot, MessageCircle, ArrowRight, FolderOpen } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'

export default function CompanionHome(){
 const [projects,setProjects]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(true)
 useEffect(()=>{let live=true;api('/projects').then(r=>{if(live)setProjects(r.projects||[])}).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[])
 const latest=projects[0]
 if(loading)return <div className="loading-card">Opening Path Companion…</div>
 return <div className="page-stack companion-home"><section className="companion-welcome"><div className="companion-orbit"><Bot size={30}/></div><span className="eyebrow">YOUR AI PROJECT MENTOR</span><h2>Think through the next step.</h2><p>Ask questions, explore technical choices and work through project challenges with an assistant grounded in your project.</p>{error&&<div className="alert alert-error">{error}</div>}{latest?<Link className="button button-primary" to={`/projects/${latest.id}/mentor`}>Open AI mentor <ArrowRight size={16}/></Link>:<Link className="button button-primary" to="/projects/new">Create a project first <ArrowRight size={16}/></Link>}</section><section className="companion-options"><div><span className="eyebrow">ALSO AVAILABLE</span><h3>Talk to your project people</h3><p>Human conversations with connected students, faculty and administrators remain available separately.</p><Link className="text-link" to="/messages"><MessageCircle size={15}/> Open people messaging <ArrowRight size={14}/></Link></div><div className="companion-options-icon"><FolderOpen size={23}/></div></section></div>
}
