import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { AUTH_ENABLED } from '../config/features'
import shotDark from '../assets/editor-dark.webp'
import shotLight from '../assets/editor-light.webp'
import { FolderOpen, Sun, Moon, Menu, X, Play, Sparkles, Terminal, Save, Keyboard, Download, Code2, Globe, Github, Linkedin } from 'lucide-react'

const S = {
  cpp: { label: 'C++', out: '1. Heat\n2. Hammer\n3. Shape\n4. Forged!\nWelcome to CodeForge', code: '#include <iostream>\n#include <string>\nint main() {\n  std::string steps[] = {"Heat", "Hammer", "Shape", "Forged!"};\n  for (int i = 0; i < 4; i++) {\n    std::cout << i + 1 << ". " << steps[i] << std::endl;\n  }\n  std::cout << "Welcome to CodeForge" << std::endl;\n}' },
  java: { label: 'Java', out: '1. Heat\n2. Hammer\n3. Shape\n4. Forged!\nWelcome to CodeForge', code: 'public class Main {\n  public static void main(String[] args) {\n    String[] steps = {"Heat", "Hammer", "Shape", "Forged!"};\n    for (int i = 0; i < steps.length; i++) {\n      System.out.println((i + 1) + ". " + steps[i]);\n    }\n    System.out.println("Welcome to CodeForge");\n  }\n}' },
  python: { label: 'Python', out: '1. Heat\n2. Hammer\n3. Shape\n4. Forged!\nWelcome to CodeForge', code: 'steps = ["Heat", "Hammer", "Shape", "Forged!"]\nfor i, step in enumerate(steps, 1):\n    print(f"{i}. {step}")\nprint("Welcome to CodeForge")' },
  javascript: { label: 'JavaScript', out: '1. Heat\n2. Hammer\n3. Shape\n4. Forged!\nWelcome to CodeForge', code: 'const steps = ["Heat", "Hammer", "Shape", "Forged!"];\nsteps.forEach((step, i) => {\n  console.log((i + 1) + ". " + step);\n});\nconsole.log("Welcome to CodeForge");' },
}
const KW = /^(int|public|class|static|void|for|in|range|return|const|let|def|new|String|main)$/
const RE = { python: /(#.*|"(?:[^"\\]|\\.)*"|\b\w+\b)/g, other: /(\/\/.*|"(?:[^"\\]|\\.)*"|#include|\b\w+\b)/g }
function tok(ln, lang) {
  return ln.split(lang === 'python' ? RE.python : RE.other).map((p, i) => {
    if (i % 2 === 0) return p
    const c = p.startsWith('//') || (lang === 'python' && p[0] === '#') ? 'cm' : p[0] === '"' ? 'st' : /^\d+$/.test(p) ? 'nu' : KW.test(p) || p === '#include' ? 'kw' : ''
    return <span key={i} className={c}>{p}</span>
  })
}
const FILES = { cpp: 'main.cpp', java: 'Main.java', python: 'main.py', javascript: 'main.js' }
function Code({ code, lang, file, plain }) {
  return <div className={'win' + (plain ? ' plain' : '')}>{file && <div className="winbar"><i /><i /><i /><span>{file}</span></div>}
    <pre className="code" tabIndex={0}>{code.split('\n').map((ln, n) => <span key={n} className="ln">{tok(ln, lang) || ' '}</span>)}</pre></div>
}
const FEATURES = [
  [Code2, 'One Editor, Four Languages', 'C++, Java, Python and JavaScript with Monaco syntax highlighting. Code runs on the free Wandbox cloud runner.'],
  [Globe, 'Web Editor with Live Preview', 'Build pages with HTML, CSS and JavaScript tabs. The preview updates as you type and its console output shows below.'],
  [Play, 'Run Code Instantly', 'Programs run on Wandbox in the cloud. Provide stdin, then inspect stdout, stderr, compile errors and exit codes.'],
  [Sparkles, 'AI Coding Assistant', 'Forge AI explains code, debugs errors, suggests improvements, writes tests and generates code. Needs a configured AI key.'],
  [Save, 'A Workspace That Remembers', 'Sign in and your workspaces are saved to your account in the cloud database, so they follow you to any device.'],
  [FolderOpen, 'Multiple Workspaces', 'Create separate coding projects. Each workspace keeps its own code for every language and its own stdin, and you can switch, rename or delete them.'],
  [Keyboard, 'A Distraction-Free Experience', 'Monochrome light and dark themes, a resizable console, and shortcuts: Ctrl+Enter to run, Ctrl+S to save.'],
  [Download, 'Developer-Friendly Controls', 'Download source, copy code and output, adjust font size, find and replace (Ctrl+F), and full-screen mode.'],
]
const FAQ = [
  ['Which languages are supported?', 'C++, Java, Python 3 and JavaScript (Node.js), plus web projects (HTML, CSS and JavaScript) with a live preview.'],
  ['How does code execution work?', 'C++, Java, Python and Node.js programs are run by the CodeForge server. Web projects run in a sandboxed live preview right in your browser.'],
  ['Can I provide custom input?', 'Yes. Use the Input (stdin) tab before you press Run.'],
  ['Does CodeForge save my code?', 'Yes. Your account and workspaces are stored in a cloud Postgres database, so your code is there whenever you log in. Only editor preferences such as theme stay in your browser.'],
  ['What can the AI assistant do?', 'Explain, debug, optimize, generate tests and write code. Your selected code (or file) and optionally the latest error are sent to the configured AI provider through the CodeForge server.'],
  ['Can I use CodeForge on mobile?', 'The layout adapts to small screens, but editing code is most comfortable on a tablet or desktop.'],
  ['What if the code runner or the AI service is down?', 'The editor still opens and you can keep writing. Run and the assistant show a clear error until the service is back.'],
]
// Shown in the "Meet the developer" section and the footer.
const DEV = { name: 'Sahaj Vaid', role: 'Creator of CodeForge', github: 'https://github.com/sahaj162', linkedin: 'https://www.linkedin.com/in/sahaj-vaid-47582b292/',
  photo: 'https://github.com/sahaj162.png?size=192' }
function Developer() {
  const [img, setImg] = useState(true)
  return <section id="developer" className="wrap sec"><h2>Meet the developer</h2><p className="muted">CodeForge is designed and built by one developer. Say hi or follow along.</p>
    <div className="dev spot">
      {img ? <img className="devpic" src={DEV.photo} width="96" height="96" alt={`Photo of ${DEV.name}`} loading="lazy" onError={() => setImg(false)} />
        : <span className="devpic" aria-hidden="true">{DEV.name.split(' ').map(w => w[0]).join('')}</span>}
      <div className="devinfo"><h3>{DEV.name}</h3><p className="muted">{DEV.role}</p>
        <div className="row"><a className="btn" href={DEV.github} target="_blank" rel="noopener noreferrer"><Github size={14} />GitHub</a>
          <a className="btn" href={DEV.linkedin} target="_blank" rel="noopener noreferrer"><Linkedin size={14} />LinkedIn</a></div></div>
    </div></section>
}
const HERO = S.python
const TAILS = ['One editor.', 'One console.', 'One AI assistant.', 'One workspace.']

export default function HomePage() {
  const { user } = useAuth()
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('cf:theme') || 'dark' } catch { return 'dark' } })
  const [menu, setMenu] = useState(false), [lang, setLang] = useState('python'), [tx, setTx] = useState(TAILS[0])
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('cf:theme', theme) } catch {} }, [theme])
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let i = 0, n = TAILS[0].length, del = true, t
    const tick = () => { const w = TAILS[i]; n += del ? -1 : 1; setTx(w.slice(0, n)); let d = del ? 35 : 70
      if (!del && n === w.length) { del = true; d = 1700 } else if (del && n === 0) { del = false; i = (i + 1) % TAILS.length; d = 300 }
      t = setTimeout(tick, d) }
    t = setTimeout(tick, 1800); return () => clearTimeout(t)
  }, [])
  const links = [['features', 'Features'], ['languages', 'Languages'], ['ai', 'AI Assistant'], ['about', 'About'], ['developer', 'Developer']]
  const year = new Date().getFullYear(), gh = import.meta.env.VITE_GITHUB_URL
  return <div className="home" onMouseMove={e => { const el = e.target.closest?.('.spot'); if (!el) return; const r = el.getBoundingClientRect(); el.style.setProperty('--x', e.clientX - r.left + 'px'); el.style.setProperty('--y', e.clientY - r.top + 'px') }}>
    <header className="nav"><div className="wrap navin">
      <Link className="logo" to="/">&lt;/&gt; CodeForge</Link>
      <nav className={menu ? 'links open' : 'links'} aria-label="Primary">{links.map(([id, t]) => <a key={id} href={'#' + id} onClick={() => setMenu(false)}>{t}</a>)}</nav>
      <button onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}</button>
      {AUTH_ENABLED && (user ? <Link className="btn" to="/dashboard">Dashboard</Link> : <><Link className="btn" to="/login">Log in</Link><Link className="btn" to="/signup">Sign up</Link></>)}
      <Link className="btn solid" to="/editor">Open Editor</Link>
      <button className="burger" onClick={() => setMenu(m => !m)} aria-label="Toggle menu" aria-expanded={menu}>{menu ? <X size={16} /> : <Menu size={16} />}</button>
    </div></header>
    <main>
      <section className="hero grid"><div className="wrap heroin">
        <div><p className="eyebrow">Online IDE · Cloud workspaces · AI-assisted</p><h1 aria-label="Four languages. One workspace."><span aria-hidden="true">Four languages.<br /><span className="tw">{tx}<i className="caret" /></span></span></h1>
          <p className="lead">Write, run, debug, and understand code in one fast online IDE, with an AI coding assistant built directly into your workflow.</p>
          <div className="row"><Link className="btn solid" to="/editor">Start Coding</Link><a className="btn" href="#features">Explore Features</a></div>
          <p className="mono muted">C++ · Java · Python · JavaScript · HTML/CSS/JS</p></div>
        <div className="mini spot" aria-label="Static preview of the CodeForge editor"><div className="minibar"><span>Python 3</span><span className="chip"><Play size={11} /> Run</span><span className="sp" /><span className="muted">Static preview</span></div>
          <div className="minibody"><div><Code code={HERO.code} lang="python" file="main.py" /><div className="miniout"><b className="muted">Output</b><pre className="outp">{HERO.out}</pre></div></div>
            <div className="miniai"><b><Sparkles size={12} /> Forge AI</b><p className="muted">Sample suggestion: move the steps into a function so the same list can be reused elsewhere.</p></div></div></div>
      </div></section>
      <section id="languages" className="wrap sec"><h2>Try a program</h2><p className="muted">A preview with predefined examples. Real execution happens in the editor through Wandbox.</p>
        <div className="demo spot"><div className="tabs">{Object.entries(S).map(([k, v]) => <button key={k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)}>{v.label}</button>)}<span className="sp" /><Link className="btn solid" to="/editor">Open Full Editor</Link></div>
          <div className="demobody"><Code code={S[lang].code} lang={lang} file={FILES[lang]} /><div className="miniout"><b className="muted sm">Sample output (preview)</b><pre className="outp">{S[lang].out}</pre></div></div></div></section>
      <section id="features" className="wrap sec"><h2>Everything in one place</h2><p className="muted">The editor, console, AI assistant and workspaces share one screen.</p>
        <div className="fgrid"><ul className="flist">{FEATURES.map(([I, t, d]) => <li key={t} className="fi"><span className="fico"><I size={16} /></span><div><h3>{t}</h3><p className="muted">{d}</p></div></li>)}</ul>
          <figure className="shotwrap spot"><div className="chrome"><i /><i /><i /><span className="url">codeforge / editor</span></div>
            <img className="shot dark" src={shotDark} width="1280" height="760" loading="lazy" alt="Screenshot of the CodeForge editor with the Forge AI panel open" />
            <img className="shot light" src={shotLight} width="1280" height="760" loading="lazy" alt="Screenshot of the CodeForge editor in the light theme" />
            <figcaption className="muted">Screenshot of the CodeForge editor with Forge AI open.</figcaption></figure></div></section>
      <section id="about" className="wrap sec"><h2>How it works</h2>
        <ol className="steps">{[['Write', 'Choose a language and write code in Monaco Editor.'], ['Run', 'Execute code and inspect the output, errors, and input.'], ['Improve', 'Ask Forge AI to explain, debug, or optimize your code.']].map(([t, d], i) => <li key={t} className="spot"><span className="num">{i + 1}</span><h3>{t}</h3><p className="muted">{d}</p></li>)}</ol></section>
      <section id="ai" className="wrap sec"><div className="aigrid"><div><h2>Forge AI, inside the editor</h2><p className="muted">Explain, debug, optimize and test your code without leaving the editor. The conversation on the right is sample content, not a live chat.</p><Link className="btn solid" to="/editor?ai=1">Try the AI Assistant</Link></div>
        <div className="chat"><div className="msg user"><b className="muted">You</b><p>Why does <code>i &lt;= arr.length</code> throw an error in my Java loop?</p></div>
          <div className="msg assistant"><b className="muted">Forge AI</b><p>The last valid index is <code>arr.length - 1</code>, so the final iteration throws ArrayIndexOutOfBoundsException. Use <code>&lt;</code>:</p><Code plain lang="java" code="for (int i = 0; i < arr.length; i++)" /></div></div></div></section>
      <Developer />
      <section className="wrap sec"><h2>FAQ</h2>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p className="muted">{a}</p></details>)}</section>
    </main>
    <footer className="foot"><div className="wrap"><b className="logo">&lt;/&gt; CodeForge</b><p className="muted">A fast online IDE with cloud workspaces, a live web preview and an integrated AI assistant.</p>
      <p className="muted">Privacy: your account and workspaces are stored in CodeForge’s cloud database. Code you run is sent to the Wandbox code runner; AI requests send your selected code, language and optionally the latest error to the configured AI provider via the CodeForge server.</p>
      <p className="muted"><Link to="/editor">Editor</Link> · <a href="#features">Features</a>{gh && <> · <a href={gh}>Source code</a></>}</p>
      <p className="muted">Built by <a href="#developer">{DEV.name}</a> · <a href={DEV.github} target="_blank" rel="noopener noreferrer">GitHub</a> · <a href={DEV.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a></p><p className="muted">© {year} CodeForge</p></div></footer>
  </div>
}
