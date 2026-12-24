'use strict';
/* =========================================================
   Кеј Резиденс — демо
   1) ПОДАТОЦИ   – катови, цени, станови (распоредите се во data.js)
   2) ЗГРАДА     – панел со катови и станови (сцената е во stage.js и home.js)
   3) ПЛАН       – 2D/3D план на стан (plan3d.js, WebGL)
   4) ПРОШЕТКА   – 360° поглед (pano.js) или фотографија од собата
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
    r.pano = { src: `img/pano/${key}${small ? '-4k' : ''}.webp`, preview: `img/pano/${key}-preview.webp`, mid: `img/pano/${key}-4k.webp`, depth: `img/pano/${key}-depth.png`, yaw: P.yaw, pitch: P.pitch, spot: P.spot, doors: P.doors };
    r.photo = { src: `img/rooms/${key}.webp`, thumb: `img/rooms/${key}-480.webp` };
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
  clear: k => { try { sessionStorage.removeItem('kej:' + k); } catch {} },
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
           <text x="17.4" y="9.35" font-size="1" fill="rgba(244,237,226,.76)">Лифт</text>`;
  for (const p of parts) {
    const st = STATUS[p.a.status];
    g += `<g class="unit ${p.a.status}" data-apt="${p.a.id}">
      <rect x="${p.x}" y="0" width="${p.w}" height="${p.h}" rx=".3" fill="${st.color}" fill-opacity="${p.a.status === 'sold' ? .25 : .55}" stroke="rgba(255,255,255,.3)" stroke-width=".06"/>
      <text x="${p.x + p.w / 2}" y="${p.h / 2 - .1}" font-size="1.6" text-anchor="middle" fill="#fff">${p.a.id}</text>
      <text x="${p.x + p.w / 2}" y="${p.h / 2 + 1.35}" font-size="1.08" text-anchor="middle" fill="rgba(255,255,255,.8)">${p.a.area} m²</text>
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
    const hl = on => {
      $$(`[data-apt="${id}"], .unit-tag[data-unit="${id}"]`, $('#view-building')).forEach(m => m.classList.toggle('hl', on));
      focusUnit(on ? id : null);
    };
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
  guide.hide();
  d.classList.remove('open');
  d.inert = true;
  $('#view-building').classList.remove('drawer-open');
  $$('.unit-tag.hl').forEach(u => u.classList.remove('hl'));
  selectFloor(0);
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
function showFloor(f) {
  stopAttract();
  guide.done('floor');
  const apts = aptsOnFloor(f);
  const free = apts.filter(a => a.status === 'available').length;
  openDrawer(`
    <h2>${f}. кат</h2>
    <div class="muted">${apts.length} стана · ${nFree(free)} · поглед кон реката</div>
    ${floorPlanSVG(f)}
    <div class="units">${apts.map(a => unitCard(a, false)).join('')}</div>`);
  selectFloor(f);                                // по отворањето: камерата знае колку место зазема панелот
  guide.show('unit');
}
function showList(filter = 'all') {
  stopAttract();
  guide.hide();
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
  guide.hide();
  selectFloor(0);
  openDrawer(`
    <h2>Кеј Резиденс</h2>
    <div class="muted">Станбена зграда покрај реката</div>
    <p class="body">Станбена зграда со ${PROJECT.floors} ката на самиот кеј, со поглед кон реката и планините.
      Секој стан има балкон, подно греење и паркинг место во подземната гаража.</p>
    <p class="body">Ова е <b>демо</b> проект. Зградата, плановите и 360° погледите се 3D прикази од ист модел,
      со истите мерки и мебел. Пејзажот, моделите и текстурите се од Poly Haven (CC0).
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

// from: од каде долетува планот ('facade' = од зградата, { room } = од 360° погледот, null = мирно)
function renderPlan(apt, from) {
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

  wrap.classList.remove('flying');
  if (from && !reducedMotion()) {
    // ознаките се појавуваат дури кога планот ќе застане
    const room = from.room && L.rooms.find(r => r.id === from.room), ms = room ? 900 : 1350, delay = room ? 60 : 380;
    wrap.classList.add('flying');
    if (room) plan3.api.pose(roomPose(room, S));
    else { state.dim = '3d'; plan3.api.pose({ rx: 84, rz: -180, cx: L.w / 2, cy: 0, scale: from.scale || S * 1.6 }); }
    const [rx, rz] = VIEW[state.dim];
    plan3.api.fly({ rx, rz, ...plan3.api.base }, ms, delay);
    setDimButtons(state.dim);
    plan3.timer = setTimeout(() => wrap.classList.remove('flying'), ms + delay - 200);
  } else {
    if (from) state.dim = '3d';
    setDim(state.dim, true, 0);
  }
  placePins(plan3.api);                                       // веднаш, без да се чека првиот кадар
}
// Поглед врз планот токму од местото и во насоката каде што ќе застане камерата во собата
const roomPose = (room, S) => ({ rx: 74, rz: -room.pano.yaw, cx: room.pano.spot[0], cy: room.pano.spot[1], scale: S * 3.4 });
function placePins(p) {
  // ознаките не се преклопуваат: пониската се спушта под соседната
  const put = [];
  for (const pin of plan3.pins) {
    const s = p.project(pin.x, pin.y, 1.9);
    if (!pin.w) { const b = pin.node.firstElementChild; pin.w = b.offsetWidth; pin.h = b.offsetHeight; }
    put.push({ pin, x: s.x, y: s.y });
  }
  put.sort((a, b) => a.y - b.y);
  put.forEach((a, i) => {
    for (const b of put.slice(0, i)) {
      if (Math.abs(a.x - b.x) < (a.pin.w + b.pin.w) / 2 + 4 && a.y - b.y < (a.pin.h + b.pin.h) / 2 + 5) a.y = b.y + (a.pin.h + b.pin.h) / 2 + 5;
    }
    a.pin.node.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px)`;
  });
}
const press = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };
function setDim(dim, silent, ms = TURN_MS) {
  if (!silent) state.dim = dim;
  clearTimeout(plan3.timer);
  $('#plan-wrap').classList.remove('flying');
  if (plan3.api) plan3.api.turn(...VIEW[dim], ms);
  setDimButtons(dim);
}
const setDimButtons = dim => $$('#dim-toggle button').forEach(b => press(b, b.dataset.dim === dim));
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
    onFirstMove: () => { guide.done('look'); tourIdle(); },
    onLoading: on => $('#pano-loading').classList.toggle('show', on),
    onTurn: yaw => { const c = $('#minimap .cone'); if (c) c.style.transform = `rotate(${yaw.toFixed(1)}deg)`; },
    onArrive: id => { const n = tour.next; tour.next = null; if (n && n !== id && state.view === 'tour') build360(state.apt, state.apt.layout.rooms.find(r => r.id === n), id); },
    onError: () => { setTourMode('photo'); toast('360° погледот не се вчита. Прикажана е фотографија.'); },
    // телефонот ја ослободил графичката меморија: направи нов приказ и врати се во истата соба
    onLost: () => { tour.viewer = null; if (state.view === 'tour') enterTour(state.room); },
  });
  if (!tour.viewer) tour.failed = true;      // нема WebGL: остануваме на фотографии
  return tour.viewer;
}
// Средина на вратата меѓу две соби (план-координати) и правец на ѕидот
function doorAt(L, a, b) {
  const d = L.doors.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a));
  return d && (d.o === 'v' ? [d.c, d.mid, 'v'] : [d.mid, d.c, 'h']);
}
// Соби низ кои се минува од a до b (без a), на пр. спална → ходник → бања
function routeTo(L, a, b) {
  const from = { [a]: null }, q = [a];
  while (q.length) {
    const c = q.shift();
    if (c === b) { const p = []; for (let x = b; x !== a; x = from[x]) p.unshift(x); return p; }
    for (const n of neighbors(L, c)) if (!(n.id in from)) { from[n.id] = c; q.push(n.id); }
  }
  return [];
}
function build360(apt, room, prevId, dropDelay) {
  const v = getViewer();
  if (!v) return false;
  // допир додека одиме: прво стигнуваме, па продолжуваме во последната избрана соба
  if (prevId && v.going) { tour.next = room.id; return true; }
  tour.next = null;
  prevId = prevId && v.roomId;                                  // собата во која камерата навистина стои
  const L = apt.layout, nbs = neighbors(L, room.id), byId = id => L.rooms.find(r => r.id === id);
  const path = prevId && prevId !== room.id ? routeTo(L, prevId, room.id) : [];
  const stops = path.map((id, i) => ({ ...byId(id).pano, id, door: doorAt(L, i ? path[i - 1] : prevId, id) }));
  v.resume();
  v.load({
    ...room.pano, id: room.id, door: path.length ? stops[stops.length - 1].door : null, legs: stops.slice(0, -1), near: nbs.map(n => n.pano).filter(Boolean),
    drop: true, dropDelay,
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

/* ---------- 4в. Која слика се прикажува ---------- */
function buildTour(apt, room, prevId, dropDelay) {
  const stage = $('#tour-stage');
  stage.innerHTML = '';
  cancelAnimationFrame(photo.raf); photo.layer = null;
  // 360° е главниот приказ; без WebGL (или по избор) се прикажува фотографија
  const use360 = tour.mode === '360' && room.pano && build360(apt, room, prevId, dropDelay);
  $('#view-tour').classList.toggle('is360', !!use360);
  $('#mode-toggle').hidden = !room.pano || tour.failed;
  if (use360) return;
  if (tour.viewer) tour.viewer.pause();
  if (!room.photo) return toast('Оваа соба сè уште нема 360° поглед.');
  const fx = el('div', 'tour-fx');
  stage.appendChild(fx);
  buildPhotoTour(apt, room, fx);
}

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
    drag = { x: e.clientX, y: e.clientY, px: photo.tx };
    stage.classList.add('dragging');
    stage.setPointerCapture(e.pointerId);
    guide.done('look');
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    const clamp = (v, a) => Math.max(-a, Math.min(a, v));
    photo.tx = clamp(drag.px + (e.clientX - drag.x), photo.range);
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
    cancelAnimationFrame(photo.raf); photo.layer = null;
    if (tour.viewer) tour.viewer.pause();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  renderSteps();
  guide.hide();
  if (HOME.stage) HOME.stage.hold(name !== 'building' && !reducedMotion() ? 'soon' : name !== 'building');
  if (name === 'building') { HOME.unit = null; paintLights(); aim(); scheduleAttract(); } else stopAttract();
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
  guide.done('unit');
  const scale = state.view === 'building' && diveInto(apt);     // пиксели на метар кога камерата стигнала до прозорците
  $('#view-building').classList.add('leaving');
  document.body.classList.remove('dropping', 'rising');
  document.body.classList.toggle('diving', !!scale);
  showView('apartment');
  renderAptCard(apt);
  $('#apt-card').scrollTop = 0;
  $('#view-apartment .back').focus({ preventScroll: true });
  requestAnimationFrame(() => renderPlan(apt, { scale }));
  planIdle(3200);
  // додека се гледа планот, тивко вчитај ја првата соба за прошетката да почне веднаш
  const first = apt.layout.rooms[0].pano;
  if (first && !(navigator.connection && navigator.connection.saveData)) setTimeout(() => {
    if (state.apt !== apt) return;
    new Image().src = first.preview; new Image().src = first.src; if (!reducedMotion()) new Image().src = first.depth;
  }, 1500);
}
function showRoom(roomId) {
  const apt = state.apt, fresh = state.view !== 'tour';
  const room = apt.layout.rooms.find(r => r.id === roomId), prevId = !fresh && tour.apt === apt.id ? state.room : null;
  const fly = state.view === 'apartment' && plan3.api && tour.mode === '360' && room.pano && !tour.failed && !reducedMotion();
  if (tour.apt !== apt.id) tour.been = new Set();
  tour.apt = apt.id; tour.been.add(roomId);
  state.room = roomId;
  guide.done('plan');                            // знае дека собите се отвораат
  $('#room-name').textContent = room.name;
  if (fresh) {
    clearTimeout(plan3.timer);
    if (fly) {                                    // планот се спушта кон собата, па продолжува самиот 360° поглед
      $('#plan-wrap').classList.add('flying');
      plan3.api.fly(roomPose(room, plan3.api.base.scale), 760);
    }
    document.body.classList.remove('rising');
    document.body.classList.toggle('dropping', !!fly);
    showView('tour');
    $('#view-tour .back').focus({ preventScroll: true });
    guide.show('look', fly ? 2200 : 900);
  } else if (prevId && prevId !== roomId) { guide.done('door'); guide.hide(); }
  renderMinimap(apt, roomId);
  renderRoomNav(apt, room);
  buildTour(apt, room, prevId, fly ? 260 : 0);
  tourIdle(7000);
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
      document.body.classList.remove('diving', 'dropping');
      document.body.classList.toggle('rising', state.view === 'tour');
      showView('apartment');
      renderPlan(state.apt, tour.mode === '360' && state.room && !tour.failed ? { room: state.room } : null);
      planIdle(9000);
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
    document.body.classList.remove('diving', 'dropping', 'rising');
    showView('building');
  }
  if (e.k === 'floor') showFloor(e.f);
  else if (e.k === 'list') showList(e.filter);
  else if (e.k === 'about') showAbout();
  else {
    hideDrawer(); scheduleAttract();
    if (document.activeElement === document.body) $('#stage').focus({ preventScroll: true });
  }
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

/* ---------- Помош ---------- */
function openHelp() {
  stopAttract();
  guide.hide();
  guide.reset();                                 // упатствата почнуваат одново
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
    else if (act === 'mood') setMood(a.dataset.mood);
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
  if (state.view === 'apartment') return planIdle();
  if (state.view === 'tour') return tourIdle();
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
    fitPhoto(); aim(); placeTags();
    if (state.view === 'apartment' && state.apt) renderPlan(state.apt, null);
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
