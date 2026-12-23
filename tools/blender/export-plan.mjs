// Го извезува планот од data.js во JSON за Blender (сè во метри, апсолутни координати на станот).
// Пуштање:  node tools/blender/export-plan.mjs A > tools/blender/build/plan-A.json
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const type = process.argv[2] || 'A';
const code = fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8') + '\n;({ LAYOUTS, furnishPlan })';
const { LAYOUTS, furnishPlan } = vm.runInNewContext(code);
const L = LAYOUTS[type];
if (!L) { console.error(`Нема распоред „${type}“`); process.exit(1); }

const furniture = {};
for (const r of L.rooms) furniture[r.id] = furnishPlan(r).map(f => ({ kind: f.kind, x: r.x + f.x, y: r.y + f.y, w: f.w, d: f.d, h: f.h }));
const { w, h, rooms, doors, windows, walls, balcony = null } = L;
process.stdout.write(JSON.stringify({ type, w, h, balcony, rooms, doors, windows, walls, furniture }, null, 1));
