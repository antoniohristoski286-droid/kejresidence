'use strict';
/* =========================================================
   Кеј Резиденс — демо
   1) ПОДАТОЦИ   – катови, станови, распореди (менувај тука)
   2) ЗГРАДА     – SVG сцена + катови што светнуваат
   3) ПЛАН       – 2D/3D план на стан (plan3d.js, WebGL)
   4) ПРОШЕТКА   – 3D соба низ која се движиш
   5) НАВИГАЦИЈА – премини меѓу екраните
   ========================================================= */

/* ===================== 1. ПОДАТОЦИ ===================== */

const PROJECT = { floors: 11, pricePerM2: 1350, floorPremium: 25 };

// 360° погледи и фотографии за секоја соба во секој тип стан (A, B, C).
// Рендерирани од самиот модел на станот со Blender (tools/blender): истите мерки,
// врати, прозорци и мебел како во планот. PANO_DATA (img/pano/pano-data.js) ја дава
// почетната насока и насоките на вратите, пресметани од геометријата.
for (const [type, L] of Object.entries(LAYOUTS)) {
  for (const r of L.rooms) {
    const P = window.PANO_DATA && PANO_DATA[type] && PANO_DATA[type][r.id];
    if (!P) continue;
    const key = `${type}-${r.id}`;
    // телефон: 4096 px (4 пати помалку меморија), поголем екран: полна резолуција
    const small = Math.min(screen.width, screen.height) < 600;
    r.pano = { src: `img/pano/${key}${small ? '-4k' : ''}.webp`, preview: `img/pano/${key}-preview.webp`, yaw: P.yaw, pitch: P.pitch, doors: P.doors };
    r.photo = { src: `img/rooms/${key}.webp`, thumb: `img/rooms/${key}-1280.webp` };
  }
}

const STATUS = {
  available: { label: 'Слободен',   color: '#7fd1a8' },
  reserved:  { label: 'Резервиран', color: '#f2c46d' },
  sold:      { label: 'Продаден',   color: '#8a8f9a' },
};

// Детерминистички „случаен“ број (секогаш ист резултат за ист seed)
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const APTS = [];
for (let f = 1; f <= PROJECT.floors; f++) {
  for (const t of ['B', 'A', 'C']) {
    const L = LAYOUTS[t];
    const area = +(L.w * L.h).toFixed(1);
    const price = Math.round(area * (PROJECT.pricePerM2 + f * PROJECT.floorPremium) / 100) * 100;
    const r = mulberry32(f * 131 + t.charCodeAt(0) * 17)();
    const status = r < 0.28 ? 'sold' : r < 0.42 ? 'reserved' : 'available';
    APTS.push({ id: f + t, floor: f, type: t, layout: L, area, price, status });
  }
}
/* ---------- помошни функции ---------- */
const $ = (q, r = document) => r.querySelector(q);
const $$ = (q, r = document) => [...r.querySelectorAll(q)];
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
const ICON = {
  arrowR: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>',
  arrowL: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H3M7 4 3 8l4 4"/></svg>',
  close:  '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  plan:   '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h11v11h-11zM8 2.5v6h5.5M8 11v2.5M2.5 8H5"/></svg>',
  chevron: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>',
  pano:   '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><ellipse cx="8" cy="8" rx="6" ry="2.6"/><path d="M8 2v12M2.6 6.2h10.8M2.6 9.8h10.8"/></svg>',
  hand:   '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4.2 15a1.6 1.6 0 0 1 2.5-2L9 15"/></svg>',
  gyro:   '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="2" width="6" height="12" rx="1.4"/><path d="M2 5.5a7 7 0 0 0 0 5M14 5.5a7 7 0 0 1 0 5"/></svg>',
  full:   '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>',
  plus:   '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
  minus:  '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10"/></svg>',
  help:   '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M6.3 6.2a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.7-.9 1.3v.4M8 11.6v.1"/></svg>',
  check:  '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>',
};
const euro = n => n.toLocaleString('de-DE') + ' €';
// Hover ефекти само за глувче — на телефон допирот веднаш отвора (без „двоен допир“ на iPhone)
const mouseOnly = fn => e => { if (e.pointerType === 'mouse') fn(e); };
const isTouch = () => matchMedia('(hover: none)').matches;
// Памети што корисникот веќе видел (упатства), само за оваа посета
const seen = {
  has: k => { try { return sessionStorage.getItem('kej:' + k) === '1'; } catch { return false; } },
  set: k => { try { sessionStorage.setItem('kej:' + k, '1'); } catch {} },
};
const isPhone = () => matchMedia('(max-width: 860px) and (orientation: portrait)').matches;
const aptsOnFloor = f => APTS.filter(a => a.floor === f);
const roomArea = r => +(r.w * r.h).toFixed(1);
// Број + придавка/именка: 1, 21, 31… се еднина (но не 11)
const one = n => n % 10 === 1 && n % 100 !== 11;
const nFree = n => `${n} ${one(n) ? 'слободен' : 'слободни'}`;
const nReserved = n => `${n} ${one(n) ? 'резервиран' : 'резервирани'}`;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ===================== 2. ЗГРАДА (фотографија + катови) ===================== */

const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

// Фотографијата на зградата и каде се катовите на неа (во пиксели од сликата).
// Ако ја смениш сликата, измери ги овие вредности одново (на пр. во Photoshop или Figma).
const HERO = {
  // 4K за компјутер, 2048 px за телефон (истиот услов е и кај preload во index.html). Мерките подолу се секогаш во 2048 × 1152.
  src: matchMedia('(min-width: 860px)').matches ? 'img/building-4k.webp' : 'img/building.webp', w: 2048, h: 1152,
  focusX: 612,                                   // центар на зградата (за тесни екрани)
  // Регион што мора да остане видлив на телефон (цела зграда, од покрив до приземје)
  frame: { x0: 300, y0: 120, x1: 925, y1: 1135 },
  // Трите вертикални рабови: лев, агол, десен. Во перспектива се малку закосени,
  // затоа имаат x горе (x0 на висина y0) и x долу (x1 на висина y1).
  edges: [
    { x0: 347, y0: 207, x1: 356, y1: 1048 },
    { x0: 600, y0: 172, x1: 605, y1: 1100 },
    { x0: 875, y0: 218, x1: 872, y1: 1045 },
  ],
  // Нивоа на подовите (дното на балконите), измерени на фотографијата.
  // Секоја фасада има своја точка на исчезнување (перспектива): лева (-1200, 469), десна (2160, 466).
  // Секое ниво е права линија од таа точка преку измерените балкони, до раб на зградата.
  // levels[0] = подот на 1. кат, levels[11] = врвот на 11. кат. Вредности: лев раб, агол, десен раб.
  levels: [
    [975, 1056, 954], [911, 982, 893], [847, 908, 831], [783, 834, 770],
    [719, 759, 708],  [653, 683, 645], [589, 608, 584], [523, 532, 520],
    [458, 456, 458],  [394, 382, 397], [330, 307, 335], [266, 233, 274],
  ],
};
const lerp = (a, b, t) => a + (b - a) * t;
const edgeX = (i, y) => { const e = HERO.edges[i]; return lerp(e.x0, e.x1, (y - e.y0) / (e.y1 - e.y0)); };
// Линијата под кат f (1 = најдолен) — три y-вредности: лево, агол, десно
const floorLine = f => HERO.levels[Math.max(0, Math.min(HERO.levels.length - 1, f - 1))];
// Контура на кат што ја следи зградата околу аголот: [горе-лево, горе-агол, горе-десно, долу-десно, долу-агол, долу-лево]
function floorOutline(f) {
  const b = floorLine(f), t = floorLine(f + 1);
  return [[edgeX(0, t[0]), t[0]], [edgeX(1, t[1]), t[1]], [edgeX(2, t[2]), t[2]],
          [edgeX(2, b[2]), b[2]], [edgeX(1, b[1]), b[1]], [edgeX(0, b[0]), b[0]]];
}
// Кој дел од катот е кој стан. Десната фасада е кон реката: B е на аголот (и цела лева фасада),
// A е во средина (два реда прозорци), C е на крајот. Вредности: дел од десната фасада, меѓу редовите прозорци.
const UNIT_SPLIT = { B: [0, .29], A: [.29, .77], C: [.77, 1] };
function unitOutline(f, type) {
  const [tl, tc, tr, br, bc, bl] = floorOutline(f), [a, b] = UNIT_SPLIT[type];
  const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  return type === 'B'
    ? [tl, tc, mix(tc, tr, b), mix(bc, br, b), bc, bl]
    : [mix(tc, tr, a), mix(tc, tr, b), mix(bc, br, b), mix(bc, br, a)];
}
const pts = arr => arr.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');

