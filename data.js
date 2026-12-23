'use strict';
/* =========================================================
   Кеј Резиденс — податоци за становите (заеднички)
   Ги користат и страницата (app.js) и рендерот на 360° погледите
   (tools/blender), за планот и 360° погледот да се
   изградени од истите мерки: соби, врати, прозорци и мебел.
   Мерките се во метри.
   ========================================================= */

// Распореди на станови. Мерките се во метри (x, y = горен лев агол).
// Ако сакаш вистински/AI слики за собите, додади image: 'img/spalna.jpg' на собата.
const LAYOUTS = {
  A: {
    label: 'Еднособен стан', bedrooms: 1, facing: 'Југ', w: 10, h: 6,
    balcony: { room: 'living', door: 3.2, w: 4.4, d: 1.4 },   // излез на балкон: ширина на вратата, балкон w × d
    rooms: [
      { id: 'living',  name: 'Дневна и кујна', scene: 'living',  x: 4,   y: 0,   w: 6,   h: 6 },
      { id: 'bedroom', name: 'Спална',         scene: 'bedroom', x: 0,   y: 0,   w: 4,   h: 3.6 },
      { id: 'bath',    name: 'Бања',           scene: 'bath',    x: 0,   y: 3.6, w: 2.2, h: 2.4 },
      { id: 'hall',    name: 'Ходник',         scene: 'hall',    x: 2.2, y: 3.6, w: 1.8, h: 2.4 },
    ],
  },
  B: {
    label: 'Двособен стан', bedrooms: 2, facing: 'Југозапад', w: 12, h: 6,
    balcony: { room: 'living', door: 3.2, w: 4.4, d: 1.4 },
    exterior: ['n', 'w'],                 // крајниот стан на катот: и левиот ѕид е фасада
    rooms: [
      { id: 'living',   name: 'Дневна и кујна', scene: 'living',  x: 5,   y: 0,   w: 7,   h: 6 },
      { id: 'bedroom',  name: 'Главна спална',  scene: 'bedroom', x: 0,   y: 0,   w: 3.4, h: 3.2 },
      { id: 'bedroom2', name: 'Детска соба',    scene: 'bedroom', x: 0,   y: 3.2, w: 3.4, h: 2.8 },
      { id: 'bath',     name: 'Бања',           scene: 'bath',    x: 3.4, y: 0,   w: 1.6, h: 2.0 },
      { id: 'hall',     name: 'Ходник',         scene: 'hall',    x: 3.4, y: 2.0, w: 1.6, h: 4.0 },
    ],
  },
  C: {
    label: 'Студио', bedrooms: 0, facing: 'Исток', w: 7.6, h: 5,
    balcony: { room: 'living', door: 2.8, w: 4.0, d: 1.4 },
    rooms: [
      { id: 'living', name: 'Студио', scene: 'studio', x: 0,   y: 0,   w: 5.4, h: 5 },
      { id: 'bath',   name: 'Бања',   scene: 'bath',   x: 5.4, y: 0,   w: 2.2, h: 2.4 },
      { id: 'hall',   name: 'Ходник', scene: 'hall',   x: 5.4, y: 2.4, w: 2.2, h: 2.6 },
    ],
  },
};


// Тип на соба (за панорама и врати): втората спална е детска соба
const roomKey = r => (r.id === 'bedroom2' ? 'kids' : r.scene);

