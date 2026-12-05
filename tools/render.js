/* =========================================================
   Кеј Резиденс — рендер на 360° погледи од моделот на станот

   Секој стан (A, B, C) се гради во 3D во вистинска големина (1 = 1 метар)
   од data.js: соби, ѕидови, врати, прозорци и мебел, истите од планот.
   Во секоја соба камерата стои на висина на очи (1.6 m) и path tracer
   (симулира вистинска светлина) рендерира еквиректангуларна панорама.
   Насоките на вратите (копчињата во 360°) се пресметуваат од геометријата.

   Излез (преку tools/render-server.mjs):
     img/pano/raw/<стан>-<соба>.png   – сурова панорама (се конвертира во WebP)
     img/pano/pano-data.js            – камера, почетна насока и врати за секоја соба
   ========================================================= */
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { WebGLPathTracer, EquirectCamera } from 'three-gpu-pathtracer';

const CEIL = 2.7, EYE = 1.6, WALL_T = 0.14;
const DOOR_H = 2.1, SILL = 0.45, WIN_TOP = 2.4;
const log = m => { $log.textContent = m + '\n' + $log.textContent; console.log(m); };
const $log = document.getElementById('log');

/* ---------------- материјали ---------------- */
function canvasTex(w, h, draw, repeat = [1, 1], srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

// Паркет: штици 1.2 × 0.16 m со различна нијанса и годови
function woodTex() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const rows = 8, plank = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * w;
      while (x < w) {
        const len = w * (0.55 + rnd() * 0.5);
        const l = 58 + rnd() * 14, hue = 30 + rnd() * 6;
        g.fillStyle = `hsl(${hue} 38% ${l}%)`;
        g.fillRect(x, r * plank, len, plank);
        for (let k = 0; k < 18; k++) {                       // годови
          g.strokeStyle = `hsla(${hue - 4} 40% ${l - 10 - rnd() * 10}% / ${0.15 + rnd() * 0.2})`;
          g.lineWidth = 0.6 + rnd() * 1.4;
          const y = r * plank + rnd() * plank;
          g.beginPath(); g.moveTo(x, y);
          g.bezierCurveTo(x + len * 0.3, y + (rnd() - .5) * 6, x + len * 0.6, y + (rnd() - .5) * 6, x + len, y + (rnd() - .5) * 4);
          g.stroke();
        }
        g.fillStyle = 'rgba(60,40,25,.55)';                  // фуга
        g.fillRect(x, r * plank, 2, plank);
        x += len;
      }
      g.fillStyle = 'rgba(60,40,25,.5)';
      g.fillRect(0, r * plank, w, 2);
    }
  }, [1 / 1.2, 1 / 1.28]);
}
// Плочки 60 × 60 cm со фуга
function tileTex(base = '#d9d6d0', joint = '#bdb8b0', size = 0.6) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = joint; g.fillRect(0, 0, w, h);
    const n = 2, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const l = rnd() * 6 - 3;
      g.fillStyle = base; g.filter = `brightness(${100 + l}%)`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      g.filter = 'none';
      for (let k = 0; k < 120; k++) {                        // мала текстура на камен
        g.fillStyle = `rgba(0,0,0,${rnd() * 0.035})`;
        g.fillRect(i * s + rnd() * s, j * s + rnd() * s, 2 + rnd() * 6, 1 + rnd() * 3);
      }
    }
  }, [1 / (size * 2), 1 / (size * 2)]);
}
// Ткаенина: фина шара
function fabricTex(color) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.04})`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.04})`; g.fillRect(x, 0, 1, h); }
  }, [3, 3]);
}

