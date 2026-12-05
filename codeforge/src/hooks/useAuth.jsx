import { createContext, useContext, useEffect, useState } from 'react'
import { api } from '../services/api'
import { cacheGet, cacheSet, cacheClear } from '../services/cache'
const Ctx = createContext({ user: null, loading: false })
export const useAuth = () => useContext(Ctx)
export function AuthProvider({ children }) {
  // Show the last signed-in user immediately; the server check below confirms (or clears) it in the background.
  const cached = cacheGet('user')
  const [user, setUserState] = useState(cached), [loading, setLoading] = useState(!cached)
  const setUser = u => { if (!u) cacheClear(); else if (u.id !== cacheGet('user')?.id) { cacheClear(); cacheSet('user', u) } else cacheSet('user', u); setUserState(u) }
  useEffect(() => { api('/me').then(r => { if (r.ok) setUser(r.data.user); else if (r.status === 401) setUser(null); setLoading(false) }) }, [])
  const submit = async (path, b) => { const r = await api(path, 'POST', b); if (r.ok) setUser(r.data.user); return r }
  const logout = async () => { await api('/logout', 'POST'); setUser(null) }
  return <Ctx.Provider value={{ user, loading, login: b => submit('/login', b), signup: b => submit('/signup', b), logout }}>{children}</Ctx.Provider>
}
