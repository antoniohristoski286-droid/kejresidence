'use strict';
/* =========================================================
   Кеј Резиденс — почетен екран: зградата, катовите и водичот
   Сцената ја црта stage.js. Овде е сè што посетителот прави со неа:
     - слободните станови светат, продадените се темни
     - глувче: поминување осветлува кат, влечење ја врти зградата, клик отвора
     - прст: лизгање горе/долу оди по катовите, лево/десно ја врти зградата
   Сите ознаки (број на кат, стан) се закачени за вистинската точка на зградата.
   ========================================================= */

const HOME = { stage: null, hover: 0, sel: 0, free: false, shot: null, azTo: 0, px: 0, py: 0, intro: true, ready: false };
const TYPES = ['B', 'A', 'C'];
// средина на балконот на секој стан (план-координати): таму стои ознаката
const TAG_X = { B: 8.5, A: 19, C: 24.7 };
const floorZ = f => TOWER.z1 + (f - 1) * TOWER.fh;
const LAMP = { available: 1, reserved: .3, sold: .05 };     // колку светат прозорците

/* ---------- камера ---------- */
// Го сместува делот од зградата (x0..x1 хоризонтално, z0..z1 висина, во метри) во правоаголник на екранот
function shotFor(box, rect, az = HOME.azTo) {
  const st = HOME.stage, W = st.canvas.clientWidth, H = st.canvas.clientHeight;
  const P = [];
  for (const x of [box.x0, box.x1]) for (const y of [0, box.d]) for (const z of [box.z0, box.z1]) P.push(st.tan(x, y, z, az));
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((rect.r - rect.l) / (x1 - x0), (rect.b - rect.t) / (y1 - y0));
  return { x: (x0 + x1) / 2 - ((rect.l + rect.r) / 2 - W / 2) / k, y: (y0 + y1) / 2 + ((rect.t + rect.b) / 2 - H / 2) / k, span: H / 2 / k };
}
const WHOLE = { x0: 0, x1: TOWER.w, d: TOWER.depth, z0: -1.5, z1: TOWER.z1 + TOWER.floors * TOWER.fh + 2.6 };
// На многу широк екран кадарот не смее да излезе од рендерираната слика
function keepInFrame(s) {
  const C = TOWER.cam, wide = HOME.stage.canvas.clientWidth / HOME.stage.canvas.clientHeight, pad = .006;
  const half = Math.min(s.span * wide, C.halfW / C.d - pad), lo = (C.offX - C.halfW) / C.d + pad, hi = (C.offX + C.halfW) / C.d - pad;
  return { x: Math.max(lo + half, Math.min(hi - half, s.x)), y: s.y, span: half / wide };
}
function homeShot() {
  const W = innerWidth, H = innerHeight;
  if (isPhone()) {
    const copy = $('.hero-copy').offsetHeight;
    document.documentElement.style.setProperty('--copy-h', copy + 'px');
    return shotFor(WHOLE, { l: 54, r: W - 20, t: 76, b: H - copy - 84 });
  }
  if (H <= 520) return keepInFrame(shotFor(WHOLE, { l: 60, r: W * .46, t: 14, b: H - 18 }));
  return keepInFrame(shotFor(WHOLE, { l: 96, r: W * .56, t: 88, b: H - 78 }));
}
function floorShot(f) {
  const W = innerWidth, H = innerHeight, d = $('#drawer'), z = floorZ(f);
  const box = { x0: 1, x1: TOWER.w - 1, d: 2, z0: z - TOWER.fh * 1.6, z1: z + TOWER.fh * 2.6 };
  return isPhone()
    ? shotFor(box, { l: 26, r: W - 14, t: 66, b: H - d.offsetHeight - 14 })
    : shotFor(box, { l: 70, r: W - d.offsetWidth - 60, t: 80, b: H - 40 });
}
function unitShot(a) {
  const [x0, x1] = TOWER.units[a.type], z = floorZ(a.floor);
  return shotFor({ x0, x1, d: 1, z0: z, z1: z + TOWER.fh }, { l: innerWidth * .1, r: innerWidth * .9, t: innerHeight * .15, b: innerHeight * .85 });
}
function aim() {
  if (!HOME.stage) return;
  HOME.shot = HOME.sel ? floorShot(HOME.sel) : homeShot();
  HOME.stage.touch();
}

