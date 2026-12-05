// Accounts, sessions and workspaces, stored in Postgres (Neon). Nothing is written to local files.
import crypto from 'node:crypto'
import pg from 'pg'

// The server starts even if the database is missing or unreachable; account pages then show a clear error,
// and the connection is retried on the next request.
// sslmode=require is treated as verify-full by pg anyway; say so explicitly to avoid its startup warning.
const URL_ = (process.env.DATABASE_URL || '').trim().replace(/^["']|["']$/g, '').replace(/sslmode=(require|prefer|verify-ca)\b/, 'sslmode=verify-full')
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_)
let pool = null, SECRET = process.env.SESSION_SECRET || null, ready = null
const q = (text, params) => pool.query(text, params)
if (!URL_) console.warn('WARNING: DATABASE_URL is empty in .env, so login/signup will not work until you add your Neon connection string and restart.')

async function setup() {
  if (!URL_) throw new DbError('The database is not configured. Add DATABASE_URL (your Neon connection string) to .env and restart the server.')
  if (!pool) {
    pool = new pg.Pool({ connectionString: URL_, ssl: local ? false : { rejectUnauthorized: true }, max: 5, idleTimeoutMillis: 10 * 60000, keepAlive: true, connectionTimeoutMillis: 15000 })
    pool.on('error', e => console.error('Postgres connection error:', e.message)) // Neon closes idle connections; the pool reconnects
  }
  // Create the tables on first start.
  await q(`CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, salt text NOT NULL, hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now())`)
  await q(`CREATE TABLE IF NOT EXISTS workspaces (
    id text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, name text NOT NULL,
    lang text NOT NULL DEFAULT 'python', codes jsonb NOT NULL DEFAULT '{}', stdin text NOT NULL DEFAULT '',
    updated double precision NOT NULL)`)
  await q("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT ''")
  await q('CREATE INDEX IF NOT EXISTS workspaces_user_idx ON workspaces(user_id)')
  await q('CREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY, value text NOT NULL)')
  // Failed login attempts, kept in the database so the limit holds across serverless instances (Vercel).
  await q('CREATE TABLE IF NOT EXISTS login_attempts (k text PRIMARY KEY, n int NOT NULL DEFAULT 0, at timestamptz NOT NULL DEFAULT now())')
  // Session-signing secret: SESSION_SECRET from .env, otherwise one generated once and kept in the database.
  if (!SECRET) {
    await q("INSERT INTO app_settings (key, value) VALUES ('session_secret', $1) ON CONFLICT (key) DO NOTHING", [crypto.randomBytes(32).toString('hex')])
    SECRET = (await q("SELECT value FROM app_settings WHERE key = 'session_secret'")).rows[0].value
  }
  console.log('Connected to Postgres; accounts and workspaces are stored in the database.')
}
class DbError extends Error {}
// Two instances starting at once (common on Vercel) can race on CREATE TABLE IF NOT EXISTS and get a duplicate-key
// error from Postgres; the table exists by then, so simply run the setup again.
const RACE = ['23505', '42P07']
const init = () => ready || (ready = setup().catch(e => RACE.includes(e.code) ? setup() : Promise.reject(e)).catch(e => {
  ready = null
  if (e instanceof DbError) throw e
  console.error('Could not connect to the database:', e.message)
  throw new DbError(`Could not connect to the database (${e.message}). Check DATABASE_URL in .env.`)
}))
if (URL_) init().catch(() => {}) // connect early so the first login is fast
// Neon puts the database to sleep after ~5 idle minutes and waking it takes 1-3 s. While someone used the site in the
// last 20 minutes, ping it every 4 minutes so it stays awake (and the connection stays open). Idle hours cost nothing.
let lastUse = Date.now()
setInterval(() => { if (pool && SECRET && Date.now() - lastUse < 20 * 60000) q('SELECT 1').catch(() => {}) }, 4 * 60000).unref()

const json = (res, c, o, h = {}) => { res.writeHead(c, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(o)); return true }
const sign = v => SECRET ? crypto.createHmac('sha256', SECRET).update(v).digest('base64url') : ''
// Compare byte lengths, not string lengths: timingSafeEqual throws on buffers of different sizes (e.g. a cookie with "é").
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y) }
const cookie = (v, age) => `cf_sid=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${process.env.COOKIE_SECURE || process.env.VERCEL ? '; Secure' : ''}`
// The signed cookie also carries the name and email, so "who am I" needs no database query.
const issue = u => { const b = Buffer.from(JSON.stringify({ uid: u.id, name: u.name, email: u.email, exp: Date.now() + 7 * 864e5 })).toString('base64url'); return cookie(b + '.' + sign(b), 604800) }
const session = req => { const m = /(?:^|; )cf_sid=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null; const [b, s] = m[1].split('.'); if (!s || !same(sign(b), s)) return null
  try { const d = JSON.parse(Buffer.from(b, 'base64url')); return d.exp > Date.now() && d.uid ? d : null } catch { return null } }
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, (e, k) => e ? no(e) : ok(k.toString('hex'))))
const pub = u => ({ id: u.id, name: u.name, email: u.email })
const WS = 'id, name, description, lang, codes, stdin, updated'
class BadRequest extends Error {}
const body = async req => { let r = ''; for await (const c of req) { r += c; if (r.length > 300000) throw new BadRequest() } try { return r ? JSON.parse(r) : {} } catch { throw new BadRequest() } }
export const isAuthed = req => !!session(req)
// The visitor's IP. Behind Vercel's proxy the socket address is the proxy, so use the header Vercel sets;
// elsewhere that header could be faked by the client, so it is ignored.
const clientIp = req => (process.env.VERCEL && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || ''
// The session-signing secret is loaded from the database at startup; wait for it so requests sent right after a
// restart aren't wrongly treated as logged out.
export const whenReady = () => SECRET ? null : init().catch(() => {})
const LANGS = ['cpp', 'java', 'python', 'javascript', 'web'], CODE_KEYS = ['cpp', 'java', 'python', 'javascript', 'html', 'css', 'webjs']

export async function api(req, res) {
  const p = new URL(req.url, 'http://x').pathname, m = req.method
  if (!/^\/api\/(signup|login|logout|me|workspaces)(\/|$)/.test(p)) return false
  try {
    try { await init() } catch (e) { return json(res, 503, { error: e.message }) }
    if (m !== 'GET' && m !== 'DELETE' && !(req.headers['content-type'] || '').includes('application/json')) return json(res, 415, { error: 'JSON required.' })
    lastUse = Date.now()
    const b = m === 'GET' ? {} : await body(req), sess = session(req), uid = sess?.uid

    if (p === '/api/signup' && m === 'POST') {
      const name = String(b.name || '').trim().slice(0, 40), email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '')
      if (!name) return json(res, 400, { error: 'Enter your name.' })
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) return json(res, 400, { error: 'Enter a valid email.' })
      if (pw.length < 8 || pw.length > 200) return json(res, 400, { error: 'Password must be at least 8 characters.' })
      const salt = crypto.randomBytes(16).toString('hex'), u = { id: crypto.randomUUID(), name, email }
      const r = await q('INSERT INTO users (id, name, email, salt, hash) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING', [u.id, name, email, salt, await scrypt(pw, salt)])
      if (!r.rowCount) return json(res, 409, { error: 'An account with this email already exists.' })
      return json(res, 201, { user: pub(u) }, { 'Set-Cookie': issue(u) })
    }
    if (p === '/api/login' && m === 'POST') {
      // At most 10 failed attempts per IP + email in a 10-minute window.
      const email = String(b.email || '').trim().toLowerCase(), k = clientIp(req) + '|' + email
      const [att, found] = await Promise.all([
        q(`SELECT n FROM login_attempts WHERE k = $1 AND at > now() - interval '10 minutes'`, [k]),
        q('SELECT * FROM users WHERE email = $1', [email])])
      if ((att.rows[0]?.n || 0) >= 10) return json(res, 429, { error: 'Too many attempts. Try again in a few minutes.' })
      const u = found.rows[0], ok = u && same(await scrypt(String(b.password || ''), u.salt), u.hash)
      if (!ok) {
        await q(`INSERT INTO login_attempts (k, n, at) VALUES ($1, 1, now()) ON CONFLICT (k) DO UPDATE SET
          n = CASE WHEN login_attempts.at > now() - interval '10 minutes' THEN login_attempts.n + 1 ELSE 1 END,
          at = CASE WHEN login_attempts.at > now() - interval '10 minutes' THEN login_attempts.at ELSE now() END`, [k])
        return json(res, 401, { error: 'Incorrect email or password.' })
      }
      q(`DELETE FROM login_attempts WHERE k = $1 OR at < now() - interval '1 day'`, [k]).catch(() => {}) // clean up, don't wait
      return json(res, 200, { user: pub(u) }, { 'Set-Cookie': issue(u) })
    }
    if (p === '/api/logout' && m === 'POST') return json(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) })

    if (!uid) return json(res, 401, { error: 'Please log in.' })
    if (p === '/api/me') {
      if (sess.name) return json(res, 200, { user: { id: uid, name: sess.name, email: sess.email } })
      const user = (await q('SELECT id, name, email FROM users WHERE id = $1', [uid])).rows[0] // older cookies without the name
      return user ? json(res, 200, { user: pub(user) }, { 'Set-Cookie': issue(user) }) : json(res, 401, { error: 'Please log in.' })
    }
    const id = p.split('/')[3]
    if (p === '/api/workspaces' && m === 'GET') return json(res, 200, { workspaces: (await q(`SELECT ${WS} FROM workspaces WHERE user_id = $1 ORDER BY updated DESC`, [uid])).rows })
    if (p === '/api/workspaces' && m === 'POST') {
      const name = String(b.name || '').trim().slice(0, 40)
      if (!name) return json(res, 400, { error: 'Enter a workspace name.' })
      // One round trip: insert only if the user has fewer than 50 workspaces.
      const w = (await q(`INSERT INTO workspaces (id, user_id, name, description, lang, updated)
        SELECT $1, $2, $3, $4, $5, $6 WHERE (SELECT count(*) FROM workspaces WHERE user_id = $2) < 50 RETURNING ${WS}`,
        [crypto.randomUUID().slice(0, 8), uid, name, String(b.description || '').trim().slice(0, 200), LANGS.includes(b.lang) ? b.lang : 'python', Date.now()])).rows[0]
      return w ? json(res, 201, { workspace: w }) : json(res, 400, { error: 'Workspace limit (50) reached.' })
    }
    if (!id) return json(res, 405, { error: 'Method not allowed.' })
    if (m === 'PUT') {
      const sets = [], vals = [id, uid], add = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`) }
      if (typeof b.name === 'string' && b.name.trim()) add('name', b.name.trim().slice(0, 40))
      if (typeof b.description === 'string') add('description', b.description.trim().slice(0, 200))
      if (LANGS.includes(b.lang)) add('lang', b.lang)
      if (typeof b.stdin === 'string') add('stdin', b.stdin.slice(0, 20000))
      if (b.codes && typeof b.codes === 'object') { const c = {}; for (const k of CODE_KEYS) if (typeof b.codes[k] === 'string') c[k] = b.codes[k]
        if (JSON.stringify(c).length > 200000) return json(res, 413, { error: 'Code too large.' }); add('codes', JSON.stringify(c)) }
      add('updated', Date.now())
      const w = (await q(`UPDATE workspaces SET ${sets.join(', ')} WHERE id = $1 AND user_id = $2 RETURNING ${WS}`, vals)).rows[0]
      return w ? json(res, 200, { workspace: w }) : json(res, 404, { error: 'Workspace not found.' })
    }
    if (m === 'DELETE') {
      const r = await q('DELETE FROM workspaces WHERE id = $1 AND user_id = $2', [id, uid])
      return r.rowCount ? json(res, 200, { ok: true }) : json(res, 404, { error: 'Workspace not found.' })
    }
    return json(res, 405, { error: 'Method not allowed.' })
  } catch (e) {
    if (e instanceof BadRequest) return json(res, 400, { error: 'Bad request.' })
    console.error('API error on', m, p, '-', e.message)
    return json(res, 500, { error: 'Server error (database). Please try again.' })
  }
}
