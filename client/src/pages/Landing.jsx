import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Compass, GraduationCap, Presentation, ClipboardCheck, FilePlus2, Bot, ShieldCheck, Users, ArrowRight, Lock, Database } from 'lucide-react';

// Product journey as it exists today. Descriptive only — no figures or sample records.
const JOURNEY = [
  ['Create your profile', 'Academic details, skills and interests', true],
  ['Take a skill assessment', 'Scored questions, saved to your account'],
  ['Submit your project idea', 'Title, problem statement, technologies'],
  ['Run the AI project analysis', 'Structured feasibility and stack guidance'],
  ['Faculty follows along', 'Directory and submitted-project overview'],
];

const FEATURES = [
  { icon: ClipboardCheck, tone: 'sage', title: 'Honest skill assessment', text: 'Answer scored questions per skill. Assessed levels are kept separate from what you declare yourself, and every attempt is saved so you can see improvement.' },
  { icon: FilePlus2, tone: 'rose', title: 'Project submission', text: 'Capture the title, problem statement, outcomes and preferred technologies, then keep every project in one place.' },
  { icon: Bot, tone: 'lavender', title: 'AI project analysis', text: 'An intake agent reviews your submission and your skills, and saves a versioned analysis you can revisit.' },
  { icon: Users, tone: 'caramel', title: 'Faculty overview', text: 'Faculty get a separate portal with a student directory, filters and a view of submitted projects.' },
  { icon: ShieldCheck, tone: 'sage', title: 'Your data stays yours', text: 'Students only ever see their own records. Passwords are hashed and sessions use secure cookies.' },
  { icon: Database, tone: 'rose', title: 'Everything persisted', text: 'Sign out and back in any time: your profile, skills, assessments and projects are stored in the database.' },
];

export default function Landing() {
  useEffect(() => { document.title = 'PathPilot · AI-based academic project mentoring'; }, []);
  return (
    <div className="landing">
      <header className="l-header">
        <div className="inner">
          <Link to="/" className="brand"><span className="logo"><Compass size={18} /></span> PathPilot</Link>
          <nav className="l-nav" aria-label="Site">
            <a className="link" href="#journey">Journey</a>
            <a className="link" href="#portals">Portals</a>
            <a className="link" href="#features">Features</a>
            <Link to="/login" className="btn accent sm">Sign in</Link>
          </nav>
        </div>
      </header>

      <section className="l-hero">
        <div className="inner">
          <div>
            <p className="eyebrow">AI-based multi-agent academic project mentoring</p>
            <h1>From first idea to a <em>finished project</em>, guided.</h1>
            <p className="lede">PathPilot helps students shape a project idea, understand their own skills honestly, and get structured guidance, while faculty keep a clear view of how projects are progressing.</p>
            <div className="actions">
              <Link to="/register" className="btn accent">Get started as a student <ArrowRight size={16} /></Link>
              <Link to="/faculty/login" className="btn ghost">Faculty sign in</Link>
            </div>
            <div className="trust">
              <span><Lock size={15} /> Secure sign-in</span>
              <span><ShieldCheck size={15} /> Private student records</span>
              <span><Database size={15} /> Saved to your account</span>
            </div>
          </div>
          <aside className="journey-card" id="journey" aria-label="The PathPilot journey">
            <h2>Your project journey</h2>
            <ol className="timeline">
              {JOURNEY.map(([title, text, now], i) => (
                <li key={title} className={now ? 'now' : ''}>
                  <span className="dot">{i + 1}</span>
                  <div><strong>{title}</strong><span>{text}</span></div>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </section>

      <section className="l-section" id="portals">
        <p className="eyebrow">Two portals, one platform</p>
        <h2>Choose how you use PathPilot</h2>
        <p className="sub">Each portal has its own sign-in and its own permissions. Students cannot open faculty pages, and faculty accounts are provisioned by an administrator.</p>
        <div className="entry-grid">
          <article className="entry student">
            <span className="tile"><GraduationCap size={22} /></span>
            <h3>Student portal</h3>
            <p>Build your profile, assess your skills, submit project ideas and run the AI analysis on them.</p>
            <div className="actions">
              <Link to="/register" className="btn primary">Create account</Link>
              <Link to="/login" className="btn ghost">Sign in</Link>
            </div>
          </article>
          <article className="entry faculty">
            <span className="tile"><Presentation size={22} /></span>
            <h3>Faculty portal</h3>
            <p>See registered students, their skills and assessments, and the projects they have submitted.</p>
            <div className="actions">
              <Link to="/faculty/login" className="btn primary">Faculty sign in</Link>
            </div>
          </article>
        </div>
      </section>

      <section className="l-section tight" id="features">
        <p className="eyebrow">What you can do today</p>
        <h2>Built around real student work</h2>
        <p className="sub">Everything you see in PathPilot comes from your own saved records. Nothing is pre-filled with sample data.</p>
        <div className="feature-grid">
          {FEATURES.map(({ icon: Icon, tone, title, text }) => (
            <article className="feature" key={title}>
              <span className={`tile ${tone}`}><Icon size={22} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="l-footer">
        <div className="inner">
          <div>
            <Link to="/" className="brand"><span className="logo"><Compass size={18} /></span> PathPilot</Link>
            <p style={{ maxWidth: '34ch' }}>AI-Based Multi-Agent Academic Project Mentoring System.</p>
          </div>
          <div><h4>Students</h4><Link to="/register">Create account</Link><Link to="/login">Sign in</Link></div>
          <div><h4>Faculty</h4><Link to="/faculty/login">Faculty sign in</Link></div>
        </div>
        <div className="legal">© {new Date().getFullYear()} PathPilot</div>
      </footer>
    </div>
  );
}
