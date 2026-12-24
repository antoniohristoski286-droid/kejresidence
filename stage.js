'use strict';
/* =========================================================
   Кеј Резиденс — зградата како вистински простор (без библиотеки)

   Слоеви, од назад кон напред:
     1. небо и ридови  – панорама, на бесконечно растојание
     2. зграда, кеј, река – рендери од повеќе агли (tools/blender/tower.py)
     3. светла во становите – посебен рендер, се пали стан по стан
   Ден = посебен рендер на сонце; зајдисонце = основниот рендер; ноќ = истиот, затемнет, со ѕвезди.
   Златната линија околу кат (ring) се црта врз самата зграда, па ја следи и во одразот.
   Меѓу два рендерирани агли сликата се пресметува: за секој пиксел знаеме каде
   ја погодува зградата, па ја читаме истата точка од двата соседни рендери.

   Координати (метри, почеток во средината на зградата на ниво на кејот):
     X надесно, Y нагоре, Z кон реката. Камерата кружи: az = 0 право од реката.
   Мерките се исти како во tower.py. Ако се смени едното, смени го и другото.
   ========================================================= */

const TOWER = {
  floors: 11, fh: 3.1, z1: 4.2, water: -2.4,
  w: 29.6, depth: 11, cy: 4, quay: -11,
  // почеток на секој стан по фасадата (план-координати, од страната на B), ширина, и балконот
  units: { B: [0, 12], A: [12, 22], C: [22, 29.6] },
  cam: { d: 120, z: 9, halfW: 60, offX: 13, midY: 17.5 },
};