const M = {};
function makeMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  M.wall = std({ color: '#f2eee7', roughness: 0.92 });
  M.ceiling = std({ color: '#f7f5f1', roughness: 0.95 });
  M.floor = std({ map: woodTex(), roughness: 0.55 });
  M.tileFloor = std({ map: tileTex('#cfccc6', '#a9a49c'), roughness: 0.35 });
  M.tileWall = std({ map: tileTex('#e6e3de', '#c9c4bc', 0.3), roughness: 0.25 });
  M.skirting = std({ color: '#ffffff', roughness: 0.5 });
  M.frame = std({ color: '#3b3b3d', roughness: 0.45, metalness: 0.3 });
  M.doorFrame = std({ color: '#fbfaf7', roughness: 0.45 });
  M.door = std({ color: '#6e4e34', roughness: 0.55 });
  M.wood = std({ color: '#a8794f', roughness: 0.5 });
  M.woodLight = std({ color: '#d8bd96', roughness: 0.55 });
  M.oak = std({ color: '#c39a6b', roughness: 0.48 });
  M.white = std({ color: '#f4f2ee', roughness: 0.35 });
  M.lacquer = std({ color: '#eeebe6', roughness: 0.25 });
  M.dark = std({ color: '#2f2c2a', roughness: 0.6 });
  M.metal = std({ color: '#b9bbbe', roughness: 0.25, metalness: 1 });
  M.black = std({ color: '#0c0c0e', roughness: 0.15 });
  M.stone = std({ color: '#d9d5ce', roughness: 0.3 });
  M.ceramic = std({ color: '#ffffff', roughness: 0.08 });
  M.linen = std({ map: fabricTex('#f3f0ea'), roughness: 0.95 });
  M.sage = std({ map: fabricTex('#a9b897'), roughness: 0.95 });
  M.sofa = std({ map: fabricTex('#cbbfae'), roughness: 0.95 });
  M.rug = std({ map: fabricTex('#e4d8c4'), roughness: 1 });
  M.leaf = std({ color: '#4f7a3d', roughness: 0.8 });
  M.pot = std({ color: '#d9cbb8', roughness: 0.7 });
  M.mirror = std({ color: '#ffffff', roughness: 0.02, metalness: 1 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transmission: 1, ior: 1.5, thickness: 0.01 });
  M.lamp = std({ color: '#ffffff', emissive: '#fff3df', emissiveIntensity: 2.5 });
  M.screen = std({ color: '#050506', roughness: 0.05, metalness: 0.2 });
  M.cooktop = std({ color: '#111', roughness: 0.1 });
}

/* ---------------- помошници за геометрија ---------------- */
// Кутија зададена со план-координати: x, z (горен лев агол), w (по x), d (по z), y0..y1
function box(parent, x, z, w, d, y0, y1, mat, r = 0) {
  const h = y1 - y0;
  if (w <= 0 || d <= 0 || h <= 0) return null;
  const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x + w / 2, y0 + h / 2, z + d / 2);
  parent.add(m);
  return m;
}
function cyl(parent, cx, cz, rTop, rBot, y0, y1, mat, seg = 32) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, y1 - y0, seg), mat);
  m.position.set(cx, (y0 + y1) / 2, cz);
  parent.add(m);
  return m;
}
function sphere(parent, cx, cy, cz, r, mat, sy = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), mat);
  m.position.set(cx, cy, cz); m.scale.y = sy;
  parent.add(m);
  return m;
}
// Најблискиот ѕид на соба за даден предмет (за огледало, горни кујнски елементи…)
function nearestWall(r, f) {
  const d = { w: f.x, e: r.w - (f.x + f.w), n: f.y, s: r.h - (f.y + f.d) };
  return Object.entries(d).sort((a, b) => a[1] - b[1])[0][0];
}