function buildHero() {
  const svg = $('#scene');
  svg.setAttribute('viewBox', `0 0 ${HERO.w} ${HERO.h}`);
  svg.innerHTML = `
  <defs>
    <!-- светло на левата и десната фасада (левата е посветла кон аголот) -->
    <linearGradient id="fx-g-left" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffe3b3" stop-opacity=".10"/>
      <stop offset="1" stop-color="#ffd596" stop-opacity=".42"/>
    </linearGradient>
    <linearGradient id="fx-g-right" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffcf8a" stop-opacity=".34"/>
      <stop offset="1" stop-color="#ffcf8a" stop-opacity=".12"/>
    </linearGradient>
    <linearGradient id="fx-g-sheen" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".5" stop-color="#fff" stop-opacity=".55"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="fx-glow" x="-10%" y="-60%" width="120%" height="220%">
      <feGaussianBlur stdDeviation="9" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <!-- „рефлектор“: сè се затемнува освен избраниот кат -->
    <mask id="fx-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${HERO.w}" height="${HERO.h}">
      <rect width="${HERO.w}" height="${HERO.h}" fill="#fff"/>
      <polygon id="fx-hole" fill="#000"/>
    </mask>
    <clipPath id="fx-clip"><polygon id="fx-clip-poly"/></clipPath>
  </defs>`;

  const kb = s('g', { class: 'kenburns' }, svg);
  s('image', { href: HERO.src, width: HERO.w, height: HERO.h, preserveAspectRatio: 'xMidYMid slice' }, kb);
  s('rect', { class: 'fx-dim', width: HERO.w, height: HERO.h, mask: 'url(#fx-mask)' }, kb);

  const fx = s('g', { id: 'fx', class: 'fx' }, kb);
  s('polygon', { id: 'fx-left', fill: 'url(#fx-g-left)' }, fx);
  s('polygon', { id: 'fx-right', fill: 'url(#fx-g-right)' }, fx);
  const sheenG = s('g', { 'clip-path': 'url(#fx-clip)' }, fx);
  s('rect', { id: 'fx-sheen', x: HERO.edges[0].x0 - 280, y: 0, width: 240, height: HERO.h, fill: 'url(#fx-g-sheen)' }, sheenG);
  s('polygon', { id: 'fx-outline', class: 'fx-outline', filter: 'url(#fx-glow)' }, fx);
  s('line', { id: 'fx-corner', class: 'fx-corner' }, fx);
  s('circle', { id: 'fx-dot', class: 'fx-dot', r: 7 }, fx);

  // Невидливи полигони за секој кат (hover + клик + тастатура)
  const hits = s('g', {}, kb);
  for (let f = 1; f <= PROJECT.floors; f++) {
    const poly = s('polygon', {
      points: pts(floorOutline(f)), class: 'floor-hit', tabindex: 0, role: 'button',
      'aria-label': `${f}. кат`, 'data-floor': f,
    }, hits);
    poly.addEventListener('pointerenter', mouseOnly(() => { stopAttract(); hoverFloor(f); }));
    poly.addEventListener('pointerleave', mouseOnly(() => hoverFloor(0)));
    poly.addEventListener('focus', () => hoverFloor(f));
    poly.addEventListener('blur', () => hoverFloor(0));
    poly.addEventListener('click', () => openFloor(f));
    poly.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFloor(f); } });
  }

  // Секој стан како дел од катот: се гледа кога е избран катот или кога е вклучено „Само слободни“
  const units = s('g', { class: 'units-g', 'aria-hidden': 'true' }, kb);
  for (const a of APTS) {
    const u = s('polygon', { points: pts(unitOutline(a.floor, a.type)), class: `unit-fill ${a.status}`, 'data-unit': a.id }, units);
    u.addEventListener('pointerenter', mouseOnly(() => { stopAttract(); hoverFloor(a.floor); }));
    u.addEventListener('pointerleave', mouseOnly(() => hoverFloor(0)));
    u.addEventListener('click', () => pickUnit(a));
  }

  // Листа со катови покрај зградата
  const rail = $('#floor-rail');
  rail.innerHTML = '<div class="rail-title">Кат</div>' + Array.from({ length: PROJECT.floors }, (_, i) => PROJECT.floors - i).map(f => {
    const apts = aptsOnFloor(f);
    const free = apts.filter(a => a.status === 'available').length;
    return `<button data-floor="${f}" style="--o:${f}" class="${free ? '' : 'full'}" aria-label="${f}. кат, ${nFree(free)}">
      <span class="n">${f}</span><span class="d">${apts.map(a => `<i class="dot ${a.status}"></i>`).join('')}</span></button>`;
  }).join('');
  $$('button', rail).forEach(b => {
    const f = +b.dataset.floor;
    b.addEventListener('pointerenter', mouseOnly(() => { stopAttract(); hoverFloor(f); }));
    b.addEventListener('pointerleave', mouseOnly(() => hoverFloor(0)));
    b.addEventListener('click', () => openFloor(f));
  });

  fitHero();

  // Статистика
  const avail = APTS.filter(a => a.status === 'available');
  $('#stats').innerHTML = `
    <div><b>${PROJECT.floors}</b><span>ката</span></div>
    <div><b>${avail.length}</b><span>${one(avail.length) ? 'слободен стан' : 'слободни станови'}</span></div>
    <div><b>${euro(Math.min(...avail.map(a => a.price)))}</b><span>почетна цена</span></div>`;
}

// На тесни (портрет) екрани ја сечеме сликата така што зградата останува во средина
function fitHero() {
  const svg = $('#scene');
  const vw = svg.clientWidth || innerWidth, vh = svg.clientHeight || innerHeight;
  if (!vw || !vh) return;                        // скриен прозорец: нема што да се пресмета
  const aspect = vw / vh, imgAspect = HERO.w / HERO.h;
  // На телефон целата зграда (HERO.frame) мора да се гледа, од покривот до приземјето
  if (isPhone()) {
    const F = HERO.frame, fw = F.x1 - F.x0, fh = F.y1 - F.y0;
    let w, h;
    if (fw / fh > aspect) { w = fw; h = w / aspect; } else { h = fh; w = h * aspect; }
    w = Math.min(w, HERO.w); h = Math.min(h, HERO.h);
    const x0 = Math.max(0, Math.min(HERO.w - w, (F.x0 + F.x1) / 2 - w / 2));
    const y0 = Math.max(0, Math.min(HERO.h - h, (F.y0 + F.y1) / 2 - h / 2));
    svg.setAttribute('viewBox', `${x0.toFixed(0)} ${y0.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}`);
    return;
  }
  if (aspect >= imgAspect) { svg.setAttribute('viewBox', `0 0 ${HERO.w} ${HERO.h}`); return; }
  const w = HERO.h * aspect;
  const x0 = Math.max(0, Math.min(HERO.w - w, HERO.focusX - w / 2));
  svg.setAttribute('viewBox', `${x0.toFixed(0)} 0 ${w.toFixed(0)} ${HERO.h}`);
}

/* ---------- ефект на избран кат ---------- */
const fxState = { floor: 0, sel: 0, hover: 0, cur: null, raf: 0 };

// Ги поставува сите делови од ефектот според контурата o (6 точки)
function applyOutline(o) {
  const [tl, tc, tr, br, bc, bl] = o;
  $('#fx-left').setAttribute('points', pts([tl, tc, bc, bl]));
  $('#fx-right').setAttribute('points', pts([tc, tr, br, bc]));
  $('#fx-outline').setAttribute('points', pts(o));
  $('#fx-hole').setAttribute('points', pts(o));
  $('#fx-clip-poly').setAttribute('points', pts(o));
  const c = $('#fx-corner');
  c.setAttribute('x1', tc[0]); c.setAttribute('y1', tc[1]); c.setAttribute('x2', bc[0]); c.setAttribute('y2', bc[1]);
  const d = $('#fx-dot');
  d.setAttribute('cx', (tr[0] + br[0]) / 2); d.setAttribute('cy', (tr[1] + br[1]) / 2);
}

// Прикажи го ефектот на кат f (0 = исклучи). Помеѓу катови контурата мазно се лизга.
function setActiveFloor(f) {
  const svg = $('#scene'), fx = $('#fx');
  if (f === fxState.floor) return;
  const wasOff = !fxState.floor;
  fxState.floor = f;
  $$('#floor-rail button').forEach(b => b.classList.toggle('on', +b.dataset.floor === f));
  $('#view-building').classList.toggle('hovering', !!f);
  if (!f) { fx.classList.remove('on'); svg.classList.remove('spot'); hideTip(); return; }

  const target = floorOutline(f);
  cancelAnimationFrame(fxState.raf);
  if (wasOff || !fxState.cur) {
    fxState.cur = target;
    applyOutline(target);
    drawOutline();
    positionTip();
  } else {
    const from = fxState.cur.map(p => [...p]), t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / 170), e = 1 - Math.pow(1 - k, 3);
      fxState.cur = from.map((p, i) => [lerp(p[0], target[i][0], e), lerp(p[1], target[i][1], e)]);
      applyOutline(fxState.cur);
      positionTip();
      if (k < 1) fxState.raf = requestAnimationFrame(step);
    };
    fxState.raf = requestAnimationFrame(step);
  }
  if (wasOff) {
    const sheen = $('#fx-sheen');
    sheen.classList.remove('run'); void sheen.getBBox(); sheen.classList.add('run');
  }
  fx.classList.add('on'); svg.classList.add('spot');
}
// Линијата околу катот се „црта“ кога ефектот се појавува
function drawOutline() {
  const ol = $('#fx-outline');
  const len = ol.getTotalLength();
  ol.style.transition = 'none';
  ol.style.strokeDasharray = len; ol.style.strokeDashoffset = len;
  void ol.getBoundingClientRect();
  ol.style.transition = 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)';
  ol.style.strokeDashoffset = 0;
}

