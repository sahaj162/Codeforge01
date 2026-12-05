// Vercel entry point. vercel.json rewrites every /api/<route> request here as /api?__path=<route>;
// the original URL is rebuilt so app.js sees exactly what it would see on the local server.
import { handleApi } from '../app.js'
export default async function handler(req, res) {
  const u = new URL(req.url, 'http://x'), sub = u.searchParams.get('__path')
  if (sub !== null) { u.searchParams.delete('__path'); req.url = '/api/' + sub + (u.search || '') }
  if (!(await handleApi(req, res))) { res.statusCode = 404; res.end('Not found') }
}
