// Ги презема CC0 моделите, текстурите и HDR сликите од Poly Haven (не се во git).
// Списокот е во assets.json. Пуштање:  node tools/blender/fetch-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'assets');
const LIST = JSON.parse(fs.readFileSync(path.resolve(HERE, process.argv[2] || 'assets.json'), 'utf8'));

async function save(url, file, md5) {
  if (fs.existsSync(file)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (md5 && crypto.createHash('md5').update(buf).digest('hex') !== md5) throw new Error('md5 ' + url);
  fs.writeFileSync(file, buf);
  console.log((buf.length / 1e6).toFixed(1) + ' MB', path.relative(OUT, file));
}
const inside = (dir, rel) => {                       // имињата доаѓаат од API: не смеат да излезат од папката
  const p = path.resolve(dir, rel);
  if (!p.startsWith(dir + path.sep)) throw new Error('лоша патека: ' + rel);
  return p;
};
const files = id => fetch(`https://api.polyhaven.com/files/${id}`).then(r => r.json());

for (const { id, res } of LIST.models) {
  const b = (await files(id)).blend[res].blend, dir = path.join(OUT, 'models', id);
  await save(b.url, path.join(dir, id + '.blend'), b.md5);
  await Promise.all(Object.entries(b.include || {}).map(([rel, f]) => save(f.url, inside(dir, rel), f.md5)));
}
for (const { id, res, maps } of LIST.textures) {
  const f = await files(id);
  await Promise.all((maps || ['Diffuse', 'nor_gl', 'Rough']).map(m => {
    if (!f[m]) { console.warn('нема', id, m); return; }
    const o = f[m][res].jpg || f[m][res].png;
    return save(o.url, path.join(OUT, 'textures', id, `${m}${path.extname(new URL(o.url).pathname)}`), o.md5);
  }));
}
for (const { id, res } of LIST.hdris) {
  const o = (await files(id)).hdri[res].hdr;
  await save(o.url, path.join(OUT, 'hdris', `${id}.hdr`), o.md5);
}
