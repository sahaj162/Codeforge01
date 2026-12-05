import { Link, useNavigate } from 'react-router-dom'
import { api } from '../services/api'
import ErrorBoundary from '../components/ErrorBoundary'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Play, FolderOpen, Sun, Moon, Maximize, Minimize, Copy, Download, RotateCcw, RefreshCw, ExternalLink, Settings, ChevronDown, ChevronUp, Trash2, Save, Sparkles } from 'lucide-react'
import { LANGS, WEB_FILES, STARTERS, buildWebPage } from '../config/languages'
import { useCodeExecution } from '../hooks/useCodeExecution'
import { useAuth } from '../hooks/useAuth'
import { wsCacheGet, wsCacheSet, wsCachePut } from '../services/cache'
const AIChatPanel = lazy(() => import('../components/AIChatPanel'))
const CodeEditor = lazy(() => import('../components/CodeEditor'))

// Seconds counter shown while code is running.
function RunTimer({ since }) {
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(i) }, [])
  return <span>{Math.floor((Date.now() - (since || Date.now())) / 1000)}s</span>
}

// Only editor preferences (font, tab size, console height) are kept in the browser. Code lives in the account's workspaces (Postgres).
const KEY = 'cf:prefs'
const init = (() => { try {
  // Older versions kept code in the browser ("cf:state", "cf:ws"); keep their preferences, drop the rest.
  const old = JSON.parse(localStorage.getItem('cf:state')), p = JSON.parse(localStorage.getItem(KEY)) || (old ? { prefs: old.prefs, h: old.h } : {})
  localStorage.removeItem('cf:state'); localStorage.removeItem('cf:ws'); return p
} catch { return {} } })()
const PREVIEW_DELAY = 200 // ms after the last keystroke before the live preview refreshes