function hoverFloor(f) {
  fxState.hover = f;
  // Кога е отворен панелот, без hover се враќаме на избраниот кат
  setActiveFloor(f || fxState.sel);
  if (f && f !== fxState.sel) showTip(f); else hideTip();
}
function selectFloor(f) {
  fxState.sel = f;
  setActiveFloor(f);
  $$('.unit-fill').forEach(u => u.classList.toggle('sel', !!f && parseInt(u.dataset.unit) === f));
  hideTip();
}
function pickUnit(a) {
  if (a.status === 'sold') return toast(`Станот ${a.id} е продаден.`);
  openApartment(a.id);
}
// „Само слободни“: слободните станови светнуваат на зградата и се отвораат со еден клик
function toggleFree(btn) {
  const on = $('#view-building').classList.toggle('free-only');
  btn.setAttribute('aria-pressed', on);
  stopAttract();
  if (on) toast(isTouch() ? 'Зелено означува слободен стан. Допрете го.' : 'Зелено означува слободен стан. Кликнете на него.');
}

function showTip(f) {
  const apts = aptsOnFloor(f);
  const free = apts.filter(a => a.status === 'available');
  const tip = $('#floor-tip');
  tip.innerHTML = `
    <div class="t-head">
      <div class="t-num">${f}</div>
      <div><div class="t-lbl">кат</div><div class="t-sub">${apts.length} стана · ${nFree(free.length)}</div></div>
    </div>
    <div class="t-units">${apts.map(a => `
      <div class="u ${a.status}"><b>${a.id}</b><span>${a.area} m²</span><em>${STATUS[a.status].label}</em></div>`).join('')}
    </div>
    <div class="t-foot">${free.length ? `<span>од <b>${euro(Math.min(...free.map(a => a.price)))}</b></span>` : '<span>Распродаден</span>'}<span class="go">Кликнете за становите ${ICON.arrowR}</span></div>`;
  tip.classList.add('show');
  positionTip();
}
// Картичката се „закачува“ десно од катот (или лево ако нема место)
function positionTip() {
  const tip = $('#floor-tip');
  if (!tip.classList.contains('show') || !fxState.floor) return;
  const r = $('#fx-outline').getBoundingClientRect();
  const d = $('#fx-dot').getBoundingClientRect();           // точка на десниот раб на катот
  const tw = tip.offsetWidth || 264, th = tip.offsetHeight || 200;
  let left = d.left + d.width / 2 + 34, flip = false;
  if (left + tw > innerWidth - 12) { left = r.left - 34 - tw; flip = true; }
  if (left < 12) { tip.classList.remove('show'); return; }   // нема место (тесен екран)
  const top = Math.max(12 + th / 2, Math.min(innerHeight - 12 - th / 2, d.top + d.height / 2));
  tip.classList.toggle('flip', flip);
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
}
function hideTip() { $('#floor-tip').classList.remove('show'); }

/* ---------- страничен панел: кат / листа / за проектот ---------- */
function floorPlanSVG(f) {
  // Шема на катот: B | A | C, ходник и лифт долу
  const apts = Object.fromEntries(aptsOnFloor(f).map(a => [a.type, a]));
  const parts = [
    { a: apts.B, x: 0, w: 12, h: 6 },
    { a: apts.A, x: 12.4, w: 10, h: 6 },
    { a: apts.C, x: 22.8, w: 7.6, h: 5 },
  ];
  let g = `<rect x="0" y="6.3" width="30.4" height="1.6" rx=".2" fill="rgba(255,255,255,.08)"/>
           <rect x="13.5" y="8.1" width="3.4" height="1.8" rx=".2" fill="rgba(255,255,255,.12)"/>
           <text x="15.2" y="9.25" font-size=".55" text-anchor="middle" fill="rgba(255,255,255,.5)">ЛИФТ</text>`;
  for (const p of parts) {
    const st = STATUS[p.a.status];
    g += `<g class="unit ${p.a.status}" data-apt="${p.a.id}">
      <rect x="${p.x}" y="0" width="${p.w}" height="${p.h}" rx=".3" fill="${st.color}" fill-opacity="${p.a.status === 'sold' ? .25 : .55}" stroke="rgba(255,255,255,.3)" stroke-width=".06"/>
      <text x="${p.x + p.w / 2}" y="${p.h / 2 - .1}" font-size="1.4" text-anchor="middle" fill="#fff">${p.a.id}</text>
      <text x="${p.x + p.w / 2}" y="${p.h / 2 + 1.1}" font-size=".75" text-anchor="middle" fill="rgba(255,255,255,.8)">${p.a.area} m²</text>
    </g>`;
  }
  return `<svg class="floorplan" viewBox="-.3 -.3 31 10.6">${g}</svg>`;
}
function unitCard(a, showFloor) {
  return `<button class="unit-card" data-apt="${a.id}" ${a.status === 'sold' ? 'disabled' : ''}>
    <b>${a.id}</b>
    <span class="meta"><strong>${a.layout.label}</strong>${a.area} m²${showFloor ? ' · ' + a.floor + '. кат' : ''} · ${a.layout.facing}</span>
    <span class="price">${euro(a.price)}<span class="st ${a.status}">${STATUS[a.status].label}</span></span>
    <span class="go" aria-hidden="true">${a.status === 'sold' ? '' : ICON.chevron}</span>
  </button>`;
}
function wireUnits(root) {
  $$('[data-apt]', root).forEach(n => {
    const id = n.dataset.apt;
    const a = APTS.find(x => x.id === id);
    n.addEventListener('click', () => {
      pickUnit(a);
    });
    const hl = on => $$(`[data-apt="${id}"], .unit-fill[data-unit="${id}"]`, $('#view-building')).forEach(m => m.classList.toggle('hl', on));
    n.addEventListener('pointerenter', mouseOnly(() => hl(true)));
    n.addEventListener('pointerleave', mouseOnly(() => hl(false)));
  });
}
let drawerFrom = null;                          // каде беше фокусот пред да се отвори панелот
function openDrawer(html) {
  const d = $('#drawer'), wasOpen = d.classList.contains('open');
  if (!wasOpen) drawerFrom = document.activeElement && document.activeElement.matches(':focus-visible') ? document.activeElement : null;
  d.innerHTML = `<button class="x" aria-label="Затвори">${ICON.close}</button>` + html;
  $('.x', d).onclick = closeDrawer;
  d.inert = false;
  d.scrollTop = 0;
  d.classList.add('open');
  $('#view-building').classList.add('drawer-open');
  wireUnits(d);
  $('.x', d).focus({ preventScroll: true });
  return d;
}
function hideDrawer() {
  const d = $('#drawer');
  if (!d.classList.contains('open')) return;
  d.classList.remove('open');
  d.inert = true;
  $('#view-building').classList.remove('drawer-open');
  $$('.unit-fill.hl').forEach(u => u.classList.remove('hl'));
  selectFloor(0);
  frameSelectedFloor();
  if (drawerFrom && state.view === 'building') drawerFrom.focus({ preventScroll: true });
  drawerFrom = null;
}
const closeDrawer = () => backTo(e => e.k === 'building');
// Телефон: листот се затвора и со влечење надолу
(function setupSheetSwipe() {
  const d = $('#drawer');
  let y0 = null, dy = 0;
  d.addEventListener('touchstart', e => {
    y0 = isPhone() && d.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null; dy = 0;
  }, { passive: true });
  d.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (dy < 8) { if (dy < 0) y0 = null; d.style.transform = d.style.transition = ''; return; }
    if (e.cancelable) e.preventDefault();
    d.style.transition = 'none';
    d.style.transform = `translateY(${dy - 8}px)`;
  }, { passive: false });
  const end = () => {
    d.style.transition = d.style.transform = '';
    if (y0 !== null && dy > 90) closeDrawer();
    y0 = null;
  };
  d.addEventListener('touchend', end);
  d.addEventListener('touchcancel', end);
})();
// На телефон листот од дното го покрива долниот дел од зградата:
// ја поместуваме фотографијата нагоре за избраниот кат да остане видлив над листот.
function frameSelectedFloor() {
  const svg = $('#scene'), drawer = $('#drawer');
  if (!isPhone() || !fxState.sel || !drawer.classList.contains('open')) {
    svg.style.transform = ''; svg.dataset.shift = 0; return;
  }
  const r = $(`.floor-hit[data-floor="${fxState.sel}"]`).getBoundingClientRect();
  const center = (r.top + r.bottom) / 2 + (+svg.dataset.shift || 0);
  const visTop = $('.topbar').offsetHeight, visBottom = innerHeight - drawer.offsetHeight;
  const sceneBottom = svg.getBoundingClientRect().bottom + (+svg.dataset.shift || 0); // фотографијата мора да стигне до листот
  const shift = Math.max(0, Math.min(center - (visTop + visBottom) / 2, sceneBottom - visBottom));
  svg.dataset.shift = shift;
  svg.style.transform = `translateY(${-shift.toFixed(0)}px)`;
}
function showFloor(f) {
  stopAttract();
  seen.set('floor');
  selectFloor(f);
  const apts = aptsOnFloor(f);
  const free = apts.filter(a => a.status === 'available').length;
  openDrawer(`
    <h2>${f}. кат</h2>
    <div class="muted">${apts.length} стана · ${nFree(free)} · поглед кон реката</div>
    <p class="guide">${ICON.hand}<span>Изберете стан за да го видите планот во 3D и да прошетате во 360°.</span></p>
    ${floorPlanSVG(f)}
    <div class="units">${apts.map(a => unitCard(a, false)).join('')}</div>`);
  requestAnimationFrame(frameSelectedFloor);
}
function showList(filter = 'all') {
  stopAttract();
  selectFloor(0);
  const list = APTS.filter(a => a.status !== 'sold' && (filter === 'all' || a.type === filter)).sort((a, b) => a.price - b.price);
  const chip = (v, t) => `<button data-filter="${v}" aria-pressed="${filter === v}" class="${filter === v ? 'on' : ''}">${t}</button>`;
  const d = openDrawer(`
    <h2>Станови</h2>
    <div class="muted">${nFree(list.filter(a => a.status === 'available').length)} · ${nReserved(list.filter(a => a.status === 'reserved').length)} · подредени по цена</div>
    <div class="chips">${chip('all', 'Сите')}${chip('C', 'Студио')}${chip('A', 'Еднособен')}${chip('B', 'Двособен')}</div>
    <div class="units">${list.map(a => unitCard(a, true)).join('')}</div>`);
  $$('[data-filter]', d).forEach(b => b.onclick = () => openList(b.dataset.filter));
}
function showAbout() {
  stopAttract();
  selectFloor(0);
  openDrawer(`
    <h2>Кеј Резиденс</h2>
    <div class="muted">Станбена зграда покрај реката</div>
    <p class="body">Станбена зграда со ${PROJECT.floors} ката на самиот кеј, со поглед кон реката и планините.
      Секој стан има балкон, подно греење и паркинг место во подземната гаража.</p>
    <p class="body">Ова е <b>демо</b> проект. Фотографијата на зградата е генерирана со AI, а плановите и 360° погледите
      се направени според 3D модел на секој стан, со истите мерки и мебел (модели и текстури: Poly Haven, CC0).
      Кај вистински проект овде може да се постават и 360° фотографии од самите станови.</p>
    <div class="kpis">
      <div><b>${PROJECT.floors}</b><span>ката</span></div>
      <div><b>${APTS.length}</b><span>станови</span></div>
      <div><b>38–72</b><span>m² површина</span></div>
      <div><b>2027</b><span>вселување</span></div>
    </div>`);
}