function Stage(canvas, opts) {
  const T = TOWER, C = T.cam, RAD = Math.PI / 180;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const M = opts.manifest;                       // { az: [...], w, h, plate: { yaw0, x0, x1, y0, y1 } }

  const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
  const FS = `
  precision highp float;
  uniform vec2 res, mid;            // пиксели; средина на кадарот (наклон)
  uniform float span;               // половина висина на кадарот (наклон)
  uniform float az, azA, azB, mixT, time, mood, dayK, lampK, dim, waveK;
  uniform vec4 ring;                // кат (почеток од 0), поминат пат во метри, јачина, јачина на главата
  uniform vec2 bgShift;
  uniform sampler2D envA, envB, lampA, lampB, dayA, dayB, plate, cells;
  uniform vec4 plateR;              // yaw0, yaw1, pitch0, pitch1 (степени)
  uniform float yaw0;
  const float D = ${C.d.toFixed(1)}, CZ = ${C.z.toFixed(1)}, TH = ${(C.halfW / C.d).toFixed(6)};
  const float HOFF = ${(C.offX / C.d).toFixed(6)}, VOFF = ${((C.midY - C.z) / C.d).toFixed(6)}, ASPECT = ${(M.w / M.h).toFixed(6)};
  const float ZF = ${(T.cy + .5).toFixed(2)}, HX = ${(T.w / 2).toFixed(2)}, ZB = ${(T.cy - T.depth).toFixed(2)};
  const float WATER = ${T.water.toFixed(2)}, ZQ = ${(T.cy - T.quay).toFixed(2)};
  const float Z1 = ${T.z1.toFixed(2)}, FH = ${T.fh.toFixed(2)};

  vec2 toFrame(vec3 P, float a) {                    // точка во светот -> uv во рендерот од агол a
    float s = sin(a), c = cos(a);
    vec3 v = P - vec3(D * s, CZ, D * c);
    float dep = dot(v, vec3(-s, 0., -c));
    vec2 q = vec2(dot(v, vec3(c, 0., -s)), v.y) / dep;
    return vec2((q.x - HOFF) / TH, (q.y - VOFF) / TH * ASPECT) * .5 + .5;
  }
  vec3 lin(vec3 c) { return c * c * (c * .305306011 + .682171111) + c * .012522878; }
  vec3 film(vec3 x) {                                // мека крива: светлите прозорци не изгоруваат
    x = max(vec3(0.), x);
    vec3 y = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14);
    return pow(clamp(y, 0., 1.), vec3(1. / 2.2));
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * .5 + noise(p * 2.1 + 3.7) * .27 + noise(p * 4.3 + 9.1) * .15 + noise(p * 8.9) * .08; }

  void main() {
    vec2 px = (gl_FragCoord.xy - .5 * res) / (.5 * res.y);
    vec2 q = mid + px * span;
    float s = sin(az), c = cos(az);
    vec3 F = vec3(-s, 0., -c), R = vec3(c, 0., -s), O = vec3(D * s, CZ, D * c);
    vec3 d = F + R * q.x + vec3(0., q.y, 0.);

    // небо и ридови
    float yaw = yaw0 - degrees(az) + degrees(atan(q.x)) + bgShift.x;
    float pit = degrees(atan(q.y, sqrt(1. + q.x * q.x))) + bgShift.y;
    vec3 bg = lin(texture2D(plate, vec2((yaw - plateR.x) / (plateR.y - plateR.x), (pit - plateR.z) / (plateR.w - plateR.z))).rgb);

    // каде ја погодува зградата (предна фасада, инаку страната, инаку истата рамнина)
    float tf = (ZF - O.z) / d.z;
    vec3 P = O + d * tf;
    float side = 0.;
    float sx = sign(P.x);                            // десна или лева страна, зависно од аголот
    if (abs(P.x) > HX && d.x * sx < -1e-4) {
      vec3 S = O + d * ((sx * HX - O.x) / d.x);
      if (S.z > ZB) { P = S; side = sx; }
      else P = O + d * ((ZB - O.z) / d.z);           // зад задниот раб: рамнина низ него, за работ да не се дуплира
    }
    // река: одразот е истата зграда, превртена; брановите ја лелеат
    float tw = d.y < -1e-5 ? (WATER - O.y) / d.y : 1e6;
    vec3 Wp = O + d * tw;
    float isW = step(Wp.z, 1e5) * step(ZQ, Wp.z) * step(0., -d.y);
    // кејот пред зградата: подот, па ѕидот до водата
    if (isW < .5 && P.y < 0.) {
      vec3 Q = O + d * ((ZQ - O.z) / d.z);           // оградата и ѕидот се на самиот раб
      P = Q.y < 1.15 ? Q : O + d * (-O.y / d.y);
    }
    float wx = 0.;
    if (isW > .5) {
      vec2 w = Wp.xz;
      float n = sin(w.x * .55 + time * .7 + sin(w.y * .8 - time * .5) * 1.3) + .6 * sin(w.x * 1.7 - w.y * 1.1 + time * 1.15);
      float m = sin(w.y * 1.35 + time * .9 + sin(w.x * .35 + time * .3) * 1.7) + .5 * sin(w.y * 3.1 - time * 1.4 + w.x * .8);
      wx = waveK * smoothstep(ZQ, ZQ + 8., Wp.z);
      P.x += n * .10 * wx; P.y += m * .26 * wx;
    }

    vec2 ua = toFrame(P, azA), ub = toFrame(P, azB);
    vec4 e = vec4(0.), dy = vec4(0.);
    if (dayK < 1.) e = mix(texture2D(envA, ua), texture2D(envB, ub), mixT);
    if (dayK > 0.) dy = mix(texture2D(dayA, ua), texture2D(dayB, ub), mixT);
    float ea = mix(e.a, dy.a, dayK);
    vec3 la = mix(lin(texture2D(lampA, ua).rgb), lin(texture2D(lampB, ub).rgb), mixT);

    // кој стан е овде: ред во табелата cells = кат, колона = B, A, C
    float py = isW > .5 ? 2. * WATER - P.y : P.y;
    float fl = floor((py - Z1) / FH), ux = HX - P.x;
    float col = side > .5 ? 0. : side < -.5 ? 2. : (ux < 12. ? 0. : (ux < 22. ? 1. : 2.));
    float uw = ux + .5 * d.x / d.z;                  // истата точка на самиот ѕид, зад балконите: до каде оди зградата
    float inside = step(0., fl) * step(fl, ${(T.floors - 1).toFixed(1)}) * max(abs(side), step(-.15, uw) * step(uw, HX * 2. + .15));
    vec4 cell = texture2D(cells, vec2((col + .5) / 4., (fl + .5) / 16.));
    float on = mix(1., cell.r * 2., inside), ff = fract((py - Z1) / FH);
    float hi = cell.g * inside * smoothstep(0., .022, ff) * smoothstep(1., .978, ff);   // мек раб горе и долу

    vec3 face = mix(lin(e.rgb) * mix(vec3(1.12, 1.08, 1.02), vec3(.13, .19, .33), mood), lin(dy.rgb) * (1.85 + .5 * isW) + vec3(.018, .040, .062) * isW, dayK);
    // небо на самрак: топло на хоризонтот, сино нагоре; ридовите остануваат зелени
    float up = smoothstep(9., 27., pit), isSky = smoothstep(.16, .42, dot(bg, vec3(.33)));
    vec3 skyC = mix(vec3(1.02, .74, .52), vec3(.36, .50, .74), up);
    vec3 back = bg * mix(vec3(.92, .98, .90), skyC, isSky) * 1.12;
    if (mood > 0.) {                                  // ноќ: темно сино небо, ѕвезди, слаб сјај над ридовите
      vec2 g = vec2(yaw, pit) * 2.6, id = floor(g);
      float st = step(.955, hash(id + 7.)), tw = .65 + .35 * sin(time * (.6 + hash(id) * 1.4) + hash(id + 2.) * 6.3);
      float star = st * tw * hash(id + 5.) * smoothstep(.16, .0, length(fract(g) - .5 - (vec2(hash(id + 1.), hash(id + 3.)) - .5) * .5)) * smoothstep(9., 17., pit);
      vec3 nsky = mix(vec3(.040, .062, .110), vec3(.007, .013, .034), smoothstep(5., 27., pit)) + star * vec3(.75, .82, 1.);
      back = mix(back, mix(bg * vec3(.050, .075, .125), nsky, isSky), mood);
    }
    if (dayK > 0.) {                                  // ден: сино небо со лесни облаци што полека пловат
      vec2 cq = vec2(yaw * .055 + time * .0035, pit * .15);
      float cl = smoothstep(.50, .86, fbm(cq + fbm(cq * 1.7) * .55)) * smoothstep(4., 13., pit) * .72;
      vec3 dsky = mix(mix(vec3(.55, .74, .92), vec3(.115, .285, .64), smoothstep(4., 30., pit)), vec3(1.02), cl);
      float lum = dot(bg, vec3(.33)), dayS = smoothstep(.075, .17, lum);               // тесен раб, без светол обрач околу ридовите
      vec3 hill = bg * min(1., .062 / max(lum, .001)) * vec3(3.7, 3.7, 2.3);
      back = mix(back, mix(hill, dsky, dayS), dayK);
    }
    float shade = 1. - dim * (1. - hi) * .55;
    vec3 col3 = mix(back, face, ea) * shade;
    col3 += la * lampK * on * (1. - dim * (1. - hi) * .8);
    // избраниот стан: малку повеќе светлина на фасадата, без рамки и боја
    col3 += (face * .16 + vec3(.012, .009, .005) * mood) * ea * hi * vec3(1.15, 1., .82);
    // златна линија што го обиколува катот: десен ѕид, фасада, лев ѕид, па зад зградата
    if (ring.z > 0.) {
      float dw = ZF - P.z, per = 2. * (2. * HX + ${T.depth.toFixed(1)});
      float s2 = side > .5 ? ${T.depth.toFixed(1)} - dw : side < -.5 ? ${T.depth.toFixed(1)} + 2. * HX + dw : ${T.depth.toFixed(1)} + clamp(uw, 0., 2. * HX);
      float behind = ring.y - s2, zb = Z1 + ring.x * FH, mpp = span * D / (.5 * res.y);
      float dl = min(abs(py - zb), abs(py - zb - FH)), lw = max(.05, mpp * .8);
      float drawn = smoothstep(0., .5, behind), head = drawn * exp(-max(behind, 0.) * .16) * ring.w;
      float body = max(abs(side), step(-.2, uw) * step(uw, 2. * HX + .2)) * step(ZB, P.z + .01);
      float core = smoothstep(lw + mpp, lw, dl), halo = exp(-dl * 2.6) * .16, wash = step(zb, py) * step(py, zb + FH) * .035;
      col3 += vec3(1.25, .80, .34) * ring.z * body * drawn * ((core * .55 + halo + wash) + head * (core * 1.7 + halo * 2.2));
    }
    // магла кај хоризонтот и потемни агли
    col3 = mix(col3, mix(mix(vec3(.50, .46, .43), vec3(.030, .044, .075), mood), vec3(.72, .82, .90), dayK), (1. - ea) * .16 * exp(-abs(pit) * .22));
    vec2 vg = gl_FragCoord.xy / res - .5;
    col3 *= 1. - dot(vg, vg) * .5;
    vec3 o = film(col3 * 1.12);
    gl_FragColor = vec4(o + (hash(gl_FragCoord.xy) - .5) / 255., 1.);
  }`;
  const sh = (t, src) => {
    const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x));
    return x;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(prog, 0, 'p');
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0);
  const U = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(prog, k))) });
  ['envA', 'envB', 'lampA', 'lampB', 'plate', 'cells', 'dayA', 'dayB'].forEach((n, i) => gl.uniform1i(U[n], i));
  gl.uniform4f(U.plateR, M.plate.x0, M.plate.x1, M.plate.y0, M.plate.y1);
  gl.uniform1f(U.yaw0, M.plate.yaw0);

  // ---------- текстури ----------
  function makeTex(src, filter = gl.LINEAR) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (src instanceof Uint8Array) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const loadImg = s => new Promise((ok, bad) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = bad; i.src = s; });

  const n = M.az.length;
  // Три вида слики за секој агол: env (зајдисонце и ноќ), day (сонце), lamp (светла). Се симнува само тоа што се гледа.
  const LAYERS = ['env', 'day', 'lamp'];
  const frames = Object.fromEntries(LAYERS.map(l => [l, M.az.map(() => ({ tex: null, big: false, used: 0, img: null, p: null, fails: 0 }))]));
  const url = (i, kind, size) => `${opts.base}${size}/${kind}-${String(i).padStart(2, '0')}.webp?v=${M.v || 1}`;
  const KEEP = opts.keep || 9;                   // колку агли од секој вид држиме во графичката меморија
  let clock = 0;
  function fetchFrame(l, i, size = 's') {
    const f = frames[l][i];
    // ако сликата ја нема: уште два обида со пауза, па се користи најблискиот агол
    const failed = key => () => { f.bad = key === 'p'; if (++f.fails < 3) setTimeout(() => { f[key] = null; dirty = 2; }, 1500 * f.fails); };
    if (size === 's') return f.p || (f.p = loadImg(url(i, l, 's')).then(a => { f.img = a; dirty = 2; }).catch(failed('p')));
    // x = најголемата слика; ја има само почетниот агол и само за големи екрани
    const big = l !== 'lamp' && opts.large && (M.x || []).includes(i) ? 'x' : 'l';
    return f.pb || (f.pb = loadImg(url(i, l, big)).then(a => { f.imgL = a; dirty = 2; }).catch(failed('pb')));
  }
  function ensure(l, i, sharp) {                 // врати ја текстурата, ако сликата е стигната
    const f = frames[l][i];
    f.used = ++clock;
    if (!f.tex && f.img) { f.tex = makeTex(f.img); f.big = false; evict(l); }
    if (sharp && f.tex && !f.big && f.imgL) { gl.deleteTexture(f.tex); f.tex = makeTex(f.imgL); f.imgL = null; f.big = true; for (const g of frames[l]) if (g !== f && g.big) drop(g); }
    return !!f.tex;
  }
  function drop(f) { if (f.tex) gl.deleteTexture(f.tex); f.tex = null; if (f.big) f.pb = null; f.big = false; }
  function evict(l) {
    const live = frames[l].filter(f => f.tex).sort((a, b) => a.used - b.used);
    while (live.length > KEEP) drop(live.shift());
  }
  const need = () => (V.day <= 0 ? ['env', 'lamp'] : V.day >= 1 ? ['day', 'lamp'] : LAYERS);

  // ---------- состојба ----------
  const V = { az: M.az[M.start], x: 0, y: 0, span: .2, mood: 0, day: 0, ring: [0, 0, 0, 0], lamp: 0, dim: 0, bx: 0, by: 0 };
  const cells = new Float32Array(33).fill(0), cellTo = new Float32Array(33).fill(0), hi = new Float32Array(33), hiTo = new Float32Array(33);
  const cellPx = new Uint8Array(4 * 16 * 4);
  const cellTex = makeTex(cellPx, gl.NEAREST);
  const col = { B: 0, A: 1, C: 2 };
  let dirty = 2, raf = 0, last = 0, held = false, shown = false, slow = 0, dprCap = Math.min(devicePixelRatio || 1, opts.maxDpr || 2);
  let waves = opts.waves !== false, plateTex = null, holdT = 0, sharpT = 0, sharpFor = '', dead = false;

  function resize() {
    const w = Math.round(canvas.clientWidth * dprCap), h = Math.round(canvas.clientHeight * dprCap);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; dirty = 2; }
  }
  // Точка од планот (x, y, висина) -> CSS пиксели на екранот
  function project(px, py, z) {
    const X = T.w / 2 - px, Z = T.cy - py, a = V.az * RAD, s = Math.sin(a), c = Math.cos(a);
    const vx = X - C.d * s, vy = z - C.z, vz = Z - C.d * c, dep = -vx * s - vz * c;
    const qx = (vx * c - vz * s) / dep, qy = vy / dep, H = canvas.clientHeight, k = H / 2 / V.span;
    return { x: canvas.clientWidth / 2 + (qx - V.x) * k, y: H / 2 - (qy - V.y) * k, k: k / dep };
  }
  // Точка од планот -> насока од камерата (тангенс), за дадено az
  function tan(px, py, z, deg) {
    const X = T.w / 2 - px, Z = T.cy - py, a = deg * RAD, s = Math.sin(a), c = Math.cos(a);
    const vx = X - C.d * s, vz = Z - C.d * c, dep = -vx * s - vz * c;
    return [(vx * c - vz * s) / dep, (z - C.z) / dep];
  }
  // CSS пиксел -> { floor, type } или null
  function pick(x, y) {
    const H = canvas.clientHeight, k = V.span / (H / 2), qx = V.x + (x - canvas.clientWidth / 2) * k, qy = V.y - (y - H / 2) * k;
    const a = V.az * RAD, s = Math.sin(a), c = Math.cos(a), O = [C.d * s, C.z, C.d * c], d = [-s + c * qx, qy, -c - s * qx];
    let t = (T.cy + .5 - O[2]) / d[2], P = O.map((o, i) => o + d[i] * t), side = 0;
    const sx = Math.sign(P[0]);
    if (Math.abs(P[0]) > T.w / 2 && d[0] * sx < -1e-4) {
      t = (sx * T.w / 2 - O[0]) / d[0];
      const S = O.map((o, i) => o + d[i] * t);
      if (S[2] < T.cy + .5 && S[2] > T.cy - T.depth) { P = S; side = sx; }
    }
    const px = T.w / 2 - P[0], f = Math.floor((P[1] - T.z1) / T.fh) + 1;
    if (f < 1 || f > T.floors || (!side && (px < -.6 || px > T.w + .6))) return null;
    return { floor: f, type: side > 0 ? 'B' : side < 0 ? 'C' : px < 12 ? 'B' : px < 22 ? 'A' : 'C', y: P[1] };
  }

  function draw(now) {
    // двата соседни агли што се веќе стигнати
    let i = 0;
    while (i < n - 2 && M.az[i + 1] <= V.az) i++;
    let j = Math.min(i + 1, n - 1), t = (V.az - M.az[i]) / (M.az[j] - M.az[i] || 1);
    t = Math.max(0, Math.min(1, t));
    if (t < .001) { j = i; t = 0; } else if (t > .999) { i = j; t = 0; }
    const L = need(), all = (k, sharp) => L.map(l => ensure(l, k, sharp)).every(Boolean);
    for (const l of L) { fetchFrame(l, i); if (j !== i) fetchFrame(l, j); }
    const rest = i === j;
    let okA = all(i, rest), okB = j === i ? okA : all(j, false);
    if (!okA && !okB) {                          // ништо уште: најблискиот што го имаме
      let b = -1;
      for (let k = 0; k < n; k++) if (L.every(l => frames[l][k].img) && (b < 0 || Math.abs(M.az[k] - V.az) < Math.abs(M.az[b] - V.az))) b = k;
      if (b < 0 || !all(b)) return false;
      i = j = b; t = 0;
    } else if (!okA) { i = j; t = 0; } else if (!okB) { j = i; t = 0; }
    // мазен премин меѓу слики, побрз околу средината: помалку двојни рабови
    const m = t * t * (3 - 2 * t);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.res, canvas.width, canvas.height);
    gl.uniform2f(U.mid, V.x, V.y);
    gl.uniform1f(U.span, V.span);
    gl.uniform1f(U.az, V.az * RAD); gl.uniform1f(U.azA, M.az[i] * RAD); gl.uniform1f(U.azB, M.az[j] * RAD); gl.uniform1f(U.mixT, m);
    gl.uniform1f(U.time, now / 1000 % 3600);
    gl.uniform1f(U.mood, V.mood); gl.uniform1f(U.dayK, V.day); gl.uniform4f(U.ring, ...V.ring); gl.uniform1f(U.lampK, V.lamp); gl.uniform1f(U.dim, V.dim);
    gl.uniform1f(U.waveK, waves ? 1 : 0);
    gl.uniform2f(U.bgShift, V.bx, V.by);
    for (let k = 0; k < 33; k++) {
      const o = (k % 3) * 4 + Math.floor(k / 3) * 16;
      cellPx[o] = Math.min(255, cells[k] * 127.5); cellPx[o + 1] = hi[k] * 255; cellPx[o + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, cellTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, cellPx);
    // видот што не се гледа добива соседна слика: шејдерот не ја чита
    const T0 = (l, k) => (frames[l][k].tex || frames.lamp[k].tex);
    bind(0, T0('env', i)); bind(1, T0('env', j)); bind(2, T0('lamp', i)); bind(3, T0('lamp', j)); bind(4, plateTex);
    bind(6, T0('day', i)); bind(7, T0('day', j));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const soft = rest && L.length === 2 ? L.filter(l => !frames[l][i].big) : [], want = soft.length ? soft.join() + i : '';   // острата слика дури кога сцената ќе застане
    if (want !== sharpFor) { sharpFor = want; clearTimeout(sharpT); if (want) sharpT = setTimeout(() => soft.forEach(l => fetchFrame(l, i, 'l')), 180); }
    return true;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(50, now - last || 16); last = now;
    resize();
    if (opts.onTick && opts.onTick(V, dt, now)) dirty = 2;
    const k = 1 - Math.exp(-dt / 160);
    for (let c2 = 0; c2 < 33; c2++) {
      const a = cellTo[c2] - cells[c2], b = hiTo[c2] - hi[c2];
      if (Math.abs(a) > .003) { cells[c2] += a * k; dirty = 2; } else cells[c2] = cellTo[c2];
      if (Math.abs(b) > .003) { hi[c2] += b * k * 1.6; dirty = 2; } else hi[c2] = hiTo[c2];
    }
    // мирна река на 30 слики во секунда е доволно; сè друго само кога нешто се менува
    const water = waves && now - (loop.w || 0) > 30;
    if (!dirty && !water) return;
    loop.w = now;
    const ok = plateTex && draw(now);
    if (ok) {
      if (dirty) dirty--;
      if (!shown) { shown = true; opts.onReady && opts.onReady(); }
      opts.onDraw && opts.onDraw(V);
      // послаб уред: прво помала резолуција, па мирна вода
      slow = dt > 42 ? slow + 1 : Math.max(0, slow - .5);
      if (slow > 24) { slow = 0; if (dprCap > 1.1) dprCap = Math.max(1, dprCap * .75); else waves = false; }
    }
  }
  const start = () => { if (!raf && !held && !dead) { last = 0; dirty = 2; raf = requestAnimationFrame(loop); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  // прво аголот со кој се отвора, потоа соседите нанадвор
  const boot = () => Promise.all([loadImg(`${opts.base}plate.webp?v=${M.v || 1}`).then(i => { plateTex = makeTex(i); }), ...need().map(l => fetchFrame(l, M.start))]).then(() => { if (need().some(l => !frames[l][M.start].img)) throw new Error('stage'); dirty = 2; });
  async function preload() {
    if (navigator.connection && navigator.connection.saveData) return;
    const from = M.az.indexOf(api.nearest(V.az));
    for (let r = 0; r < n; r++) for (const i of [from + r, from - r]) if (i >= 0 && i < n) await Promise.all(need().map(l => fetchFrame(l, i)));
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; stop(); });
  canvas.addEventListener('webglcontextrestored', () => opts.onLost && opts.onLost());
  // сликите за друго доба од денот, за моменталниот агол: преминот почнува дури кога се стигнати
  const ready = l => {
    const i = M.az.indexOf(api.nearest(V.az)), f = frames[l][i];
    if (f.bad && !f.img) Object.assign(f, { p: null, fails: 0, bad: false });      // нов обид на барање
    return fetchFrame(l, i).then(() => !!f.img);
  };
  boot().then(() => { opts.onBoot && opts.onBoot(); }, () => opts.onFail && opts.onFail());
  start();

  const api = {
    V, canvas, project, tan, pick, preload, ready, hasDay: !!M.day,
    get azs() { return M.az; },
    nearest: a => M.az.reduce((b, x) => (Math.abs(x - a) < Math.abs(b - a) ? x : b)),
    light: (f, t, v) => { cellTo[(f - 1) * 3 + col[t]] = v; },
    glow: (f, t, v) => { hiTo[(f - 1) * 3 + col[t]] = v; },
    touch: () => { dirty = 2; },
    // true = мирувај; 'soon' = доврши го движењето (влез во стан), па мирувај
    hold: on => {
      clearTimeout(holdT);
      if (on === 'soon') holdT = setTimeout(() => { held = true; stop(); }, 1100);
      else { held = on; if (on) stop(); else start(); }
    },
  };
  return api;
}
