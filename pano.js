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

   Одење меѓу соби: за секоја соба имаме и растојание до секоја точка (…-depth.png,
   tools/blender/depth.py). Со него панорамата станува вистински простор, па камерата
   навистина минува низ вратата, а двете соби се спојуваат во самата врата.
   Ако е вчитан и вистинскиот облик на станот (walk.js), одењето го црта тој;
   овој начин останува како резерва за стари уреди и бавна врска.
   ========================================================= */

function Pano360(canvas, opts = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: false });
  if (!gl) return null;                       // нема WebGL: повикувачот користи обична фотографија

  const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS = `
    precision highp float;
    uniform sampler2D tex;
    uniform vec2 res;
    uniform float yaw, pitch, tanHalf, fade;
    uniform sampler2D depth; uniform vec3 way; uniform float wayA, time;      // way: насока и должина до вратата, на подот
    // светла патека на подот кон вратата; мебелот ја покрива
    vec3 trail(vec3 c, vec3 d, vec2 uv) {
      if (d.y > -0.05) return c;
      float t = 1.6 / -d.y;
      vec2 f = d.xz * t;
      float s = dot(f, way.xy), l = abs(dot(f, vec2(-way.y, way.x)));
      if (l > .2 || s < .5 || s > way.z + .4) return c;
      float vis = 0.;
      for (int i = 0; i < 4; i++) {
        vec2 q = texture2D(depth, uv + (i < 2 ? vec2(.0007, 0.) : vec2(-.0007, 0.)) + (i == 0 || i == 2 ? vec2(0., .0014) : vec2(0., -.0014))).rg;
        vis += step(t * .94, .25 * 65535. / max(1., (q.r * 65280. + q.g * 255.))) * .25;
      }
      float px = t * tanHalf / res.y * 4.;
      float v = fract((s + l * .75) / .46 - time * .9), w = .16;
      float chev = smoothstep(0., .05 + px, v) * smoothstep(w + .05 + px, w, v) * smoothstep(.13 + px, .13, l);
      float run = .55 + .45 * sin((s - time * 1.3) * 2.2);
      float a = chev * vis * wayA * smoothstep(.5, 1.1, s) * smoothstep(way.z + .4, way.z - .1, s) * run;
      c *= 1. - .22 * vis * wayA * smoothstep(.2, .02, l) * smoothstep(.5, 1.1, s) * smoothstep(way.z + .4, way.z - .1, s);   // лесна сенка под стрелките
      return mix(c, vec3(1., .95, .85), a);
    }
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
      vec3 c = texture2D(tex, uv).rgb;
      return wayA > 0. ? trail(c, d, uv) : c;
    }
    // Просек од 4 точки во пикселот: ситните детали (паркет, летвички) не треперат при вртење
    void main() {
      vec2 p = gl_FragCoord.xy;
      vec3 c = look(p + vec2(.125, .375)) + look(p + vec2(-.375, .125)) + look(p + vec2(-.125, -.375)) + look(p + vec2(.375, -.125));
      gl_FragColor = vec4(c * .25 * fade, 1.0);
    }`;
  // Собата како вистински простор: мрежа од точки на нивното растојание, гледана од каде било
  const MVS = `
    attribute vec4 a;                                              // агли и место во сликата со растојанија
    uniform highp sampler2D dist; uniform vec3 off; uniform float yaw, pitch, tanHalf, aspect;
    varying vec3 vP; invariant gl_Position;
    void main() {
      vec2 q = texture2D(dist, a.zw).rg;
      vP = vec3(sin(a.x) * cos(a.y), sin(a.y), -cos(a.x) * cos(a.y)) * .25 * 65535. / max(1., floor(q.r * 255. + .5) * 256. + floor(q.g * 255. + .5));
      vec3 p = vP + off;
      float cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
      p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
      p = vec3(p.x, p.y * cp + p.z * sp, -p.y * sp + p.z * cp);
      gl_Position = vec4(p.x / (tanHalf * aspect), p.y / tanHalf, p.z * -1.0013342 - .0800534, -p.z);   // од 4 cm до 60 m
    }`;
  const MFS = `#extension GL_OES_standard_derivatives : enable
    precision highp float;
    varying vec3 vP; uniform sampler2D tex; uniform float alpha, fade, gaps;
    void main() {
      vec3 d = normalize(vP); float a = alpha;
      // растегнато место: камерата на оваа соба не го видела тоа зад предметот. gaps = колкав дел од него да се црта
      if (gaps < 1.) {
        float g = abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), d));
        if (gaps <= 0. && g < .07) discard;
        a *= mix(gaps, 1., smoothstep(.04, .11, g));
      }
      gl_FragColor = vec4(texture2D(tex, vec2(atan(d.x, -d.z) / 6.283185307 + .5, .5 - asin(clamp(d.y, -1., 1.)) / 3.141592654)).rgb * fade, a);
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
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // второ програмче за одењето; без него (многу стар телефон) собите се менуваат со претопување
  const can3d = !!gl.getExtension('OES_element_index_uint') && !!gl.getExtension('OES_standard_derivatives') && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0;
  const mp = gl.createProgram();
  gl.attachShader(mp, sh(gl.VERTEX_SHADER, MVS));
  gl.attachShader(mp, sh(gl.FRAGMENT_SHADER, MFS));
  gl.bindAttribLocation(mp, 0, 'a');
  gl.linkProgram(mp);
  const mu = Object.fromEntries(['off', 'yaw', 'pitch', 'tanHalf', 'aspect', 'tex', 'alpha', 'fade', 'gaps', 'dist'].map(n => [n, gl.getUniformLocation(mp, n)]));
  const U = n => gl.getUniformLocation(prog, n);
  const u = { res: U('res'), yaw: U('yaw'), pitch: U('pitch'), tanHalf: U('tanHalf'), fade: U('fade'), depth: U('depth'), way: U('way'), wayA: U('wayA'), time: U('time') };
  gl.uniform1i(u.depth, 1);

  function newTex(filter = gl.LINEAR) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  // соба во која сме: слика, мрежа со растојанија, место на камерата во планот
  let here = { tex: newTex(), mesh: null, spot: null };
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
    const dpr = Math.min(devicePixelRatio || 1, walk && walk.real && weak ? 1.25 : 2);      // послаб уред: поситна слика само додека се оди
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
    if (walk && walk.moved) return drawWalk();
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    if (here.mesh) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, here.mesh.tex); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, here.tex);
    gl.uniform1f(u.wayA, here.mesh && way.door ? way.a : 0);
    if (way.door) { gl.uniform3f(u.way, ...way.door); gl.uniform1f(u.time, performance.now() / 1000 % 1000); }
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform1f(u.yaw, cam.yaw * R);
    gl.uniform1f(u.pitch, cam.pitch * R);
    gl.uniform1f(u.tanHalf, Math.tan(cam.fov * R / 2));
    gl.uniform1f(u.fade, cam.fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    placeSpots();
    opts.onTurn && opts.onTurn(cam.yaw);
  }
  /* ---------- одење низ врата ---------- */
  let weak = 0;                                                    // колку пати одењето беше бавно: 1 = помала слика, 2 = стариот начин
  let walk = null, going = false, settled = false;                 // going: сме на пат меѓу соби; settled: собата е прикажана
  let wayT = 0;
  const way = { door: null, a: 0, to: 0 };                         // патеката на подот
  const ez = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function drawRoom(room, pos, alpha, gaps = 1) {
    gl.uniform1f(mu.gaps, gaps);
    gl.uniform3f(mu.off, room.spot[0] - pos[0], -pos[2], room.spot[1] - pos[1]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, room.mesh.tex);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, room.tex);
    gl.uniform1i(mu.dist, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.uniform1f(mu.alpha, alpha);
    if (alpha < 1 || gaps < 1) {                                               // прво само длабочината, за да не се гледа низ сопствените предмети
      gl.disable(gl.BLEND);
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 4);
      gl.drawElements(gl.TRIANGLES, meshN, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } else gl.disable(gl.BLEND);
    gl.drawElements(gl.TRIANGLES, meshN, gl.UNSIGNED_INT, 0);
  }
  function drawWalk() {
    const w = walk;
    if (w.real && w.B) {
      w.n = (w.n || 0) + 1;
      real.draw({ f: w.real.f, keys: w.real.keys, tex: [w.A.tex, w.real.tex, w.B.tex], eye: w.pos, yaw: cam.yaw * R, pitch: cam.pitch * R, tanHalf: Math.tan(cam.fov * R / 2), mix: w.mix, door: w.open, fade: cam.fade });
      placeSpots();
      opts.onTurn && opts.onTurn(cam.yaw);
      return;
    }
    gl.useProgram(mp);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE);
    gl.clearColor(.80, .77, .73, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshIdx);
    gl.uniform1f(mu.yaw, cam.yaw * R); gl.uniform1f(mu.pitch, cam.pitch * R);
    gl.uniform1f(mu.tanHalf, Math.tan(cam.fov * R / 2)); gl.uniform1f(mu.aspect, canvas.width / canvas.height);
    gl.uniform1f(mu.fade, cam.fade);
    if (!w.B || w.a >= 1) drawRoom(w.A, w.pos, 1);
    else {
      // најдолу следната соба; врз неа што видела претходната; најгоре следната, без растегнатите места
      drawRoom(w.B, w.pos, 1); gl.clear(gl.DEPTH_BUFFER_BIT);
      drawRoom(w.A, w.pos, 1, w.a); gl.clear(gl.DEPTH_BUFFER_BIT);
      drawRoom(w.B, w.pos, 1 - w.a, 0);
    }
    placeSpots();
    opts.onTurn && opts.onTurn(cam.yaw);
  }
  // Патека A → врата → B: мазна крива што низ вратата минува право
  function doorPath(A, B, door) {
    const [dx, dy, o] = door, n = o === 'h' ? [0, Math.sign(B[1] - dy) || 1] : [Math.sign(B[0] - dx) || 1, 0];
    const la = Math.abs((A[0] - dx) * n[0] + (A[1] - dy) * n[1]), lb = Math.abs((B[0] - dx) * n[0] + (B[1] - dy) * n[1]);
    const c1 = [dx - n[0] * la * .6, dy - n[1] * la * .6], c2 = [dx + n[0] * lb * .6, dy + n[1] * lb * .6];
    const bez = (p, c, q, t) => [0, 1].map(k => (1 - t) * (1 - t) * p[k] + 2 * t * (1 - t) * c[k] + t * t * q[k]);
    const P = [], N = 24;
    for (let i = 0; i <= N; i++) P.push(bez(A, c1, [dx, dy], i / N));
    for (let i = 1; i <= N; i++) P.push(bez([dx, dy], c2, B, i / N));
    const L = [0];
    for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const at = s => {
      let i = 1;
      while (i < L.length - 1 && L[i] < s) i++;
      const t = Math.max(0, Math.min(1, (s - L[i - 1]) / (L[i] - L[i - 1] || 1)));
      return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t];
    };
    return { at, len: L[L.length - 1], door: L[N], ahead: [dx + n[0] * .8, dy + n[1] * .8] };
  }
  function stepWalk(now) {
    const w = walk;
    if (w.drop) {                                                  // влез од планот: погледот се крева од подот. Без поместување, за предметите да останат чисти
      const k = ez(Math.max(0, Math.min(1, (now - w.t0) / w.T)));
      cam.pitch = w.pitch1 - (1 - k) * 46; cam.fov = w.fov + (1 - k) * 14;
      if (k >= 1) endWalk();
      return;
    }
    const k1 = ez(Math.min(1, (now - w.t0) / w.T1));
    if (w.B && !w.tp && now - w.t0 > w.T1 * .45) { w.tp = now; w.moved = true; }
    const x = w.tp ? Math.min(1, (now - w.tp) / w.T2) : 0, s = ez(x) * w.path.len, k2 = sm(.5, 1, x);
    w.pos = [...w.path.at(s), 0];
    cam.yaw = w.yaw0 + w.d1 * k1 + w.d2 * k2;
    cam.pitch = w.pitch0 + (-5 - w.pitch0) * k1 + (w.pitch1 + 5) * k2;
    cam.fov = w.fov0 + (w.fov - w.fov0) * k2 + 5 * Math.sin(Math.PI * x);
    w.a = 1 - sm(w.path.door - Math.min(.95, w.path.door * .85), w.path.door + .12, s);
    const D = w.path.door, end = w.path.len - D;
    w.mix = sm(D - Math.min(1.2, D), D + Math.min(1.2, end), s);
    // вратата на бањата се отвора пред нас; од бањата излегуваме одблизу, па таа почнува веднаш
    w.open = !w.tp ? 0 : D < 1.7 ? sm(0, Math.min(650, w.T2 * .36), now - w.tp) : sm(D - 1.9, D - .55, s);
    if (x >= 1) endWalk();
  }
  function endWalk() {
    const w = walk;
    walk = null;
    if (w.real && w.n > 10 && (performance.now() - w.tp) / w.n > 26) weak++;
    cam.yaw = wrap(cam.yaw);
    Object.assign(cam.to, { yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov });
    cam.vel = 0; lastKey = '';
    if (w.B) { free(here); here = w.B; }
    layer.classList.remove('walking');
    w.done(true);
  }
  function stopWalk() {                                            // прекинато: ново вчитување или напуштање
    if (!walk) return;
    const w = walk;
    walk = null; lastKey = '';
    if (w.B) free(w.B);
    layer.classList.remove('walking');
    Object.assign(cam.to, { yaw: cam.yaw, pitch: cam.pitch });
    w.done(false);
  }
  function free(room) { gl.deleteTexture(room.tex); }

  /* ---------- вистински облик на станот (walk.js) ---------- */
  const real = can3d && SPIN_MS && window.Walk3D ? Walk3D(gl) : null;
  const doorTex = new Map();                                       // слика од средината на вратата, веќе во графичката меморија
  const nameOf = o => /(\w)-(\w+)-depth/.exec((o && o.depth) || '');
  const doorName = (a, b) => { const A = nameOf(a), B = nameOf(b), k = A && B && real.doorKey(A[1], A[2], B[2]); return k ? `${A[1]}-${k}` : null; };
  const slim = Math.min(screen.width, screen.height) < 700 || matchMedia('(pointer: coarse)').matches ? '-2k' : '';
  const saving = () => !!(navigator.connection && navigator.connection.saveData);
  function getDoor(name) {
    if (doorTex.has(name)) return doorTex.get(name);
    const p = (async () => {
      const img = await decoded(await loadImg(`img/walk/${name}${slim}.webp`)), t = { tex: newTex() };
      upload(img, t);
      return t.tex;
    })().catch(() => { if (doorTex.get(name) === p) doorTex.delete(name); return null; });
    doorTex.set(name, p);
    return p;
  }
  async function getReal(a, b) {
    const name = real && weak < 2 && !saving() && doorName(a, b);
    if (!name) return null;
    const [, typ, from] = nameOf(a), [f, tex] = await Promise.all([real.flat(typ), getDoor(name)]);
    return f && tex ? { f, tex, keys: [from, name.slice(2), nameOf(b)[2]] } : null;
  }

  /* ---------- растојанија ---------- */
  const GW = 512, GH = 256;
  let meshIdx = null, meshBuf = null, meshN = 0;
  const cache = new Map();                                         // слики и мрежи за собата и нејзините соседи
  const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make().catch(() => { cache.delete(key); return null; })); return cache.get(key); };
  function buildMesh(img) {
    if (!meshIdx) {
      const I = new Uint32Array(GW * (GH + 1) * 6);
      let k = 0;
      for (let j = 0; j <= GH; j++) for (let i = 0; i < GW; i++) {
        const a = j * (GW + 1) + i, b = a + GW + 1;
        I[k++] = a; I[k++] = b; I[k++] = a + 1; I[k++] = a + 1; I[k++] = b; I[k++] = b + 1;
      }
      meshN = k;
      meshIdx = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshIdx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
      const V = new Float32Array((GW + 1) * (GH + 2) * 4);         // агли на точката и место во сликата со растојанија
      k = 0;
      for (let j = 0; j < GH + 2; j++) {
        const row = Math.max(0, Math.min(GH - 1, j - 1)), lat = j === 0 ? Math.PI / 2 : j === GH + 1 ? -Math.PI / 2 : (.5 - (row + .5) / GH) * Math.PI;
        for (let i = 0; i <= GW; i++) { V[k++] = ((i + .5) / GW - .5) * 2 * Math.PI; V[k++] = lat; V[k++] = (i % GW + .5) / GW; V[k++] = (row + .5) / GH; }
      }
      meshBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
      gl.bufferData(gl.ARRAY_BUFFER, V, gl.STATIC_DRAW);
    }
    const t = newTex(gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);          // бројки се, не бои
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    return { tex: t };
  }
  const getMesh = src => (can3d && src ? cached(src, async () => buildMesh(await loadImg(src))) : Promise.resolve(null));
  const getImg = src => cached(src, async () => { const i = await loadImg(src); i.ok = true; if (cache.has(src)) cache.get(src).ok = true; return i; });
  // задржи ја само оваа соба и соседите; другото ослободи го
  function keepOnly(keys) {
    for (const [k, p] of [...cache]) if (!keys.has(k)) { cache.delete(k); p.then(m => { if (m && m.tex) gl.deleteTexture(m.tex); }); }
  }
  // декодирање настрана од главната нишка: без застој додека се движи камерата
  const decoded = async img => { try { return img.width > maxTex || !window.createImageBitmap ? img : await createImageBitmap(img); } catch { return img; } };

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
    if (walk) { stepWalk(now); if (walk) { cam.fade += (cam.fadeTo - cam.fade) * ease(0.12); draw(); raf = requestAnimationFrame(frame); return; } }
    const wa = way.a;
    way.a += (way.to - way.a) * ease(.06);
    if (way.to === 0 && way.a < .01) way.a = 0;
    if ((way.a || wa) && now - wayT > 30) { wayT = now; lastKey = ''; }                                  // патеката тече: 30 кадри во секунда се доволни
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
    if (walk) return;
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
    if (!drag || gyro || walk) return;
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
    if (step && walk) return e.preventDefault();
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
  function upload(img, room = here) {
    let src = img;
    if (img.width > maxTex) {                 // постар телефон: намали ја сликата за да собере
      const c = document.createElement('canvas');
      c.width = maxTex; c.height = maxTex / 2;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      src = c;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, room.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    if (img.close) img.close();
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

  const shut = img => { if (img && img.close) img.close(); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let firstLoad = true;
  // Оди од оваа соба во следната. Враќа true ако стигна, false ако нешто го прекина, null ако нема податоци за движење.
  function walkTo(o, last) {
    if (!SPIN_MS || !can3d || !here.depth || !here.spot || !o.depth || !o.door) return Promise.resolve(null);
    const path = doorPath(here.spot, o.spot, o.door), H = Math.atan2(path.ahead[0] - here.spot[0], here.spot[1] - path.ahead[1]) / R;
    const d1 = wrap(H - cam.yaw), port = canvas.clientWidth < canvas.clientHeight;
    const d2 = last ? Math.max(-100, Math.min(100, wrap(o.yaw - H))) : 0;
    return new Promise(done => {
      const w = walk = {
        A: here, B: null, a: 1, pos: [...here.spot, 0], path, done, tp: 0, moved: false, t0: performance.now(),
        yaw0: cam.yaw, d1, d2, pitch0: cam.pitch, pitch1: last ? o.pitch || 0 : -5, fov0: cam.fov, fov: Math.max(cam.fov, port ? 88 : 68),
        T1: 360 + Math.abs(d1) * 3.6, T2: (last ? 750 : 450) + path.len * 260 + Math.abs(d2) * 2.5,
      };
      way.to = way.a = 0;
      layer.classList.add('walking');
      // најдобрата слика што е веќе тука; вртењето кон вратата дава време за останатото
      const sharp = o.mid && getImg(o.mid), pick = async () => (sharp && await Promise.race([sharp, wait(w.T1 * .5).then(() => null)])) || (o.preview && await getImg(o.preview)) || await sharp;
      // бавна врска: знак за вчитување, а потоа обично претопување наместо замрзнат поглед
      const busy = on => { if (walk === w && opts.onLoading) opts.onLoading(on); };
      const slow = setTimeout(() => busy(true), w.T1 + 250), late = setTimeout(() => give(), w.T1 + 2500);
      const give = () => {
        clearTimeout(slow); clearTimeout(late);
        if (walk !== w) return;
        busy(false);
        walk = null; layer.classList.remove('walking'); lastKey = '';
        Object.assign(cam.to, { yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov });
        done(null);
      };
      const shape = Promise.race([getReal(w.A, o).catch(() => null), wait(w.T1 + 200).then(() => null)]);
      Promise.all([getMesh(o.depth), pick().then(i => i && decoded(i)), getMesh(w.A.depth), shape]).then(async ([mesh, img, own, form]) => {
        if (walk !== w) { shut(img); return clearTimeout(slow), clearTimeout(late); }
        if (!mesh || !img || !own) { shut(img); return give(); }
        clearTimeout(slow); clearTimeout(late); busy(false);
        for (const k of form ? form.keys : []) if (!real.ready(form.f, k)) {                  // по една во кадар, пред да тргнеме: без застој на првиот чекор
          real.cube(form.f, k);
          await new Promise(requestAnimationFrame);
          if (walk !== w) return shut(img);
        }
        w.A.mesh = own;
        const B = { id: o.id, tex: newTex(), mesh, spot: o.spot, depth: o.depth };
        upload(img, B);
        w.real = form;
        w.B = B;
      });
    });
  }
  // legs: соби меѓу оваа и следната (на пр. ходникот), ако немаат заедничка врата
  async function load(o) {
    const { src, preview, yaw = 0, pitch = 0, hotspots: hs = [], legs = [] } = o;
    const token = ++loadToken;
    stopWalk();
    going = false; settled = false;
    const now = () => token === loadToken;
    const busy = on => { if (now() && opts.onLoading) opts.onLoading(on); };
    if (firstLoad) {                                          // телефон исправен: поширок поглед
      firstLoad = false;
      cam.to.fov = cam.fov = canvas.clientWidth < canvas.clientHeight ? 96 : 74;
    }
    const enter = stale;                                       // прва соба од оваа прошетка: од црно, без стара слика
    way.door = null; way.a = way.to = 0;
    const fullP = getImg(src);
    if (!enter && o.door) {
      let ok = true;
      going = true;
      for (const leg of [...legs, o]) { ok = await walkTo(leg, leg === o); if (!now()) return; if (!ok) break; }
      going = false;
      if (ok) {
        idleSpin = false;
        if (gyro) gyro.base = null;
        setHotspots(hs);
        busy(false);
        arrive(o);
        const full = await fullP, bmp = full && await decoded(full);
        if (now() && bmp) { upload(bmp); lastKey = ''; } else shut(bmp);
        return;
      }
    }
    if (enter) { cam.fade = cam.fadeTo = 0; setHotspots([]); }
    const slow = setTimeout(() => busy(true), enter ? 0 : 250);
    const [prev] = await Promise.all([preview ? getImg(preview) : null, wait(enter ? 0 : 160)]);
    const first = prev || await fullP;
    clearTimeout(slow);
    if (!now()) return;
    if (!first) { busy(false); opts.onError && opts.onError(); return; }
    if (!enter) dissolve();
    stale = false;
    // растојанијата се вчитуваат зад сликата; потребни се дури за првата врата
    here.mesh = null; here.id = o.id; here.spot = o.spot; here.depth = SPIN_MS ? o.depth : null;
    way.door = null; way.a = way.to = 0;
    getMesh(here.depth).then(m => { if (now()) here.mesh = m; });
    upload(first);
    cam.yaw = cam.to.yaw = yaw; cam.pitch = cam.to.pitch = pitch;
    cam.to.fov = Math.max(cam.to.fov, canvas.clientWidth < canvas.clientHeight ? 88 : 68);
    cam.fov = cam.to.fov * 1.1;                                // мал „влез“ во собата
    if (!enter || (o.drop && SPIN_MS)) cam.fade = 1;
    cam.fadeTo = 1; cam.vel = 0; lastKey = '';
    if (enter && o.drop && SPIN_MS) {
      layer.classList.add('walking');
      walk = { drop: true, moved: false, A: here, B: null, t0: performance.now() + (o.dropDelay || 0), T: 1150, pitch1: pitch, fov: cam.to.fov, done: () => {} };
    }
    if (!spinT0) spinT0 = performance.now();
    if (gyro) gyro.base = null;
    setHotspots(hs);
    arrive(o);
    if (first !== prev) return busy(false);                    // веќе е во полна резолуција
    busy(true);
    const full = await fullP, bmp = full && await decoded(full);
    if (!now()) return shut(bmp);
    if (bmp) { upload(bmp); lastKey = ''; }
    busy(false);
  }
  // По доаѓање: тивко подготви ги соседните соби, за следната врата да се отвори веднаш
  function arrive(o) {
    settled = true;
    const near = o.near || [], keys = new Set([o.src, o.preview, o.depth, ...near.flatMap(n => [n.preview, n.depth, n.mid])]);
    keepOnly(keys);
    if (real) {
      const mine = new Set(near.map(n => doorName(o, n)));
      for (const [k, p] of [...doorTex]) if (!mine.has(k)) { doorTex.delete(k); p.then(t => t && gl.deleteTexture(t)); }
      if (nameOf(o)) real.only(nameOf(o)[1], new Set([nameOf(o)[2], ...near.map(n => (nameOf(n) || [])[2]), ...[...mine].map(k => k && k.slice(2))]));
    }
    const token = loadToken;
    opts.onArrive && opts.onArrive(o.id);
    if (token !== loadToken) return;                           // веднаш продолжуваме во следната соба
    setTimeout(async () => {
      const fetchAll = async kind => {
        for (const n of near) {
          if (token !== loadToken || (kind === 'mid' && saving())) return;
          if (n[kind]) await (kind === 'depth' ? getMesh(n.depth) : getImg(n[kind]));
        }
      };
      await fetchAll('depth'); await fetchAll('preview');
      // сè за одењето, по малку, за да нема застој кога ќе се допре врата
      for (const n of near) {
        if (token !== loadToken) return;
        const g = await getReal(o, n);
        for (const k of g ? g.keys : []) {
          do await wait(60); while (walk && token === loadToken);                              // влезот од планот уште трае
          if (token !== loadToken) return;
          real.cube(g.f, k);
        }
      }
      await fetchAll('mid');
    }, 900);
  }

  function setHotspots(list) {
    hotspots = list;
    spotEls.forEach(el => el.remove());
    spotEls = list.map(s => {
      const el = document.createElement('div');
      el.className = 'pano-spot';
      el.dataset.id = s.id;
      el.innerHTML = `<button type="button"><span class="ring"></span>${s.label}</button>`;
      const b = el.querySelector('button');
      b.addEventListener('pointerdown', e => e.stopPropagation());
      b.addEventListener('click', () => {
        opts.onHotspot && opts.onHotspot(s);
      });
      layer.appendChild(el);
      el._half = b.offsetWidth / 2;
      return el;
    });
  }

  // Телефонот може да ја ослободи графичката меморија (друга апликација, малку меморија)
  function onCtxLost(e) { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; loadToken++; going = false; stopWalk(); }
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
    pause: () => { loadToken++; going = false; stopWalk(); cancelAnimationFrame(raf); raf = 0; loadToken++; stale = true; opts.onLoading && opts.onLoading(false); },
    resume: () => { if (!raf && !held) raf = requestAnimationFrame(frame); },
    // додека е отворен формуларот, погледот мирува (вчитувањето продолжува)
    hold: on => { held = on; if (on) { cancelAnimationFrame(raf); raf = 0; } else if (!stale && !raf) raf = requestAnimationFrame(frame); },
    // патека на подот до врата: [x, y] во планот, или null
    showWay: d => {
      if (!d) { way.to = 0; return; }
      if (!here.spot || !here.mesh || walk || !settled || !SPIN_MS) return;
      const x = d[0] - here.spot[0], y = d[1] - here.spot[1], l = Math.hypot(x, y);
      way.door = [x / l, y / l, l]; way.to = 1;
    },
    get walking() { return !!walk || going; },
    get going() { return going; },
    get roomId() { return stale ? null : here.id; },
    get yaw() { return cam.yaw; },
    zoom: f => { zoomBy(f); markMoved(); },
    get gyroOn() { return !!gyro; },
  };
}
