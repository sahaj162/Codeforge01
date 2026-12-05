// Local server (npm start), also usable on any Node host: serves the built site from dist/ and the API from app.js.
// On Vercel this file is not used: the site is served as static files and the API runs in api/index.js.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { handleApi, aiStatus } from './app.js'
const PORT = process.env.PORT || 8787
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp' }
const DIST = path.resolve('dist')
http.createServer(async (req, res) => {
  // Request log (API calls and page scripts) to help diagnose problems. Set LOG_REQUESTS=off in .env to silence it.
  if (process.env.LOG_REQUESTS !== 'off' && /^\/(api|assets\/(index|EditorPage|DashboardPage))/.test(req.url)) {
    const t0 = Date.now(); res.on('finish', () => console.log(`${new Date().toLocaleTimeString()} ${req.method} ${req.url.split('?')[0]} -> ${res.statusCode} (${Date.now() - t0} ms)`))
  }
  try {
    if (await handleApi(req, res)) return
    let p; try { p = decodeURIComponent(req.url.split('?')[0]) } catch { res.writeHead(400); return res.end('Bad request') }
    let f = path.join(DIST, p)
    if (!(f + path.sep).startsWith(DIST + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end('Run "npm run build" first.') }
    // index.html is never cached, so a rebuild shows up on the next refresh; hashed files in /assets can be cached forever.
    const cache = f.includes(path.sep + 'assets' + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache'
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': cache }); fs.createReadStream(f).pipe(res)
  } catch (e) {
    console.error('Unexpected error on', req.method, req.url, '-', e)
    if (!res.headersSent) { res.writeHead(500); res.end('Server error') } else res.end()
  }
}).listen(PORT, () => console.log(`CodeForge server on http://localhost:${PORT} (AI: ${aiStatus})`))
