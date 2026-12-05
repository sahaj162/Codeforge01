export async function api(path, method = 'GET', body) {
  try {
    const r = await fetch('/api' + path, { method, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) })
    const data = await r.json().catch(() => null)
    // No JSON body = the request never reached the CodeForge server (e.g. Vite's dev proxy answers 500/502 when it isn't running).
    if (!data && !r.ok) return { ok: false, status: r.status, data: { error: 'Could not reach the CodeForge server. Start it with “npm run server”.' } }
    return { ok: r.ok, status: r.status, data: data || {} }
  } catch { return { ok: false, status: 0, data: { error: 'Could not reach the CodeForge server. Start it with “npm run server”.' } } }
}