/* ===================== 3. ПЛАН (2D ↔ 3D) ===================== */

const WALL_H = 1.3;   // висина на ѕидовите во пресекот (m)
const WALL_T = 0.14;  // дебелина на ѕид (m)
// Сè што се црта на планот, како кутии во метри: ѕидови, прозорци, балкон, мебел
function planBoxes(L) {
  const t = WALL_T, out = [{ x: -0.25, y: -0.25, w: L.w + 0.5, d: L.h + 0.5, h: 0.29, z0: -0.3, cls: 'slab', color: '#f7f3ed' }];
  const add = (x, y, w, d, h, cls, color, z0 = 0, top = null) => out.push({ x, y, w, d, h, cls, color, z0, top });
  const wall = (x, y, w, d, h) => add(x, y, w, d, h, 'wall', '#faf7f2', 0, '#b9ae9f');
  for (const r of L.rooms) for (const f of furnishPlan(r)) add(r.x + f.x, r.y + f.y, f.w, f.d, f.h, f.cls, f.c, f.z0);
  for (const g of L.walls) {
    if (g.o === 'h') wall(g.a - t / 2, g.c - t / 2, g.b - g.a + t, t, WALL_H);
    else wall(g.c - t / 2, g.a - t / 2, t, g.b - g.a + t, WALL_H);
  }
  for (const w of L.windows) {
    const a = w.mid - w.half, len = w.half * 2;
    const sill = w.balcony ? 0.06 : 0.45;                     // балконска врата: стакло до под
    const seg = (thick, h, z0, fn) => (w.o === 'h' ? fn(a, w.c - thick / 2, len, thick, h, z0) : fn(w.c - thick / 2, a, thick, len, h, z0));
    seg(t, sill, 0, wall);
    seg(0.04, WALL_H - sill, sill, (x, y, ww, d, h, z0) => add(x, y, ww, d, h, 'glass', '#a0cde4', z0));
  }
  if (L.balcony) {                                            // балкон со стаклена ограда
    const B = L.balcony, r = L.rooms.find(q => q.id === B.room), x = r.x + r.w / 2 - B.w / 2, y = -0.25 - B.d, g = 0.04;
    add(x, y, B.w, B.d, 0.25, 'slab', '#d8d2c8', -0.3);
    for (const [gx, gy, gw, gd] of [[x, y, B.w, g], [x, y + g, g, B.d - g], [x + B.w - g, y + g, g, B.d - g]]) {
      add(gx, gy, gw, gd, 0.9, 'glass', '#a0cde4', -0.05);
      add(gx, gy, gw, gd, 0.05, 'rail', '#4a4d52', 0.85);
    }
  }
  return out;
}

const VIEW = { '2d': [0, 0], '3d': [56, -36] };
const TURN_MS = reducedMotion() ? 0 : 750;
const plan3 = { api: null, pins: [], rooms: [], timer: 0 };

function renderPlan(apt, animateTo3D) {
  const wrap = $('#plan-wrap'), L = apt.layout;
  const bal = L.balcony ? L.balcony.d : 0;                    // балконот е над горниот ѕид
  const cw = wrap.clientWidth || innerWidth, ch = wrap.clientHeight || innerHeight;
  const fill = isPhone() ? 0.82 : 0.66;
  const turned = (L.w + 0.5) * Math.cos(Math.PI / 5) + (L.h + bal + 0.5) * Math.sin(Math.PI / 5);   // ширина кога е свртен 36°
  const S = Math.max(16, Math.min(cw * fill / L.w, cw * 0.95 / turned, ch * 0.72 / (L.h + bal), 78));
  clearTimeout(plan3.timer);

  if (!plan3.api) {                                           // едно платно за сите станови
    const canvas = el('canvas', 'plan-canvas');
    canvas.setAttribute('aria-hidden', 'true');               // собите се достапни преку ознаките и списокот
    wrap.replaceChildren(canvas);
    plan3.api = Plan3D(canvas, { onFrame: placePins });
    if (!plan3.api) {
      $('#view-apartment').classList.add('no-plan');          // на телефон го покажува списокот со соби
      wrap.replaceChildren(el('p', 'plan-none', 'Планот не може да се прикаже на овој уред. Изберете соба од списокот.'));
      return;
    }
    const roomAt = e => {
      const b = canvas.getBoundingClientRect(), p = plan3.api.pick(e.clientX - b.left, e.clientY - b.top);
      return plan3.rooms.find(r => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    };
    let over = null;
    const hover = r => {
      if (r === over) return;
      if (over) hlRoom(over.id, false);
      if (r) hlRoom(r.id, true);
      over = r;
      canvas.style.cursor = r ? 'pointer' : '';
    };
    canvas.addEventListener('pointermove', mouseOnly(e => hover(roomAt(e) || null)));
    canvas.addEventListener('pointerleave', () => hover(null));
    canvas.addEventListener('click', e => { const r = roomAt(e); if (r) enterTour(r.id); });
  }
  plan3.rooms = L.rooms;
  plan3.pins.forEach(p => p.node.remove());
  plan3.pins = L.rooms.map(r => {                             // ознаки над собите, секогаш свртени кон Вас
    const node = el('div', 'pin');
    node.dataset.room = r.id;
    node.innerHTML = `<button aria-label="${r.name}, 360° поглед"><span class="ring"></span>${r.name}${ICON.chevron}</button>`;
    const b = $('button', node);
    b.addEventListener('click', () => enterTour(r.id));
    b.addEventListener('pointerenter', mouseOnly(() => hlRoom(r.id, true)));
    b.addEventListener('pointerleave', mouseOnly(() => hlRoom(r.id, false)));
    wrap.appendChild(node);
    return { node, x: r.x + r.w / 2, y: r.y + r.h / 2 };
  });
  plan3.api.setScene({
    boxes: planBoxes(L), cx: L.w / 2, cy: (L.h - bal) / 2, shadow: [-0.25, -0.25, L.w + 0.5, L.h + 0.5],
    floors: L.rooms.map(r => ({ x: r.x, y: r.y, w: r.w, d: r.h, tiles: r.scene === 'bath', color: r.scene === 'bath' ? '#e6e2db' : '#e6cda9' })),
  }, S);

  if (animateTo3D) {
    setDim('2d', true, 0);
    plan3.timer = setTimeout(() => setDim('3d'), 250);
  } else {
    setDim(state.dim, true, 0);
  }
  placePins(plan3.api);                                       // веднаш, без да се чека првиот кадар
}
function placePins(p) {
  for (const { node, x, y } of plan3.pins) {
    const s = p.project(x, y, 1.9);
    node.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
  }
}
const press = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };
function setDim(dim, silent, ms = TURN_MS) {
  if (!silent) state.dim = dim;
  clearTimeout(plan3.timer);
  if (plan3.api) plan3.api.turn(...VIEW[dim], ms);
  $$('#dim-toggle button').forEach(b => press(b, b.dataset.dim === dim));
}
function hlRoom(id, on) {
  $$(`#view-apartment [data-room="${id}"]`).forEach(n => n.classList.toggle('hl', on));
  if (plan3.api) plan3.api.highlight(on ? plan3.rooms.findIndex(r => r.id === id) : -1);
}

