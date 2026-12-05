import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
export default function AuthPage({ mode }) {
  const { user, loading, login, signup } = useAuth(), nav = useNavigate(), signupMode = mode === 'signup'
  const [f, setF] = useState({ name: '', email: '', password: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const q = new URLSearchParams(location.search).get('next') || '/dashboard', next = q.startsWith('/') && !q.startsWith('//') ? q : '/dashboard'
  useEffect(() => { if (user) nav(next, { replace: true }) }, [user])
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); const r = await (signupMode ? signup(f) : login(f)); setBusy(false); if (!r.ok) setErr(r.data.error || 'Something went wrong.') }
  const qs = location.search, hasNext = new URLSearchParams(qs).has('next')
  if (loading) return <main className="auth"><p className="muted">Loading…</p></main>
  return <main className="auth"><form className="authcard" onSubmit={submit}>
    <Link className="logo" to="/">&lt;/&gt; CodeForge</Link>
    <h1>{signupMode ? 'Create your account' : 'Welcome back'}</h1>
    {hasNext && <div className="note">Please log in or create an account to continue.</div>}
    <p className="muted">{signupMode ? 'Get your own dashboard and workspaces.' : 'Log in to open your dashboard.'}</p>
    {signupMode && <label>Name<input value={f.name} onChange={set('name')} autoComplete="name" required maxLength={40} /></label>}
    <label>Email<input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
    <label>Password<input type="password" value={f.password} onChange={set('password')} autoComplete={signupMode ? 'new-password' : 'current-password'} required minLength={signupMode ? 8 : 1} placeholder={signupMode ? 'At least 8 characters' : ''} /></label>
    {err && <div className="aerr2" role="alert">{err}</div>}
    <button className="run" disabled={busy}>{busy ? 'Please wait…' : signupMode ? 'Sign up' : 'Log in'}</button>
    <p className="muted sm">{signupMode ? <>Already have an account? <Link to={'/login' + qs}>Log in</Link></> : <>New here? <Link to={'/signup' + qs}>Create an account</Link></>}</p>
    <p className="muted sm">Passwords are hashed on the CodeForge server.</p>
  </form></main>
}