/* ---------- геометрија: врати, прозорци, ѕидови ---------- */
function sharedEdge(a, b) {
  const eps = 1e-6;
  for (const [p, q] of [[a, b], [b, a]]) {
    if (Math.abs(p.x + p.w - q.x) < eps) {
      const from = Math.max(p.y, q.y), to = Math.min(p.y + p.h, q.y + q.h);
      if (to - from > eps) return { o: 'v', c: q.x, from, to };
    }
    if (Math.abs(p.y + p.h - q.y) < eps) {
      const from = Math.max(p.x, q.x), to = Math.min(p.x + p.w, q.x + q.w);
      if (to - from > eps) return { o: 'h', c: q.y, from, to };
    }
  }
  return null;
}
function computeDoors(L) {
  const doors = [], R = L.rooms;
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j];
    const viaHall = a.scene === 'hall' || b.scene === 'hall';
    const viaLiving = (a.id === 'living' || b.id === 'living') && a.scene !== 'bath' && b.scene !== 'bath';
    if (!viaHall && !viaLiving) continue;
    const e = sharedEdge(a, b);
    if (e && e.to - e.from >= 1.0) doors.push({ ...e, a: a.id, b: b.id, mid: (e.from + e.to) / 2, half: 0.42 });
  }
  return doors;
}
function computeWindows(L) {
  // Голем прозорец (до 2.6 m) на надворешен ѕид за секоја соба освен бања/ходник.
  // L.exterior: 'n' = горниот ѕид (фасада кон реката), 'w' = левиот ѕид (ако станот е на крајот од катот).
  const ext = L.exterior || ['n'], out = [];
  for (const r of L.rooms) {
    if (r.scene === 'bath' || r.scene === 'hall') continue;
    if (L.balcony && L.balcony.room === r.id) {               // стаклена балконска врата, од под
      out.push({ o: 'h', c: 0, mid: r.x + r.w / 2, half: L.balcony.door / 2, window: true, balcony: true, room: r.id });
    } else if (ext.includes('n') && r.y === 0) {
      out.push({ o: 'h', c: 0, mid: r.x + r.w / 2, half: Math.min(1.3, r.w / 2 - 0.55), window: true, room: r.id });
    } else if (ext.includes('w') && r.x === 0) {
      out.push({ o: 'v', c: 0, mid: r.y + r.h / 2, half: Math.min(1.1, r.h / 2 - 0.5), window: true, room: r.id });
    }
  }
  return out;
}
function computeWalls(L, gapsAll) {
  const map = new Map();
  const add = (o, c, a, b) => {
    const k = o + '|' + c.toFixed(3);
    if (!map.has(k)) map.set(k, { o, c, iv: [] });
    map.get(k).iv.push([a, b]);
  };
  for (const r of L.rooms) {
    add('h', r.y, r.x, r.x + r.w); add('h', r.y + r.h, r.x, r.x + r.w);
    add('v', r.x, r.y, r.y + r.h); add('v', r.x + r.w, r.y, r.y + r.h);
  }
  const segs = [];
  for (const { o, c, iv } of map.values()) {
    iv.sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const [a, b] of iv) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    const gaps = gapsAll.filter(g => g.o === o && Math.abs(g.c - c) < 1e-6).map(g => [g.mid - g.half, g.mid + g.half]);
    for (const [a, b] of merged) {
      const cuts = gaps.filter(g => g[0] < b && g[1] > a).sort((p, q) => p[0] - q[0]);
      let s = a;
      for (const g of cuts) { if (g[0] > s) segs.push({ o, c, a: s, b: g[0] }); s = Math.max(s, g[1]); }
      if (b > s + 1e-6) segs.push({ o, c, a: s, b });
    }
  }
  return segs;
}
function neighbors(L, roomId) {
  return L.doors
    .filter(d => d.a === roomId || d.b === roomId)
    .map(d => L.rooms.find(r => r.id === (d.a === roomId ? d.b : d.a)));
}


// Врати, прозорци и ѕидови за секој распоред, пресметани еднаш
for (const L of Object.values(LAYOUTS)) {
  L.doors = computeDoors(L);
  L.windows = computeWindows(L);
  L.walls = computeWalls(L, [...L.doors, ...L.windows]);
}


// Мебел во секоја соба: x, y = горен лев агол во собата, w × d = основа, h = висина,
// z0 = колку е кренато од подот, kind = што е (за 360° рендерот).
const COL = {
  wood: '#c8996a', woodL: '#e2c9a6', sage: '#b4c39f', white: '#f8f6f2', sofa: '#d9cfc1',
  dark: '#4a4541', green: '#6f9058', rug: '#ece1cf', glass: 'rgba(160,205,228,.45)',
};