/* ---------------- мебел по тип ---------------- */
function buildFurniture(g, r) {
  const ox = r.x, oz = r.y;
  for (const f of furnishPlan(r)) {
    const x = ox + f.x, z = oz + f.y, w = f.w, d = f.d, y0 = f.z0;
    switch (f.kind) {
      case 'rug': box(g, x, z, w, d, 0, 0.012, M.rug, 0.005); break;
      case 'headboard': box(g, x, z, w, d, 0.05, 1.05, f.c === COL.wood ? M.oak : M.sofa, 0.03); break;
      case 'bedframe': box(g, x, z, w, d, 0.06, 0.32, M.oak, 0.02);
        for (const [lx, lz] of [[x + 0.06, z + 0.06], [x + w - 0.1, z + 0.06], [x + 0.06, z + d - 0.1], [x + w - 0.1, z + d - 0.1]]) box(g, lx, lz, 0.04, 0.04, 0, 0.06, M.oak);
        break;
      case 'mattress': box(g, x, z, w, d, 0.32, 0.52, M.linen, 0.06); break;
      case 'throw': box(g, x - 0.03, z, w + 0.06, d, 0.5, 0.545, M.sage, 0.02); break;
      case 'pillow': box(g, x, z + 0.02, w, Math.max(d, 0.32), 0.52, 0.66, M.linen, 0.06); break;
      case 'nightstand':
        box(g, x, z, w, d, 0, 0.5, M.oak, 0.01);
        box(g, x + 0.03, z + d - 0.005, w - 0.06, 0.006, 0.28, 0.29, M.dark);
        cyl(g, x + w / 2, z + d / 2, 0.06, 0.07, 0.5, 0.53, M.white);              // ламба
        cyl(g, x + w / 2, z + d / 2, 0.008, 0.008, 0.53, 0.82, M.metal, 8);
        cyl(g, x + w / 2, z + d / 2, 0.1, 0.14, 0.78, 0.96, M.linen);
        break;
      case 'wardrobe': case 'dresser': {
        const top = f.kind === 'wardrobe' ? 2.25 : 0.9;
        box(g, x, z, w, d, 0.02, top, M.lacquer, 0.01);
        const wall = nearestWall(r, f);
        const along = wall === 'e' || wall === 'w' ? d : w, doorsN = Math.max(1, Math.round(along / 0.5));
        for (let i = 1; i < doorsN; i++) {                                    // фуги меѓу вратите
          if (wall === 'e' || wall === 'w') box(g, wall === 'e' ? x - 0.004 : x + w - 0.002, z + i * d / doorsN, 0.006, 0.006, 0.05, top - 0.03, M.dark);
          else box(g, x + i * w / doorsN, wall === 's' ? z - 0.004 : z + d - 0.002, 0.006, 0.006, 0.05, top - 0.03, M.dark);
        }
        break;
      }
      case 'sofa': {
        box(g, x, z, w, d, 0.08, 0.3, M.sofa, 0.04);                          // основа
        const n = Math.max(2, Math.round(w / 0.8));
        for (let i = 0; i < n; i++) box(g, x + 0.12 + i * (w - 0.24) / n + 0.01, z + 0.04, (w - 0.24) / n - 0.02, d - 0.12, 0.3, 0.44, M.sofa, 0.06);
        box(g, x - 0.02, z, 0.14, d + 0.2, 0.08, 0.62, M.sofa, 0.05);         // наслони за раце
        box(g, x + w - 0.12, z, 0.14, d + 0.2, 0.08, 0.62, M.sofa, 0.05);
        for (const lx of [x + 0.05, x + w - 0.08]) box(g, lx, z + 0.05, 0.03, 0.03, 0, 0.08, M.dark);
        break;
      }
      case 'sofaback': box(g, x + 0.1, z, w - 0.2, d, 0.3, 0.84, M.sofa, 0.07);
        box(g, x + 0.2, z - 0.12, 0.42, 0.14, 0.44, 0.82, M.sage, 0.05);      // перници
        box(g, x + w - 0.62, z - 0.12, 0.42, 0.14, 0.44, 0.82, M.linen, 0.05);
        break;
      case 'coffee': box(g, x, z, w, d, 0.36, 0.4, M.oak, 0.01);
        for (const [lx, lz] of [[x + 0.04, z + 0.04], [x + w - 0.07, z + 0.04], [x + 0.04, z + d - 0.07], [x + w - 0.07, z + d - 0.07]]) box(g, lx, lz, 0.03, 0.03, 0, 0.36, M.dark);
        break;
      case 'tvunit': {
        box(g, x, z, w, d, 0.08, 0.5, M.oak, 0.01);
        for (const lx of [x + 0.05, x + w - 0.08]) box(g, lx, z + 0.05, 0.03, 0.3, 0, 0.08, M.dark);
        // ТВ на постамент, свртен кон софата (кон поголемо y)
        box(g, x + w / 2 - 0.62, z + d / 2 - 0.02, 1.24, 0.04, 0.62, 1.34, M.screen, 0.005);
        box(g, x + w / 2 - 0.03, z + d / 2 - 0.02, 0.06, 0.03, 0.5, 0.64, M.dark);
        break;
      }
      case 'table': box(g, x, z, w, d, 0.71, 0.75, M.oak, 0.01);
        for (const [lx, lz] of [[x + 0.05, z + 0.05], [x + w - 0.09, z + 0.05], [x + 0.05, z + d - 0.09], [x + w - 0.09, z + d - 0.09]]) box(g, lx, lz, 0.04, 0.04, 0, 0.71, M.oak);
        cyl(g, x + w / 2, z + d / 2, 0.07, 0.05, 0.75, 0.95, M.ceramic);            // вазна
        for (let i = 0; i < 5; i++) sphere(g, x + w / 2 + (rnd() - .5) * 0.12, 1.0 + rnd() * 0.08, z + d / 2 + (rnd() - .5) * 0.12, 0.05, M.leaf);
        break;
      case 'chair': case 'chair2': {
        box(g, x, z, w, d, 0.44, 0.48, M.oak, 0.02);
        const backZ = f.kind === 'chair' ? z : z + d - 0.03;
        box(g, x, backZ, w, 0.03, 0.48, 0.88, M.oak, 0.01);
        for (const [lx, lz] of [[x + 0.02, z + 0.02], [x + w - 0.05, z + 0.02], [x + 0.02, z + d - 0.05], [x + w - 0.05, z + d - 0.05]]) box(g, lx, lz, 0.03, 0.03, 0, 0.44, M.dark);
        break;
      }
      case 'kitchen': {
        const wall = nearestWall(r, f);
        box(g, x, z, w, d, 0.1, 0.88, M.lacquer, 0.005);                   // долни елементи
        box(g, x + 0.02, z + 0.02, w - 0.04, d - 0.04, 0, 0.1, M.dark);
        box(g, x - 0.02, z - 0.02, w + 0.04, d + 0.04, 0.88, 0.92, M.stone, 0.005); // плоча
        const along = wall === 'e' || wall === 'w';
        const L = along ? d : w;
        // фуги на вратите
        for (let i = 1; i < Math.round(L / 0.6); i++) {
          if (along) box(g, wall === 'e' ? x - 0.004 : x + w - 0.002, z + i * L / Math.round(L / 0.6), 0.006, 0.006, 0.12, 0.86, M.dark);
          else box(g, x + i * L / Math.round(L / 0.6), wall === 's' ? z - 0.004 : z + d - 0.002, 0.006, 0.006, 0.12, 0.86, M.dark);
        }
        // мијалник и плотна
        if (along) {
          box(g, x + 0.12, z + 0.25, 0.4, 0.5, 0.86, 0.925, M.metal, 0.02);
          box(g, x + 0.08, z + L - 0.8, 0.52, 0.56, 0.92, 0.926, M.cooktop);
          cyl(g, wall === 'e' ? x + w - 0.08 : x + 0.08, z + 0.5, 0.012, 0.012, 0.92, 1.18, M.metal, 10);
          // горни елементи и плочки на ѕидот
          const wx = wall === 'e' ? x + w - 0.35 : x;
          box(g, wx, z, 0.35, L, 1.5, 2.25, M.lacquer, 0.005);
          box(g, wall === 'e' ? x + w - 0.012 : x, z, 0.012, L, 0.92, 1.5, M.tileWall);
          box(g, wall === 'e' ? x + w - 0.36 : x + 0.35, z + 0.15, 0.012, L - 0.3, 1.47, 1.5, M.lamp); // LED под елементите
        } else {
          box(g, x + 0.25, z + 0.12, 0.5, 0.4, 0.86, 0.925, M.metal, 0.02);
          box(g, x + L - 0.8, z + 0.08, 0.56, 0.52, 0.92, 0.926, M.cooktop);
          const wz = wall === 's' ? z + d - 0.35 : z;
          box(g, x, wz, L, 0.35, 1.5, 2.25, M.lacquer, 0.005);
          box(g, x, wall === 's' ? z + d - 0.012 : z, L, 0.012, 0.92, 1.5, M.tileWall);
        }
        break;
      }
      case 'fridge': box(g, x, z, w, d, 0, 2.0, M.metal, 0.02); box(g, x - 0.005, z, w + 0.01, d, 1.2, 1.21, M.dark); break;
      case 'plant':
        cyl(g, x + w / 2, z + d / 2, w * 0.45, w * 0.35, 0, 0.42, M.pot);
        for (let i = 0; i < 9; i++) sphere(g, x + w / 2 + (rnd() - .5) * w * 0.7, 0.55 + rnd() * (f.h + 0.3), z + d / 2 + (rnd() - .5) * d * 0.7, 0.12 + rnd() * 0.08, M.leaf, 0.8);
        break;
      case 'slats': for (let i = 0; i < Math.floor(d / 0.09); i++) box(g, x, z + i * 0.09, w, 0.045, 0, 2.4, M.oak); break;
      case 'showertray': box(g, x, z, w, d, 0, 0.04, M.ceramic, 0.01);
        cyl(g, x + w / 2, z + 0.06, 0.012, 0.012, 1.1, 2.05, M.metal, 10);
        cyl(g, x + w / 2, z + 0.2, 0.11, 0.11, 2.03, 2.05, M.metal);         // туш глава
        box(g, x - 0.1, z - 0.13, w + 0.1, 0.012, 0, 2.1, M.tileWall);
        break;
      case 'showerglass': box(g, x, z, w, d, 0.04, 2.0, M.glass); break;
      case 'toilet':
        box(g, x + 0.05, z + 0.02, w - 0.1, 0.16, 0.42, 0.78, M.ceramic, 0.04); // казанче
        box(g, x + 0.04, z + 0.12, w - 0.08, d - 0.14, 0.05, 0.4, M.ceramic, 0.12);
        box(g, x + 0.03, z + 0.12, w - 0.06, d - 0.12, 0.4, 0.43, M.ceramic, 0.12);
        break;
      case 'vanity': {
        box(g, x, z, w, d, 0.4, 0.82, M.oak, 0.01);
        box(g, x - 0.01, z - 0.01, w + 0.02, d + 0.02, 0.82, 0.86, M.ceramic, 0.01);
        const wall = nearestWall(r, f);
        if (wall === 's') box(g, x + 0.05, z + d - 0.012, w - 0.1, 0.012, 1.05, 1.85, M.mirror);
        else if (wall === 'n') box(g, x + 0.05, z, w - 0.1, 0.012, 1.05, 1.85, M.mirror);
        break;
      }
      case 'basin': cyl(g, x + w / 2, z + d / 2, w / 2, w / 2.4, 0.86, 0.98, M.ceramic);
        cyl(g, x + w / 2, z + d - 0.02, 0.012, 0.012, 0.86, 1.1, M.metal, 10);
        break;
      case 'shoecabinet': box(g, x, z, w, d, 0.1, 1.0, M.oak, 0.01);
        box(g, x + w / 2 - 0.35, z + d - 0.012, 0.7, 0.012, 1.25, 2.0, M.mirror);
        break;
      default: box(g, x, z, w, d, y0, y0 + f.h, M.white, 0.01);
    }
  }
}