// Секој кадар: камерата меко стигнува до целта. Враќа true ако нешто се сменило.
function homeTick(V, dt) {
  const T = HOME.shot;
  if (!T) return false;
  const k = 1 - Math.exp(-dt / (HOME.intro ? 620 : HOME.turning ? 70 : 210));
  let moved = false;
  const go = (key, to, eps) => {
    const d = to - V[key];
    if (Math.abs(d) < eps) { if (d) { V[key] = to; moved = true; } return; }
    V[key] += d * k; moved = true;
  };
  go('az', HOME.azTo, .004);
  go('span', T.span, 1e-5);
  // паралакса: глувчето ја поместува зградата малку, а ридовите спротивно и помалку
  go('x', T.x + HOME.px * .0035, 1e-5);
  go('y', T.y + HOME.py * .002, 1e-5);
  go('bx', HOME.px * .32, .001);
  go('by', HOME.py * .16, .001);
  go('dim', HOME.sel ? 1 : HOME.hover ? .62 : HOME.free ? .55 : 0, .003);
  go('lamp', HOME.lampTo, .003);
  return moved;
}

/* ---------- светла ---------- */
function paintLights() {
  const st = HOME.stage;
  if (!st) return;
  const f = HOME.hover || HOME.sel;
  for (const a of APTS) {
    st.light(a.floor, a.type, HOME.intro && !HOME.ready ? 0 : LAMP[a.status] * (f === a.floor ? 1.35 : 1));
    st.glow(a.floor, a.type, HOME.unit ? +(HOME.unit === a.id) : f ? +(f === a.floor) : HOME.free ? +(a.status === 'available') : 0);
  }
  st.touch();
}

/* ---------- ознаки закачени за зградата ---------- */
function placeTags() {
  const st = HOME.stage;
  if (!st || state.view !== 'building') return;
  const W = innerWidth, rail = $('#floor-rail');
  for (const b of rail.children) {
    const f = +b.dataset.floor, p = st.project(TOWER.w, 0, floorZ(f) + TOWER.fh / 2), h = TOWER.fh * p.k;
    p.x = Math.min(p.x, st.project(TOWER.w, TOWER.depth, floorZ(f) + TOWER.fh / 2).x);      // свртена на другата страна: лево од страничниот ѕид
    b.style.transform = `translate(${Math.max(46, p.x - (isPhone() ? 4 : 14)).toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-100%, -50%)`;
    b.style.height = h.toFixed(1) + 'px';
  }
  for (const t of $$('.unit-tag')) {
    const p = st.project(TAG_X[t.dataset.type], -.7, floorZ(+t.dataset.floor) + 1.5);
    t.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
  }
  const tip = $('#floor-tip');
  if (tip.classList.contains('show') && HOME.hover) {
    const z = floorZ(HOME.hover) + TOWER.fh / 2, r = st.project(-.4, isPhone() ? 0 : TOWER.depth * .5, z), l = st.project(TOWER.w, 0, z);
    const w = tip.offsetWidth, edge = !HOME.sel && !isPhone() ? $('.hero-copy').getBoundingClientRect().left : W, room = r.x + 28 + w < edge - 10;
    // телефон: над прстот, да не го покрива; компјутер: веднаш до катот
    const x = room ? r.x + 24 : Math.max(10, Math.min(W - w - 10, (l.x + r.x) / 2 - w / 2));
    const y = room ? r.y - tip.offsetHeight / 2 : r.y - TOWER.fh * r.k / 2 - tip.offsetHeight - 14;
    tip.classList.toggle('above', !room);
    tip.style.transform = `translate(${x.toFixed(1)}px, ${Math.max(62, y).toFixed(1)}px)`;
  }
}
function showTip(f) {
  const apts = aptsOnFloor(f), free = apts.filter(a => a.status === 'available');
  const tip = $('#floor-tip');
  tip.innerHTML = `<b>${f}. кат</b><span>${free.length
    ? `${nFree(free.length)} · од ${euro(Math.min(...free.map(a => a.price)))}`
    : apts.some(a => a.status === 'reserved') ? 'резервиран' : 'продаден'}</span>`;
  tip.classList.add('show');
}
const hideTip = () => $('#floor-tip').classList.remove('show');