export default function EditorPage() {
  const [ai, setAi] = useState(() => new URLSearchParams(location.search).get('ai') === '1')
  const edRef = useRef(null), frame = useRef(null)
  const [lang, setLang] = useState('python')
  const [codes, setCodes] = useState(STARTERS)
  const [stdin, setStdin] = useState('')
  const [prefs, setPrefs] = useState({ font: 13, tab: 4, wrap: false, minimap: false, ...init.prefs })
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('cf:theme') || 'dark' } catch { return 'dark' } })
  const [tab, setTab] = useState('output')
  const [open, setOpen] = useState(true)
  const [h, setH] = useState(init.h || 240)
  const [pos, setPos] = useState({ lineNumber: 1, column: 1 })
  const [toast, setToast] = useState('')
  const [showSet, setShowSet] = useState(false)
  const [full, setFull] = useState(false)
  const ex = useCodeExecution()
  const L = LANGS[lang], isWeb = !!L.web
  // Web projects: which of the three files is open, the page shown in the preview, and its console output.
  const [wf, setWf] = useState('html'), [doc, setDoc] = useState(''), [logs, setLogs] = useState([]), [pvKey, setPvKey] = useState(0)
  const edKey = isWeb ? wf : lang, EF = isWeb ? WEB_FILES[wf] : L

  const wParam = new URLSearchParams(location.search).get('w'), nav = useNavigate(), lastRef = useRef('')
  const [remote, setRemote] = useState(wParam ? { loading: true } : null)
  const wsName = remote?.name ?? 'Scratch (not saved)'
  const { user } = useAuth(), stateRef = useRef('')
  stateRef.current = JSON.stringify({ lang, codes, stdin })
  const openW = w => {
    const l = LANGS[w.lang] ? w.lang : 'python', c = { ...STARTERS, ...w.codes }
    setLang(l); setCodes(c); setStdin(w.stdin || ''); ex.clear()
    lastRef.current = JSON.stringify({ lang: l, codes: c, stdin: w.stdin || '' }); setRemote({ id: w.id, name: w.name })
  }
  useEffect(() => { if (!wParam) return
    // Open the cached copy instantly; then check the server and use its copy only if it is newer and nothing was typed yet.
    const cached = wsCacheGet(user?.id)?.find(x => x.id === wParam)
    if (cached) openW(cached)
    api('/workspaces').then(r => {
      if (r.status === 401) return nav('/login?next=' + encodeURIComponent('/editor?w=' + wParam), { replace: true })
      if (r.ok) wsCacheSet(user?.id, r.data.workspaces)
      const w = r.ok && r.data.workspaces.find(x => x.id === wParam)
      if (!w) return cached && !r.ok ? undefined : nav(r.ok ? '/dashboard?missing=1' : '/dashboard', { replace: true })
      if (!cached || (w.updated > cached.updated && stateRef.current === lastRef.current)) openW(w)
    }) }, [])
  const saveRemote = async force => { const b = JSON.stringify({ lang, codes, stdin }); if (!force && b === lastRef.current) return true
    const r = await api('/workspaces/' + remote.id, 'PUT', { lang, codes, stdin }); if (r.ok) { lastRef.current = b; wsCachePut(user?.id, r.data.workspace) } if (r.status === 401) { notify('Session expired. Please log in again.'); nav('/login?next=' + encodeURIComponent('/editor?w=' + remote.id)) } return r.ok }

  const notify = useCallback(m => { setToast(m); clearTimeout(notify.t); notify.t = setTimeout(() => setToast(''), 2500) }, [])
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ prefs, h })) } catch {} }, [prefs, h])
  // Autosave to the account half a second after the last change.
  useEffect(() => { if (!remote?.id) return; const t = setTimeout(() => saveRemote(), 500); return () => clearTimeout(t) })

  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('cf:theme', theme) } catch {} }, [theme])
  useEffect(() => { if (['success', 'failed', 'error'].includes(ex.status)) setTab(ex.status === 'error' ? 'errors' : 'output') }, [ex.status])
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])

  // Live preview: rebuild the page shortly after typing stops. It runs in a sandboxed frame with no access to this site.
  useEffect(() => { if (!isWeb) return
    const t = setTimeout(() => { setLogs([]); setDoc(buildWebPage(codes, { console: true })) }, doc ? PREVIEW_DELAY : 0)
    return () => clearTimeout(t) }, [isWeb, codes.html, codes.css, codes.webjs, pvKey])
  useEffect(() => {
    const on = e => { if (e.source !== frame.current?.contentWindow || !e.data?.__cf) return
      setLogs(l => l.length >= 500 ? l : [...l, { level: e.data.level, text: String(e.data.text).slice(0, 5000) }]) }
    window.addEventListener('message', on); return () => window.removeEventListener('message', on)
  }, [])

  const run = () => { if (isWeb) { setPvKey(k => k + 1); return } if (ex.status === 'running') return; setOpen(true); ex.run(L, codes[lang], stdin) }
  const save = () => remote?.id ? saveRemote(true).then(ok => notify(ok ? 'Saved to your account' : 'Could not save to your account')) : notify('Not saved: open a workspace from your dashboard to save code')
  const copy = async t => { try { await navigator.clipboard.writeText(t); notify('Copied') } catch { notify('Copy failed') } }
  const page = () => URL.createObjectURL(new Blob([buildWebPage(codes)], { type: 'text/html' }))
  const download = () => {
    const a = document.createElement('a'); a.href = isWeb ? page() : URL.createObjectURL(new Blob([codes[lang]], { type: 'text/plain' }))
    a.download = isWeb ? 'index.html' : L.file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const openTab = () => { const u = page(); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000) }
  const reset = () => { if (confirm(`Reset ${EF.file} to the starter template?`)) setCodes(c => ({ ...c, [edKey]: STARTERS[edKey] })) }
  const toggleFull = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => notify('Fullscreen not available'))
  const drag = e => {
    const y0 = e.clientY, h0 = h
    const mv = ev => setH(Math.min(window.innerHeight - 150, Math.max(80, h0 + y0 - ev.clientY)))
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
  }

  const cErr = ex.compile?.stderr || '', rErr = ex.result?.stderr || ''
  const stdout = (ex.compile?.stdout || '') + (ex.result?.stdout || '')
  const webErrors = logs.filter(l => l.level === 'error').map(l => l.text).join('\n')
  const errors = isWeb ? webErrors : [ex.message, cErr && `[Compilation]\n${cErr}`, rErr && `[Runtime]\n${rErr}`].filter(Boolean).join('\n\n')
  const label = isWeb ? 'Live preview' : { idle: 'Ready', running: 'Running…', success: 'Success', failed: 'Failed', error: 'Error' }[ex.status]
  const allWeb = () => Object.entries(WEB_FILES).map(([k, f]) => `--- ${f.file} ---\n${codes[k]}`).join('\n\n')
  const getContext = () => { const ed = edRef.current, sel = ed?.getModel()?.getValueInRange(ed.getSelection()) || ''
    return { language: isWeb ? 'Web project (HTML, CSS, JavaScript)' : L.label, code: sel || (isWeb ? allWeb() : codes[lang]), selected: !!sel, error: errors } }
  const insertCode = t => { const ed = edRef.current; if (!ed) return; ed.executeEdits('forge-ai', [{ range: ed.getSelection(), text: t, forceMoveMarkers: true }]); ed.focus(); notify('Inserted at cursor') }
  const replaceCode = t => { if (confirm(`Replace the entire ${EF.file} with this code? You can undo with Ctrl+Z in the editor.`)) { setCodes(c => ({ ...c, [edKey]: t })); notify('Code replaced') } }
  const T = ({ id, children }) => <button className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{children}</button>

  const editor = <div className="ed">
    {remote?.loading ? <div className="p muted">Loading workspace…</div> : <Suspense fallback={<div className="p muted">Loading editor…</div>}>
      <CodeEditor path={EF.file} value={codes[edKey]} language={EF.monaco} theme={theme} prefs={prefs}
        onChange={v => setCodes(c => ({ ...c, [edKey]: v }))} onRun={run} onSave={save} onCursor={setPos} onReady={e => (edRef.current = e)} />
    </Suspense>}
  </div>

  return (
    <div className="app">
      <div className="bar tb" role="toolbar">
        <Link className="logo" to="/">&lt;/&gt; CodeForge</Link>
        {remote && <Link className="wsbtn btn" to="/dashboard" title="Back to your dashboard"><FolderOpen size={14} /><span>{wsName}</span></Link>}
        <select className="sel" aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}>
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        {isWeb
          ? <button className="run" onClick={run} title="Reload the preview (Ctrl+Enter)"><RefreshCw size={13} />Refresh<kbd>Ctrl ↵</kbd></button>
          : <button className="run" onClick={run} disabled={ex.status === 'running'} title="Run (Ctrl+Enter)"><Play size={13} />{ex.status === 'running' ? 'Running…' : 'Run'}<kbd>Ctrl ↵</kbd></button>}
        <span className="sp" />
        <div className="grp">
          <button onClick={save} title="Save (Ctrl+S)" aria-label="Save"><Save size={14} /></button>
          <button onClick={() => copy(codes[edKey])} title="Copy code" aria-label="Copy code"><Copy size={14} /></button>
          <button onClick={download} title={`Download ${isWeb ? 'index.html (all three files in one page)' : L.file}`} aria-label="Download source"><Download size={14} /></button>
          <button onClick={reset} title="Reset code" aria-label="Reset code"><RotateCcw size={14} /></button>
        </div>
        <div className="grp">
          <button onClick={() => setAi(a => !a)} title="Forge AI assistant" aria-label="Forge AI" aria-pressed={ai}><Sparkles size={14} /></button>
          <button onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')} title="Toggle theme" aria-label="Toggle theme">{theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}</button>
          <button onClick={() => setShowSet(s => !s)} title="Settings" aria-label="Settings"><Settings size={14} /></button>
          <button onClick={toggleFull} title="Full screen" aria-label="Full screen">{full ? <Minimize size={14} /> : <Maximize size={14} />}</button>
        </div>
      </div>
      <div className="work"><div className="main">
        {showSet && <div className="pop">
          <label>Font size</label><input type="number" min="10" max="32" value={prefs.font} onChange={e => setPrefs(p => ({ ...p, font: +e.target.value || 14 }))} />
          <label>Tab size</label><select value={prefs.tab} onChange={e => setPrefs(p => ({ ...p, tab: +e.target.value }))}><option>2</option><option>4</option><option>8</option></select>
          <label>Word wrap</label><input type="checkbox" checked={prefs.wrap} onChange={e => setPrefs(p => ({ ...p, wrap: e.target.checked }))} />
          <label>Minimap</label><input type="checkbox" checked={prefs.minimap} onChange={e => setPrefs(p => ({ ...p, minimap: e.target.checked }))} />
        </div>}
        <div className="ftab" role={isWeb ? 'tablist' : undefined}>
          {isWeb ? Object.entries(WEB_FILES).map(([k, f]) => <button key={k} role="tab" aria-selected={wf === k} className={'fchip' + (wf === k ? ' on' : '')} onClick={() => setWf(k)}>{f.file}</button>)
            : <span className="fchip">{L.file}</span>}
          <span className="muted">{L.label}</span>
          {isWeb && <><span className="sp" /><button className="pvbtn" onClick={openTab} title="Open the page in a new browser tab"><ExternalLink size={12} />Open in new tab</button></>}
        </div>
        {isWeb ? <div className="split">{editor}
          <div className="pv"><div className="pvbar"><span className="live" aria-hidden="true" />Live preview<span className="sp" /><span className="muted">updates as you type</span></div>
            <iframe ref={frame} key={pvKey} title="Live preview" sandbox="allow-scripts allow-modals allow-forms allow-popups" srcDoc={doc} /></div>
        </div> : editor}
        {open && <div className="drag" onPointerDown={drag} role="separator" aria-label="Resize console" />}
        <div className="con" style={{ height: open ? h : 'auto' }}>
          <div className="tabs">
            {isWeb ? <button className="on">Console{logs.length ? ` (${logs.length})` : ''}</button>
              : <><T id="output">Output</T><T id="stdin">Input (stdin)</T><T id="errors">Errors</T><T id="details">Execution Details</T></>}
            <span className="sp" />
            <button onClick={() => copy(isWeb ? logs.map(l => l.text).join('\n') : stdout)} title="Copy output"><Copy size={12} /></button>
            <button onClick={isWeb ? () => setLogs([]) : ex.clear} title="Clear output"><Trash2 size={12} /></button>
            <button onClick={() => setOpen(o => !o)} title={open ? 'Collapse console' : 'Open console'}>{open ? <ChevronDown size={12} /> : <ChevronUp size={12} />}</button>
          </div>
          {open && (isWeb
            ? <pre>{logs.length ? logs.map((l, i) => <div key={i} className={'log ' + l.level}>{l.text}</div>) : <span className="muted">console.log() output and errors from your page appear here.</span>}</pre>
            : tab === 'stdin'
            ? <textarea className="stdin" aria-label="Standard input" placeholder="Program input (stdin), one value per line…" value={stdin} onChange={e => setStdin(e.target.value)} />
            : <pre>
              {ex.status === 'running' ? <span className="muted">Running your code… <RunTimer since={ex.startedAt} /></span> :
              tab === 'output' && (ex.status === 'idle' ? <span className="muted">Run your code to see output here.</span> : <>{stdout}{errors && <span className="errtxt">{(stdout && !stdout.endsWith('\n') ? '\n' : '') + errors}</span>}{!stdout && !errors && <span className="muted">(no output)</span>}</>)}
              {tab === 'errors' && (errors || <span className="muted">No errors.</span>)}
              {tab === 'details' && (ex.status === 'idle' ? <span className="muted">No execution yet.</span> :
                `Status: ${label}\n${ex.language ? `Runtime: ${ex.language} ${ex.version}\n` : ''}${ex.result ? `Exit code: ${ex.result.code}${ex.result.signal ? ` (signal ${ex.result.signal})` : ''}\n` : ''}${ex.compile ? `Compile exit code: ${ex.compile.code}\n` : ''}${ex.ms != null ? `Round-trip time: ${ex.ms} ms (measured in browser, includes network)\n` : ''}`)}
            </pre>)}
        </div>
      </div>
      {ai && <ErrorBoundary label="Forge AI" onClose={() => setAi(false)}><Suspense fallback={null}><AIChatPanel getContext={getContext} onInsert={insertCode} onReplace={replaceCode} onClose={() => setAi(false)} /></Suspense></ErrorBoundary>}
      </div>
      <div className="bar status"><span>{isWeb ? `Web · ${EF.file}` : L.label}</span><span>Ln {pos.lineNumber}, Col {pos.column}</span><span>Workspace: {wsName}</span><span>{isWeb ? label : `Run: ${label}`}</span></div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}