/* ---------------- стан: под, таван, ѕидови, врати, прозорци ---------------- */
function buildApartment(L) {
  const g = new THREE.Group();
  const t = WALL_T;
  // под и таван по соби (бањата со плочки)
  for (const r of L.rooms) {
    box(g, r.x, r.y, r.w, r.h, -0.02, 0, r.scene === 'bath' ? M.tileFloor : M.floor);
    box(g, r.x, r.y, r.w, r.h, CEIL, CEIL + 0.02, M.ceiling);
    // плочки на ѕидовите во бањата
    if (r.scene === 'bath') {
      const e = 0.075;
      box(g, r.x + e, r.y + e - 0.01, r.w - 2 * e, 0.01, 0, 2.1, M.tileWall);
      box(g, r.x + e, r.y + r.h - e, r.w - 2 * e, 0.01, 0, 2.1, M.tileWall);
      box(g, r.x + e - 0.01, r.y + e, 0.01, r.h - 2 * e, 0, 2.1, M.tileWall);
      box(g, r.x + r.w - e, r.y + e, 0.01, r.h - 2 * e, 0, 2.1, M.tileWall);
    }
    // плафонско светло (тело + извор на светлина)
    const lx = r.x + r.w / 2, lz = r.y + r.h / 2;
    cyl(g, lx, lz, 0.13, 0.13, CEIL - 0.03, CEIL, M.lamp);
    const light = new THREE.RectAreaLight('#fff1dc', r.scene === 'bath' || r.scene === 'hall' ? 9 : 5, 0.4, 0.4);
    light.position.set(lx, CEIL - 0.05, lz);
    light.lookAt(lx, 0, lz);
    g.add(light);
  }
  // ѕидови (сегментите веќе имаат отвори за врати и прозорци)
  for (const s of L.walls) {
    if (s.o === 'h') box(g, s.a - t / 2, s.c - t / 2, s.b - s.a + t, t, 0, CEIL, M.wall);
    else box(g, s.c - t / 2, s.a - t / 2, t, s.b - s.a + t, 0, CEIL, M.wall);
  }
  // лајсни долу на ѕидовите
  for (const s of L.walls) {
    const k = 0.012;
    if (s.o === 'h') { box(g, s.a, s.c - t / 2 - k, s.b - s.a, k, 0, 0.08, M.skirting); box(g, s.a, s.c + t / 2, s.b - s.a, k, 0, 0.08, M.skirting); }
    else { box(g, s.c - t / 2 - k, s.a, k, s.b - s.a, 0, 0.08, M.skirting); box(g, s.c + t / 2, s.a, k, s.b - s.a, 0, 0.08, M.skirting); }
  }
  // врати: надвратник + рамка
  for (const d of L.doors) {
    const a = d.mid - d.half, b = d.mid + d.half, fw = 0.06;
    if (d.o === 'h') {
      box(g, a, d.c - t / 2, b - a, t, DOOR_H, CEIL, M.wall);
      box(g, a - fw, d.c - t / 2 - 0.01, fw, t + 0.02, 0, DOOR_H + fw, M.doorFrame);
      box(g, b, d.c - t / 2 - 0.01, fw, t + 0.02, 0, DOOR_H + fw, M.doorFrame);
      box(g, a, d.c - t / 2 - 0.01, b - a, t + 0.02, DOOR_H, DOOR_H + fw, M.doorFrame);
    } else {
      box(g, d.c - t / 2, a, t, b - a, DOOR_H, CEIL, M.wall);
      box(g, d.c - t / 2 - 0.01, a - fw, t + 0.02, fw, 0, DOOR_H + fw, M.doorFrame);
      box(g, d.c - t / 2 - 0.01, b, t + 0.02, fw, 0, DOOR_H + fw, M.doorFrame);
      box(g, d.c - t / 2 - 0.01, a, t + 0.02, b - a, DOOR_H, DOOR_H + fw, M.doorFrame);
    }
  }
  // прозорци: парапет, надпрозорник, рамка и средна вертикала (без стакло, за чиста дневна светлина)
  for (const w of L.windows) {
    const a = w.mid - w.half, b = w.mid + w.half, fr = 0.05, c = w.c;
    // wb: кутија по должината на ѕидот (a0..a1) и напреку (n0..n1, + = кон внатре)
    const wb = (a0, a1, n0, n1, y0, y1, mat, r = 0) => w.o === 'h'
      ? box(g, a0, c + n0, a1 - a0, n1 - n0, y0, y1, mat, r)
      : box(g, c + n0, a0, n1 - n0, a1 - a0, y0, y1, mat, r);
    wb(a, b, -t / 2, t / 2, 0, SILL, M.wall);
    wb(a, b, -t / 2, t / 2, WIN_TOP, CEIL, M.wall);
    wb(a - 0.02, b + 0.02, t / 2 - 0.005, t / 2 + 0.025, SILL - 0.02, SILL + 0.01, M.stone); // внатрешна клупа
    wb(a, a + fr, -0.03, 0.03, SILL, WIN_TOP, M.frame);
    wb(b - fr, b, -0.03, 0.03, SILL, WIN_TOP, M.frame);
    wb(a, b, -0.03, 0.03, SILL, SILL + fr, M.frame);
    wb(a, b, -0.03, 0.03, WIN_TOP - fr, WIN_TOP, M.frame);
    wb(w.mid - fr / 2, w.mid + fr / 2, -0.03, 0.03, SILL, WIN_TOP, M.frame);
    // завеси од двете страни
    wb(a - 0.32, a - 0.02, t / 2 + 0.06, t / 2 + 0.11, 0.05, CEIL - 0.06, M.linen, 0.02);
    wb(b + 0.02, b + 0.32, t / 2 + 0.06, t / 2 + 0.11, 0.05, CEIL - 0.06, M.linen, 0.02);
  }
  // влезна врата: на долниот ѕид на ходникот
  const hall = L.rooms.find(r => r.scene === 'hall');
  if (hall) {
    const cx = hall.x + hall.w / 2, zz = hall.y + hall.h;
    box(g, cx - 0.45, zz - t / 2 - 0.005, 0.9, 0.02, 0, DOOR_H, M.door, 0.005);
    box(g, cx + 0.28, zz - t / 2 - 0.05, 0.12, 0.03, 1.02, 1.05, M.metal);
    box(g, cx - 0.51, zz - t / 2 - 0.015, 0.06, 0.02, 0, DOOR_H + 0.06, M.doorFrame);
    box(g, cx + 0.45, zz - t / 2 - 0.015, 0.06, 0.02, 0, DOOR_H + 0.06, M.doorFrame);
    box(g, cx - 0.51, zz - t / 2 - 0.015, 1.02, 0.02, DOOR_H, DOOR_H + 0.06, M.doorFrame);
  }
  for (const r of L.rooms) buildFurniture(g, r);
  return g;
}

