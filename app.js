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
    onHotspot: s => { guide.done('door'); enterTour(s.id); },
    onFirstMove: () => { guide.done('look'); guide.show('door', 2600); },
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
    guide.done('look');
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
  if (state.view === 'building') diveInto(apt);
  $('#view-building').classList.add('leaving');
  showView('apartment');
  renderAptCard(apt);
  $('#apt-card').scrollTop = 0;
  $('#view-apartment .back').focus({ preventScroll: true });
  requestAnimationFrame(() => renderPlan(apt, true));
  guide.show('plan', 1500);
  // додека се гледа планот, тивко вчитај ја првата соба за прошетката да почне веднаш
  const first = apt.layout.rooms[0].pano;
  if (first && !(navigator.connection && navigator.connection.saveData)) setTimeout(() => {
    if (state.apt !== apt) return;
    new Image().src = first.preview; new Image().src = first.src;
  }, 1500);
}
function showRoom(roomId) {
  const apt = state.apt, fresh = state.view !== 'tour';
  const room = apt.layout.rooms.find(r => r.id === roomId);
  state.room = roomId;
  guide.done('plan');                            // знае дека собите се отвораат
  $('#room-name').textContent = room.name;
  if (fresh) {
    showView('tour');
    $('#view-tour .back').focus({ preventScroll: true });
    guide.show('look');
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
    fitTour(); fitPhoto(); aim(); placeTags();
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