function renderAptCard(apt) {
  const L = apt.layout;
  $('#apt-card').innerHTML = `
    <h2>${L.label}</h2>
    <div class="muted">Стан ${apt.id} · ${apt.floor}. кат</div>
    <div class="price-row"><span class="price">${euro(apt.price)}</span><span class="st ${apt.status}">${STATUS[apt.status].label}</span></div>
    <div class="muted per-m2">${euro(Math.round(apt.price / apt.area))}/m² · балкон, подно греење и паркинг</div>
    <div class="specs">
      <div><b>${apt.area}</b><span>m²</span></div>
      <div><b>${L.bedrooms || '—'}</b><span>${L.bedrooms === 1 ? 'спална' : 'спални'}</span></div>
      <div><b>${L.facing}</b><span>ориентација</span></div>
    </div>
    <h3 class="rooms-h">Простории</h3>
    <ul class="roomlist">${L.rooms.map(r => `<li data-room="${r.id}" tabindex="0" role="button"><span>${r.name}</span><span>${roomArea(r)} m²</span></li>`).join('')}</ul>
    <div class="thumbs">${L.rooms.filter(r => r.photo).map(r =>
      `<button data-room="${r.id}" style="background-image:url('${r.photo.thumb}')" aria-label="${r.name}, 360° поглед">${r.pano ? `<em class="badge360">360°</em>` : ''}<span>${r.name}</span></button>`).join('')}</div>
    <div class="apt-actions">
      <button class="btn primary" data-action="tour">${ICON.pano}Прошетајте во 360°</button>
      <button class="btn ghost" data-action="offer">Закажете разгледување</button>
    </div>`;
  $$('#apt-card [data-room]').forEach(li => {
    li.addEventListener('click', () => enterTour(li.dataset.room));
    li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enterTour(li.dataset.room); } });
    li.addEventListener('pointerenter', mouseOnly(() => hlRoom(li.dataset.room, true)));
    li.addEventListener('pointerleave', mouseOnly(() => hlRoom(li.dataset.room, false)));
  });
}

/* ===================== 4. ПРОШЕТКА ===================== */

/* ---------- 4а. 360° поглед (pano.js) ---------- */
const tour = { mode: '360', viewer: null, failed: false };

function getViewer() {
  if (tour.viewer || tour.failed) return tour.viewer;
  tour.viewer = Pano360($('#pano-canvas'), {
    layer: $('#pano-layer'),
    onHotspot: s => enterTour(s.id),
    onFirstMove: () => { $('#hint').classList.add('hide'); seen.set('tour'); },
    onLoading: on => $('#pano-loading').classList.toggle('show', on),
    onTurn: yaw => { const c = $('#minimap .cone'); if (c) c.style.transform = `rotate(${yaw.toFixed(1)}deg)`; },
    onError: () => { setTourMode('photo'); toast('360° погледот не се вчита. Прикажана е фотографија.'); },
    // телефонот ја ослободил графичката меморија: направи нов приказ и врати се во истата соба
    onLost: () => { tour.viewer = null; if (state.view === 'tour') enterTour(state.room); },
  });
  if (!tour.viewer) tour.failed = true;      // нема WebGL: остануваме на фотографии
  return tour.viewer;
}
function build360(apt, room) {
  const v = getViewer();
  if (!v) return false;
  const nbs = neighbors(apt.layout, room.id);
  v.resume();
  v.load({
    src: room.pano.src, preview: room.pano.preview, yaw: room.pano.yaw, pitch: room.pano.pitch,
    // копче точно на вратата кон секоја соседна соба (насоката е пресметана од планот)
    hotspots: nbs.filter(n => room.pano.doors[n.id]).map(n => {
      const [yaw, pitch] = room.pano.doors[n.id];
      return { id: n.id, label: n.name, yaw, pitch };
    }),
  });
  return true;
}
function setTourMode(mode) {
  tour.mode = mode;
  $$('#mode-toggle button').forEach(b => press(b, b.dataset.mode === mode));
  if (state.apt && state.room) enterTour(state.room);
}
// Копчиња за соседните соби (секогаш видливи на телефон, во двата режими)
function renderRoomNav(apt, room) {
  const nav = $('#room-nav');
  nav.innerHTML = neighbors(apt.layout, room.id).map(n => `<button data-go="${n.id}">${n.name} ${ICON.arrowR}</button>`).join('');
  $$('button', nav).forEach(b => b.addEventListener('click', () => enterTour(b.dataset.go)));
}

/* ---------- 4б. Фотографија на собата (панорамско влечење) ---------- */
const photo = { layer: null, x: 0, tx: 0, range: 0, raf: 0 };

function buildPhotoTour(apt, room, fx) {
  const layer = el('div', 'photo-layer');
  layer.innerHTML = `<img src="${room.photo.src}" alt="${room.name}" draggable="false">`;
  fx.appendChild(layer);

  // Соседните соби се во копчињата долу (renderRoomNav), исто како во 360°

  photo.layer = layer;
  fitPhoto();
  photo.x = photo.range * 0.25; photo.tx = 0; // мал „влез“ — сликата се лизга кон центарот
  photoTick();
}
function fitPhoto() {
  if (!photo.layer) return;
  const vw = innerWidth, vh = innerHeight;
  let w = Math.max(vw * 1.25, vh * 16 / 9), h = w * 9 / 16;
  if (h < vh) { h = vh; w = h * 16 / 9; }
  Object.assign(photo.layer.style, { width: w + 'px', height: h + 'px' });
  photo.range = (w - vw) / 2;
  photo.tx = Math.max(-photo.range, Math.min(photo.range, photo.tx));
}
function photoTick() {
  if (!photo.layer) return;
  photo.x += (photo.tx - photo.x) * 0.08;
  photo.layer.style.transform = `translate(-50%, -50%) translateX(${photo.x.toFixed(2)}px)`;
  photo.raf = requestAnimationFrame(photoTick);
}

/* ---------- 4в. CSS 3D соба (се користи кога собата нема фотографија) ---------- */

const PERSP = 560;
// [ширина, висина, длабочина] на собата во пиксели
const DIMS = { living: [1200, 620, 900], studio: [1150, 620, 860], bedroom: [1050, 620, 820], bath: [800, 620, 660], hall: [760, 620, 820] };
const cam = { yaw: -10, pitch: 2, ty: 0, tp: 0, raf: 0, world: null, camZ: 0 };

function buildTour(apt, room) {
  const stage = $('#tour-stage');
  stage.innerHTML = '';
  const fx = el('div', 'tour-fx');
  stage.appendChild(fx);

  cancelAnimationFrame(cam.raf); cam.world = null;
  cancelAnimationFrame(photo.raf); photo.layer = null;

  // 360° е главниот приказ; ако нема WebGL или панорама, фотографија или 3D цртеж
  const use360 = tour.mode === '360' && room.pano && build360(apt, room);
  $('#view-tour').classList.toggle('is360', !!use360);
  $('#mode-toggle').hidden = !room.pano || tour.failed;
  if (use360) { stage.innerHTML = ''; return; }
  if (tour.viewer) tour.viewer.pause();
  if (room.photo) return buildPhotoTour(apt, room, fx);

  const [RW, RH, RD] = DIMS[room.scene];
  const vp = el('div', 'tour-vp');
  const world = el('div', 'tour-world');
  vp.appendChild(world); fx.appendChild(vp);
  cam.world = world; cam.vp = vp;
  cam.camZ = PERSP - 60 - RD / 2;
  vp.style.perspective = PERSP + 'px';
  fitTour();

  const face = (w, h, tr, cls) => {
    const f = el('div', 'face ' + cls);
    Object.assign(f.style, { width: w + 'px', height: h + 'px', marginLeft: -w / 2 + 'px', marginTop: -h / 2 + 'px', transform: tr });
    world.appendChild(f);
    return f;
  };
  const F = {
    back: face(RW, RH, `translateZ(${-RD / 2}px)`, 'fc-back'),
    left: face(RD, RH, `rotateY(90deg) translateZ(${-RW / 2}px)`, 'fc-left'),
    right: face(RD, RH, `rotateY(-90deg) translateZ(${-RW / 2}px)`, 'fc-right'),
    floor: face(RW, RD, `rotateX(90deg) translateZ(${-RH / 2}px)`, 'fc-floor'),
    ceil: face(RW, RD, `rotateX(-90deg) translateZ(${-RH / 2}px)`, 'fc-ceil'),
  };

  // Декорации на ѕид: c = центар (x за задниот ѕид, z за левиот/десниот), above = висина од подот
  const onWall = (side, c, above, w, h, cls, style) => {
    let l;
    if (side === 'back') l = c + RW / 2 - w / 2;
    else if (side === 'left') l = RD / 2 - c - w / 2;
    else l = c + RD / 2 - w / 2;
    const d = el('div', 'deco ' + cls);
    Object.assign(d.style, { left: l + 'px', top: (RH - above - h) + 'px', width: w + 'px', height: h + 'px' }, style || {});
    F[side].appendChild(d);
    return d;
  };
  const onFloor = (x, z, w, d, cls) => {
    const e = el('div', 'deco ' + cls);
    Object.assign(e.style, { left: (x + RW / 2 - w / 2) + 'px', top: (z + RD / 2 - d / 2) + 'px', width: w + 'px', height: d + 'px' });
    F.floor.appendChild(e);
    return e;
  };
  // 3D кутија на подот: центар (x, z), големина w×d, висина h, кренато за elev
  const box = (x, z, w, d, h, color, elev = 0, cls = '') => {
    const b = el('div', 'bx ' + cls);
    b.style.transform = `translate3d(${x}px, ${RH / 2 - elev}px, ${z}px)`;
    b.style.setProperty('--c', color);
    b.innerHTML =
      `<i class="f t" style="width:${w}px;height:${d}px;left:${-w / 2}px;top:${-d / 2}px;transform:translateY(${-h}px) rotateX(90deg)"></i>` +
      `<i class="f fr" style="width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h}px;transform:translateZ(${d / 2}px)"></i>` +
      `<i class="f bk" style="width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h}px;transform:translateZ(${-d / 2}px)"></i>` +
      `<i class="f l" style="width:${d}px;height:${h}px;left:${-d / 2}px;top:${-h}px;transform:translateX(${-w / 2}px) rotateY(90deg)"></i>` +
      `<i class="f r" style="width:${d}px;height:${h}px;left:${-d / 2}px;top:${-h}px;transform:translateX(${w / 2}px) rotateY(90deg)"></i>`;
    world.appendChild(b);
    return b;
  };

  const k = { RW, RH, RD, F, onWall, onFloor, box };
  // Секоја сцена враќа каде има слободно место за врата
  const doorSlots = (SCENES[room.scene] || SCENES.living)(k) || [];

  // Врати кон соседните соби + лебдечки копчиња (hotspots) што секогаш се гледаат
  const sw = Math.min(RW, cam.vpW * 1.05); // на тесни (портрет) екрани копчињата одат поблиску до центарот
  const spots = [
    { x: -sw * 0.27, z: -RD * 0.18 }, { x: sw * 0.27, z: -RD * 0.18 },
    { x: 0, z: -RD * 0.32 }, { x: -sw * 0.1, z: -RD * 0.05 },
  ];
  neighbors(apt.layout, room.id).forEach((n, i) => {
    if (doorSlots[i]) onWall(doorSlots[i].side, doorSlots[i].c, 0, 170, 430, 'doorway');
    const { x, z } = spots[i % spots.length];
    const h = el('div', 'hs');
    h.style.transform = `translate3d(${x}px, ${RH / 2 - 330}px, ${z}px)`;
    h.innerHTML = `<button><span class="ring"></span>${n.name}</button>`;
    const btn = $('button', h);
    btn.addEventListener('pointerdown', e => e.stopPropagation());
    btn.addEventListener('click', () => enterTour(n.id));
    world.appendChild(h);
  });

  cam.yaw = -12; cam.pitch = -2; cam.ty = 0; cam.tp = -8; // негативно = поглед малку надолу
  cancelAnimationFrame(cam.raf);
  tick();
}

