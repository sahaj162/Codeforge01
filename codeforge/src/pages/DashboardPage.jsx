import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Trash2, LogOut, X, Search } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { api } from '../services/api'
import { LANGS, langOfKey } from '../config/languages'
import { wsCacheGet, wsCacheSet, wsCachePut } from '../services/cache'

// Small pop-up window that asks for the new workspace's details before creating it.
function NewWorkspaceDialog({ onClose, onCreated }) {
  const [f, setF] = useState({ name: '', lang: 'python', description: '' }), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const box = useRef()
  useEffect(() => {
    const key = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key); box.current?.querySelector('input')?.focus()
    return () => document.removeEventListener('keydown', key)
  }, [])
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const submit = async e => {
    e.preventDefault(); if (!f.name.trim()) return setErr('Enter a workspace name.')
    setBusy(true); setErr('')
    const r = await api('/workspaces', 'POST', f); setBusy(false)
    r.ok ? onCreated(r.data.workspace) : setErr(r.data.error || 'Could not create the workspace.')
  }
  return <div className="modalback" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <form ref={box} className="modal" role="dialog" aria-modal="true" aria-labelledby="nw-title" onSubmit={submit}>
      <div className="modalhead"><h2 id="nw-title">New workspace</h2><span className="sp" /><button type="button" className="ib" onClick={onClose} aria-label="Close"><X size={14} /></button></div>
      <label>Workspace name<input value={f.name} onChange={set('name')} maxLength={40} placeholder="e.g. DSA practice" required /></label>
      <label>Starting language<select value={f.lang} onChange={set('lang')}>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
      <label>Description <span className="muted">(optional)</span><textarea rows="3" value={f.description} onChange={set('description')} maxLength={200} placeholder="What is this workspace for?" /></label>
      {err && <div className="aerr2" role="alert">{err}</div>}
      <div className="modalfoot"><button type="button" onClick={onClose}>Cancel</button><button className="run" disabled={busy}>{busy ? 'Creating…' : 'Create workspace'}</button></div>
    </form>
  </div>
}

export default function DashboardPage() {
  const { user, loading, logout } = useAuth(), nav = useNavigate()
  // Start from the cached list (instant), then refresh it from the server in the background.
  const [list, setList] = useState(() => wsCacheGet(user?.id)), [search, setSearch] = useState(''), [creating, setCreating] = useState(false), [err, setErr] = useState(''), [conf, setConf] = useState(''), [edit, setEdit] = useState(null)
  useEffect(() => { if (!loading && !user) nav('/login?next=/dashboard', { replace: true }) }, [loading, user])
  useEffect(() => { if (!user) return; if (new URLSearchParams(location.search).get('missing')) setErr('That workspace was not found in your account.')
    api('/workspaces').then(r => r.status === 401 ? nav('/login?next=/dashboard', { replace: true }) : r.ok ? setList(r.data.workspaces.slice().sort((a, b) => b.updated - a.updated)) : setErr(r.data.error)) }, [user?.id])
  useEffect(() => { if (list) wsCacheSet(user?.id, list) }, [list])
  if (!user) return <main className="auth"><p className="muted">Loading…</p></main>
  const del = async id => { if (conf !== id) return setConf(id); const r = await api('/workspaces/' + id, 'DELETE'); if (r.ok) setList(l => l.filter(w => w.id !== id)); setConf('') }
  const rename = async w => { const r = await api('/workspaces/' + w.id, 'PUT', { name: edit.v }); if (r.ok) setList(l => l.map(x => x.id === w.id ? { ...x, name: r.data.workspace.name } : x)); else setErr(r.data.error); setEdit(null) }
  // Search: every word typed must appear in the workspace's name, description, or one of its languages.
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const wLangs = w => [...new Set(Object.keys(w.codes || {}).map(langOfKey))] // the three web files count as one "Web" language
  const shown = (list || []).filter(w => { const hay = [w.name, w.description, LANGS[w.lang]?.label, ...wLangs(w).map(k => LANGS[k]?.label || k)].join(' ').toLowerCase(); return words.every(x => hay.includes(x)) })
  const langs = [...new Set((list || []).flatMap(wLangs))]
  const last = (list || []).reduce((a, w) => Math.max(a, w.updated || 0), 0)
  return <div className="dash">
    <header className="dhead"><Link className="logo" to="/">&lt;/&gt; CodeForge</Link><span className="sp" /><span className="muted">{user.name} · {user.email}</span>
      <button onClick={async () => { await logout(); nav('/') }}><LogOut size={13} />Log out</button></header>
    <h2 className="dh2">Hi {user.name}!</h2>
    <p className="muted dsub">{list && !list.length ? 'Welcome to CodeForge. Create your first workspace to start coding.' : 'This is your personal dashboard. Open a workspace or create a new one.'}</p>
    <div className="stats"><div className="stat"><b>{list?.length ?? '–'}</b><span className="muted">Workspaces</span></div>
      <div className="stat"><b>{list ? langs.length : '–'}</b><span className="muted">Languages with saved code</span></div>
      <div className="stat"><b className="sm2">{last ? new Date(last).toLocaleDateString() : '–'}</b><span className="muted">Last edited</span></div></div>
    <div className="dnew">
      <div className="dsearch"><Search size={14} aria-hidden="true" /><input type="search" aria-label="Search workspaces" placeholder="Search workspaces by name, description or language…" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Escape' && setSearch('')} /></div>
      <button className="run" onClick={() => setCreating(true)}><Plus size={13} />Create workspace</button></div>
    {creating && <NewWorkspaceDialog onClose={() => setCreating(false)} onCreated={w => { setCreating(false); wsCachePut(user.id, w); nav('/editor?w=' + w.id) }} />}
    {err && <div className="aerr2" role="alert">{err}</div>}
    {list && !list.length && <p className="muted">No workspaces yet. Click “Create workspace” to create your first one.</p>}
    {list && !!list.length && !!search.trim() && !shown.length && <p className="muted">No workspaces match “{search.trim()}”. <button onClick={() => setSearch('')}>Clear search</button></p>}
    {list && !!search.trim() && !!shown.length && <p className="muted sm">{shown.length} of {list.length} workspaces</p>}
    <div className="dgrid">{shown.map(w => <article key={w.id} className="dcard">
      {edit?.id === w.id ? <input autoFocus aria-label="Workspace name" value={edit.v} onChange={e => setEdit({ id: w.id, v: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') rename(w); if (e.key === 'Escape') setEdit(null) }} onBlur={() => rename(w)} /> : <h3>{w.name}</h3>}
      {w.description && <p className="muted sm wdesc">{w.description}</p>}
      <div className="badges">{wLangs(w).map(k => <span key={k} className="badge">{LANGS[k]?.label.split(' ')[0] || k}</span>)}{!Object.keys(w.codes || {}).length && <span className="badge">empty</span>}</div>
      <span className="muted sm">Edited {new Date(w.updated).toLocaleString()}</span>
      <div className="row"><Link className="btn solid" to={'/editor?w=' + w.id}>Open</Link><button onClick={() => setEdit({ id: w.id, v: w.name })}>Rename</button>
        <button onClick={() => del(w.id)} aria-label={`Delete ${w.name}`}>{conf === w.id ? 'Confirm delete' : <Trash2 size={12} />}</button></div></article>)}</div>
  </div>
}
