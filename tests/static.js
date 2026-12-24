// Geliştirme için docs/ klasörünü http://localhost:8080 adresinde sunar.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../docs', import.meta.url)), type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
http.createServer(async (q, r) => {
  const p = path.join(root, path.normalize('/' + decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')));
  try { const f = await readFile(p); r.writeHead(200, { 'content-type': type[path.extname(p)] || 'application/octet-stream' }); r.end(f); } catch { r.writeHead(404); r.end('404'); }
}).listen(8080, () => console.log('Tuval → http://localhost:8080'));