/* ---------------- камера: слободно место во собата ---------------- */
function cameraSpot(L, r) {
  const obst = furnishPlan(r).filter(f => !['rug', 'throw', 'pillow'].includes(f.kind) && f.h > 0.05)
    .map(f => ({ x0: r.x + f.x - 0.25, z0: r.y + f.y - 0.25, x1: r.x + f.x + f.w + 0.25, z1: r.y + f.y + f.d + 0.25 }));
  let best = null;
  for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) {
    const x = r.x + r.w * i / 20, z = r.y + r.h * j / 20;
    const dWall = Math.min(x - r.x, r.x + r.w - x, z - r.y, r.y + r.h - z);
    if (dWall < 0.45) continue;
    let dObst = 9;
    for (const o of obst) {
      const dx = Math.max(o.x0 - x, 0, x - o.x1), dz = Math.max(o.z0 - z, 0, z - o.z1);
      dObst = Math.min(dObst, Math.hypot(dx, dz));
    }
    if (dObst <= 0) continue;
    const dc = Math.hypot(x - (r.x + r.w / 2), z - (r.y + r.h / 2));
    const score = Math.min(dObst, 0.8) + Math.min(dWall, 1) * 0.5 - dc * 0.25;
    if (!best || score > best.score) best = { x, z, score };
  }
  return best || { x: r.x + r.w / 2, z: r.y + r.h / 2 };
}

