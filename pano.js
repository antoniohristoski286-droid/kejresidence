'use strict';
/* =========================================================
   Кеј Резиденс — 360° прегледувач (без библиотеки)
   Една WebGL слика преку цел екран: за секој пиксел пресметуваме
   во која насока гледа камерата и ја читаме таа точка од
   еквиректангуларната панорама (2:1 слика, 360° × 180°).

   Употреба:
     const v = Pano360(canvasElement, { layer, onHotspot, onFirstMove, onLoading, onTurn, onError, onLost });
     v.load({ src, preview, yaw, hotspots: [{ yaw, pitch, label, id }] });
     v.destroy();
   Агли се во степени. yaw 0 = средина на сликата, позитивно = десно.
   ========================================================= */

function Pano360(canvas, opts = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) return null;                       // нема WebGL: повикувачот користи обична фотографија

  const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS = `
    precision highp float;
    uniform sampler2D tex;
    uniform vec2 res;
    uniform float yaw, pitch, tanHalf, fade;
    const float PI = 3.141592653589793;
    vec3 look(vec2 px) {
      vec2 q = (px * 2.0 - res) / res.y;                       // -aspect..aspect, -1..1
      vec3 d = normalize(vec3(q.x * tanHalf, q.y * tanHalf, -1.0));
      float cp = cos(pitch), sp = sin(pitch);
      d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);   // поглед горе/долу
      float cy = cos(yaw), sy = sin(yaw);
      d = vec3(d.x * cy - d.z * sy, d.y, d.x * sy + d.z * cy);   // поглед лево/десно
      float lon = atan(d.x, -d.z);
      float lat = asin(clamp(d.y, -1.0, 1.0));
      vec2 uv = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
      return texture2D(tex, uv).rgb;
    }
    // Просек од 4 точки во пикселот: ситните детали (паркет, летвички) не треперат при вртење
    void main() {
      vec2 p = gl_FragCoord.xy;
      vec3 c = look(p + vec2(.125, .375)) + look(p + vec2(-.375, .125)) + look(p + vec2(-.125, -.375)) + look(p + vec2(.375, -.125));
      gl_FragColor = vec4(c * .25 * fade, 1.0);
    }`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const u = { res: U('res'), yaw: U('yaw'), pitch: U('pitch'), tanHalf: U('tanHalf'), fade: U('fade') };

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);

  // Камера: моментална (cur) и целна (to) вредност; движењето е мазно (lerp)
  const cam = { yaw: 0, pitch: 0, fov: 80, to: { yaw: 0, pitch: 0, fov: 80 }, vel: 0, fade: 0, fadeTo: 1 };
  const FOV_MIN = 35, FOV_MAX = 100;
  // бавното вртење покажува дека погледот се движи; запира по 10 секунди (или никогаш не почнува, ако корисникот бара помалку движење)
  const SPIN_MS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 10000;
  let raf = 0, hotspots = [], spotEls = [], loadToken = 0, idleSpin = SPIN_MS > 0, spinT0 = 0, moved = false, gyro = null;
  let held = false, stale = true, lastKey = '';
  const layer = opts.layer;                  // HTML слој за копчињата (hotspots)

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
  }
  const R = Math.PI / 180;
  const wrap = a => ((a + 540) % 360) - 180;

  // Од агли (yaw/pitch) до точка на екранот, за да ги поставиме копчињата
  function project(yaw, pitch) {
    const dy = wrap(yaw - cam.yaw) * R, p = pitch * R;
    // насока на точката во светот, ротирана во просторот на камерата
    let x = Math.sin(dy) * Math.cos(p), y = Math.sin(p), z = -Math.cos(dy) * Math.cos(p);
    const cp = Math.cos(cam.pitch * R), sp = Math.sin(cam.pitch * R);
    [y, z] = [y * cp + z * sp, -y * sp + z * cp];             // обратна ротација од шејдерот
    if (z > -0.15) return null;                // зад камерата или на самиот раб
    const t = Math.tan(cam.fov * R / 2);
    const h = canvas.clientHeight;
    return { x: canvas.clientWidth / 2 + (x / -z) / t * h / 2, y: h / 2 - (y / -z) / t * h / 2 };
  }

  function draw() {
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform1f(u.yaw, cam.yaw * R);
    gl.uniform1f(u.pitch, cam.pitch * R);
    gl.uniform1f(u.tanHalf, Math.tan(cam.fov * R / 2));
    gl.uniform1f(u.fade, cam.fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    placeSpots();
    opts.onTurn && opts.onTurn(cam.yaw);
  }
  // Копче на секоја врата; ако вратата е надвор од кадарот, копчето чека на работ од екранот на таа страна
  function placeSpots() {
    const W = canvas.clientWidth, H = canvas.clientHeight, used = [0, 0];
    spotEls.forEach((el, i) => {
      const s = hotspots[i], half = el._half + 14;
      let pt = project(s.yaw, s.pitch);
      const off = !pt || pt.x < half || pt.x > W - half;
      const right = wrap(s.yaw - cam.yaw) >= 0;
      if (off) pt = { x: right ? W - half : half, y: H * 0.42 + 54 * used[+right]++ };
      el.classList.toggle('edge', off);
      el.classList.toggle('right', off && right);
      el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
    });
  }

  let lastT = 0;
  function frame(now) {
    resize();
    // исто движење на секој екран: n = колку кадри од 60 Hz поминале (1 на 60 Hz, 0.5 на 120 Hz, 2 на побавен телефон)
    const n = lastT ? Math.min(6, Math.max(.1, (now - lastT) / 16.67)) : 1, ease = v => 1 - Math.pow(1 - v, n);
    lastT = now;
    if (idleSpin && !gyro && spinT0) {
      if (performance.now() - spinT0 > SPIN_MS) idleSpin = false; else cam.to.yaw += 0.025 * n;
    }
    if (Math.abs(cam.vel) > 0.001 && !drag) { cam.to.yaw += cam.vel * n; cam.vel *= Math.pow(0.92, n); }
    const k = ease(gyro ? 0.25 : 0.14);
    cam.yaw += wrap(cam.to.yaw - cam.yaw) * k;
    cam.pitch += (cam.to.pitch - cam.pitch) * k;
    cam.fov += (cam.to.fov - cam.fov) * ease(0.14);
    cam.fade += (cam.fadeTo - cam.fade) * ease(0.12);
    // цртај само кога нешто се сменило: мирен поглед не ја троши батеријата
    const key = [cam.yaw.toFixed(3), cam.pitch.toFixed(3), cam.fov.toFixed(2), cam.fade.toFixed(3), canvas.width, canvas.height].join();
    if (key !== lastKey) { lastKey = key; draw(); }
    raf = requestAnimationFrame(frame);
  }

  // ---------- влечење, тркалце, штипкање, тастатура ----------
  let drag = null;
  const pointers = new Map();
  function markMoved() {
    idleSpin = false;
    if (!moved) { moved = true; opts.onFirstMove && opts.onFirstMove(); }
  }
  function onDown(e) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, yaw: cam.to.yaw, pitch: cam.to.pitch, t: performance.now(), lastX: e.clientX };
    cam.vel = 0;
    canvas.classList.add('dragging');
  }
  function onMove(e) {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {                 // штипкање = зум
      const [a, b] = [...pointers.values()];
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)[1];
      const dPrev = Math.hypot(prev.x - other.x, prev.y - other.y), dNow = Math.hypot(a.x - b.x, a.y - b.y);
      if (dPrev > 0) zoomBy(dPrev / dNow);
      markMoved();
      return;
    }
    if (!drag || gyro) return;
    const degPerPx = cam.fov / canvas.clientHeight;
    cam.to.yaw = drag.yaw - (e.clientX - drag.x) * degPerPx;
    cam.to.pitch = Math.max(-80, Math.min(80, drag.pitch + (e.clientY - drag.y) * degPerPx));
    cam.vel = -(e.clientX - drag.lastX) * degPerPx * 0.6;
    drag.lastX = e.clientX;
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) markMoved();
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) { drag = null; canvas.classList.remove('dragging'); }
  }
  function zoomBy(f) { cam.to.fov = Math.max(FOV_MIN, Math.min(FOV_MAX, cam.to.fov * f)); }
  function onWheel(e) { e.preventDefault(); zoomBy(Math.exp(e.deltaY * 0.0012)); markMoved(); }
  function onKey(e) {
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
    if (step) { e.preventDefault(); cam.to.yaw += step[0]; cam.to.pitch = Math.max(-80, Math.min(80, cam.to.pitch + step[1])); markMoved(); }
    if (e.key === '+' || e.key === '=') { zoomBy(0.85); markMoved(); }
    if (e.key === '-') { zoomBy(1 / 0.85); markMoved(); }
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);

  // ---------- жироскоп (телефон) ----------
  function onOrient(e) {
    if (e.alpha == null) return;
    if (!gyro.base) gyro.base = { a: e.alpha, yaw: cam.to.yaw };
    const portrait = (screen.orientation ? screen.orientation.angle : window.orientation || 0) % 180 === 0;
    cam.to.yaw = gyro.base.yaw - wrap(e.alpha - gyro.base.a);
    const tilt = portrait ? e.beta - 90 : (e.gamma > 0 ? 90 - e.gamma : -90 - e.gamma);
    cam.to.pitch = Math.max(-80, Math.min(80, tilt));
  }
  async function setGyro(on) {
    if (on && !gyro) {
      const DOE = window.DeviceOrientationEvent;
      if (!DOE) return false;
      if (typeof DOE.requestPermission === 'function') {          // iPhone бара дозвола
        try { if ((await DOE.requestPermission()) !== 'granted') return false; } catch { return false; }
      }
      gyro = { base: null };
      addEventListener('deviceorientation', onOrient);
      markMoved();
      return true;
    }
    if (!on && gyro) { removeEventListener('deviceorientation', onOrient); gyro = null; }
    return false;
  }

  // ---------- вчитување на панорама ----------
  function upload(img) {
    let src = img;
    if (img.width > maxTex) {                 // постар телефон: намали ја сликата за да собере
      const c = document.createElement('canvas');
      c.width = maxTex; c.height = maxTex / 2;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      src = c;
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
  }
  const loadImg = s => new Promise((ok, fail) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = fail; i.src = s; });

  // Снимка од старата соба што се претопува и малку се приближува над новата (како чекор низ врата)
  const ghost = document.createElement('canvas');
  ghost.className = 'pano-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  canvas.after(ghost);
  function dissolve() {
    if (!SPIN_MS || !ghost.animate || !canvas.width) return;   // помалку движење: без претопување
    draw();                                                    // снимката мора да е веднаш по цртањето
    const k = Math.min(1, 1280 / canvas.width);
    ghost.width = canvas.width * k; ghost.height = canvas.height * k;
    ghost.getContext('2d').drawImage(canvas, 0, 0, ghost.width, ghost.height);
    ghost.getAnimations().forEach(a => a.cancel());
    ghost.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.12)' }],
      { duration: 480, easing: 'cubic-bezier(.3, 0, .2, 1)' });
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));
  let firstLoad = true;
  async function load({ src, preview, yaw = 0, pitch = 0, hotspots: hs = [] }) {
    const token = ++loadToken, now = () => token === loadToken;
    const busy = on => { if (now() && opts.onLoading) opts.onLoading(on); };
    if (firstLoad) {                                          // телефон исправен: поширок поглед
      firstLoad = false;
      cam.to.fov = cam.fov = canvas.clientWidth < canvas.clientHeight ? 96 : 74;
    }
    const enter = stale;                                       // прва соба од оваа прошетка: од црно, без стара слика
    if (enter) { cam.fade = cam.fadeTo = 0; setHotspots([]); }
    const slow = setTimeout(() => busy(true), enter ? 0 : 250);
    const fullP = loadImg(src).catch(() => null);
    const [prev] = await Promise.all([preview ? loadImg(preview).catch(() => null) : null, wait(enter ? 0 : 160)]);
    const first = prev || await fullP;
    clearTimeout(slow);
    if (!now()) return;
    if (!first) { busy(false); opts.onError && opts.onError(); return; }
    if (!enter) dissolve();
    stale = false;
    upload(first);
    cam.yaw = cam.to.yaw = yaw; cam.pitch = cam.to.pitch = pitch;
    cam.to.fov = Math.max(cam.to.fov, canvas.clientWidth < canvas.clientHeight ? 88 : 68);
    cam.fov = cam.to.fov * 1.1;                                // мал „влез“ во собата
    if (!enter) cam.fade = 1;
    cam.fadeTo = 1; cam.vel = 0; lastKey = '';
    if (!spinT0) spinT0 = performance.now();
    if (gyro) gyro.base = null;
    setHotspots(hs);
    if (first !== prev) return busy(false);                    // веќе е во полна резолуција
    busy(true);
    const full = await fullP;
    if (!now()) return;
    if (full) { upload(full); lastKey = ''; }
    busy(false);
  }

  function setHotspots(list) {
    hotspots = list;
    spotEls.forEach(el => el.remove());
    spotEls = list.map(s => {
      const el = document.createElement('div');
      el.className = 'pano-spot';
      el.innerHTML = `<button type="button"><span class="ring"></span>${s.label}</button>`;
      const b = el.querySelector('button');
      b.addEventListener('pointerdown', e => e.stopPropagation());
      b.addEventListener('click', () => {
        if (SPIN_MS) { cam.to.yaw = cam.yaw + wrap(s.yaw - cam.yaw); cam.to.fov = Math.max(FOV_MIN, cam.fov * 0.85); }   // сврти се кон вратата
        opts.onHotspot && opts.onHotspot(s);
      });
      layer.appendChild(el);
      el._half = b.offsetWidth / 2;
      return el;
    });
  }

  // Телефонот може да ја ослободи графичката меморија (друга апликација, малку меморија)
  function onCtxLost(e) { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; loadToken++; }
  function onCtxBack() { destroy(); opts.onLost && opts.onLost(); }
  canvas.addEventListener('webglcontextlost', onCtxLost);
  canvas.addEventListener('webglcontextrestored', onCtxBack);

  function destroy() {
    cancelAnimationFrame(raf);
    ghost.remove();
    canvas.removeEventListener('webglcontextlost', onCtxLost);
    canvas.removeEventListener('webglcontextrestored', onCtxBack);
    setGyro(false);
    spotEls.forEach(el => el.remove());
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('keydown', onKey);
  }

  raf = requestAnimationFrame(frame);
  return {
    load, destroy, setGyro,
    // запира и незавршено вчитување, за пораката за вчитување да не остане над друга соба
    pause: () => { cancelAnimationFrame(raf); raf = 0; loadToken++; stale = true; opts.onLoading && opts.onLoading(false); },
    resume: () => { if (!raf && !held) raf = requestAnimationFrame(frame); },
    // додека е отворен формуларот, погледот мирува (вчитувањето продолжува)
    hold: on => { held = on; if (on) { cancelAnimationFrame(raf); raf = 0; } else if (!stale && !raf) raf = requestAnimationFrame(frame); },
    zoom: f => { zoomBy(f); markMoved(); },
    get gyroOn() { return !!gyro; },
  };
}
