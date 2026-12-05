// Small browser cache so pages can show the last-known data instantly while fresh data loads in the background.
const P = 'cf:cache:'
export const cacheGet = k => { try { return JSON.parse(localStorage.getItem(P + k)) } catch { return null } }
export const cacheSet = (k, v) => { try { v == null ? localStorage.removeItem(P + k) : localStorage.setItem(P + k, JSON.stringify(v)) } catch {} }
export const cacheClear = () => { try { Object.keys(localStorage).filter(k => k.startsWith(P)).forEach(k => localStorage.removeItem(k)) } catch {} }
// The signed-in user's workspace list.
export const wsKey = uid => 'ws:' + uid
export const wsCacheGet = uid => uid ? cacheGet(wsKey(uid)) : null
export const wsCacheSet = (uid, list) => uid && cacheSet(wsKey(uid), list)
export const wsCachePut = (uid, w) => { if (!uid || !w) return; const l = wsCacheGet(uid) || []; wsCacheSet(uid, [w, ...l.filter(x => x.id !== w.id)]) }
