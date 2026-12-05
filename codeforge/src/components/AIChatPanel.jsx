import { useEffect, useRef, useState } from 'react'
import { Send, X, Plus, Trash2, Copy, Check, RotateCcw, Sparkles, FileCode, Bug, Zap, FlaskConical, CornerDownLeft } from 'lucide-react'
const ACTIONS = [
  [FileCode, 'Explain Code', 'Explain this code clearly, step by step.'],
  [Bug, 'Debug Error', 'Find the cause of the error and give corrected code.'],
  [Zap, 'Optimize Code', 'Optimize this code for readability and performance, and state its time and space complexity.'],
  [FlaskConical, 'Generate Tests', 'Generate test cases (inputs and expected outputs) for this code.'],
]
const PREVIEW = /claude|anthropic/i.test(location.hostname)
const HINT = (PREVIEW ? 'You are on the preview page, which cannot reach a server.' : `The page at ${location.host} is not the CodeForge server.`) + ' Run “npm run build && npm run server” and open http://localhost:8787.'
const IDEAS = ['Find bugs and edge cases in this file', 'Convert this code to Python', 'What is the time complexity?', 'Refactor this for readability']
const inline = t => t.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((p, i) => p[0] === '`' && p.length > 1 ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('**') && p.length > 4 ? <b key={i}>{p.slice(2, -2)}</b> : p)
function CodeBlock({ lang, code, onInsert, onReplace }) {
  const [ok, setOk] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(code); setOk(true); setTimeout(() => setOk(false), 1500) } catch {} }
  return <div className="cb"><div className="cbh"><span>{lang || 'code'}</span><span className="sp" />
    <button onClick={copy}>{ok ? <Check size={12} /> : <Copy size={12} />}{ok ? 'Copied' : 'Copy'}</button>
    <button onClick={() => onInsert(code)}><CornerDownLeft size={12} />Insert</button>
    <button onClick={() => onReplace(code)}>Replace file</button></div><pre>{code.replace(/\n$/, '')}</pre></div>
}
function Msg({ m, onInsert, onReplace, onAsk }) {
  const parts = m.text.split(/```([\w+#-]*)\n?([\s\S]*?)```/g), user = m.role === 'user'
  const out = []
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i].trim()) out.push(<div key={i} className="txt">{parts[i].trim().split(/\n{2,}/).map((p, j) => <p key={j}>{inline(p)}</p>)}</div>)
    if (i + 2 < parts.length) out.push(user ? <pre key={i + 1} className="ucode">{parts[i + 2]}</pre> : <CodeBlock key={i + 1} lang={parts[i + 1]} code={parts[i + 2]} onInsert={onInsert} onReplace={onReplace} />)
  }
  return <div className={'bub ' + (user ? 'u' : 'a')}>
    {!user && <span className="av"><Sparkles size={13} /></span>}
    <div className="bubin">{out}{!user && parts.length > 1 && <button className="pill" onClick={() => onAsk('Explain what changed in the code you just gave and why.')}>Explain Changes</button>}</div></div>
}
export default function AIChatPanel({ getContext, onInsert, onReplace, onClose }) {
  const [msgs, setMsgs] = useState([]), [input, setInput] = useState(''), [busy, setBusy] = useState(false)
  const [err, setErr] = useState(''), [shareErr, setShareErr] = useState(false), end = useRef()
  const [hs, setHs] = useState('checking')
  useEffect(() => { fetch('/api/health').then(r => r.ok ? r.json() : Promise.reject()).then(h => setHs(h.configured ? 'ok' : 'nokey')).catch(() => setHs('down')) }, [])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, busy, err])
  const call = async list => {
    if (list[list.length - 1]?.role === 'assistant') { list = list.slice(0, -1); setMsgs(list) }
    setBusy(true); setErr('')
    const c = getContext(), ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 150000)
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ messages: list.slice(-8).map(({ role, text }) => ({ role, text })),
          context: { language: c.language, code: c.code.slice(0, 8000), selected: c.selected, error: shareErr ? c.error.slice(0, 2000) : '' } }) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || (r.status === 404 ? 'AI endpoint not found (HTTP 404). ' + HINT : `AI request failed (HTTP ${r.status}).`)) }
      if ((r.headers.get('content-type') || '').includes('application/json')) { const d = await r.json(); setMsgs([...list, { role: 'assistant', text: d.text || '(empty response)' }]) }
      else { const rd = r.body.getReader(), dec = new TextDecoder(); let acc = ''
        for (;;) { const { done, value } = await rd.read(); if (done) break; acc += dec.decode(value, { stream: true }); setMsgs([...list, { role: 'assistant', text: acc }]) }
        if (!acc) setMsgs([...list, { role: 'assistant', text: '(empty response)' }]) }
    } catch (e) { setErr(e.name === 'AbortError' ? 'The AI request timed out.' : e.message === 'Failed to fetch' ? 'Could not reach the AI server. Start it with “npm run server”.' : e.message) }
    finally { clearTimeout(t); setBusy(false) }
  }
  const send = t => { t = t.trim(); if (!t || busy) return; const l = [...msgs, { role: 'user', text: t }]; setMsgs(l); setInput(''); call(l) }
  const c0 = getContext()
  return <aside className="ai" aria-label="Forge AI assistant">
    <div className="aih"><span className="av big"><Sparkles size={15} /></span>
      <div><b>Forge AI</b><div className="muted sm">{c0.language} · {c0.selected ? 'selection' : 'whole file'} as context</div></div><span className="sp" />
      <button className="ib" title="New conversation" onClick={() => { setMsgs([]); setErr('') }}><Plus size={14} /></button>
      <button className="ib" title="Clear conversation" onClick={() => msgs.length && confirm('Clear this conversation?') && setMsgs([])}><Trash2 size={14} /></button>
      <button className="ib" title="Close assistant" onClick={onClose}><X size={14} /></button></div>
    <div className="chips">{ACTIONS.map(([I, k, v]) => <button key={k} className="pill" disabled={busy} onClick={() => send(v)}><I size={12} />{k}</button>)}</div>
    <div className="msgs">
      {hs === 'down' && <div className="note" role="alert">Forge AI can’t answer yet. {HINT}</div>}
      {hs === 'nokey' && <div className="note" role="alert">The server is running but has no AI key. Add <code>GEMINI_API_KEY</code> to <code>.env</code> and restart it.</div>}
      {!msgs.length && <div className="empty"><span className="av big"><Sparkles size={18} /></span><h3>How can I help with your code?</h3>
        <p className="muted">Pick an action above, select code and press Ask, or try:</p>
        {IDEAS.map(i => <button key={i} className="idea" onClick={() => send(i)}>{i}</button>)}</div>}
      {msgs.map((m, i) => <Msg key={i} m={m} onInsert={onInsert} onReplace={onReplace} onAsk={send} />)}
      {busy && msgs[msgs.length - 1]?.role === 'user' && <div className="bub a"><span className="av"><Sparkles size={13} /></span><div className="bubin dots"><i /><i /><i /></div></div>}
      {err && <div className="aerr" role="alert">{err}<button onClick={() => call(msgs)}><RotateCcw size={12} />Retry</button></div>}
      <div ref={end} /></div>
    <div className="comp"><textarea aria-label="Message Forge AI" rows="2" value={input} placeholder="Ask Forge AI anything about your code…"
      onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }} />
      <div className="compbar"><label className="muted sm"><input type="checkbox" checked={shareErr} onChange={e => setShareErr(e.target.checked)} /> Share latest error</label><span className="sp" />
        <button className="pill" disabled={busy} onClick={() => send('Explain the selected code.')} title="Ask AI about selected code">Ask selection</button>
        <button className="run sendb" onClick={() => send(input)} disabled={busy || !input.trim()} title="Send (Enter)"><Send size={14} /></button></div></div>
  </aside>
}
