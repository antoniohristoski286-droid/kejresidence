// Локален сервер за рендерот на 360° погледите.
// Ги служи фајловите од проектот и ги зачувува рендерираните слики.
// Пуштање:  node tools/render-server.mjs   → http://localhost:4390/tools/render-panos.html
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.env.PORT || 4390);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.hdr': 'application/octet-stream' };
// Само овие папки смеат да се запишуваат
const WRITABLE = [path.join(ROOT, 'img', 'pano', 'raw') + path.sep, path.join(ROOT, 'img', 'pano') + path.sep];

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/save') {
    const target = path.resolve(ROOT, url.searchParams.get('path') || '');
    if (!WRITABLE.some(d => target.startsWith(d)) || !/\.(png|json|js)$/.test(target)) {
      res.writeHead(403).end('forbidden path'); return;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const out = fs.createWriteStream(target);
    req.pipe(out);
    out.on('finish', () => { res.writeHead(200).end('saved ' + path.relative(ROOT, target)); console.log('saved', path.relative(ROOT, target)); });
    return;
  }
  const file = path.resolve(ROOT, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('404'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => console.log(`render server: http://localhost:${PORT}/tools/render-panos.html`));