function tick() {
  if (!cam.world) return;
  cam.yaw += (cam.ty - cam.yaw) * 0.07;
  cam.pitch += (cam.tp - cam.pitch) * 0.07;
  cam.world.style.transform =
    `translateZ(${PERSP}px) rotateX(${cam.pitch.toFixed(3)}deg) rotateY(${cam.yaw.toFixed(3)}deg) translateZ(${-PERSP + cam.camZ}px)`;
  cam.raf = requestAnimationFrame(tick);
}
function fitTour() {
  // Висината е секогаш 700px; ширината ја следи формата на екранот (без сечење)
  const aspect = innerWidth / innerHeight;
  cam.vpW = Math.max(420, 700 * aspect);
  if (!cam.vp) return;
  Object.assign(cam.vp.style, { width: cam.vpW + 'px', marginLeft: -cam.vpW / 2 + 'px', transform: `scale(${innerHeight / 700})` });
}

// Сцени — секоја соба е составена од ѕидови, под, кутии (мебел) и декорации
const SCENES = {
  living({ RW, RD, onWall, onFloor, box }) {
    onWall('back', 300, 120, 340, 360, 'win');
    onFloor(260, -RD / 2 + 230, 560, 380, 'sunpatch');
    onWall('back', -170, 250, 320, 180, 'tv');
    box(-170, -RD / 2 + 40, 470, 60, 55, COL.woodL);
    // трпезарија
    box(300, -RD / 2 + 210, 230, 130, 8, COL.woodL, 72);
    box(300, -RD / 2 + 210, 20, 20, 72, COL.dark);
    for (const dx of [-150, 150]) {
      box(300 + dx, -RD / 2 + 210, 46, 46, 6, COL.dark, 44);
      box(300 + dx + Math.sign(dx) * 22, -RD / 2 + 210, 6, 46, 46, COL.dark, 50);
      box(300 + dx, -RD / 2 + 210, 6, 6, 44, COL.dark);
    }
    box(300, -RD / 2 + 210, 2, 2, 190, COL.dark, 420);
    box(300, -RD / 2 + 210, 70, 70, 34, '#efcf95', 388, 'round shade');
    // дневен дел
    // софа на средина свртена кон телевизорот
    const sx = -170, sz = 40;
    onFloor(sx, -110, 480, 380, 'rug');
    box(sx, sz, 340, 120, 42, COL.sofa);
    box(sx, sz + 52, 340, 24, 100, COL.sofa);
    box(sx - 170, sz, 24, 124, 66, COL.sofa);
    box(sx + 170, sz, 24, 124, 66, COL.sofa);
    box(sx - 78, sz - 6, 150, 100, 14, '#cfc3b1', 42);
    box(sx + 78, sz - 6, 150, 100, 14, '#cfc3b1', 42);
    box(sx, -170, 150, 150, 6, COL.woodL, 38, 'round');
    box(sx, -170, 18, 18, 38, COL.dark);
    // кујна на десниот ѕид
    box(RW / 2 - 42, -130, 84, 360, 88, COL.white);
    box(RW / 2 - 42, -130, 86, 364, 4, '#d6cfc4', 88);
    onWall('right', -130, 300, 360, 150, 'cabinets');
    // растение
    box(-RW / 2 + 70, -RD / 2 + 60, 60, 60, 60, '#d8cfc2');
    box(-RW / 2 + 70, -RD / 2 + 60, 100, 100, 120, COL.green, 60, 'leaves');
    return [{ side: 'left', c: -RD * 0.2 }, { side: 'left', c: RD * 0.05 }];
  },

  bedroom({ RW, RD, onWall, onFloor, box }) {
    onWall('right', -170, 120, 300, 340, 'win');
    onFloor(RW / 2 - 260, -170, 420, 320, 'sunpatch');
    onWall('left', -RD / 2 + 130, 0, 260, 620, 'slats');
    onWall('back', 0, 270, 230, 150, 'art');
    onFloor(0, -RD / 2 + 240, 620, 420, 'rug');
    const bz = -RD / 2 + 24 + 200;
    box(0, -RD / 2 + 14, 430, 24, 190, COL.wood);
    box(0, bz, 400, 400, 40, COL.woodL);
    box(0, bz, 384, 386, 30, COL.white, 40);
    box(0, bz + 50, 394, 290, 8, COL.sage, 70);
    box(0, bz + 150, 398, 70, 5, '#d9c6aa', 78);
    box(-90, -RD / 2 + 72, 160, 56, 26, COL.white, 70);
    box(90, -RD / 2 + 72, 160, 56, 26, COL.white, 70);
    for (const nx of [-275, 275]) {
      box(nx, -RD / 2 + 50, 90, 70, 72, COL.wood);
      box(nx, -RD / 2 + 50, 10, 10, 40, COL.dark, 72);
      box(nx, -RD / 2 + 50, 60, 60, 44, '#f4e4c8', 110, 'round shade');
    }
    return [{ side: 'left', c: -RD * 0.03 }, { side: 'right', c: RD * 0.1 }];
  },

  bath({ RW, RD, F, onWall, onFloor, box }) {
    for (const f of [F.back, F.left, F.right, F.floor]) f.classList.add('tiled');
    onFloor(-RW / 2 + 140, -RD / 2 + 130, 260, 240, 'tray');
    box(-RW / 2 + 272, -RD / 2 + 130, 6, 240, 440, COL.glass, 0, 'glass');
    onWall('back', -RW / 2 + 140, 430, 70, 12, 'metal');
    onWall('back', -RW / 2 + 140, 200, 6, 240, 'metal');
    onWall('back', -RW / 2 + 60, 240, 80, 60, 'niche');
    box(RW / 2 - 200, -RD / 2 + 45, 250, 90, 60, COL.wood, 140);
    box(RW / 2 - 200, -RD / 2 + 45, 100, 70, 22, COL.white, 200, 'round');
    onWall('back', RW / 2 - 200, 300, 180, 220, 'mirror');
    onWall('back', RW / 2 - 200, 232, 10, 40, 'metal');
    box(-RW / 2 + 70, -40, 100, 80, 40, COL.white, 22, 'round');
    onWall('left', -40, 100, 70, 40, 'tray');
    onWall('right', -170, 200, 120, 170, 'towel');
    return [{ side: 'right', c: RD * 0.05 }];
  },

  hall({ RW, RD, onWall, box }) {
    onWall('back', 0, 0, 190, 440, 'frontdoor');
    box(-RW / 2 + 32, -170, 64, 200, 85, COL.woodL);
    onWall('left', -170, 160, 180, 280, 'mirror tall');
    onWall('right', -220, 330, 220, 8, 'metal');
    onWall('right', -270, 180, 64, 150, 'coat c1');
    onWall('right', -180, 170, 64, 160, 'coat c2');
    return [{ side: 'left', c: RD * 0.06 }, { side: 'right', c: RD * 0.06 }, { side: 'back', c: -RW * 0.36 }, { side: 'back', c: RW * 0.36 }];
  },

  studio({ RW, RD, onWall, onFloor, box }) {
    onWall('back', 260, 120, 360, 360, 'win');
    onFloor(240, -RD / 2 + 240, 520, 360, 'sunpatch');
    const bz = -RD / 2 + 24 + 190;
    box(-330, -RD / 2 + 14, 320, 24, 170, COL.wood);
    box(-330, bz, 300, 380, 40, COL.woodL);
    box(-330, bz, 288, 368, 28, COL.white, 40);
    box(-330, bz + 45, 296, 270, 8, COL.sage, 68);
    box(-390, -RD / 2 + 70, 120, 50, 24, COL.white, 68);
    box(-270, -RD / 2 + 70, 120, 50, 24, COL.white, 68);
    box(-172, -RD / 2 + 210, 16, 400, 470, COL.wood, 0, 'slatbox');
    onFloor(150, -30, 380, 280, 'rug');
    box(150, 30, 260, 100, 40, COL.sofa);
    box(150, 72, 260, 22, 90, COL.sofa);
    box(150, -90, 110, 70, 6, COL.woodL, 36, 'round');
    box(150, -90, 14, 14, 36, COL.dark);
    box(RW / 2 - 42, -200, 84, 320, 88, COL.white);
    box(RW / 2 - 42, -200, 86, 324, 4, '#d6cfc4', 88);
    onWall('right', -200, 300, 320, 150, 'cabinets');
    return [{ side: 'left', c: -RD * 0.02 }];
  },
};

