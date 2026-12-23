// Проверка на плановите од data.js: мебел надвор од соба, преклопен мебел, попречени врати.
// Пуштање:  node tools/blender/check-plan.mjs   (0 проблеми = излезен код 0)
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../../data.js', import.meta.url), 'utf8') + '\n;({ LAYOUTS, furnishPlan })';
const { LAYOUTS, furnishPlan } = vm.runInNewContext(code);
const WALL = 0.07, CASING = 0.06, CLEAR = 0.6;          // половина ѕид, лајсна, слободен простор пред врата
// овие намерно се едно врз друго или едно под друго
const FLAT = new Set(['rug']);
const GROUP = [['headboard', 'bedframe', 'mattress', 'throw', 'pillow'], ['sofa', 'sofaback'], ['armseat', 'armback', 'armside'], ['vanity', 'basin'],
  ['table', 'chair', 'chair2', 'chair3'], ['slats', 'tvunit'], ['showertray', 'showerglass'], ['kitchen', 'tallunits']];
const together = (a, b) => GROUP.some(g => g.includes(a) && g.includes(b));
const hit = (a, b, e = 0.004) => a.x + a.w > b.x + e && b.x + b.w > a.x + e && a.y + a.d > b.y + e && b.y + b.d > a.y + e;
let bad = 0;
const say = t => { bad++; console.log(t); };

for (const [type, L] of Object.entries(LAYOUTS)) for (const r of L.rooms) {
  const F = furnishPlan(r).map(f => ({ ...f, x: r.x + f.x, y: r.y + f.y })), id = `${type}-${r.id}`;
  const zones = L.doors.filter(d => d.a === r.id || d.b === r.id).map(d => {
    const s = d.half + CASING;                          // појас пред вратата, на страната на оваа соба
    if (d.o === 'v') return { d, x: r.x < d.c - 0.01 ? d.c - CLEAR : d.c, y: d.mid - s, w: CLEAR, d2: 2 * s };
    return { d, x: d.mid - s, y: r.y < d.c - 0.01 ? d.c - CLEAR : d.c, w: 2 * s, d2: CLEAR };
  }).map(z => ({ name: `${z.d.a}-${z.d.b}`, x: z.x, y: z.y, w: z.w, d: z.d2 }));
  const entry = F.find(f => f.kind === 'entrydoor');
  if (entry) zones.push({ name: 'влез', x: entry.x, y: entry.y - CLEAR, w: entry.w, d: CLEAR });
  F.forEach((f, i) => {
    if (f.x < r.x + WALL - 0.011 || f.y < r.y + WALL - 0.011 || f.x + f.w > r.x + r.w - WALL + 0.011 || f.y + f.d > r.y + r.h - WALL + 0.011)
      say(`${id}: ${f.kind} влегува во ѕид`);
    if (FLAT.has(f.kind)) return;
    for (const z of zones) if (f.kind !== 'entrydoor' && hit(f, z)) say(`${id}: ${f.kind} ја попречува вратата ${z.name}`);
    for (const g of F.slice(i + 1)) if (!FLAT.has(g.kind) && !together(f.kind, g.kind) && hit(f, g)) say(`${id}: ${f.kind} × ${g.kind}`);
  });
}
console.log(`проблеми: ${bad}`);
process.exit(bad ? 1 : 0);
