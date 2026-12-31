/* Глобус на WebGL: кадр считается на видеоускорителе, поэтому вращение остаётся плавным */
'use strict';
const Globe = (() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const G = { rot: [-45, -35, 0], zoom: 1, w: 0, h: 0, dpr: 1, offX: 0, offY: 0, moving: false,
    sel: null, good: null, bad: null, learned: new Set(), onTap: null, countries: [], theme: 'dark' };
  const hex = (h, a = 1) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255, a];
  const PAL = {
    dark: { sea0: '#132b55', sea1: '#060d22', land: '#48609a', terr: '#354571', line: ['#b9ccff', .42], grat: ['#8caeff', .11], glow: ['#5a9cff', .5], learned: '#1f7d71', sel: '#4a8dff', bad: '#e0605a', good: '#25bd6b', crimea: '#ffb454', dot: '#dbe6ff', edge: .55, stars: 1 },
    light: { sea0: '#d8eaff', sea1: '#9fc1ee', land: '#fdfdfb', terr: '#e3e9f4', line: ['#27427a', .38], grat: ['#2a569b', .15], glow: ['#5b8fe0', .34], learned: '#8ad8c9', sel: '#3672ee', bad: '#ee6a61', good: '#2bb566', crimea: '#c46a00', dot: '#1d2b4c', edge: .86, stars: 0 } };

  /* ---------- разбор файла сетки ---------- */
  function parse(buf) {
    const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
    const view = (T, [at, len]) => new T(buf, base + at, len);
    return { meta: head.meta, chunks: head.chunks.map(c => ({ pos: view(Int16Array, c.pos), idx: view(Uint8Array, c.idx), tri: view(Uint16Array, c.tri) })), lines: view(Int16Array, head.lines) };
  }

  /* ---------- шейдеры ---------- */
  const ROT = `uniform vec3 uRot; uniform vec2 uC, uRes; uniform float uR;
    vec3 rot(vec2 ll){ float a = radians(ll.x / 180.0) + uRot.x, b = radians(ll.y / 180.0), cb = cos(b);
      vec3 p = vec3(cos(a) * cb, sin(a) * cb, sin(b));
      return vec3(p.x * uRot.y - p.z * uRot.z, p.y, p.z * uRot.y + p.x * uRot.z); }
    vec2 scr(vec3 v){ return uC + uR * v.yz; }
    vec4 clip(vec2 s){ return vec4(s / uRes * 2.0 - 1.0, 0.0, 1.0); }`;
  const SRC = {
    sea: [`attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`,
      `#extension GL_OES_standard_derivatives : enable
      precision highp float; uniform vec3 uRot; uniform vec2 uC; uniform float uR, uStars; uniform vec4 uSea0, uSea1, uGrat, uGlow;
      float gridline(float deg, float step){ float d = abs(mod(deg + step * 0.5, step) - step * 0.5); float w = min(fwidth(deg) * 0.9, 1.2); return 1.0 - smoothstep(0.0, w, d); }
      void main(){
        vec2 p = (gl_FragCoord.xy - uC) / uR; float r = length(p);
        if (r > 1.0) { float g = clamp((1.17 - r) / 0.17, 0.0, 1.0); float a = uGlow.a * g * g; gl_FragColor = vec4(uGlow.rgb * a, a); return; }
        float d = sqrt(1.0 - r * r);
        vec3 sea = mix(uSea1.rgb, uSea0.rgb, clamp(1.0 - length(p - vec2(-0.35, 0.4)) / 1.45, 0.0, 1.0));
        float x = d * uRot.y + p.y * uRot.z, z = p.y * uRot.y - d * uRot.z, y = p.x;
        float lat = degrees(asin(clamp(z, -1.0, 1.0))), lon = degrees(atan(y, x) - uRot.x);
        float m = gridline(lat, 15.0);
        if (abs(lat) < 75.0) m = max(m, gridline(lon, 15.0));
        sea = mix(sea, uGrat.rgb, m * uGrat.a);
        float aa = clamp((1.0 - r) * uR, 0.0, 1.0);
        float ga = uGlow.a * (1.0 - aa);
        gl_FragColor = vec4(sea * aa + uGlow.rgb * ga, aa + ga);
      }`],
    land: [`attribute vec2 aLL; attribute float aId; varying float vId, vD; ${ROT}
      void main(){ vec3 v = rot(aLL); vD = v.x; vId = aId; gl_Position = clip(scr(v)); }`,
      `precision mediump float; varying float vId, vD; uniform sampler2D uPal; uniform float uPick, uEdge, uCrimea, uStripe; uniform vec4 uMark;
      void main(){
        if (vD < 0.0) discard;
        float id = floor(vId + 0.5);
        if (uPick > 0.5) { gl_FragColor = vec4(id / 255.0, 0.0, 0.0, 1.0); return; }
        vec3 c = texture2D(uPal, vec2((id + 0.5) / 256.0, 0.5)).rgb;
        if (id == uCrimea && mod(gl_FragCoord.x + gl_FragCoord.y, uStripe) < uStripe * 0.4) c = uMark.rgb;
        gl_FragColor = vec4(c * mix(uEdge, 1.0, smoothstep(0.0, 0.7, vD)), 1.0);
      }`],
    line: [`attribute vec4 aSeg; attribute vec2 aCorner; uniform mediump float uW; varying float vD, vS; ${ROT}
      void main(){ vec3 a = rot(aSeg.xy), b = rot(aSeg.zw); vec2 sa = scr(a), sb = scr(b), t = sb - sa;
        float l = length(t); t = l > 0.001 ? t / l : vec2(1.0, 0.0); vec2 n = vec2(-t.y, t.x);
        vD = mix(a.x, b.x, aCorner.x); vS = aCorner.y * (uW * 0.5 + 0.7);
        gl_Position = clip(mix(sa, sb, aCorner.x) + n * vS + t * (aCorner.x * 2.0 - 1.0) * uW * 0.3); }`,
      `precision mediump float; varying float vD, vS; uniform vec4 uCol; uniform mediump float uW;
      void main(){ if (vD < 0.02) discard; float a = uCol.a * clamp(uW * 0.5 + 0.6 - abs(vS), 0.0, 1.0) * smoothstep(0.02, 0.25, vD);
        gl_FragColor = vec4(uCol.rgb * a, a); }`],
    dot: [`attribute vec2 aP; attribute float aS, aRing; attribute vec4 aC; uniform vec2 uRes; varying vec4 vC; varying float vRing, vS;
      void main(){ vC = aC; vRing = aRing; vS = aS; gl_PointSize = aS; gl_Position = vec4(aP / uRes * 2.0 - 1.0, 0.0, 1.0); }`,
      `precision mediump float; varying vec4 vC; varying float vRing, vS;
      void main(){ float r = length(gl_PointCoord - 0.5) * vS, R = vS * 0.5;
        float a = clamp(R - r, 0.0, 1.0); if (vRing > 0.0) a *= clamp(r - (R - vRing), 0.0, 1.0);
        a *= vC.a; gl_FragColor = vec4(vC.rgb * a, a); }`] };

  /* ---------- отрисовщик: один на карту, второй для маленьких глобусов ---------- */
  function Renderer(canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return null;
    const inst = gl.getExtension('ANGLE_instanced_arrays');
    if (!inst || !gl.getExtension('OES_standard_derivatives')) return null;
    let P, mesh, buffers, palTex, pickFB, palKey = '';
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const buf = (data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; };
    function setup() {
      P = {}; palKey = '';
      for (const [name, [v, f]] of Object.entries(SRC)) {
        const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, v)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
        const u = {}, a = {};
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
        P[name] = { p, u, a };
      }
      palTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, palTex);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      const fbTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, fbTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      pickFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, pickFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fbTex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      buffers = { quad: buf(new Float32Array([-1, -1, 3, -1, -1, 3])), corner: buf(new Float32Array([0, -1, 0, 1, 1, -1, 1, 1])), dots: gl.createBuffer() };
      if (mesh) upload(mesh);
    }
    function upload(m) {
      mesh = m; palKey = '';
      buffers.chunks = m.chunks.map(c => ({ pos: buf(c.pos), idx: buf(c.idx), tri: buf(c.tri, gl.ELEMENT_ARRAY_BUFFER), n: c.tri.length }));
      buffers.lines = buf(m.lines);
      buffers.nLines = m.lines.length / 4;
    }
    function use(name) {
      const pr = P[name]; gl.useProgram(pr.p);
      for (let i = 0; i < 8; i++) { gl.disableVertexAttribArray(i); inst.vertexAttribDivisorANGLE(i, 0); }
      return pr;
    }
    function attr(pr, name, buffer, size, type = gl.FLOAT, stride = 0, offset = 0, divisor = 0) {
      const at = pr.a[name]; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, type, false, stride, offset); inst.vertexAttribDivisorANGLE(at, divisor);
    }
    function view(pr, v) {
      const lam = v.rot[0] * Math.PI / 180, phi = v.rot[1] * Math.PI / 180;
      gl.uniform3f(pr.u.uRot, lam, Math.cos(phi), Math.sin(phi));
      if (pr.u.uC) gl.uniform2f(pr.u.uC, v.cx, v.h - v.cy);
      if (pr.u.uR) gl.uniform1f(pr.u.uR, v.R);
      if (pr.u.uRes) gl.uniform2f(pr.u.uRes, v.w, v.h);
    }
    function palette(pal, state) {
      const key = JSON.stringify([pal.land, state.sel, state.good, state.bad, state.own, state.ownColor, [...state.learned]]);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, palTex);
      if (key === palKey) return; palKey = key;
      const data = new Uint8Array(256 * 4);
      mesh.meta.forEach((m, i) => {
        let c = m.c || m.crimea ? pal.land : pal.terr;
        if (m.c) {
          if (state.learned.has(m.c)) c = pal.learned;
          if (m.c === state.own) c = state.ownColor;
          if (m.c === state.sel) c = pal.sel;
          if (m.c === state.bad) c = pal.bad;
          if (m.c === state.good) c = pal.good;
        }
        data.set(hex(c).map(x => Math.round(x * 255)), i * 4);
      });
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    function land(v, pal, pick) {
      const pr = use('land'); view(pr, v);
      gl.uniform1f(pr.u.uPick, pick ? 1 : 0); gl.uniform1i(pr.u.uPal, 0); gl.uniform1f(pr.u.uEdge, pal.edge);
      gl.uniform1f(pr.u.uCrimea, mesh.meta.findIndex(m => m.crimea)); gl.uniform1f(pr.u.uStripe, Math.round(7 * v.dpr)); gl.uniform4fv(pr.u.uMark, hex(pal.crimea));
      for (const c of buffers.chunks) {
        attr(pr, 'aLL', c.pos, 2, gl.SHORT); attr(pr, 'aId', c.idx, 1, gl.UNSIGNED_BYTE);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.tri); gl.drawElements(gl.TRIANGLES, c.n, gl.UNSIGNED_SHORT, 0);
      }
    }
    function draw(v, pal, state, dots = []) {
      if (!mesh || gl.isContextLost()) return;
      canvas.width === v.w && canvas.height === v.h || (canvas.width = v.w, canvas.height = v.h);
      gl.viewport(0, 0, v.w, v.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (state.stars && pal.stars) drawDots(v, state.stars);
      let pr = use('sea'); view(pr, v);
      gl.uniform4fv(pr.u.uSea0, hex(pal.sea0)); gl.uniform4fv(pr.u.uSea1, hex(pal.sea1));
      gl.uniform4fv(pr.u.uGrat, hex(...pal.grat)); gl.uniform4fv(pr.u.uGlow, hex(...pal.glow));
      attr(pr, 'a', buffers.quad, 2); gl.drawArrays(gl.TRIANGLES, 0, 3);
      palette(pal, state); land(v, pal, false);
      pr = use('line'); view(pr, v);
      gl.uniform1f(pr.u.uW, (state.lineW || .8) * v.dpr); gl.uniform4fv(pr.u.uCol, hex(...pal.line));
      attr(pr, 'aCorner', buffers.corner, 2); attr(pr, 'aSeg', buffers.lines, 4, gl.SHORT, 0, 0, 1);
      inst.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, buffers.nLines);
      if (dots.length) drawDots(v, dots);
    }
    function drawDots(v, dots) {        // [x, y, размер, толщина кольца, r, g, b, a] в пикселях устройства
      const data = new Float32Array(dots.length * 8); dots.forEach((d, i) => { data.set(d, i * 8); data[i * 8 + 1] = v.h - d[1]; });
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.dots); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
      const pr = use('dot'); gl.uniform2f(pr.u.uRes, v.w, v.h);
      attr(pr, 'aP', buffers.dots, 2, gl.FLOAT, 32, 0); attr(pr, 'aS', buffers.dots, 1, gl.FLOAT, 32, 8);
      attr(pr, 'aRing', buffers.dots, 1, gl.FLOAT, 32, 12); attr(pr, 'aC', buffers.dots, 4, gl.FLOAT, 32, 16);
      gl.drawArrays(gl.POINTS, 0, dots.length);
    }
    function pick(v, pal, x, y) {       // какая страна под пальцем: рисуем один пиксель с номером страны
      gl.bindFramebuffer(gl.FRAMEBUFFER, pickFB); gl.viewport(-Math.floor(x), -Math.floor(v.h - y), v.w, v.h);
      gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, palTex);
      land(v, pal, true);
      const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return px[3] ? mesh.meta[px[0]] : null;
    }
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { setup(); draw2(); });
    let draw2 = () => {};
    setup();
    return { upload, draw, pick, canvas, onRestore: f => { draw2 = f; } };
  }

  /* ---------- карта ---------- */
  let cv, main, small, mesh110, raf = 0, anim = 0, stars = [];
  function init(canvas, countries, buf110) {
    cv = canvas; G.countries = countries; mesh110 = parse(buf110);
    main = Renderer(cv); if (!main) return false;
    main.upload(mesh110); main.onRestore(draw);
    bind(); new ResizeObserver(resize).observe(cv); resize(); return true;
  }
  function setDetail(buf50) { if (main) { main.upload(parse(buf50)); draw(); } }
  function theme(name) { G.theme = name; draw(); }

  function resize() {
    if (!cv || !cv.clientWidth) return;
    G.w = cv.clientWidth; G.h = cv.clientHeight; G.dpr = Math.min(devicePixelRatio || 1, 2);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    stars = Array.from({ length: 260 }, () => [rnd() * G.w * G.dpr, rnd() * G.h * G.dpr, (rnd() * 2.2 + 1) * G.dpr, 0, .82, .88, 1, .2 + rnd() * .65]);
    draw();
  }
  const radius = () => Math.min(G.w, G.h) * .42 * G.zoom;
  const center = () => [G.w / 2 + G.offX, G.h / 2 + G.offY];
  function project(lat, lon) {          // [x, y, глубина] в CSS-пикселях
    const a = (lon + G.rot[0]) * Math.PI / 180, b = lat * Math.PI / 180, f = G.rot[1] * Math.PI / 180, x = Math.cos(a) * Math.cos(b), y = Math.sin(a) * Math.cos(b), z = Math.sin(b);
    const R = radius(), [cx, cy] = center();
    return [cx + R * y, cy - R * (z * Math.cos(f) + x * Math.sin(f)), x * Math.cos(f) - z * Math.sin(f)];
  }
  const frame = () => { const d = G.dpr, [cx, cy] = center(); return { w: Math.round(G.w * d), h: Math.round(G.h * d), cx: cx * d, cy: cy * d, R: radius() * d, rot: G.rot, dpr: d }; };

  function draw() { if (!raf && main) raf = requestAnimationFrame(render); }
  function render() {
    raf = 0; if (!G.w || !cv.clientWidth) return;
    const pal = PAL[G.theme], d = G.dpr, dots = [];
    for (const k of G.countries) {
      const on = k.id === G.sel || k.id === G.good || k.id === G.bad;
      if (!(on && k.area < 30000) && !(k.area < 3000 && G.zoom >= 1.9)) continue;
      const [x, y, depth] = project(k.ll[0], k.ll[1]); if (depth < .08 || x < -20 || x > G.w + 20 || y < -20 || y > G.h + 20) continue;
      const col = hex(k.id === G.good ? pal.good : k.id === G.bad ? pal.bad : on ? pal.sel : G.learned.has(k.id) ? pal.learned : pal.dot);
      dots.push([x * d, y * d, (on ? 13 : 7.5) * d, 0, ...col]);
      if (on) dots.push([x * d, y * d, 28 * d, 2.5 * d, ...col]);
    }
    main.draw(frame(), pal, { sel: G.sel, good: G.good, bad: G.bad, learned: G.learned, stars, lineW: G.zoom > 2.5 ? 1 : .75 }, dots);
  }

  function hit(x, y) {
    const R = radius(), [cx, cy] = center();
    let best = null, bd = 22;
    for (const k of G.countries) {
      if (k.area >= 3000) continue;
      const [px, py, depth] = project(k.ll[0], k.ll[1]); if (depth < .08) continue;
      const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = k; }
    }
    if (best && bd < 10) return { id: best.id };
    if (Math.hypot(x - cx, y - cy) > R) return best ? { id: best.id } : null;
    const m = main.pick(frame(), PAL[G.theme], x * G.dpr, y * G.dpr); draw();
    if (!m) return best ? { id: best.id } : null;
    return m.c ? { id: m.c } : { note: m.n };
  }

  function stop() { cancelAnimationFrame(anim); anim = 0; }

  function bind() {
    const pts = new Map(); let down, moved = 0, pinch = 0, last, vel = [0, 0];
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const two = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    cv.addEventListener('pointerdown', e => {
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      stop(); pts.set(e.pointerId, pos(e));
      if (pts.size === 1) { down = { p: pos(e), t: performance.now() }; moved = 0; vel = [0, 0]; last = performance.now(); }
      else { pinch = two(); moved = 99; }
    });
    cv.addEventListener('pointermove', e => {
      const prev = pts.get(e.pointerId); if (!prev) return;
      const now = pos(e); pts.set(e.pointerId, now);
      if (pts.size > 1) { const d = two(); if (pinch) zoomBy(d / pinch, true); pinch = d; return; }
      const dx = now[0] - prev[0], dy = now[1] - prev[1]; moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 8) return;
      G.moving = true;
      const k = 57.3 / radius(), t = performance.now(), dt = Math.max(8, t - last); last = t;
      G.rot[0] += dx * k; G.rot[1] = Math.max(-85, Math.min(85, G.rot[1] - dy * k));
      vel = [dx * k / dt * 16, -dy * k / dt * 16]; draw();
    });
    const up = e => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size) { pinch = 0; return; }
      if (e.type === 'pointerup' && moved < 8 && performance.now() - down.t < 600) {
        const h = hit(...pos(e)); G.moving = false; if (h && G.onTap) G.onTap(h); return;
      }
      if (RM || performance.now() - last > 80) { G.moving = false; return; }
      let prevT = performance.now();
      const glide = now => {            // инерция не зависит от частоты кадров
        const steps = Math.min(4, Math.max(.25, (now - prevT) / 16.7)); prevT = now;
        const damp = Math.pow(.94, steps); vel[0] *= damp; vel[1] *= damp;
        G.rot[0] += vel[0] * steps; G.rot[1] = Math.max(-85, Math.min(85, G.rot[1] + vel[1] * steps));
        if (Math.hypot(...vel) > .03) anim = requestAnimationFrame(glide); else G.moving = false;
        draw();
      };
      anim = requestAnimationFrame(glide);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    let wt;
    cv.addEventListener('wheel', e => {
      e.preventDefault(); G.moving = true; zoomBy(Math.exp(-e.deltaY * .0015), true);
      clearTimeout(wt); wt = setTimeout(() => { G.moving = false; }, 180);
    }, { passive: false });
  }

  function zoomBy(f, live) {
    const z = Math.max(.8, Math.min(12, G.zoom * f));
    if (live) { G.zoom = z; draw(); } else fly({ zoom: z, ms: 420 });
  }

  function fly({ ll, zoom = G.zoom, offX = G.offX, offY = G.offY, ms = 850 }) {
    stop();
    const from = [G.rot[0], G.rot[1], G.zoom, G.offX, G.offY];
    const to = [ll ? -ll[1] : G.rot[0], ll ? Math.max(-85, Math.min(85, -ll[0])) : G.rot[1], zoom, offX, offY];
    to[0] = from[0] + ((((to[0] - from[0]) % 360) + 540) % 360 - 180);
    const set = t => { const v = from.map((a, i) => a + (to[i] - a) * t); G.rot[0] = v[0]; G.rot[1] = v[1]; G.zoom = v[2]; G.offX = v[3]; G.offY = v[4]; };
    if (RM) { set(1); G.moving = false; draw(); return; }
    const t0 = performance.now(); G.moving = true;
    const step = now => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms)), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      set(e); if (t < 1) anim = requestAnimationFrame(step); else G.moving = false; draw();
    };
    anim = requestAnimationFrame(step);
  }

  const zoomFor = k => k.area > 3e6 ? 1.25 : k.area > 8e5 ? 2 : k.area > 2e5 ? 2.8 : k.area > 4e4 ? 4 : 5.5;

  /* маленький глобус для карточек ленты: рисуется на ускорителе и копируется на холст карточки */
  function mini(canvas, iso, color) {
    const cw = canvas.clientWidth, ch = canvas.clientHeight; if (!cw || !ch || !mesh110) return false;
    if (small === undefined) { small = Renderer(document.createElement('canvas')); small?.upload(mesh110); }
    if (!small) return false;
    const d = Math.min(devicePixelRatio || 1, 2), w = Math.round(cw * d), h = Math.round(ch * d), k = G.countries.find(k => k.id === iso), R = Math.min(w, h) * .43;
    const rot = [-k.ll[1], -k.ll[0] * .9], v = { w, h, cx: w / 2, cy: h / 2, R, rot, dpr: d }, pal = PAL[G.theme];
    const dots = [];
    if (k.area < 60000) {
      const f = rot[1] * Math.PI / 180, b = k.ll[0] * Math.PI / 180;
      const y = h / 2 - R * (Math.sin(b) * Math.cos(f) + Math.cos(b) * Math.sin(f));
      dots.push([w / 2, y, 7 * d, 0, ...hex(color)], [w / 2, y, 26 * d, 2 * d, ...hex(color)]);
    }
    small.draw(v, pal, { own: iso, ownColor: color, learned: new Set(), lineW: .6 }, dots);
    canvas.width = w; canvas.height = h; canvas.getContext('2d').drawImage(small.canvas, 0, 0);
    return true;
  }

  return { G, init, setDetail, draw, fly, zoomBy, zoomFor, mini, resize, theme, project };
})();
