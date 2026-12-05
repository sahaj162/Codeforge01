// Vercel entry point. vercel.json rewrites every /api/<route> request here. Depending on how Vercel passes it on,
// req.url is either the original /api/<route> (plus extra query parameters) or /api?__path=<route>;
// both are turned back into /api/<route> so app.js sees what it would see on the local server.
import { handleApi } from '../app.js'
export default async function handler(req, res) {
  const u = new URL(req.url, 'http://x'), sub = u.searchParams.get('__path')
  const route = /^\/api\/(?!index(\.js)?$)./.test(u.pathname) ? u.pathname : sub !== null ? '/api/' + sub.replace(/^\/+/, '') : u.pathname
  req.url = route // the API uses no query parameters
  if (!(await handleApi(req, res))) { res.statusCode = 404; res.end('Not found') }
}