/* ---------- избор ---------- */
function hoverFloor(f) {
  if (f === HOME.hover) return;
  HOME.hover = f;
  $$('#floor-rail button').forEach(b => b.classList.toggle('on', +b.dataset.floor === (f || HOME.sel)));
  $('#view-building').classList.toggle('hovering', !!f);
  if (f && f !== HOME.sel) showTip(f); else hideTip();
  paintLights();
  placeTags();
}
function selectFloor(f) {
  HOME.sel = f; HOME.hover = 0; HOME.unit = null;
  $$('#floor-rail button').forEach(b => b.classList.toggle('on', +b.dataset.floor === f));
  $$('.unit-tag').forEach(t => t.classList.toggle('sel', +t.dataset.floor === f));
  $('#view-building').classList.remove('hovering');
  hideTip();
  paintLights();
  aim();
}
function focusUnit(id) { HOME.unit = id; paintLights(); }
function pickUnit(a) {
  if (a.status === 'sold') return toast(`Станот ${a.id} е продаден.`);
  openApartment(a.id);
}
function toggleFree(btn) {
  HOME.free = !HOME.free;
  btn.setAttribute('aria-pressed', HOME.free);
  $('#view-building').classList.toggle('free-only', HOME.free);
  stopAttract();
  guide.done('floor');
  paintLights();
}
// Влез во станот: камерата тргнува кон неговите прозорци додека се отвора планот
function diveInto(a) {
  if (!HOME.stage || reducedMotion()) return;
  HOME.unit = a.id;
  HOME.shot = unitShot(a);
  paintLights();
}

/* ---------- прст и глувче ---------- */
function setupStageInput(cv) {
  let d = null;
  if (HOME.input) HOME.input.abort();              // по изгубена графика: без двојни слушачи
  HOME.input = new AbortController();
  const once = { signal: HOME.input.signal };
  // без „клик“ по допирот: би паднал врз планот што штотуку се отворил под прстот
  cv.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  const at = e => HOME.stage.pick(e.clientX, e.clientY);
  cv.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button) return;
    stopAttract();
    d = { x: e.clientX, y: e.clientY, az: HOME.azTo, mode: null, touch: e.pointerType !== 'mouse', hit: at(e) };
    if (d.touch && d.hit && !HOME.sel) hoverFloor(d.hit.floor);
  });
  addEventListener('pointermove', e => {
    if (state.view !== 'building') return;
    if (e.pointerType === 'mouse') { HOME.px = e.clientX / innerWidth * 2 - 1; HOME.py = e.clientY / innerHeight * 2 - 1; }
    if (!d || !e.isPrimary) {
      if (e.pointerType === 'mouse' && HOME.ready) {
        const h = e.target === cv ? at(e) : null;
        cv.style.cursor = h ? 'pointer' : 'grab';
        if (e.target === cv) hoverFloor(h ? h.floor : 0);
        if (HOME.sel && e.target === cv) focusUnit(h && h.floor === HOME.sel ? h.floor + h.type : null);
      }
      return;
    }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.mode && Math.hypot(dx, dy) > 7) {
      d.mode = Math.abs(dx) > Math.abs(dy) || !d.touch || HOME.sel ? 'turn' : 'floors';
      if (d.mode === 'turn') { hoverFloor(0); HOME.turning = true; cv.style.cursor = 'grabbing'; }
    }
    if (d.mode === 'turn') {
      const A = HOME.stage.azs;
      HOME.azTo = Math.max(A[0], Math.min(A[A.length - 1], d.az - dx * 34 / Math.min(innerWidth, 900)));
      HOME.stage.touch();
    } else if (d.mode === 'floors') {
      const h = at(e);
      if ((h ? h.floor : 0) !== HOME.hover) { hoverFloor(h ? h.floor : 0); if (h && navigator.vibrate) navigator.vibrate(4); }
    }
  }, { passive: true, ...once });
  const end = e => {
    if (!d || !e.isPrimary) return;
    const g = d; d = null;
    HOME.turning = false;
    cv.style.cursor = '';
    if (g.mode === 'turn') { HOME.azTo = HOME.stage.nearest(HOME.azTo); aim(); return; }   // застани на точен агол: најостра слика
    if (e.type === 'pointercancel') return hoverFloor(0);
    const h = at(e);
    if (!h) { hoverFloor(0); if (HOME.sel && !g.mode) closeDrawer(); return; }
    const a = APTS.find(q => q.floor === h.floor && q.type === h.type);
    if (!g.mode && (HOME.sel === h.floor || (HOME.free && a.status === 'available'))) return pickUnit(a);
    openFloor(h.floor);
  };
  addEventListener('pointerup', end, once);
  addEventListener('pointercancel', end, once);
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !d) { hoverFloor(0); if (HOME.sel) focusUnit(null); } });
  cv.addEventListener('keydown', e => {
    const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!s) return;
    const A = HOME.stage.azs, i = A.indexOf(HOME.stage.nearest(HOME.azTo));
    HOME.azTo = A[Math.max(0, Math.min(A.length - 1, i + s))];
    aim();
  });
}

