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
    label: 'Едносoбен стан', bedrooms: 1, facing: 'Југ', w: 10, h: 6,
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

// Мебел во планот, во метри релативно на собата
function furnishPlan(r) {
  const w = r.w, h = r.h, I = [];
  const add = (x, y, fw, fd, fh, c, z0 = 0, cls = '', kind = '') => I.push({ x, y, w: fw, d: fd, h: fh, c, z0, cls, kind });
  switch (r.scene) {
    case 'bedroom': {
      if (r.id === 'bedroom2') {                     // детска: два кревета, како во 360° погледот
        for (const bx of [0.25, w - 1.15]) {
          add(bx, 0.18, 0.9, 0.08, 0.8, COL.wood, 0, '', 'headboard');
          add(bx, 0.26, 0.9, 1.9, 0.3, COL.woodL, 0, '', 'bedframe');
          add(bx + 0.04, 0.3, 0.82, 1.8, 0.16, COL.white, 0.3, '', 'mattress');
          add(bx + 0.06, 0.36, 0.7, 0.3, 0.1, COL.white, 0.46, '', 'pillow');
        }
        add(w / 2 - 0.25, 0.2, 0.5, 0.4, 0.5, COL.wood, 0, '', 'nightstand');
        add(w - 0.62, Math.max(2.2, h - 0.75), 0.55, 0.6, 1.1, COL.white, 0, '', 'dresser');
        break;
      }
      const bx = w / 2 - 0.9;
      add(bx - 0.3, 0.9, 2.4, 1.5, 0.01, COL.rug, 0, '', 'rug');
      add(bx, 0.18, 1.8, 0.08, 0.95, COL.wood, 0, '', 'headboard');
      add(bx, 0.26, 1.8, 2.0, 0.3, COL.woodL, 0, '', 'bedframe');
      add(bx + 0.05, 0.3, 1.7, 1.9, 0.18, COL.white, 0.3, '', 'mattress');
      add(bx + 0.02, 0.95, 1.76, 1.25, 0.04, COL.sage, 0.48, '', 'throw');
      add(bx + 0.12, 0.36, 0.7, 0.35, 0.12, COL.white, 0.48, '', 'pillow');
      add(bx + 0.98, 0.36, 0.7, 0.35, 0.12, COL.white, 0.48, '', 'pillow');
      if (bx - 0.55 > 0.05) add(bx - 0.55, 0.2, 0.45, 0.4, 0.5, COL.wood, 0, '', 'nightstand');
      if (bx + 2.4 < w - 0.05) add(bx + 1.9, 0.2, 0.45, 0.4, 0.5, COL.wood, 0, '', 'nightstand');
      if (h >= 3.5) {                                // доволно длабока соба: плакар по долниот ѕид, вратите остануваат слободни
        add(0.1, h - 0.67, 2.3, 0.6, 1.15, COL.white, 0, '', 'wardrobe');
        break;
      }
      const wy = Math.min(1.0, h - 1.2);
      add(w - 0.62, wy, 0.55, Math.min(2.2, h - wy - 0.15), 1.15, COL.white, 0, '', 'wardrobe');
      break;
    }
    case 'living': {
      if (w === 6) {                                 // тип А: ТВ меѓу двете врати, софа спроти него, кујна по долниот ѕид
        add(3.45, 2.2, 1.75, 2.5, 0.01, COL.rug, 0, '', 'rug');
        add(0.08, 2.375, 0.4, 1.85, 0.5, COL.wood, 0, '', 'tvunit');
        add(4.98, 2.3, 0.95, 2.3, 0.42, COL.sofa, 0, '', 'sofa');
        add(5.71, 2.3, 0.22, 2.3, 0.8, COL.sofa, 0, '', 'sofaback');
        add(3.8, 2.85, 0.6, 1.2, 0.39, COL.woodL, 0, '', 'coffee');
        add(2.55, 1.5, 0.75, 0.8, 0.45, COL.dark, 0, '', 'armchair');
        add(3.95, 0.65, 1.5, 0.8, 0.74, COL.woodL, 0, '', 'table');
        for (const cx of [4.1, 4.85]) {
          add(cx, 0.27, 0.45, 0.5, 0.46, COL.sofa, 0, '', 'chair');
          add(cx, 1.33, 0.45, 0.5, 0.46, COL.sofa, 0, '', 'chair2');
        }
        add(1.13, 5.33, 3.6, 0.6, 0.9, COL.white, 0, '', 'kitchen');
        add(4.73, 5.33, 1.2, 0.6, 1.25, COL.woodL, 0, '', 'tallunits');
        add(5.5, 4.75, 0.34, 0.34, 1.2, COL.woodL, 0, 'round', 'floorlamp');
        add(0.2, 0.3, 0.5, 0.5, 0.85, COL.green, 0, 'round', 'plant');
        break;
      }
      add(w * 0.08, h * 0.45, 2.6, 1.9, 0.01, COL.rug, 0, '', 'rug');
      add(w * 0.12, h * 0.75, 2.4, 0.85, 0.42, COL.sofa, 0, '', 'sofa');
      add(w * 0.12, h * 0.75 + 0.65, 2.4, 0.22, 0.8, COL.sofa, 0, '', 'sofaback');
      add(w * 0.12 + 0.8, h * 0.53, 0.8, 0.5, 0.35, COL.woodL, 0, '', 'coffee');
      add(w * 0.12 + 0.2, h * 0.3, 2.0, 0.4, 0.5, COL.dark, 0, '', 'tvunit');
      add(w * 0.55, 1.05, 1.1, 0.85, 0.74, COL.woodL, 0, '', 'table');
      add(w * 0.55 + 0.15, 0.62, 0.38, 0.36, 0.46, COL.dark, 0, '', 'chair');
      add(w * 0.55 + 0.6, 0.62, 0.38, 0.36, 0.46, COL.dark, 0, '', 'chair');
      add(w * 0.55 + 0.15, 1.98, 0.38, 0.36, 0.46, COL.dark, 0, '', 'chair2');
      add(w * 0.55 + 0.6, 1.98, 0.38, 0.36, 0.46, COL.dark, 0, '', 'chair2');
      add(w - 0.66, 2.6, 0.6, h * 0.5 - 0.4, 0.9, COL.white, 0, '', 'kitchen');
      add(w - 0.66, 2.6 + h * 0.5 - 0.4, 0.6, 0.7, 1.25, COL.white, 0, '', 'fridge');
      add(w - 0.6, h - 0.6, 0.42, 0.42, 0.85, COL.green, 0, 'round', 'plant');
      break;
    }
    case 'studio': {
      add(0.2, 0.2, 1.6, 0.08, 0.9, COL.wood, 0, '', 'headboard');
      add(0.2, 0.28, 1.6, 2.0, 0.3, COL.woodL, 0, '', 'bedframe');
      add(0.25, 0.32, 1.5, 1.9, 0.16, COL.white, 0.3, '', 'mattress');
      add(0.22, 0.95, 1.56, 1.25, 0.04, COL.sage, 0.46, '', 'throw');
      add(1.98, 0.2, 0.08, 2.3, 1.25, COL.wood, 0, '', 'slats');
      add(2.4, h * 0.55, 2.6, 1.9, 0.01, COL.rug, 0, '', 'rug');
      add(2.6, h - 1.1, 2.0, 0.8, 0.42, COL.sofa, 0, '', 'sofa');
      add(2.6, h - 0.5, 2.0, 0.2, 0.78, COL.sofa, 0, '', 'sofaback');
      add(3.2, h * 0.6, 0.8, 0.5, 0.35, COL.woodL, 0, '', 'coffee');
      add(w - 0.66, 0.3, 0.6, 2.2, 0.9, COL.white, 0, '', 'kitchen');
      break;
    }
    case 'bath': {
      add(0.1, 0.1, 0.9, 0.9, 0.05, COL.white, 0, '', 'showertray');
      add(1.0, 0.1, 0.04, 0.9, 1.15, COL.glass, 0, 'glass', 'showerglass');
      add(w - 0.55, 0.15, 0.4, 0.55, 0.42, COL.white, 0, 'round', 'toilet');
      add(0.1, h - 0.55, Math.min(1.0, w - 0.2), 0.45, 0.85, COL.wood, 0, '', 'vanity');
      add(0.3, h - 0.5, 0.45, 0.34, 0.1, COL.white, 0.85, 'round', 'basin');
      break;
    }
    case 'hall': {
      add(0.2, h - 0.45, w - 0.4, 0.38, 0.9, COL.woodL, 0, '', 'shoecabinet');
      add(0.3, 0.3, 0.36, 0.36, 0.7, COL.green, 0, 'round', 'plant');
      break;
    }
  }
  return I;
}