/* ---------------- рендер ---------------- */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.7;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const pt = new WebGLPathTracer(renderer);
pt.tiles.set(3, 3);
pt.bounces = 6;
pt.filterGlossyFactor = 0.5;
pt.minSamples = 1;
pt.renderDelay = 0;
pt.fadeDuration = 0;
pt.dynamicLowRes = false;

const camera = new EquirectCamera();
let envTex = null;
const scenes = {};

async function loadEnv() {
  if (envTex) return envTex;
  log('Вчитувам поглед низ прозорецот (HDR)…');
  envTex = await new RGBELoader().loadAsync('assets/cayley_lookout_4k.hdr');
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  return envTex;
}
function sceneFor(type) {
  if (scenes[type]) return scenes[type];
  const L = LAYOUTS[type];
  const scene = new THREE.Scene();
  scene.background = envTex;
  scene.environment = envTex;
  scene.environmentIntensity = 1;
  // Станот е свртен 180°, за прозорците да гледаат кон езерото на HDR сликата
  const root = new THREE.Group();
  root.rotation.y = Math.PI;
  root.add(buildApartment(L));
  scene.add(root);
  scene.updateMatrixWorld(true);
  scenes[type] = { scene, root, L };
  return scenes[type];
}

// Насока (yaw) од камерата до точка: 0 = средина на сликата, + = десно.
// EquirectCamera: средина на сликата = +x, десно = +z.
function yawPitch(cam, p, h) {
  const dx = p.x - cam.x, dz = p.z - cam.z;
  const yaw = Math.atan2(dz, dx) * 180 / Math.PI;
  const pitch = Math.atan2(h - EYE, Math.hypot(dx, dz)) * 180 / Math.PI;
  return [Math.round(yaw * 10) / 10, Math.round(pitch * 10) / 10];
}