/* ---------- градење ---------- */
function buildHero() {
  const rail = $('#floor-rail');
  rail.innerHTML = Array.from({ length: PROJECT.floors }, (_, i) => PROJECT.floors - i).map(f => {
    const free = aptsOnFloor(f).filter(a => a.status === 'available').length;
    return `<button data-floor="${f}" class="${free ? '' : 'full'}" aria-label="${f}. кат, ${nFree(free)}"><span>${f}</span></button>`;
  }).join('');
  $$('button', rail).forEach(b => {
    const f = +b.dataset.floor;
    b.addEventListener('pointerenter', mouseOnly(() => { stopAttract(); hoverFloor(f); }));
    b.addEventListener('pointerleave', mouseOnly(() => hoverFloor(0)));
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) { stopAttract(); hoverFloor(f); } });
    b.addEventListener('blur', () => hoverFloor(0));
    b.addEventListener('click', () => openFloor(f));
  });
  $('#unit-tags').innerHTML = APTS.map(a => `<button class="unit-tag ${a.status}" data-unit="${a.id}" data-floor="${a.floor}" data-type="${a.type}"
    aria-label="Стан ${a.id}, ${a.area} m², ${STATUS[a.status].label}"><b>${a.id}</b><span>${a.area} m²</span></button>`).join('');
  $$('.unit-tag').forEach(t => {
    const a = APTS.find(q => q.id === t.dataset.unit);
    t.addEventListener('click', () => pickUnit(a));
    t.addEventListener('pointerenter', mouseOnly(() => focusUnit(a.id)));
    t.addEventListener('pointerleave', mouseOnly(() => focusUnit(null)));
  });

  const avail = APTS.filter(a => a.status === 'available');
  $('#stats').innerHTML = `<span><b>${avail.length}</b> ${one(avail.length) ? 'слободен стан' : 'слободни станови'}</span>
    <span>од <b>${euro(Math.min(...avail.map(a => a.price)))}</b></span><span>38–72 m²</span>`;
  startStage();
}
function startStage() {
  if (typeof STAGE === 'undefined') return stageFailed();
  const cv = $('#stage'), small = Math.min(innerWidth, innerHeight) < 600;
  HOME.azTo = STAGE.az[STAGE.start];
  HOME.lampTo = 1;
  HOME.stage = Stage(cv, {
    base: 'img/stage/', manifest: STAGE, keep: small ? 5 : 11, large: !small, maxDpr: small ? 2 : 1.75, waves: !reducedMotion(),
    onTick: homeTick,
    onDraw: placeTags,
    onReady: openCurtain,
    onFail: stageFailed,
    onLost: () => { const n = cv.cloneNode(); cv.replaceWith(n); HOME.intro = false; startStage(); if (HOME.stage && state.view !== 'building') HOME.stage.hold(true); },
  });
  if (!HOME.stage) return stageFailed();
  setupStageInput(cv);
  const V = HOME.stage.V, T = HOME.sel ? floorShot(HOME.sel) : homeShot();
  HOME.shot = T;
  Object.assign(V, T, { lamp: 1, az: HOME.azTo });
  if (reducedMotion() || HOME.intro === false) HOME.intro = false;
  else { V.span = T.span * 1.16; V.y = T.y + .012; }          // почнува подалеку и полека се приближува
  placeTags();
}
// Завесата се крева кога првиот кадар е подготвен: светлата се палат стан по стан, па се појавува текстот
function openCurtain() {
  const root = $('#view-building');
  const list = APTS.slice().sort((a, b) => a.floor - b.floor || TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
  root.classList.add('lit');
  if (!HOME.intro) { root.classList.add('settled'); HOME.ready = true; paintLights(); HOME.stage.preload(); return; }
  list.forEach((a, i) => setTimeout(() => HOME.stage && HOME.stage.light(a.floor, a.type, LAMP[a.status]), 420 + i * 42));
  setTimeout(() => { HOME.ready = true; paintLights(); }, 420 + list.length * 42 + 80);
  setTimeout(() => { HOME.intro = false; root.classList.add('settled'); if (HOME.stage) HOME.stage.preload(); if (state.view === 'building') scheduleAttract(); }, 2600);
}
// Без WebGL: иста зграда како мирна слика; катовите се избираат од списокот
function stageFailed() {
  HOME.stage = null; HOME.intro = false; HOME.ready = true;
  $('#view-building').classList.add('lit', 'settled', 'no-stage');
}

/* ---------- Водич ----------
   Само едно кратко упатство во исто време, за следното што посетителот уште не го пробал.
   Исчезнува кога ќе го направи тоа, не го покрива екранот и не се повторува. „?“ го почнува одново. */
const GUIDE = {
  floor: () => (isTouch() ? 'Лизгајте со прстот по зградата' : 'Поминете преку зградата и изберете кат'),
  unit: () => 'Светлите прозорци се слободни станови',
  plan: () => `${isTouch() ? 'Допрете' : 'Кликнете'} соба за да влезете во неа`,
  look: () => 'Повлечете за да погледнете наоколу',
  door: () => 'Името на вратата води во следната соба',
};
const guide = {
  cur: null, timer: 0, tries: {},
  show(key, delay = 900) {
    clearTimeout(this.timer);
    if (this.cur && this.cur !== key) this.hide();
    if (seen.has('g-' + key) || (this.tries[key] || 0) >= 3) return;
    this.timer = setTimeout(() => {
      if ($('dialog[open]') || document.visibilityState !== 'visible') return;
      this.cur = key; this.tries[key] = (this.tries[key] || 0) + 1;
      const g = $('#guide');
      g.dataset.key = key;
      g.firstElementChild.textContent = GUIDE[key]();
      g.classList.add('show');
      this.timer = setTimeout(() => { this.hide(); if (key === 'floor') scheduleAttract(14000); }, 7000);
    }, delay);
  },
  hide() { clearTimeout(this.timer); this.cur = null; $('#guide').classList.remove('show'); },
  done(key) { seen.set('g-' + key); if (this.cur === key) this.hide(); },
  reset() { this.tries = {}; Object.keys(GUIDE).forEach(k => seen.clear('g-' + k)); },
};

/* Кога никој ништо не прави: светлото еднаш поминува по катовите, со истата ознака што ја гледате под прстот */
const attract = { timer: 0, on: false };
const canGuide = () => state.view === 'building' && !$('#drawer').classList.contains('open')
  && !$('dialog[open]') && !HOME.hover && !HOME.turning && HOME.ready && HOME.stage && document.visibilityState === 'visible';
function scheduleAttract(delay = seen.has('g-floor') ? 30000 : 1400) {
  clearTimeout(attract.timer);
  if (state.view === 'building') attract.timer = setTimeout(startAttract, delay);
}
function startAttract() {
  if (!canGuide()) return scheduleAttract(4000);
  if (seen.has('g-floor') || (guide.tries.floor || 0) >= 2) return;
  guide.show('floor', 0);
  if (reducedMotion()) return;
  attract.on = true;
  const stops = [2, 3, 4, 5, 6, 7, 8];
  const step = i => {
    if (!attract.on) return;
    if (i >= stops.length) { attract.timer = setTimeout(stopAttract, 1700); return; }
    hoverFloor(stops[i]);
    attract.timer = setTimeout(() => step(i + 1), 190 + i * 14);
  };
  step(0);
}
function stopAttract() {
  clearTimeout(attract.timer);
  if (!attract.on) return;
  attract.on = false;
  hoverFloor(0);
}