// Мебел во планот, во метри релативно на собата. Вратите мора да останат слободни:
// по секоја промена пушти  node tools/blender/check-plan.mjs
function furnishPlan(r) {
  const w = r.w, h = r.h, I = [];
  const add = (x, y, fw, fd, fh, c, z0 = 0, cls = '', kind = '') => I.push({ x, y, w: fw, d: fd, h: fh, c, z0, cls, kind });
  // кревет со глава на левиот ѕид: x, y = горен лев агол, bw = ширина (по y), len = должина (по x)
  const bed = (x, y, bw, len = 2.0) => {
    const two = bw > 1.2, ph = two ? bw / 2 - 0.12 : bw - 0.2;
    add(x, y, 0.08, bw, 0.95, COL.wood, 0, '', 'headboard');
    add(x + 0.08, y, len, bw, 0.3, COL.woodL, 0, '', 'bedframe');
    add(x + 0.1, y + 0.04, len - 0.06, bw - 0.08, 0.18, COL.white, 0.3, '', 'mattress');
    add(x + 0.85, y + 0.02, len - 0.79, bw - 0.04, 0.04, COL.sage, 0.48, '', 'throw');
    add(x + 0.16, y + 0.1, 0.38, ph, 0.12, COL.white, 0.48, '', 'pillow');
    if (two) add(x + 0.16, y + bw - 0.1 - ph, 0.38, ph, 0.12, COL.white, 0.48, '', 'pillow');
  };
  // дневен агол: ТВ на левиот ѕид, фотелја, тепих, масичка и софа со лице кон ТВ; dx, dy = поместување
  const lounge = (dx, dy) => {
    add(3.45 + dx, 2.2 + dy, 1.75, 2.5, 0.01, COL.rug, 0, '', 'rug');
    add(0.08, 2.375 + dy, 0.4, 1.85, 0.5, COL.wood, 0, '', 'tvunit');
    add(4.98 + dx, 2.3 + dy, 0.95, 2.3, 0.42, COL.sofa, 0, '', 'sofa');
    add(5.71 + dx, 2.3 + dy, 0.22, 2.3, 0.8, COL.sofa, 0, '', 'sofaback');
    add(3.8 + dx, 2.85 + dy, 0.6, 1.2, 0.39, COL.woodL, 0, '', 'coffee');
    const ax = 2.55 + dx, ay = 1.5 + dy;               // фотелја: темно седиште и потпирач, дрвени страни
    add(ax + 0.06, ay + 0.12, 0.63, 0.66, 0.2, COL.dark, 0.2, '', 'armseat');
    add(ax + 0.06, ay, 0.63, 0.12, 0.8, COL.dark, 0, '', 'armback');
    for (const sx of [ax, ax + 0.69]) add(sx, ay + 0.04, 0.06, 0.74, 0.55, COL.wood, 0, '', 'armside');
  };
  const dining = (x, y) => {                         // маса со четири столчиња
    add(x, y, 1.5, 0.8, 0.74, COL.woodL, 0, '', 'table');
    for (const cx of [x + 0.15, x + 0.9]) {
      add(cx, y - 0.38, 0.45, 0.5, 0.46, COL.sofa, 0, '', 'chair');
      add(cx, y + 0.68, 0.45, 0.5, 0.46, COL.sofa, 0, '', 'chair2');
    }
  };
  const kitchen = x => {                             // иста кујна во секој стан: 3.6 m + високи елементи, по долниот ѕид
    add(x, h - 0.67, 3.6, 0.6, 0.9, COL.white, 0, '', 'kitchen');
    add(x + 3.6, h - 0.67, 1.2, 0.6, 1.25, COL.woodL, 0, '', 'tallunits');
  };
  switch (r.scene) {
    case 'bedroom': {
      if (r.id === 'bedroom2') {                     // детска: два кревета по должина, вратата е на десниот ѕид во средината
        bed(0.1, 0.09, 0.85, 1.95);
        bed(0.1, h - 0.94, 0.85, 1.95);
        add(0.1, h / 2 - 0.25, 0.4, 0.5, 0.45, COL.wood, 0, '', 'nightstand');
        add(0.75, h / 2 - 0.36, 1.35, 0.72, 0.01, COL.rug, 0, '', 'rug');
        add(2.4, 0.09, 0.85, 0.3, 1.2, COL.white, 0, '', 'shelf');
        add(2.4, h - 0.54, 0.85, 0.45, 0.8, COL.white, 0, '', 'dresser');
        break;
      }
      if (h >= 3.5) {                                // тип А: врати на десниот и на долниот ѕид
        add(0.9, 0.35, 1.9, 2.0, 0.01, COL.rug, 0, '', 'rug');
        bed(0.1, 0.52, 1.7);
        add(0.1, 0.09, 0.45, 0.38, 0.5, COL.wood, 0, '', 'nightstand');
        add(0.1, 2.27, 0.45, 0.38, 0.5, COL.wood, 0, '', 'nightstand');
        add(0.1, h - 0.67, 2.3, 0.6, 1.25, COL.white, 0, '', 'wardrobe');
        break;
      }
      add(0.9, 0.65, 1.7, 1.9, 0.01, COL.rug, 0, '', 'rug');   // тип Б: врата долу десно, лизгачки плакар над неа
      bed(0.1, 0.75, 1.6);
      add(0.1, 0.32, 0.45, 0.38, 0.5, COL.wood, 0, '', 'nightstand');
      add(0.1, 2.4, 0.45, 0.38, 0.5, COL.wood, 0, '', 'nightstand');
      add(w - 0.65, 0.3, 0.58, 1.78, 1.25, COL.white, 0, '', 'wardrobe');
      break;
    }
    case 'living': {
      if (w === 6) {                                 // тип А: ТВ меѓу двете врати, софа спроти него, кујна по долниот ѕид
        lounge(0, 0);
        dining(3.95, 0.65);
        kitchen(1.13);
        add(5.5, 4.75, 0.34, 0.34, 1.2, COL.woodL, 0, 'round', 'floorlamp');
        add(0.2, 0.3, 0.5, 0.5, 0.85, COL.green, 0, 'round', 'plant');
        break;
      }
      lounge(-1.7, -1.0);                            // тип Б: софата ја дели дневната од трпезаријата, вратата е под ТВ-то
      dining(5.15, 1.6);
      kitchen(2.13);
      add(0.25, 0.4, 0.34, 0.34, 1.2, COL.woodL, 0, 'round', 'floorlamp');
      add(6.35, 3.6, 0.5, 0.5, 0.85, COL.green, 0, 'round', 'plant');
      break;
    }
    case 'studio': {                                 // тип В: летвите со ТВ го одделуваат креветот од софата
      bed(0.1, 0.62, 1.6);
      add(0.1, 0.12, 0.45, 0.38, 0.5, COL.wood, 0, '', 'nightstand');
      add(2.36, 0.8, 0.06, 1.75, 1.25, COL.wood, 0, '', 'slats');
      add(2.43, 0.8, 0.4, 1.75, 0.5, COL.wood, 0, '', 'tvunit');
      add(2.95, 0.7, 1.7, 2.1, 0.01, COL.rug, 0, '', 'rug');
      add(4.38, 0.75, 0.95, 2.0, 0.42, COL.sofa, 0, '', 'sofa');
      add(5.11, 0.75, 0.22, 2.0, 0.8, COL.sofa, 0, '', 'sofaback');
      add(3.35, 1.2, 0.6, 1.1, 0.39, COL.woodL, 0, '', 'coffee');
      add(0.12, 2.92, 1.1, 0.7, 0.74, COL.woodL, 0, '', 'table');
      add(0.45, 2.45, 0.45, 0.5, 0.46, COL.sofa, 0, '', 'chair');
      add(1.08, 3.05, 0.5, 0.45, 0.46, COL.sofa, 0, '', 'chair3');
      kitchen(0.53);
      break;
    }
    case 'bath': {
      const b = w < 2, t = b ? 0.8 : 0.9;            // туш горе лево, тоалет горе десно; тип Б е потесен
      add(0.07, 0.07, t, t, 0.05, COL.white, 0, '', 'showertray');
      if (b) add(0.07 + t, 0.07, 0.03, t, 1.2, COL.glass, 0, 'glass', 'showerglass');       // влез од страната без стакло
      else add(0.07, 0.07 + t, t, 0.03, 1.2, COL.glass, 0, 'glass', 'showerglass');
      add(w - (b ? 0.5 : 0.75), 0.07, 0.38, 0.54, 0.42, COL.white, 0, 'round', 'toilet');
      const [vx, vy, vd, vw] = b ? [w - 0.41, 0.78, 0.34, 0.5] : [0.07, 1.15, 0.46, 1.0];
      add(vx, vy, vd, vw, 0.85, COL.wood, 0, '', 'vanity');
      add(vx + vd * 0.14, vy + vw / 2 - 0.2, vd * 0.72, 0.4, 0.1, COL.white, 0.85, 'round', 'basin');
      if (r.y > 0) add(w - 0.67, h - 0.67, 0.6, 0.6, 0.85, COL.white, 0, '', 'washer');   // само кај А: вратата е на десниот ѕид
      break;
    }
    case 'hall': {                                   // влезната врата е секогаш на долниот ѕид
      const door = mid => add(mid - 0.45, h - 0.13, 0.9, 0.05, 1.2, COL.dark, 0, '', 'entrydoor');
      if (w === 1.8) {                               // тип А
        door(0.75);
        add(w - 0.37, 1.7, 0.3, 0.6, 0.9, COL.woodL, 0, '', 'shoecabinet');
      } else if (w === 1.6) {                        // тип Б
        door(0.8);
        add(0.07, 1.12, 0.3, 0.95, 0.9, COL.woodL, 0, '', 'shoecabinet');
      } else {                                       // тип В: плакар на десниот ѕид
        door(0.9);
        add(w - 0.67, 0.72, 0.6, 1.8, 1.25, COL.white, 0, '', 'wardrobe');
        add(0.07, 1.82, 0.3, 0.62, 0.9, COL.woodL, 0, '', 'shoecabinet');
      }
      break;
    }
  }
  return I;
}

