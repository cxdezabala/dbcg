// Servidor local que imita a Vercel (rutas, cabeceras y funciones de vercel.json).
//   DATABASE_URL=… ARGOS2_USERS=… TELOS_SESSION_SECRET=… TELOS_ADVISOR_USERS=… node scripts/argos2-dev.js [puerto]
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), conf = require('../vercel.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };
function start(port) {
  return new Promise(ok => {
    const srv = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://localhost');
      for (const h of conf.headers) if (new RegExp('^' + h.source + '$').test(u.pathname)) h.headers.forEach(x => res.setHeader(x.key, x.value));
      const rw = conf.rewrites.find(r => r.source === u.pathname), t = new URL(rw ? rw.destination : u.pathname, 'http://localhost');
      u.searchParams.forEach((v, k) => t.searchParams.set(k, v));
      const api = /^\/api\/([a-z0-9-]+)$/.exec(t.pathname);
      if (api && fs.existsSync(path.join(root, 'api', api[1] + '.js'))) {
        const chunks = []; for await (const c of req) chunks.push(c);
        try { req.body = JSON.parse(Buffer.concat(chunks).toString()); } catch { req.body = undefined; }
        req.query = Object.fromEntries(t.searchParams);
        res.status = c => { res.statusCode = c; return res; }; res.json = b => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); return res; };
        return require('../api/' + api[1])(req, res);
      }
      const f = path.normalize(path.join(root, t.pathname));
      if (!f.startsWith(root + path.sep) || /\/(api|node_modules|\.git)\//.test(f + '/') || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.statusCode = 404; return res.end('404'); }
      res.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
    }).listen(port, '127.0.0.1', () => ok(srv));
  });
}
module.exports = { start };
if (require.main === module) start(Number(process.argv[2]) || 3000).then(s => console.log('http://localhost:' + s.address().port + '/argos-v2'));