function jobs() {
  const list = [];
  for (const type of Object.keys(LAYOUTS)) for (const r of LAYOUTS[type].rooms) list.push({ type, room: r });
  return list;
}
const sel = document.getElementById('job');
for (const j of jobs()) sel.insertAdjacentHTML('beforeend', `<option value="${j.type}:${j.room.id}">${j.type} · ${j.room.name}</option>`);

async function renderJob({ type, room }, spp, width, save) {
  await loadEnv();
  const { scene, root, L } = sceneFor(type);
  const spot = cameraSpot(L, room);
  const world = root.localToWorld(new THREE.Vector3(spot.x, EYE, spot.z));
  camera.position.copy(world);
  camera.updateMatrixWorld();
  renderer.setSize(width, width / 2, false);
  pt.setScene(scene, camera);
  pt.reset();
  const t0 = performance.now();
  while (pt.samples < spp) {
    pt.renderSample();
    // MessageChannel наместо requestAnimationFrame: работи и кога табот е во позадина
    if ((Math.floor(pt.samples) % 8) === 0) await new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = r; ch.port2.postMessage(0); });
  }
  log(`${type} · ${room.name}: ${Math.round(pt.samples)} примероци, ${((performance.now() - t0) / 1000).toFixed(0)} s`);

  // Податоци за 360° погледот: почетна насока (кон прозорец или длабочина на собата) и врати
  const toW = (x, z) => { const v = root.localToWorld(new THREE.Vector3(x, 0, z)); return { x: v.x, z: v.z }; };
  const cam = { x: world.x, z: world.z };
  const win = L.windows.find(w => w.room === room.id);
  const look = win ? (win.o === 'h' ? toW(win.mid, win.c) : toW(win.c, win.mid))
    : toW(room.x + room.w - (spot.x - room.x), room.y + room.h - (spot.z - room.y));
  const doors = {};
  for (const d of L.doors.filter(d => d.a === room.id || d.b === room.id)) {
    const other = d.a === room.id ? d.b : d.a;
    const p = d.o === 'h' ? toW(d.mid, d.c) : toW(d.c, d.mid);
    doors[other] = yawPitch(cam, p, 1.05);
  }
  const info = { yaw: yawPitch(cam, look, EYE)[0], pitch: -4, doors };

  if (save) {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    const res = await fetch(`/save?path=img/pano/raw/${type}-${room.id}.png`, { method: 'POST', body: blob });
    log('  ' + await res.text());
  }
  return info;
}

