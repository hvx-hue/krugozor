/* Глобус: рисование на canvas через d3-geo (ортографическая проекция) */
'use strict';
const Globe = (() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const G = { rot: [-45, -35, 0], zoom: 1, w: 0, h: 0, dpr: 1, offX: 0, offY: 0, moving: false,
    sel: null, good: null, bad: null, learned: new Set(), onTap: null, countries: [] };
  let cv, ctx, stars, hatch, raf = 0, anim = 0, F110 = [], F50 = null, crimea110, crimea50;
  const grat = d3.geoGraticule10();
  const TERR = { '304': 'Гренландия: автономная территория в составе Королевства Дания', '732': 'Западная Сахара: статус территории не урегулирован', '010': 'Антарктида: не принадлежит ни одному государству', '630': 'Пуэрто-Рико: территория США', '238': 'Фолклендские (Мальвинские) острова: под управлением Великобритании, на них претендует Аргентина', '540': 'Новая Каледония: заморская территория Франции', '260': 'Французские Южные территории' };

  function prepare(topo) {
    const feats = topojson.feature(topo, topo.objects.countries).features;
    let crimea = null;
    const ru = feats.find(f => f.id === '643');
    if (ru && ru.geometry.type === 'MultiPolygon') {
      ru.geometry.coordinates = ru.geometry.coordinates.filter(p => {
        const r = p[0], x = r.reduce((a, c) => a + c[0], 0) / r.length, y = r.reduce((a, c) => a + c[1], 0) / r.length;
        const is = x > 32.4 && x < 36.6 && y > 44.3 && y < 46.3;
        if (is) crimea = { type: 'Feature', geometry: { type: 'Polygon', coordinates: p } };
        return !is;
      });
    }
    for (const f of feats) {
      const n = f.properties.name;
      f.cid = G.countries.find(c => c.n3 === f.id && f.id)?.id
        || { 'Kosovo': 'XK', 'N. Cyprus': 'CY', 'Somaliland': 'SO' }[n] || null;
    }
    return [feats, crimea];
  }

  function init(canvas, countries, topo110) {
    cv = canvas; ctx = cv.getContext('2d'); G.countries = countries;
    [F110, crimea110] = prepare(topo110);
    const p = document.createElement('canvas'); p.width = p.height = 8;
    const x = p.getContext('2d'); x.fillStyle = '#3a4461'; x.fillRect(0, 0, 8, 8);
    x.strokeStyle = '#ffb454'; x.lineWidth = 2; x.beginPath(); x.moveTo(-2, 10); x.lineTo(10, -2); x.stroke();
    hatch = ctx.createPattern(p, 'repeat');
    bind(); new ResizeObserver(resize).observe(cv); resize();
  }
  function setDetail(topo50) { [F50, crimea50] = prepare(topo50); draw(); }

  function resize() {
    if (!cv.clientWidth) return;
    G.w = cv.clientWidth; G.h = cv.clientHeight; G.dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(G.w * G.dpr); cv.height = Math.round(G.h * G.dpr);
    stars = document.createElement('canvas'); stars.width = cv.width; stars.height = cv.height;
    const s = stars.getContext('2d'); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 380; i++) {
      s.fillStyle = `rgba(210,224,255,${.15 + rnd() * .7})`;
      s.beginPath(); s.arc(rnd() * cv.width, rnd() * cv.height, (rnd() * 1.1 + .25) * G.dpr, 0, 7); s.fill();
    }
    draw();
  }

  const proj = () => d3.geoOrthographic()
    .scale(Math.min(G.w, G.h) * .42 * G.zoom)
    .translate([G.w / 2 + G.offX, G.h / 2 + G.offY])
    .rotate(G.rot).clipAngle(90).precision(.6);

  function draw() { if (!raf) raf = requestAnimationFrame(render); }

  function render() {
    raf = 0; if (!G.w) return;
    const c = ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(stars, 0, 0); c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    const p = proj(), R = p.scale(), [cx, cy] = p.translate(), path = d3.geoPath(p, c);
    const circle = r => { c.beginPath(); c.arc(cx, cy, r, 0, 7); };
    let g = c.createRadialGradient(cx, cy, R * .97, cx, cy, R * 1.16);
    g.addColorStop(0, 'rgba(90,156,255,.45)'); g.addColorStop(1, 'rgba(90,156,255,0)');
    c.fillStyle = g; circle(R * 1.16); c.fill();
    g = c.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R);
    g.addColorStop(0, '#163463'); g.addColorStop(1, '#071127'); c.fillStyle = g; circle(R); c.fill();
    c.beginPath(); path(grat); c.strokeStyle = 'rgba(140,175,255,.09)'; c.lineWidth = 1; c.stroke();

    const fast = G.moving || !F50, feats = fast ? F110 : F50, cr = fast ? crimea110 : crimea50;
    c.lineJoin = 'round';
    c.beginPath(); for (const f of feats) path(f);
    c.fillStyle = '#2b3754'; c.fill(); c.strokeStyle = 'rgba(196,214,255,.34)'; c.lineWidth = .7; c.stroke();

    const paint = (ids, fill, stroke, glow) => {
      if (!ids.size) return;
      c.save(); c.beginPath(); for (const f of feats) if (ids.has(f.cid)) path(f);
      if (glow) { c.shadowColor = glow; c.shadowBlur = 22; }
      c.fillStyle = fill; c.fill(); c.shadowBlur = 0; c.strokeStyle = stroke; c.lineWidth = 1.2; c.stroke(); c.restore();
    };
    paint(G.learned, '#1f6f68', 'rgba(140,240,225,.7)');
    if (G.sel) paint(new Set([G.sel]), '#3f82ff', '#cfe0ff', '#5b9bff');
    if (G.bad) paint(new Set([G.bad]), '#d9534f', '#ffd0d0', '#ff7a7a');
    if (G.good) paint(new Set([G.good]), '#22b866', '#d3ffe6', '#3ddc84');
    if (cr) { c.beginPath(); path(cr); c.fillStyle = hatch; c.fill(); c.strokeStyle = '#ffb454'; c.setLineDash([3, 3]); c.stroke(); c.setLineDash([]); }

    const center = [-G.rot[0], -G.rot[1]];
    for (const k of G.countries) {
      const on = k.id === G.sel || k.id === G.good || k.id === G.bad;
      if (!(on && k.area < 30000) && !(k.area < 3000 && G.zoom >= 1.9)) continue;
      const ll = [k.ll[1], k.ll[0]]; if (d3.geoDistance(ll, center) > 1.5) continue;
      const [x, y] = p(ll);
      c.beginPath(); c.arc(x, y, on ? 6 : 3.2, 0, 7);
      c.fillStyle = k.id === G.good ? '#3ddc84' : k.id === G.bad ? '#ff7a7a' : on ? '#5b9bff' : G.learned.has(k.id) ? '#52d6c4' : '#dbe6ff';
      c.fill();
      if (on) { c.beginPath(); c.arc(x, y, 13, 0, 7); c.strokeStyle = c.fillStyle; c.lineWidth = 2; c.stroke(); }
    }
    g = c.createRadialGradient(cx - R * .4, cy - R * .45, R * .2, cx, cy, R * 1.02);
    g.addColorStop(0, 'rgba(160,200,255,.10)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(1,4,14,.55)');
    c.fillStyle = g; circle(R); c.fill();
  }

  function hit(x, y) {
    const p = proj(), R = p.scale(), [cx, cy] = p.translate(), center = [-G.rot[0], -G.rot[1]];
    let best = null, bd = 22;
    for (const k of G.countries) {
      if (k.area >= 3000) continue;
      const ll = [k.ll[1], k.ll[0]]; if (d3.geoDistance(ll, center) > 1.5) continue;
      const q = p(ll), d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = k; }
    }
    // крошечные страны: точное касание точки, либо касание рядом с точкой в открытом море
    if (best && bd < 10) return { id: best.id };
    if (Math.hypot(x - cx, y - cy) > R) return best ? { id: best.id } : null;
    const ll = p.invert([x, y]);
    const cr = F50 ? crimea50 : crimea110;
    if (cr && d3.geoContains(cr, ll)) return { note: 'Крым: спорный статус. Россия считает его своей территорией; Генеральная Ассамблея ООН и большинство государств — территорией Украины.' };
    const f = (F50 || F110).find(f => d3.geoContains(f, ll));
    if (!f) return best ? { id: best.id } : null;
    return f.cid ? { id: f.cid } : { note: TERR[f.id] || 'Это зависимая или спорная территория' };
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
      const k = 57.3 / proj().scale(), t = performance.now(), dt = Math.max(8, t - last); last = t;
      G.rot[0] += dx * k; G.rot[1] = Math.max(-85, Math.min(85, G.rot[1] - dy * k));
      vel = [dx * k / dt * 16, -dy * k / dt * 16]; draw();
    });
    const up = e => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size) { pinch = 0; return; }
      if (e.type === 'pointerup' && moved < 8 && performance.now() - down.t < 600) {
        const h = hit(...pos(e)); G.moving = false; draw(); if (h && G.onTap) G.onTap(h); return;
      }
      if (RM || performance.now() - last > 80) { G.moving = false; draw(); return; }
      const glide = () => {
        vel[0] *= .93; vel[1] *= .93;
        G.rot[0] += vel[0]; G.rot[1] = Math.max(-85, Math.min(85, G.rot[1] + vel[1]));
        if (Math.hypot(...vel) > .05) anim = requestAnimationFrame(glide); else G.moving = false;
        draw();
      };
      anim = requestAnimationFrame(glide);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    let wt;
    cv.addEventListener('wheel', e => {
      e.preventDefault(); G.moving = true; zoomBy(Math.exp(-e.deltaY * .0015), true);
      clearTimeout(wt); wt = setTimeout(() => { G.moving = false; draw(); }, 180);
    }, { passive: false });
  }

  function zoomBy(f, live) {
    const z = Math.max(.8, Math.min(12, G.zoom * f));
    if (live) { G.zoom = z; G.moving = true; draw(); } else fly({ zoom: z });
  }

  function fly({ ll, zoom = G.zoom, offX = G.offX, offY = G.offY, ms = 750 }) {
    stop();
    const from = [G.rot[0], G.rot[1], G.zoom, G.offX, G.offY];
    const to = [ll ? -ll[1] : G.rot[0], ll ? Math.max(-85, Math.min(85, -ll[0])) : G.rot[1], zoom, offX, offY];
    to[0] = from[0] + ((((to[0] - from[0]) % 360) + 540) % 360 - 180);
    const set = t => { const v = from.map((a, i) => a + (to[i] - a) * t); G.rot[0] = v[0]; G.rot[1] = v[1]; G.zoom = v[2]; G.offX = v[3]; G.offY = v[4]; };
    if (RM) { set(1); G.moving = false; draw(); return; }
    const t0 = performance.now(); G.moving = true;
    const step = now => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms)), e = 1 - Math.pow(1 - t, 3);
      set(e); if (t < 1) anim = requestAnimationFrame(step); else G.moving = false; draw();
    };
    anim = requestAnimationFrame(step);
  }

  const zoomFor = k => k.area > 3e6 ? 1.25 : k.area > 8e5 ? 2 : k.area > 2e5 ? 2.8 : k.area > 4e4 ? 4 : 5.5;

  /* маленький глобус для карточек ленты */
  function mini(canvas, iso, color) {
    const r = { width: canvas.clientWidth, height: canvas.clientHeight }; if (!r.width || !r.height) return;
    const d = Math.min(devicePixelRatio || 1, 2); canvas.width = r.width * d; canvas.height = r.height * d;
    const c = canvas.getContext('2d'); c.scale(d, d);
    const k = G.countries.find(k => k.id === iso), R = Math.min(r.width, r.height) * .43;
    const p = d3.geoOrthographic().scale(R).translate([r.width / 2, r.height / 2 + 4]).rotate([-k.ll[1], -k.ll[0] * .9]).clipAngle(90);
    const path = d3.geoPath(p, c), [cx, cy] = p.translate();
    let g = c.createRadialGradient(cx, cy, R * .95, cx, cy, R * 1.2);
    g.addColorStop(0, 'rgba(110,170,255,.35)'); g.addColorStop(1, 'rgba(110,170,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R * 1.2, 0, 7); c.fill();
    c.fillStyle = '#0b1833'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
    c.beginPath(); for (const f of F110) path(f); if (crimea110) path(crimea110); c.fillStyle = '#2f3d5e'; c.fill(); c.strokeStyle = 'rgba(200,215,255,.25)'; c.lineWidth = .6; c.stroke();
    const own = (F50 || F110).filter(f => f.cid === iso);
    c.beginPath(); own.forEach(path); c.fillStyle = color; c.shadowColor = color; c.shadowBlur = 16; c.fill(); c.shadowBlur = 0;
    if (k.area < 60000) { const [x, y] = p([k.ll[1], k.ll[0]]); c.strokeStyle = color; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 12, 0, 7); c.stroke(); c.fillStyle = color; c.beginPath(); c.arc(x, y, 3.5, 0, 7); c.fill(); }
  }

  return { G, init, setDetail, draw, fly, zoomBy, zoomFor, mini, resize, _proj: proj };
})();
