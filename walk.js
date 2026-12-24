'use strict';
/* =========================================================
   Кеј Резиденс — одење низ врата (го користи pano.js)
   Вистинскиот облик на станот (img/walk/<тип>.bin), обоен од трите панорами
   што се најблиску до патот: собата од која излегуваме, самата врата и собата
   во која влегуваме. За секоја панорама знаеме што навистина гледа (коцка со
   растојанија), па ништо не се растегнува зад предметите.
   Датотеките ги прават tools/blender/export_mesh.py и bake_walk.py.
   ========================================================= */
function Walk3D(gl) {
  const DATA = window.WALK_DATA;
  if (!DATA || !window.DecompressionStream || !gl.getExtension('OES_element_index_uint') || !gl.getExtension('OES_standard_derivatives')) return null;
  const SIDE = 512, FAR = 64;
  const POS = `
    attribute vec3 a; uniform vec3 lo; uniform float size; uniform vec4 turn;      // turn: шарка (x, y) и cos, sin на вртењето
    vec3 at() { return lo + a * size; }
    vec3 swing(vec3 p) { vec2 q = p.xz - turn.xy; return vec3(turn.x + q.x * turn.z + q.y * turn.w, p.y, turn.y - q.x * turn.w + q.y * turn.z); }`;
  const VS = POS + `
    attribute vec3 c; uniform vec3 eye; uniform float yaw, pitch, tanHalf, aspect;
    varying vec3 vP, vS, vC; invariant gl_Position;
    void main() {
      vS = at(); vP = swing(vS); vC = c;
      vec3 p = vP - eye;
      float cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
      p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
      p = vec3(p.x, p.y * cp + p.z * sp, -p.y * sp + p.z * cp);
      gl_Position = vec4(p.x / (tanHalf * aspect), p.y / tanHalf, p.z * -1.0013342 - .0800534, -p.z);
    }`;
  const FS = `#extension GL_OES_standard_derivatives : enable
    precision highp float;
    varying vec3 vP, vS, vC;
    uniform vec3 eye, s0, s1, s2, g0, g1, g2, h0, h1, h2, on, gf, hf; uniform float fade;
    uniform sampler2D t0, t1, t2; uniform samplerCube d0, d1, d2;
    float near(samplerCube d, vec3 q, float L) { return step(L, dot(textureCube(d, q).rgb, vec3(1., 1. / 255., 1. / 65025.)) * 64.); }
    vec2 uv(vec3 d) { return vec2(atan(d.x, -d.z) / 6.283185307 + .5, .5 - asin(clamp(d.y, -1., 1.)) / 3.141592654); }
    // колку да ѝ веруваме на панорамата: ја гледа ли точката, и од сличен агол ли
    float trust(samplerCube d, vec3 q, vec3 n, vec3 view, float far) {
      float L = length(q); vec3 r = q / L;
      vec3 u = normalize(abs(r.y) < .9 ? vec3(r.z, 0., -r.x) : vec3(1., 0., 0.)), v = cross(r, u);
      float e = .0042, l = 1. - .004 - .0066 / max(abs(dot(n, r)), .06) , m = max(L * l, L - .3) - .015;
      float s = .25 * (near(d, r + (u + v) * e, m) + near(d, r + (u - v) * e, m) + near(d, r + (v - u) * e, m) + near(d, r - (u + v) * e, m));
      vec3 a = r - view;
      return max(smoothstep(.45, 1., s), .0002) * min(1., far / L) / (dot(a, a) + 1e-6);
    }
    // иста боја од секоја панорама: темните и светлите тонови се усогласуваат одделно
    vec3 even(vec3 c, vec3 g, vec3 h) { return c * mix(g, h, smoothstep(.5, .75, dot(c, vec3(1. / 3.)))); }
    void main() {
      vec3 V = vP - eye; float far = length(V); V /= far;
      vec3 n = normalize(cross(dFdx(vS), dFdy(vS)));
      vec3 a = vS - s0, b = vS - s1, c = vS - s2;
      float wa = on.x * trust(d0, a, n, V, far), wb = on.y * trust(d1, b, n, V, far), wc = on.z * trust(d2, c, n, V, far), wf = .02;
      vec3 k = even(vC, gf, hf) * wf;
      k += even(texture2D(t0, uv(normalize(a))).rgb, g0, h0) * wa;
      k += even(texture2D(t1, uv(normalize(b))).rgb, g1, h1) * wb;
      k += even(texture2D(t2, uv(normalize(c))).rgb, g2, h2) * wc;
      gl_FragColor = vec4(k / (wa + wb + wc + wf) * fade, 1.);
    }`;
  const DVS = POS + `
    uniform vec3 eye, X, Y, Z; varying vec3 vQ;
    void main() { vQ = swing(at()) - eye; vec3 p = vec3(dot(vQ, X), dot(vQ, Y), dot(vQ, Z)); gl_Position = vec4(p.xy, p.z * 1.0013342 - .0800534, p.z); }`;
  const DFS = `precision highp float; varying vec3 vQ;
    void main() { vec3 e = fract(min(length(vQ) / 64., .9999) * vec3(1., 255., 65025.)); e.xy -= e.yz / 255.; gl_FragColor = vec4(e, 1.); }`;
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }
    gl.bindAttribLocation(p, 0, 'a'); gl.bindAttribLocation(p, 1, 'c');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('walk', gl.getAttachedShaders(p).map(h => gl.getShaderInfoLog(h)).join()); return null; }
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  const main = program(VS, FS), deep = program(DVS, DFS);
  if (!main || !deep) return null;
  const fbo = gl.createFramebuffer(), rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SIDE, SIDE);

  // небо и поглед: голема коцка околу станот
  const sky = (() => {
    const b = new Uint16Array(8 * 6), col = new Uint8Array(b.buffer);
    for (let i = 0; i < 8; i++) { b[i * 6] = i & 1 ? 65535 : 0; b[i * 6 + 1] = i & 2 ? 65535 : 0; b[i * 6 + 2] = i & 4 ? 65535 : 0; col.fill(200, i * 12 + 8, i * 12 + 11); }
    const v = gl.createBuffer(), e = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array([0, 1, 3, 0, 3, 2, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 3, 7, 1, 7, 5]), gl.STATIC_DRAW);
    return { v, e };
  })();

  const flats = new Map();                                       // тип → { v, e, d } или ветување
  function flat(typ) {
    if (!DATA[typ]) return Promise.resolve(null);
    if (flats.has(typ)) return flats.get(typ);
    const p = (async () => {
      const d = DATA[typ], res = await fetch(`img/walk/${typ}.bin`);
      if (!res.ok) throw 0;
      const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      let at = 0;
      const read = (n, planes, put) => {
        let x = 0;
        for (let i = 0; i < n; i++) {
          let z = 0;
          for (let k = 0; k < planes; k++) z |= raw[at + k * n + i] << (8 * k);
          x += z & 1 ? -((z + 1) >> 1) : z >> 1;
          put(i, x);
        }
        at += n * planes;
      };
      const buf = new Uint16Array(d.v * 6), col = new Uint8Array(buf.buffer), idx = new Uint32Array(d.n);
      for (let c = 0; c < 3; c++) read(d.v, 3, (i, x) => { buf[i * 6 + c] = x; });
      for (let c = 0; c < 3; c++) read(d.v, 2, (i, x) => { col[i * 12 + 8 + c] = x; });
      read(d.n, 3, (i, x) => { idx[i] = x; });
      const v = gl.createBuffer(), e = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      return { typ, v, e, d, cubes: new Map() };
    })().catch(() => { if (flats.get(typ) === p) flats.delete(typ); return null; });
    flats.set(typ, p);
    return p;
  }
  function bind(v, e) {
    gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 12, 0);
    gl.vertexAttribPointer(1, 3, gl.UNSIGNED_BYTE, true, 12, 8);
  }
  const done = () => { gl.disableVertexAttribArray(1); gl.activeTexture(gl.TEXTURE0); };
  // Што гледа панорамата од своето место: растојание во сите шест насоки
  const FACES = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]];
  function cube(f, key) {
    if (f.cubes.has(key)) return f.cubes.get(key);
    const s = f.d.spots[key], t = gl.createTexture(), { u } = deep;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
    for (const [k, v] of [['MIN_FILTER', gl.NEAREST], ['MAG_FILTER', gl.NEAREST], ['WRAP_S', gl.CLAMP_TO_EDGE], ['WRAP_T', gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl['TEXTURE_' + k], v);
    for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, SIDE, SIDE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.useProgram(deep.p);
    bind(f.v, f.e);
    gl.uniform3fv(u.lo, f.d.min); gl.uniform1f(u.size, f.d.size); gl.uniform4f(u.turn, 0, 0, 1, 0);
    gl.uniform3f(u.eye, s.at[0], 0, s.at[1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.viewport(0, 0, SIDE, SIDE);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(1, 1, 1, 1);
    const open = key.includes('-') && key.includes('bath');       // панорамата на самата врата е без крило
    FACES.forEach(([X, Y, Z], i) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, t, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3fv(u.X, X); gl.uniform3fv(u.Y, Y); gl.uniform3fv(u.Z, Z);
      gl.drawElements(gl.TRIANGLES, open ? f.d.leaf : f.d.n, gl.UNSIGNED_INT, 0);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    done();
    f.cubes.set(key, t);
    return t;
  }
  // o: { f, keys: [од, врата, до], tex: [3], eye: [x, y], yaw, pitch, tanHalf, mix, door (0–1), fade }
  function draw(o) {
    const { f, keys, tex } = o, { u } = main, S = keys.map(k => f.d.spots[k]);
    const cubes = keys.map((k, i) => (tex[i] && S[i] ? cube(f, k) : null));
    gl.useProgram(main.p);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.clearColor(.8, .77, .73, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const [look, lit] = ['gain', 'light'].map(g => [0, 1, 2].map(c => Math.pow(S[0][g][c], 1 - o.mix) * Math.pow(S[2][g][c], o.mix)));
    const on = keys.map((k, i) => (cubes[i] ? 1 : 0)), any = cubes.find(Boolean), anyTex = tex.find(Boolean);
    for (let i = 0; i < 3; i++) {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i] || anyTex); gl.uniform1i(u['t' + i], i);
      gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubes[i] || any); gl.uniform1i(u['d' + i], 3 + i);
      const s = S[i] || S[0];
      gl.uniform3f(u['s' + i], s.at[0], 0, s.at[1]);
      gl.uniform3fv(u['g' + i], look.map((g, c) => g / s.gain[c])); gl.uniform3fv(u['h' + i], lit.map((g, c) => g / s.light[c]));
    }
    gl.uniform3fv(u.gf, look); gl.uniform3fv(u.hf, lit); gl.uniform3fv(u.on, on);
    gl.uniform3f(u.eye, o.eye[0], 0, o.eye[1]);
    gl.uniform1f(u.yaw, o.yaw); gl.uniform1f(u.pitch, o.pitch); gl.uniform1f(u.tanHalf, o.tanHalf); gl.uniform1f(u.aspect, gl.canvas.width / gl.canvas.height); gl.uniform1f(u.fade, o.fade);
    const part = (from, n) => gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from * 4);
    bind(f.v, f.e);
    gl.uniform3fv(u.lo, f.d.min); gl.uniform1f(u.size, f.d.size); gl.uniform4f(u.turn, 0, 0, 1, 0);
    // прво само длабочината: секој пиксел потоа се бои еднаш
    const bath = keys[1].includes('bath'), dir = [S[2].at[0] - S[0].at[0], S[2].at[1] - S[0].at[1]];
    const r = f.d.rot * Math.PI / 180, side = -Math.sin(r) * dir[0] - Math.cos(r) * dir[1] > 0 ? 1 : -1, th = bath ? side * o.door * 1.45 : 0;
    for (const pass of [0, 1]) {
      gl.colorMask(!!pass, !!pass, !!pass, !!pass);
      gl.uniform4f(u.turn, 0, 0, 1, 0);
      part(0, f.d.leaf);
      gl.uniform4f(u.turn, f.d.hinge[0], f.d.hinge[1], Math.cos(th), Math.sin(th));
      if (bath) gl.uniform3f(u.on, on[0], 0, on[2]);
      part(f.d.leaf, f.d.n - f.d.leaf);
      gl.uniform3fv(u.on, on);
    }
    bind(sky.v, sky.e);
    gl.uniform3f(u.lo, -30, -30, -30); gl.uniform1f(u.size, 60); gl.uniform4f(u.turn, 0, 0, 1, 0);
    part(0, 36);
    done();
  }
  function doorKey(typ, a, b) { const s = DATA[typ] && DATA[typ].spots; return s ? [`${a}-${b}`, `${b}-${a}`].find(k => s[k]) || null : null; }
  // во меморијата остануваат само овој стан и коцките за оваа соба и соседите
  function only(typ, keys) {
    for (const [t, p] of [...flats]) {
      if (t !== typ) flats.delete(t);
      p.then(f => {
        if (!f) return;
        for (const [k, c] of [...f.cubes]) if (t !== typ || !keys.has(k)) { gl.deleteTexture(c); f.cubes.delete(k); }
        if (t !== typ) { gl.deleteBuffer(f.v); gl.deleteBuffer(f.e); }
      });
    }
  }
  return { flat, cube, draw, doorKey, only, ready: (f, k) => f.cubes.has(k) };
}
