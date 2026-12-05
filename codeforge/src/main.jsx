import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom'
import './index.css'
import ErrorBoundary from './components/ErrorBoundary'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { AUTH_ENABLED } from './config/features'
const pages = { home: () => import('./pages/HomePage'), editor: () => import('./pages/EditorPage'), auth: () => import('./pages/AuthPage'), dash: () => import('./pages/DashboardPage') }
const Home = lazy(pages.home)
const Editor = lazy(pages.editor)
const Auth = lazy(pages.auth)
const Dash = lazy(pages.dash)
// Preload every page plus the code editor (Monaco) in the background right after the first screen shows,
// so clicking to the dashboard or into a workspace doesn't wait for downloads.
const idle = window.requestIdleCallback || (f => setTimeout(f, 300))
idle(() => {
  Object.values(pages).forEach(load => load().catch(() => {}))
  import('./components/CodeEditor').then(() => import('@monaco-editor/react')).then(m => m.loader.init()).catch(() => {})
})
function Guard({ children, needW }) {
  const { user, loading } = useAuth(), loc = useLocation()
  if (loading) return <main className="auth"><p className="muted">Loading…</p></main>
  if (!user) return <Navigate to={'/login?next=' + encodeURIComponent(loc.pathname + loc.search)} replace />
  if (needW && !new URLSearchParams(loc.search).get('w')) return <Navigate to="/dashboard" replace />
  return children
}
const NotFound = () => <main className="p"><h1>404 — Page not found</h1><p className="muted">That route doesn’t exist.</p><Link to="/">Back to home</Link> · <Link to="/editor">Open editor</Link></main>
const Provider = AUTH_ENABLED ? AuthProvider : ({ children }) => children
const off = <Navigate to="/editor" replace />
createRoot(document.getElementById('root')).render(
  <BrowserRouter><Provider><ErrorBoundary><Suspense fallback={null}><Routes>
    <Route path="/" element={<Home />} />{AUTH_ENABLED ? <>
      <Route path="/editor" element={<Guard needW><Editor /></Guard>} />
      <Route path="/login" element={<Auth mode="login" />} /><Route path="/signup" element={<Auth mode="signup" />} /><Route path="/dashboard" element={<Guard><Dash /></Guard>} />
    </> : <>
      <Route path="/editor" element={<Editor />} />
      <Route path="/login" element={off} /><Route path="/signup" element={off} /><Route path="/dashboard" element={off} />
    </>}
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense></ErrorBoundary></Provider></BrowserRouter>)
