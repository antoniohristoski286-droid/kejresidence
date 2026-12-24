'use strict';
/* =========================================================
   Кеј Резиденс — 2D/3D план на стан (WebGL, без библиотека)

   Целиот план е една слика на едно платно. Видеокартичката за секој
   пиксел знае што е најблиску (depth buffer), па нема треперење кога
   планот се врти меѓу 2D и 3D. Порано секоја страна на секој предмет
   беше посебен HTML слој, што прелистувачот не може стабилно да го подреди.

   Употреба:
     const p = Plan3D(canvas, { onFrame });      // null ако нема WebGL
     p.setScene({ boxes, floors, cx, cy, shadow }, scale);
     p.turn(rx, rz, ms);                          // ms = 0: веднаш
     p.pose({ rx, rz, cx, cy, scale });           // веднаш застани така (почеток на лет)
     p.fly({ ... }, ms, delay);                   // лет до таква положба; turn() секогаш враќа на целиот план
     p.project(x, y, z) → { x, y }                // CSS пиксели, за ознаките
     p.pick(px, py) → { x, y }                    // точка на подот под покажувачот
   Мерките се во метри, исто како во data.js.
   ========================================================= */

function Plan3D(canvas, opts = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const VS = `
    attribute vec3 pos; attribute vec4 col; attribute vec2 info;   // info: вид на под, реден број на соба
    uniform vec4 rot; uniform vec3 center; uniform vec2 view; uniform float scale;
    varying vec4 vCol; varying vec2 vInfo; varying vec2 vXY;
    void main() {
      vec3 p = pos - center;                                       // исти ротации како CSS rotateX() rotateZ()
      vec2 a = vec2(p.x * rot.z - p.y * rot.w, p.x * rot.w + p.y * rot.z);
      float y = a.y * rot.x - p.z * rot.y, z = a.y * rot.y + p.z * rot.x;
      gl_Position = vec4(vec2(a.x, -y) * scale / view * 2.0, -z / 40.0, 1.0);
      vCol = col; vInfo = info; vXY = pos.xy;
    }`;
  const FS = `
    #extension GL_OES_standard_derivatives : enable
    precision highp float;
    varying vec4 vCol; varying vec2 vInfo; varying vec2 vXY;
    uniform float hlRoom, hlAmt; uniform vec4 shadowBox;
    float line(float v, float period, float width) {               // фуга со мазен раб, без треперење
      float f = max(fwidth(v), 1e-4), d = abs(fract(v / period + 0.5) - 0.5) * period;
      return (1.0 - smoothstep(width * 0.5, width * 0.5 + f, d)) * min(1.0, width / f);
    }
    void main() {
      vec3 c = vCol.rgb; float a = vCol.a;
      if (vInfo.x > 2.5) {                                         // сенка под плочата
        vec2 q = abs(vXY - shadowBox.xy) - shadowBox.zw;
        a *= 1.0 - smoothstep(-0.55, 0.55, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
      } else if (vInfo.x > 1.5) {                                  // плочки
        c = mix(c, c * 0.88, max(line(vXY.x, 0.3, 0.012), line(vXY.y, 0.3, 0.012)));
      } else if (vInfo.x > 0.5) {                                  // паркет: штици со мала разлика во тон
        float row = floor(vXY.x / 0.19);
        float off = fract(sin(row * 12.9898) * 43758.5453) * 2.2, k = floor((vXY.y + off) / 2.2);
        c *= 0.965 + 0.06 * fract(sin(row * 78.233 + k * 37.719) * 24634.6345);
        c = mix(c, c * 0.86, max(line(vXY.x, 0.19, 0.012), line(vXY.y + off, 2.2, 0.012)));
      }
      if (vInfo.x < 2.5 && vInfo.x > 0.5 && abs(vInfo.y - hlRoom) < 0.5) c = mix(c, vec3(0.914, 0.627, 0.275), 0.34 * hlAmt);
      gl_FragColor = vec4(c * a, a);
    }`;
  let prog, buf, u, solid = 0, clear = 0, data = null, lost = false;
  const st = { rx: 0, rz: 0, scale: 40, cx: 0, cy: 0, shadow: [0, 0, 1, 1], hl: -1, amt: 0, amtTo: 0 };
  let raf = 0, anim = null, base = null;
  const KEYS = ['rx', 'rz', 'cx', 'cy'];

  function init() {
    gl.getExtension('OES_standard_derivatives');
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    [['pos', 3, 0], ['col', 4, 12], ['info', 2, 28]].forEach(([n, size, off]) => {
      const l = gl.getAttribLocation(prog, n);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, 36, off);
    });
    u = Object.fromEntries(['rot', 'center', 'view', 'scale', 'hlRoom', 'hlAmt', 'shadowBox'].map(n => [n, gl.getUniformLocation(prog, n)]));
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }
  if (!init()) return null;

  // '#rrggbb' или 'rgba(...)' (стаклото во data.js)
  const rgb = c => (c[0] === '#' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/[\d.]+/g).slice(0, 3).map(Number)).map(v => v / 255);
  // Колку е потемна секоја страна (светлината доаѓа од горе-лево)
  const SHADE = { top: 1, n: 0.96, s: 0.90, w: 0.93, e: 0.84 };

  function setScene(scene, scale) {
    const A = [], B = [];                                          // непроѕирно, проѕирно
    const quad = (out, p, c, alpha, kind = 0, room = -1) => {
      for (const i of [0, 1, 2, 0, 2, 3]) out.push(...p[i], ...c, alpha, kind, room);
    };
    const [sx, sy, sw, sh] = scene.shadow;
    st.shadow = [sx + sw / 2, sy + sh / 2, sw / 2, sh / 2];
    const m = 0.8, zs = -0.45;
    quad(B, [[sx - m, sy - m, zs], [sx + sw + m, sy - m, zs], [sx + sw + m, sy + sh + m, zs], [sx - m, sy + sh + m, zs]], [0.27, 0.2, 0.12], 0.3, 3);
    const nShadow = B.length;
    scene.floors.forEach((f, i) => quad(A, [[f.x, f.y, 0], [f.x + f.w, f.y, 0], [f.x + f.w, f.y + f.d, 0], [f.x, f.y + f.d, 0]], rgb(f.color), 1, f.tiles ? 2 : 1, i));
    scene.boxes.forEach((b, n) => {
      const glass = b.cls === 'glass', out = glass ? B : A, al = glass ? 0.42 : 1;
      // Мебел што се допира дели иста рамнина: секој предмет е помал за дел од милиметар, па редоследот е секогаш ист
      const e = b.cls === 'wall' || glass ? 0 : 0.0004 * (1 + n % 9);
      const x0 = b.x + e, y0 = b.y + e, x1 = b.x + b.w - e, y1 = b.y + b.d - e, z0 = b.z0 || 0, z1 = z0 + b.h - e;
      const side = rgb(b.color), top = b.top ? rgb(b.top) : side, t = (c, k) => c.map(v => v * k);
      if (b.cls === 'round') {                                     // вистински цилиндар
        const N = 28, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
        const P = i => [mx + rx * Math.cos(2 * Math.PI * i / N), my + ry * Math.sin(2 * Math.PI * i / N)];
        for (let i = 0; i < N; i++) {
          const a = P(i), c = P(i + 1), k = 0.9 + 0.07 * Math.cos(2 * Math.PI * (i + 0.5) / N + 2.3);
          quad(out, [[...a, z0], [...c, z0], [...c, z1], [...a, z1]], t(side, k), al);
          quad(out, [[mx, my, z1], [...a, z1], [...c, z1], [mx, my, z1]], top, al);
        }
        return;
      }
      quad(out, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top, al);
      quad(out, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], t(side, SHADE.n), al);
      quad(out, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], t(side, SHADE.s), al);
      quad(out, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], t(side, SHADE.w), al);
      quad(out, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], t(side, SHADE.e), al);
    });
    // редослед: сенка, сè непроѕирно, па стакло
    data = new Float32Array([...B.slice(0, nShadow), ...A, ...B.slice(nShadow)]);
    solid = nShadow / 9 + A.length / 9;
    clear = B.length / 9 - nShadow / 9;
    base = { scale, cx: scene.cx, cy: scene.cy };
    Object.assign(st, base, { hl: -1, amt: 0, amtTo: 0 });
    upload();
    invalidate();
  }
  function upload() {
    if (!data || lost) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  }

  function draw() {
    if (lost || !data) { opts.onFrame && opts.onFrame(api); return; }     // ознаките остануваат на место
    const dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const R = Math.PI / 180;
    gl.uniform4f(u.rot, Math.cos(st.rx * R), Math.sin(st.rx * R), Math.cos(st.rz * R), Math.sin(st.rz * R));
    gl.uniform3f(u.center, st.cx, st.cy, 0);
    gl.uniform2f(u.view, w, h);
    gl.uniform1f(u.scale, st.scale);
    gl.uniform1f(u.hlRoom, st.hl);
    gl.uniform1f(u.hlAmt, st.amt);
    gl.uniform4f(u.shadowBox, ...st.shadow);
    gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 6);          // сенка
    gl.depthMask(true); gl.drawArrays(gl.TRIANGLES, 6, solid - 6);
    gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, solid, clear);  // стакло
    opts.onFrame && opts.onFrame(api);
  }

  // Се црта само кога нешто се менува: не троши батерија кога планот мирува
  function tick(now) {
    raf = 0;
    let more = false;
    if (anim) {
      const t = Math.max(0, Math.min(1, (now - anim.t0) / anim.ms)), k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      for (const q of KEYS) st[q] = anim.a[q] + (anim.b[q] - anim.a[q]) * k;
      st.scale = anim.a.scale * Math.pow(anim.b.scale / anim.a.scale, k);        // рамномерно зумирање
      if (t < 1) more = true; else anim = null;
    }
    if (Math.abs(st.amtTo - st.amt) > 0.01) { st.amt += (st.amtTo - st.amt) * 0.2; more = true; } else st.amt = st.amtTo;
    draw();
    if (more) invalidate();
  }
  function invalidate() { if (!raf) raf = requestAnimationFrame(tick); }

  function turn(rx, rz, ms = 0) {
    fly({ rx, rz, ...base }, ms);
  }
  function pose(p) { anim = null; Object.assign(st, p); invalidate(); }
  function fly(p, ms, delay = 0) {
    if (ms <= 0) return pose(p);
    anim = { t0: performance.now() + delay, ms, a: { ...st }, b: { ...st, ...p } };
    invalidate();
  }
  function project(x, y, z = 0) {
    const R = Math.PI / 180, X = x - st.cx, Y = y - st.cy;
    const cz = Math.cos(st.rz * R), sz = Math.sin(st.rz * R);
    const px = X * cz - Y * sz, py = (X * sz + Y * cz) * Math.cos(st.rx * R) - z * Math.sin(st.rx * R);
    return { x: canvas.clientWidth / 2 + px * st.scale, y: canvas.clientHeight / 2 + py * st.scale };
  }
  function pick(px, py) {
    const R = Math.PI / 180, a = (px - canvas.clientWidth / 2) / st.scale, b = (py - canvas.clientHeight / 2) / st.scale / Math.cos(st.rx * R);
    const cz = Math.cos(st.rz * R), sz = Math.sin(st.rz * R);
    return { x: a * cz + b * sz + st.cx, y: -a * sz + b * cz + st.cy };
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; if (init()) { upload(); invalidate(); } });

  const api = {
    setScene, turn, pose, fly, project, get base() { return base; }, pick, redraw: invalidate,
    highlight(i) { if (i >= 0) st.hl = i; st.amtTo = i >= 0 ? 1 : 0; invalidate(); },
  };
  return api;
}
