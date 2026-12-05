// Runs code through the CodeForge server (/api/run), which forwards it to Wandbox (or Judge0 as a backup).
// The whole request, including reading the answer, is limited to 45 s so the editor can never stay on "Running" forever.
export async function executeCode(lang, code, stdin) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 45000), t0 = performance.now()
  try {
    const r = await fetch('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: c.signal, cache: 'no-store',
      body: JSON.stringify({ lang: lang.id, code, stdin }) })
    const d = await r.json().catch(() => ({}))
    const ms = Math.round(performance.now() - t0)
    if (r.status === 401) throw new Error('Your session has expired. Please log in again, then press Run.')
    if (!r.ok) throw new Error(d.error || `Execution failed (HTTP ${r.status}).`)
    const compileOk = !d.compile || d.compile.code === 0
    return { ok: compileOk && d.run?.code === 0, language: d.language, version: d.version, compile: d.compile, run: d.run, ms }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The code runner did not answer within 45 seconds. Please press Run again.')
    if (e instanceof TypeError) throw new Error('Could not reach the CodeForge server. Make sure it is running (npm start), then refresh the page.')
    throw e
  } finally { clearTimeout(t) }
}
