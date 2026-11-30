// node scripts/dev.mjs [port] — static server for public/ that mimics Pages: pretty URLs, /time, _headers, 404.html.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const port = Number(process.argv[2] || 8788);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// minimal _headers parser (path patterns with * only)
const rules = [];
let cur = null;
for (const line of readFileSync(join(pub, '_headers'), 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue;
  if (!/^\s/.test(line)) { cur = { re: new RegExp('^' + line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), h: {} }; rules.push(cur); }
  else { const i = line.indexOf(':'); cur.h[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
}

createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p === '/time') {
    res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    return res.end(String(Date.now()));
  }
  if (p === '/index.html') { res.writeHead(308, { location: '/' }); return res.end(); }
  if (p.endsWith('.html') && p !== '/404.html') { res.writeHead(308, { location: p.slice(0, -5) }); return res.end(); }
  let f = join(pub, p === '/' ? 'index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) f = existsSync(f + '.html') ? f + '.html' : null;
  const headers = {};
  let status = 200;
  if (!f) { f = join(pub, '404.html'); status = 404; }
  for (const r of rules) if (r.re.test(p)) Object.assign(headers, r.h);
  headers['content-type'] = headers['Content-Type'] || MIME[extname(f)] || 'application/octet-stream';
  res.writeHead(status, headers);
  res.end(readFileSync(f));
}).listen(port, () => console.log('dev http://localhost:' + port));
