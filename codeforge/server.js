import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn, execFile } from 'node:child_process'
const AUTH = process.env.AUTH_ENABLED === 'true'
const auth = AUTH ? await import('./auth.js') : null
const PORT = process.env.PORT || 8787, GKEY = process.env.GEMINI_API_KEY, AKEY = process.env.ANTHROPIC_API_KEY
const PROVIDER = process.env.AI_PROVIDER || (GKEY ? 'gemini' : 'anthropic'), KEY = PROVIDER === 'gemini' ? GKEY : AKEY
const MODEL = process.env.AI_MODEL || (PROVIDER === 'gemini' ? 'gemini-3.5-flash-lite' : 'claude-haiku-5-5') // fast models first; set AI_MODEL for a stronger one
const SYS = 'You are Forge AI, a coding assistant inside the CodeForge online IDE. Be concise and accurate: lead with the answer and keep explanations short unless asked for detail. Use Markdown; put code in fenced blocks with the language name. When giving corrected or generated code, give the complete code in one fenced block, then explain briefly.'
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }
const send = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)) }
async function chat(req, res) {
  if (AUTH) await auth.whenReady()
  if (AUTH && !auth.isAuthed(req)) return send(res, 401, { error: 'Please log in to use Forge AI.' })
  let raw = ''
  for await (const c of req) { raw += c; if (raw.length > 100000) return send(res, 413, { error: 'Request too large.' }) }
  let b; try { b = JSON.parse(raw) } catch { return send(res, 400, { error: 'Invalid JSON.' }) }
  if (!KEY) return send(res, 503, { error: `AI is not configured. Add ${PROVIDER === 'gemini' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY'} to .env and restart the server.` })
  const msgs = (b.messages || []).filter(m => ['user', 'assistant'].includes(m.role) && typeof m.text === 'string').slice(-8).map(m => ({ role: m.role, content: m.text.slice(0, 4000) }))
  while (msgs.length && msgs[0].role !== 'user') msgs.shift()
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return send(res, 400, { error: 'A user message is required.' })
  const x = b.context || {}
  msgs[msgs.length - 1].content += `\n\n[Editor context]\nLanguage: ${x.language}\n${x.selected ? 'Selected code' : 'Current file'}:\n\`\`\`\n${String(x.code || '').slice(0, 8000)}\n\`\`\`` + (x.error ? `\nLatest execution error:\n${String(x.error).slice(0, 2000)}` : '')
  try {
    const gem = PROVIDER === 'gemini', base = process.env.GEMINI_BASE || 'https://generativelanguage.googleapis.com'
    const call =(model, noThink, signal) => fetch(gem ? `${base}/v1beta/models/${model}:streamGenerateContent?alt=sse` : 'https://api.anthropic.com/v1/messages', { method: 'POST', signal,
      headers: gem ? { 'content-type': 'application/json', 'x-goog-api-key': KEY } : { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(gem ? { systemInstruction: { parts: [{ text: SYS }] }, contents: msgs.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: 2048, ...(noThink ? { thinkingConfig: { thinkingBudget: 0 } } : {}) } } : { model, max_tokens: 1500, system: SYS, messages: msgs }) })
    // One model attempt. Some models reject the "thinking off" option with a generic 400: remember that and resend without it.
    const attempt = async (model, signal) => { for (;;) {
      const noThink = gem && thinkOff && !thinkUnsupported.has(model), r = await call(model, noThink, signal)
      if (r.status === 400 && noThink) { thinkUnsupported.add(model); continue }
      return r } }
    const { r, model } = await race(attempt)
    if (model) console.log(`AI answered by ${model}`)
    if (!r.ok) { const d = await r.json().catch(() => ({})); return send(res, r.status === 429 ? 429 : 502, { error: r.status === 429 ? 'AI rate limit reached. Try again shortly.' : r.status === 503 ? 'The AI model is busy right now (high traffic). Please try again in a moment.' : `AI provider error (${r.status}): ${d.error?.message || 'unknown'}` }) }
    if (!gem) { const d = await r.json().catch(() => ({})); return send(res, 200, { text: (d.content || []).filter(c => c.type === 'text').map(c => c.text).join('') || '(empty response)' }) }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' })
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', any = false, blocked = false
    try {
      for (;;) {
        const { done, value } = await rd.read(); if (done) break
        buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop()
        for (const ln of lines) { if (!ln.startsWith('data:')) continue; let j; try { j = JSON.parse(ln.slice(5)) } catch { continue }
          const t = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''); if (t) { any = true; res.write(t) }
          if (j.promptFeedback?.blockReason) blocked = true }
      }
      if (!any) res.write(blocked ? 'The AI declined to answer this request.' : '(empty response)')
    } catch { res.write('\n\n[The connection to the AI was interrupted. Try again.]') }
    return res.end()
  } catch (e) { send(res, 504, { error: e.name === 'TimeoutError' ? 'AI request timed out.' : 'Could not reach the AI provider.' }) }
}
// These models reject the "thinking off" option with a 400 (they don't think anyway); known up front to save a round trip.
const thinkOff = process.env.AI_THINKING !== 'on', thinkUnsupported = new Set(['gemini-3.5-flash-lite', 'gemini-flash-lite-latest'])
// Backup models used when the main one is overloaded, fastest first. Override with AI_FALLBACKS=model-a,model-b in .env
const FALLBACKS = (process.env.AI_FALLBACKS ?? (PROVIDER === 'gemini' ? 'gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-3.8-flash' : '')).split(',').map(s => s.trim()).filter(Boolean)
const MODELS = [...new Set([MODEL, ...FALLBACKS])]
const HEDGE_MS = +process.env.AI_HEDGE_MS || 1000      // no first byte after this long → also ask the next model in parallel
const FIRST_BYTE_MS = +process.env.AI_FIRST_BYTE_MS || 10000 // no first byte after this long → give up on that model
const COOL_MS = 3 * 60000                               // a busy / rate-limited model is skipped for this long
const RETRYABLE = [404, 429, 500, 502, 503, 504], cooling = new Map()
// Ask the models in order, starting the next one early if the current one is slow; the first good answer wins.
function race(attempt) {
  const now = Date.now(), ready = MODELS.filter(m => !(cooling.get(m) > now)), models = ready.length ? ready : MODELS
  return new Promise(resolve => {
    let idx = 0, pending = 0, done = false, last = null
    const live = new Set()
    const finish = out => { done = true; for (const c of live) if (c !== out.ctrl) c.abort(); resolve(out) }
    const start = () => {
      if (done || idx >= models.length) return
      const model = models[idx++], ctrl = new AbortController(); live.add(ctrl); pending++
      const hedge = setTimeout(start, HEDGE_MS), slow = setTimeout(() => ctrl.abort(new DOMException('slow', 'TimeoutError')), FIRST_BYTE_MS)
      const failed = r => {
        clearTimeout(hedge); clearTimeout(slow); live.delete(ctrl); pending--
        if (done) return
        cooling.set(model, Date.now() + COOL_MS); last = r || last
        console.warn(`AI model ${model} unavailable (${r ? 'HTTP ' + r.status : 'timeout / network error'}), skipping it for 3 min`)
        start()
        if (!done && !pending && idx >= models.length) finish({ r: last || { ok: false, status: 503, json: async () => ({}) } })
      }
      attempt(model, AbortSignal.any([ctrl.signal, AbortSignal.timeout(120000)])).then(r => {
        if (done) return r.body?.cancel().catch(() => {})
        if (!r.ok && RETRYABLE.includes(r.status)) return failed(r)
        clearTimeout(hedge); clearTimeout(slow); finish({ r, model, ctrl })
      }, () => failed(null))
    }
    start()
  })
}
// Code execution. Wandbox (free, no key) is used first; Judge0 is an optional backup when JUDGE0_KEY is set.
const J0 = (process.env.JUDGE0_URL || 'https://judge0-ce.p.rapidapi.com').replace(/\/+$/, ''), J0KEY = process.env.JUDGE0_KEY
const j0Headers = () => ({ 'content-type': 'application/json', ...(J0KEY ? { 'X-RapidAPI-Key': J0KEY, 'X-RapidAPI-Host': new URL(J0).host } : {}) })
// Which Judge0 language to use for each editor language (newest matching version wins), with fallback ids.
const J0LANG = { python: [/^Python \(3/, 71], javascript: [/^JavaScript \(Node/, 63], cpp: [/^C\+\+ \(GCC/, 54], java: [/^Java \(OpenJDK/, 62] }
let j0Langs = null
async function j0Language(lang) {
  if (!j0Langs) try { const r = await fetch(J0 + '/languages', { headers: j0Headers(), signal: AbortSignal.timeout(15000) }); if (r.ok) j0Langs = await r.json() } catch {}
  const [re, id] = J0LANG[lang], ver = n => (n.match(/[\d.]+/) || ['0'])[0]
  const best = (j0Langs || []).filter(l => re.test(l.name)).sort((a, b) => ver(b.name).localeCompare(ver(a.name), undefined, { numeric: true }))[0]
  return best || { id, name: '' }
}
const b64 = s => Buffer.from(s || '', 'utf8').toString('base64'), unb64 = s => s ? Buffer.from(s, 'base64').toString('utf8') : ''
class RunError extends Error { constructor(status, msg) { super(msg); this.status = status } }
async function judge0(b) {
  const L = await j0Language(b.lang)
  const r = await fetch(J0 + '/submissions?base64_encoded=true&wait=true', { method: 'POST', headers: j0Headers(), signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ language_id: L.id, source_code: b64(b.code), stdin: b64(String(b.stdin || '')) }) })
  if (!r.ok) {
    const t = await r.text().catch(() => '')
    throw new RunError(r.status === 429 ? 429 : 502, r.status === 429 ? 'Judge0 daily/rate limit reached. Try again later.'
      : r.status === 401 || r.status === 403 ? 'Judge0 rejected the key. Check JUDGE0_KEY in .env and that you are subscribed to Judge0 CE on RapidAPI.'
      : `Judge0 error (HTTP ${r.status}). ${t.slice(0, 200)}`)
  }
  const d = await r.json(), st = d.status || {}, compileErr = st.id === 6
  const note = ![3, 4, 6].includes(st.id) && st.description ? `\n[${st.description}]` : ''
  const [language, version] = L.name ? [L.name.replace(/ \(.*/, ''), (L.name.match(/\((.*)\)/) || [])[1] || ''] : [b.lang, '']
  return { language, version, time: d.time, memory: d.memory,
    compile: unb64(d.compile_output) || compileErr ? { stdout: '', stderr: unb64(d.compile_output), code: compileErr ? 1 : 0 } : undefined,
    run: compileErr ? undefined : { stdout: unb64(d.stdout), stderr: unb64(d.stderr) + unb64(d.message) + note, code: d.exit_code ?? (st.id === 3 ? 0 : 1), signal: d.exit_signal || null } }
}

// Wandbox (wandbox.org): free, no key needed. The newest stable compiler for each language is picked from its list.
const WB = 'https://wandbox.org/api'
const WBLANG = { python: [/^cpython-3\.\d+\.\d+$/, 'cpython-3.14.10', 'Python'], cpp: [/^gcc-\d+\.\d+\.\d+$/, 'gcc-13.2.0', 'C++ (GCC)'],
  javascript: [/^nodejs-\d+\.\d+\.\d+$/, 'nodejs-20.17.0', 'JavaScript (Node.js)'], java: [/^openjdk-jdk-\d+/, 'openjdk-jdk-22+36', 'Java (OpenJDK)'] }
let wbList = null, wbAt = 0
async function wbCompiler(lang) {
  if (!wbList || Date.now() - wbAt > 864e5) try { const r = await fetch(WB + '/list.json', { signal: AbortSignal.timeout(10000) }); if (r.ok) { wbList = await r.json(); wbAt = Date.now() } } catch {}
  const [re, fallback] = WBLANG[lang], num = s => s.replace(/^[a-z-]+/, '')
  const best = (wbList || []).map(c => c.name).filter(n => re.test(n)).sort((a, b) => num(b).localeCompare(num(a), undefined, { numeric: true }))[0]
  return best || fallback
}
async function wandbox(b) {
  const compiler = await wbCompiler(b.lang)
  // Wandbox saves Java code as prog.java, so a top-level "public class X" would not compile; drop the "public".
  const code = b.lang === 'java' ? b.code.replace(/^(\s*)public\s+((?:final\s+|abstract\s+)*class\s+\w+)/m, '$1$2') : b.code
  const r = await fetch(WB + '/compile.json', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(40000),
    body: JSON.stringify({ compiler, code, stdin: String(b.stdin || ''), ...(b.lang === 'cpp' ? { options: 'c++17' } : {}) }) })
  if (!r.ok) throw new RunError(502, `Wandbox error (HTTP ${r.status}). ${(await r.text().catch(() => '')).slice(0, 200)}`)
  const d = await r.json(), status = +d.status || 0, ran = !!(d.program_output || d.program_error)
  const compileFailed = status !== 0 && !!d.compiler_error && !ran
  const killed = d.signal || status === 137 ? `\n[Program was stopped${d.signal ? ` (${d.signal})` : ''}: it ran too long or used too much memory.]` : ''
  return { language: WBLANG[b.lang][2], version: compiler.replace(/^[a-z]+-(jdk-)?/, ''),
    compile: d.compiler_error ? { stdout: '', stderr: d.compiler_error, code: compileFailed ? 1 : 0 } : undefined,
    run: compileFailed ? undefined : { stdout: d.program_output || '', stderr: (d.program_error || '') + killed, code: status, signal: d.signal || null } }
}

// Local runner: Python / JavaScript run directly on this machine in milliseconds instead of a 2-10 s trip to Wandbox.
// Only for requests from this computer (localhost) and only when LOCAL_RUN=true, because it runs the code with your
// user's permissions. Anyone reaching the server over the network still goes through Wandbox.
const LOCAL_RUN = process.env.LOCAL_RUN === 'true'
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const LOCAL = { python: { cmd: PY, ext: '.py', name: 'Python' }, javascript: { cmd: process.execPath, ext: '.js', name: 'JavaScript (Node.js)', version: process.version.slice(1) } }
const isLoopback = req => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '')
const localVersions = {}
if (LOCAL_RUN) execFile(PY, ['--version'], (e, out, err) => { const v = /([\d.]+)/.exec(out || err || ''); if (!e && v) localVersions.python = v[1]; else console.warn(`LOCAL_RUN: "${PY}" not found, Python will run on Wandbox.`) })
function localRun(b) {
  const L = LOCAL[b.lang], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-')), file = path.join(dir, 'main' + L.ext)
  fs.writeFileSync(file, b.code)
  return new Promise(resolve => {
    const p = spawn(L.cmd, [path.basename(file)], { cwd: dir, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' } })
    let out = '', err = '', killed = ''
    const cap = (s, d) => s.length > 1e6 ? s : s + d
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8') // keeps multi-byte characters intact across chunks
    p.stdout.on('data', d => { out = cap(out, d) }); p.stderr.on('data', d => { err = cap(err, d) })
    const t = setTimeout(() => { killed = '\n[Program was stopped: it ran longer than 10 s.]'; p.kill() }, 10000)
    p.stdin.on('error', () => {}); p.stdin.end(String(b.stdin || ''))
    const done = (code, signal) => { clearTimeout(t); fs.rm(dir, { recursive: true, force: true }, () => {})
      err = err.split(dir + path.sep).join('') // tracebacks show "main.py", not the temp folder
      resolve({ language: L.name, version: L.version || localVersions[b.lang] || '', run: { stdout: out, stderr: err + killed, code: code ?? 1, signal: signal || null } }) }
    p.on('error', e => { err += e.message; done(1) }); p.on('close', done)
  })
}
const canRunLocally = (req, b) => LOCAL_RUN && isLoopback(req) && LOCAL[b.lang] && (b.lang !== 'python' || localVersions.python)

async function run(req, res) {
  if (AUTH) await auth.whenReady()
  if (AUTH && !auth.isAuthed(req)) return send(res, 401, { error: 'Please log in to run code.' })
  let raw = ''
  for await (const c of req) { raw += c; if (raw.length > 300000) return send(res, 413, { error: 'Code too large.' }) }
  let b; try { b = JSON.parse(raw) } catch { return send(res, 400, { error: 'Invalid JSON.' }) }
  if (!WBLANG[b.lang] || typeof b.code !== 'string') return send(res, 400, { error: 'Unknown language.' })
  if (canRunLocally(req, b)) return send(res, 200, await localRun(b))
  const backup = !!J0KEY || !J0.includes('rapidapi') && !!process.env.JUDGE0_URL
  try { return send(res, 200, await wandbox(b)) }
  catch (e) {
    console.warn('Wandbox run failed:', e.message, backup ? '- trying Judge0' : '')
    if (!backup) return send(res, e.status || 504, { error: e.name === 'TimeoutError' ? 'Code execution timed out (60 s).' : e.status ? e.message : 'Could not reach the code runner (Wandbox). Check your internet connection and try again.' })
  }
  try { send(res, 200, await judge0(b)) }
  catch (e) { send(res, e.status || 504, { error: e.name === 'TimeoutError' ? 'Code execution timed out.' : e.status ? e.message : 'Could not reach the code runners.' }) }
}
wbCompiler('python').catch(() => {}) // load Wandbox's compiler list now, so the first C++/Java run doesn't wait for it
const DIST = path.resolve('dist')
http.createServer(async (req, res) => {
  // Request log (API calls and page scripts) to help diagnose problems. Set LOG_REQUESTS=off in .env to silence it.
  if (process.env.LOG_REQUESTS !== 'off' && /^\/(api|assets\/(index|EditorPage|DashboardPage))/.test(req.url)) {
    const t0 = Date.now(); res.on('finish', () => console.log(`${new Date().toLocaleTimeString()} ${req.method} ${req.url.split('?')[0]} -> ${res.statusCode} (${Date.now() - t0} ms)`))
  }
  if (AUTH && await auth.api(req, res)) return
  if (req.method === 'POST' && req.url === '/api/chat') return chat(req, res)
  if (req.method === 'GET' && req.url === '/api/health') return send(res, 200, { ok: true, provider: PROVIDER, configured: !!KEY })
  if (req.method === 'POST' && req.url === '/api/run') return run(req, res)
  if (req.url.startsWith('/api/')) return send(res, 404, { error: 'Not found' })
  let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0]))
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end('Run "npm run build" first.') }
  // index.html is never cached, so a rebuild shows up on the next refresh; hashed files in /assets can be cached forever.
  const cache = f.includes(path.sep + 'assets' + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache'
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': cache }); fs.createReadStream(f).pipe(res)
}).listen(PORT, () => console.log(`CodeForge server on http://localhost:${PORT} (AI: ${KEY ? PROVIDER + ' configured' : 'NOT configured'})`))