function renderMinimap(apt, roomId) {
  const L = apt.layout;
  const rects = L.rooms.map(r =>
    `<rect class="r ${r.id === roomId ? 'cur' : ''}" data-room="${r.id}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"><title>${r.name}</title></rect>`).join('');
  const cur = L.rooms.find(r => r.id === roomId);
  $('#minimap').innerHTML =
    `<svg viewBox="-.2 -.2 ${L.w + .4} ${L.h + .4}">${rects}
      <g transform="translate(${cur.x + cur.w / 2} ${cur.y + cur.h / 2})"><path class="cone" d="M0 0 L-1.15 -1.75 A2.1 2.1 0 0 1 1.15 -1.75 Z"/><circle r=".28" fill="#16181d"/></g></svg>
     <div class="cap">Стан ${apt.id} · ${cur.name}</div>`;
  $$('#minimap .r').forEach(r => r.addEventListener('click', () => enterTour(r.dataset.room)));
}

// Влечење со глувче / прст
(function setupDrag() {
  const stage = $('#tour-stage');
  let drag = null;
  stage.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, yaw: cam.ty, pitch: cam.tp, px: photo.tx };
    stage.classList.add('dragging');
    stage.setPointerCapture(e.pointerId);
    $('#hint').classList.add('hide');
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    const clamp = (v, a) => Math.max(-a, Math.min(a, v));
    if (photo.layer) { photo.tx = clamp(drag.px + (e.clientX - drag.x), photo.range); return; }
    cam.ty = clamp(drag.yaw - (e.clientX - drag.x) * 0.1, 24);
    cam.tp = Math.max(-18, Math.min(6, drag.pitch + (e.clientY - drag.y) * 0.06));
  });
  const end = () => { drag = null; stage.classList.remove('dragging'); };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
})();

/* ===================== 5. НАВИГАЦИЈА ===================== */

const state = { view: 'building', apt: null, room: null, dim: '3d' };