document.getElementById('preview').onclick = async () => {
  const v = sel.value === 'all' ? jobs()[0] : jobs().find(j => `${j.type}:${j.room.id}` === sel.value);
  const info = await renderJob(v, 32, 1024, false);
  log(JSON.stringify(info));
};
document.getElementById('go').onclick = async () => {
  const spp = +document.getElementById('spp').value, width = +document.getElementById('size').value;
  const list = sel.value === 'all' ? jobs() : jobs().filter(j => `${j.type}:${j.room.id}` === sel.value);
  const data = {};
  for (const j of list) {
    const info = await renderJob(j, spp, width, true);
    (data[j.type] ||= {})[j.room.id] = info;
  }
  if (sel.value === 'all') {
    const js = `// Генерирано од tools/render-panos.html — не менувај рачно.\n// За секоја соба: yaw = почетна насока, doors = насока [yaw, pitch] на вратата кон соседната соба.\nwindow.PANO_DATA = ${JSON.stringify(data, null, 2)};\n`;
    const res = await fetch('/save?path=img/pano/pano-data.js', { method: 'POST', body: js });
    log(await res.text());
  }
  log('Готово.');
  window.__done = true;
};

makeMaterials();
window.__render = { renderJob, jobs, pt, renderer };
// Мала слика за проверка (1600 × 800), зачувана во img/pano/raw/
window.__snap = async name => {
  const s = document.createElement('canvas'); s.width = 1600; s.height = 800;
  s.getContext('2d').drawImage(canvas, 0, 0, 1600, 800);
  const b = await new Promise(r => s.toBlob(r, 'image/png'));
  return (await fetch('/save?path=img/pano/raw/' + name + '.png', { method: 'POST', body: b })).text();
};
log('Подготвено. „Брз преглед“ за проверка, „Рендерирај и зачувај“ за сите соби.');