function showView(name) {
  state.view = name;
  for (const v of ['building', 'apartment', 'tour']) {
    const n = $('#view-' + v);
    n.classList.toggle('active', v === name);
    n.inert = v !== name;                      // скриените екрани не примаат фокус ни допир
  }
  if (name !== 'tour') {
    cancelAnimationFrame(cam.raf); cancelAnimationFrame(photo.raf); photo.layer = null;
    if (tour.viewer) tour.viewer.pause();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  renderSteps();
  if (name === 'building') scheduleAttract(); else stopAttract();
}
// Чекори горе: каде сте и каде можете да се вратите
function renderSteps() {
  const order = ['building', 'apartment', 'tour'];
  const cur = order.indexOf(state.view);
  const label = ['Кат', state.apt ? `Стан ${state.apt.id}` : 'Стан', '360° прошетка'];
  const act = ['to-building', 'to-plan', null];
  $$('.steps').forEach(nav => {
    nav.innerHTML = order.map((v, i) => {
      const cls = i < cur ? 'done' : i === cur ? 'cur' : '';
      const inner = `<i>${i < cur ? ICON.check : i + 1}</i><span>${label[i]}</span>`;
      return i < cur && act[i]
        ? `<button class="${cls}" data-action="${act[i]}" aria-label="Назад: ${label[i]}">${inner}</button>`
        : `<span class="step ${cls}" ${i === cur ? 'aria-current="step"' : ''}>${inner}</span>`;
    }).join('<b class="sep" aria-hidden="true"></b>');
  });
}
function showApartment(id) {
  const apt = APTS.find(a => a.id === id);
  state.apt = apt;
  hideDrawer();
  $('#view-building').classList.add('leaving');
  showView('apartment');
  renderAptCard(apt);
  $('#apt-card').scrollTop = 0;
  $('#view-apartment .back').focus({ preventScroll: true });
  requestAnimationFrame(() => renderPlan(apt, true));
  if (!seen.has('plan')) setTimeout(showPlanCoach, 1600);
  // додека се гледа планот, тивко вчитај ја првата соба за прошетката да почне веднаш
  const first = apt.layout.rooms[0].pano;
  if (first && !(navigator.connection && navigator.connection.saveData)) setTimeout(() => {
    if (state.apt !== apt) return;
    new Image().src = first.preview; new Image().src = first.src;
  }, 1500);
}
// Еднократно упатство над планот
function showPlanCoach() {
  if (state.view !== 'apartment' || seen.has('plan')) return;
  const c = $('#plan-coach');
  c.innerHTML = `${ICON.hand}<span>${isTouch() ? 'Допрете' : 'Кликнете'} на соба за 360° поглед</span>`;
  c.classList.add('show');
  const hide = () => c.classList.remove('show');
  setTimeout(hide, 5200);
  $('#plan-wrap').addEventListener('pointerdown', hide, { once: true });
}
function showRoom(roomId) {
  const apt = state.apt, fresh = state.view !== 'tour';
  const room = apt.layout.rooms.find(r => r.id === roomId);
  state.room = roomId;
  seen.set('plan');                              // знае дека собите се отвораат
  $('#room-name').textContent = room.name;
  if (fresh) {
    showView('tour');
    $('#view-tour .back').focus({ preventScroll: true });
    const hint = $('#hint');
    hint.classList.toggle('hide', seen.has('tour'));
    clearTimeout(showRoom.t);
    showRoom.t = setTimeout(() => { hint.classList.add('hide'); if (state.view === 'tour') seen.set('tour'); }, 6000);
  }
  renderMinimap(apt, roomId);
  renderRoomNav(apt, room);
  buildTour(apt, room);
}

/* Историја: секој чекор (кат, стан, прошетка) е запис во прелистувачот, па копчето „назад“ на
   телефонот враќа еден чекор наместо да ја напушти страницата. Во history.state се чува целата патека. */
const nav = { path: [{ k: 'building' }], busy: 0 };
const navTop = () => nav.path[nav.path.length - 1];
const isPanel = e => e.k === 'floor' || e.k === 'list' || e.k === 'about';
function navUrl() {
  const a = nav.path.find(e => e.k === 'apt');
  return location.pathname + location.search + (a ? `#stan-${a.id}${navTop().k === 'tour' ? '-360' : ''}` : '');
}
function navigate(entry, replace = false) {
  nav.path = [...(replace ? nav.path.slice(0, -1) : nav.path), entry];
  history[replace ? 'replaceState' : 'pushState']({ path: nav.path }, '', navUrl());
  renderEntry(entry);
}
function renderEntry(e) {
  if (e.k === 'apt') {
    if (state.view === 'tour' && state.apt && state.apt.id === e.id) {
      showView('apartment');
      renderPlan(state.apt, false);
      $('#view-apartment .back').focus({ preventScroll: true });
    } else if (state.view !== 'apartment' || !state.apt || state.apt.id !== e.id) showApartment(e.id);
    return;
  }
  if (e.k === 'tour') {
    if (!state.apt || state.apt.id !== e.id) { state.apt = APTS.find(a => a.id === e.id); renderAptCard(state.apt); }
    return showRoom(e.room);
  }
  if (state.view !== 'building') {
    $('#view-building').classList.remove('leaving');
    showView('building');
  }
  if (e.k === 'floor') showFloor(e.f);
  else if (e.k === 'list') showList(e.filter);
  else if (e.k === 'about') showAbout();
  else { hideDrawer(); scheduleAttract(); }
}
// Врати се до последниот чекор што одговара (преку историјата, за да останат усогласени)
function backTo(match) {
  if (Date.now() < nav.busy) return;            // веќе се враќа (двоен клик)
  let i = nav.path.length - 1;
  while (i > 0 && !match(nav.path[i])) i--;
  const d = i - (nav.path.length - 1);
  if (!d) return;
  nav.busy = Date.now() + 400;
  history.go(d);
}
addEventListener('popstate', e => {
  nav.busy = 0;
  const dlg = $('dialog[open]');
  if (dlg) {                                     // „назад“ со отворен формулар: затвори го само него
    dlg.close();
    history.pushState({ path: nav.path }, '', navUrl());
    return;
  }
  nav.path = (e.state && e.state.path) || [{ k: 'building' }];
  renderEntry(navTop());
});
const openFloor = f => navigate({ k: 'floor', f }, isPanel(navTop()));
const openList = (filter = 'all') => navigate({ k: 'list', filter }, isPanel(navTop()));
const openAbout = () => navigate({ k: 'about' }, isPanel(navTop()));
const openApartment = id => navigate({ k: 'apt', id }, navTop().k === 'apt');
const enterTour = room => navigate({ k: 'tour', id: state.apt.id, room }, navTop().k === 'tour');
const toPlan = () => backTo(e => e.k === 'apt');
const toBuilding = () => backTo(e => e.k !== 'apt' && e.k !== 'tour');
// Прво отворање: врати ја зачуваната состојба (освежување) или отвори го станот од линкот (#stan-6A)
function startNav() {
  if (history.state && Array.isArray(history.state.path)) nav.path = history.state.path;
  else {
    const m = location.hash.match(/^#stan-(\d+[A-C])(-360)?$/i);
    const apt = m && APTS.find(a => a.id === m[1].toUpperCase() && a.status !== 'sold');
    history.replaceState({ path: nav.path }, '', location.pathname + location.search);
    if (apt) {
      nav.path = [...nav.path, { k: 'apt', id: apt.id }];
      history.pushState({ path: nav.path }, '', navUrl());
      if (m[2]) { nav.path = [...nav.path, { k: 'tour', id: apt.id, room: 'living' }]; history.pushState({ path: nav.path }, '', navUrl()); }
    }
  }
  if (nav.path.length > 1) renderEntry(navTop());
}

/* ---------- Упатство при мирување ----------
   Ако корисникот 3 секунди не прави ништо на зградата, светлото бавно поминува
   преку катовите одоздола нагоре, застанува на кат со слободни станови и се
   појавува балонче „Поминете со глувчето преку зградата“. Секое движење го крие,
   а по нови 3 секунди мирување се враќа. */
const IDLE_MS = 3000;
const attract = { timer: 0, on: false, step: 0, runs: 0 };
const ATTRACT_FLOORS = () => APTS.filter(a => a.status === 'available').map(a => a.floor)
  .filter((f, i, arr) => arr.indexOf(f) === i).sort((a, b) => ((a * 7) % 11) - ((b * 7) % 11));
const canGuide = () => state.view === 'building' && !$('#drawer').classList.contains('open')
  && !$('dialog[open]') && !fxState.hover && document.visibilityState === 'visible';

// Првите пати по 3 секунди, потоа сè поретко; откако посетителот отворил кат, само по подолго мирување
const guideDelay = () => (seen.has('floor') ? 25000 : attract.runs >= 3 ? 20000 : IDLE_MS);
function scheduleAttract(delay = guideDelay()) {
  clearTimeout(attract.timer);
  if (state.view !== 'building') return;
  attract.timer = setTimeout(startGuide, delay);
}
function startGuide() {
  if (!canGuide()) return scheduleAttract();
  attract.on = true;
  $('#view-building').classList.add('attract');
  const target = ATTRACT_FLOORS()[attract.step++ % ATTRACT_FLOORS().length];
  if (reducedMotion() || attract.runs > 0) { setActiveFloor(target); return settleGuide(target); }
  // светлото поминува од 1. кат до избраниот, кат по кат
  let f = 1;
  const sweep = () => {
    if (!attract.on) return;
    setActiveFloor(f);
    if (f >= target) { attract.timer = setTimeout(() => settleGuide(target), 260); return; }
    f++;
    attract.timer = setTimeout(sweep, 95);
  };
  sweep();
}
function settleGuide(f) {
  if (!attract.on) return;
  placeCoach(f);
  // по малку време балончето и светлото се кријат, и фотографијата останува мирна до следното упатство
  attract.timer = setTimeout(() => {
    attract.runs++;
    stopAttract();
    scheduleAttract(attract.runs >= 3 ? 20000 : 9000);
  }, 4200);
}
function placeCoach(f) {
  const c = $('#coach');
  const r = $(`.floor-hit[data-floor="${f}"]`).getBoundingClientRect();
  c.innerHTML = `${ICON.hand}<span>${isTouch() ? 'Допрете кат за да ги видите становите' : 'Поминете преку зградата и кликнете на кат'}</span>`;
  c.style.left = Math.max(150, Math.min(innerWidth - 150, r.left + r.width / 2)) + 'px';
  c.style.top = Math.max(58, r.top) + 'px';                  // да не излезе над екранот
  c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
}
function stopAttract() {
  clearTimeout(attract.timer);
  if (!attract.on) return;
  attract.on = false;
  $('#coach').classList.remove('show');
  $('#view-building').classList.remove('attract');
  setActiveFloor(fxState.hover || fxState.sel || 0);
}

/* ---------- Помош ---------- */
function openHelp() {
  stopAttract();
  $('#help').showModal();
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-action]');
  if (a) {
    const act = a.dataset.action;
    if (act === 'list') openList();
    else if (act === 'about') openAbout();
    else if (act === 'to-building') toBuilding();
    else if (act === 'to-plan') toPlan();
    else if (act === 'tour') enterTour(state.apt.layout.rooms[0].id);
    else if (act === 'offer') openInquiry(state.apt);
    else if (act === 'help') openHelp();
    else if (act === 'free') toggleFree(a);
    else if (act === 'zoom-in') tour.viewer && tour.viewer.zoom(0.8);
    else if (act === 'zoom-out') tour.viewer && tour.viewer.zoom(1.25);
    else if (act === 'gyro') toggleGyro(a);
    else if (act === 'fullscreen') toggleFullscreen();
    return;
  }
  const d = e.target.closest('[data-dim]');
  if (d) setDim(d.dataset.dim);
  const m = e.target.closest('[data-mode]');
  if (m) setTourMode(m.dataset.mode);
});
async function toggleGyro(btn) {
  const v = tour.viewer;
  if (!v) return;
  const off = v.gyroOn;
  const on = off ? (v.setGyro(false), false) : await v.setGyro(true);
  press(btn, on);
  if (!on && !off) toast('Движењето на телефонот не е достапно на овој уред.');
}
function toggleFullscreen() {
  const t = $('#view-tour');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (t.requestFullscreen) t.requestFullscreen().catch(() => {});
}
// Секое движење го крие упатството и повторно го брои мирувањето (3 секунди)
['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(t => addEventListener(t, () => {
  if (state.view !== 'building') return;
  stopAttract();
  scheduleAttract();
}, { passive: true }));
document.addEventListener('visibilitychange', () => { stopAttract(); scheduleAttract(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if ($('dialog[open]')) return;           // <dialog> се затвора сам
  if (state.view === 'tour') toPlan();
  else if (state.view === 'apartment') toBuilding();
  else closeDrawer();
});
let rT;
addEventListener('resize', () => {
  clearTimeout(rT);
  rT = setTimeout(() => {
    fitTour(); fitPhoto(); fitHero(); positionTip();
    requestAnimationFrame(() => { frameSelectedFloor(); positionTip(); });
    if (attract.on) placeCoach(fxState.floor);
    if (state.view === 'apartment' && state.apt) renderPlan(state.apt, false);
  }, 150);
});

/* ===================== 6. БАРАЊЕ ЗА РАЗГЛЕДУВАЊЕ ===================== */
// Демо: формуларот не праќа ништо. За вистински клиент поврзете го со е-пошта или CRM
// (на пр. Formspree, Netlify Forms или сопствен API) во submitInquiry.
function openInquiry(apt) {
  const dlg = $('#inquiry');
  const form = $('form', dlg);
  if (dlg.classList.contains('sent')) form.reset();   // внесеното останува ако само го затвориле
  dlg.classList.remove('sent');
  $('#inq-apt').textContent = apt ? `Стан ${apt.id} · ${apt.layout.label} · ${apt.area} m² · ${euro(apt.price)}` : '';
  form.elements.apt.value = apt ? apt.id : '';
  $$('.err', form).forEach(e => e.textContent = '');
  dlg.showModal();
  if (tour.viewer) tour.viewer.hold(true);
}
function submitInquiry(e) {
  e.preventDefault();
  const form = e.target, f = form.elements;
  const err = (name, msg) => { form.querySelector(`[data-err="${name}"]`).textContent = msg; return !msg; };
  const okName = err('name', f.name.value.trim().length < 2 ? 'Внесете име и презиме.' : '');
  const phone = f.phone.value.replace(/[\s\/-]/g, '');
  const okPhone = err('phone', /^\+?\d{8,15}$/.test(phone) ? '' : 'Внесете телефонски број, на пр. 070 123 456.');
  const okMail = err('email', !f.email.value || f.email.validity.valid ? '' : 'Е-поштата не е во точен формат.');
  if (!(okName && okPhone && okMail)) {
    const first = form.querySelector('.err:not(:empty)');
    if (first) first.closest('label').querySelector('input, textarea').focus();
    return;
  }
  $('#inquiry').classList.add('sent');
}
(function setupDialogs() {
  $('#inquiry form').addEventListener('submit', submitInquiry);
  $$('dialog').forEach(dlg => {
    $$('[data-close]', dlg).forEach(b => b.addEventListener('click', () => dlg.close()));
    // клик надвор го затвора, но само ако и почнал надвор (да не се изгуби внесен текст при означување)
    let outside = false;
    const isOut = e => { const b = dlg.getBoundingClientRect(); return e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom; };
    dlg.addEventListener('pointerdown', e => { outside = isOut(e); });
    dlg.addEventListener('click', e => { if (e.target === dlg && outside && isOut(e)) dlg.close(); });
    dlg.addEventListener('close', () => { if (tour.viewer) tour.viewer.hold(false); });
  });
})();

buildHero();
$('#drawer').inert = true;
for (const v of ['apartment', 'tour']) $('#view-' + v).inert = true;
renderSteps();
$('#gyro-btn').hidden = !isTouch() || !window.DeviceOrientationEvent;
$('[data-action="fullscreen"]').hidden = !document.fullscreenEnabled;   // iPhone нема цел екран за страници
startNav();
if (state.view === 'building') scheduleAttract();
