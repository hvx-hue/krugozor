/* Кругозор: лента, уроки, карта, игра «Орбита» */
'use strict';
(async () => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const shuffle = (a, rnd = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nf = n => Math.round(n).toLocaleString('ru-RU');

/* ---------- данные ---------- */
let C, D, M110;
try {
  const get = async (f, as = 'json') => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r[as](); };
  [C, D, M110] = await Promise.all([get('countries.json'), get('content.json'), get('g110.bin', 'arrayBuffer').catch(() => null)]);
} catch (e) {
  $('#splashText').textContent = 'Не удалось загрузить данные. Проверьте интернет и обновите страницу.';
  return;
}
const byId = Object.fromEntries(C.map(c => [c.id, c]));
const lessonById = Object.fromEntries(D.lessons.map(l => [l.id, l]));
const srcLink = k => { const s = D.sources[k]; return s ? `<a class="src" href="${esc(s[1])}" target="_blank" rel="noopener">Источник: ${esc(s[0])} ↗</a>` : ''; };

/* ---------- сохранение ---------- */
const KEY = 'krugozor.v1';
const S = { seen: {}, saved: [], lessons: {}, geo: {}, days: {}, daily: {}, best: 0, theme: 'auto', pos: {} };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {} };
const dkey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const GOAL = 15;
function act(n = 1) { S.days[dkey()] = (S.days[dkey()] || 0) + n; save(); ring(); }
function ring() {
  const n = S.days[dkey()] || 0;
  $('#ringNum').textContent = n;
  $('#ringArc').style.strokeDashoffset = 97.4 * (1 - Math.min(1, n / GOAL));
}
function streak() {
  const d = new Date(); let n = 0;
  if (!S.days[dkey(d)]) d.setDate(d.getDate() - 1);
  while (S.days[dkey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* ---------- тема ---------- */
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const themeName = () => S.theme === 'light' || S.theme === 'dark' ? S.theme : document.documentElement.dataset.theme || (sysDark.matches ? 'dark' : 'light');
function repaint() {
  $$('#feed .slot').forEach(n => { if (n.painted) paintLater(n); });
  if ($('#orbitView').classList.contains('on')) skyDraw($('#hero'), 1200);
}
function applyTheme() {
  const t = themeName();
  document.documentElement.dataset.kz = t;
  $('meta[name="theme-color"]').content = t === 'dark' ? '#070b14' : '#eef2f8';
  $('#themeBtn').setAttribute('aria-label', t === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
  Globe.theme(t); repaint();
}
sysDark.addEventListener('change', applyTheme);
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
$('#themeBtn').onclick = () => { S.theme = themeName() === 'dark' ? 'light' : 'dark'; save(); applyTheme(); };

/* ---------- вкладки ---------- */
const views = ['feedView', 'mapView', 'orbitView'];
function show(id) {
  const i = views.indexOf(id);
  $$('.view').forEach(v => v.classList.toggle('on', v.id === id));
  $$('.tabs button').forEach((b, n) => { b.classList.toggle('on', n === i); b.setAttribute('aria-selected', n === i); });
  $('.tabs .pill').style.transform = `translateX(${i * 100}%)`;
  closeSheet();
  if (id === 'mapView') { loadDetail(); requestAnimationFrame(() => { Globe.resize(); }); if (!globeOK) toast('Глобус здесь не запускается. Найдите страну через поиск.'); }
  if (id === 'orbitView') orbitStart();
}
$$('.tabs button').forEach(b => b.onclick = () => show(b.dataset.view));

/* ---------- фон под окнами недоступен для фокуса ---------- */
const setBg = off => [$('main'), $('.tabs')].forEach(n => { n.inert = off; });
let lastFocus = null;
const restoreFocus = () => { lastFocus?.isConnected && lastFocus.focus({ preventScroll: true }); lastFocus = null; };

/* ---------- шторка ---------- */
const sheet = $('#sheet'), shade = $('#shade');
let sheetClose = null;
function openSheet(html, { modal = false, side = false, full = false, onClose = null } = {}) {
  sheetClose = onClose;
  sheet.classList.toggle('side', side); sheet.classList.toggle('full', full);
  $('#sheetBody').innerHTML = html; $('#sheetBody').scrollTop = 0;
  sheet.classList.add('on'); sheet.setAttribute('aria-hidden', 'false');
  shade.classList.toggle('on', modal);
  if (modal) { lastFocus ||= document.activeElement; setBg(true); sheet.focus({ preventScroll: true }); } else setBg(false);
}
function closeSheet() {
  if (!sheet.classList.contains('on')) return;
  sheet.classList.remove('on'); sheet.setAttribute('aria-hidden', 'true'); shade.classList.remove('on');
  setBg(false); restoreFocus();
  const f = sheetClose; sheetClose = null; f && f();
}
$('#sheet .x').onclick = closeSheet; shade.onclick = closeSheet;
addEventListener('keydown', e => { if (e.key === 'Escape') { closePlayer(); closeSheet(); } });
(() => {
  const g = $('.grab'); let y0 = null, h0 = 0, dy = 0;
  g.addEventListener('pointerdown', e => { y0 = e.clientY; h0 = sheet.offsetHeight; dy = 0; try { g.setPointerCapture(e.pointerId); } catch (_) {} sheet.classList.add('drag'); });
  g.addEventListener('pointermove', e => { if (y0 === null) return; dy = e.clientY - y0; sheet.style.height = Math.min(innerHeight - 30, Math.max(120, h0 - dy)) + 'px'; });
  const end = () => {
    if (y0 === null) return; y0 = null; sheet.classList.remove('drag'); sheet.style.height = '';
    if (dy < -40) sheet.classList.add('full');
    else if (dy > 90) { if (sheet.classList.contains('full') && dy < 280) sheet.classList.remove('full'); else closeSheet(); }
    else if (Math.abs(dy) < 5) sheet.classList.toggle('full');
  };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
})();

/* ---------- экран поверх (урок, игра) ---------- */
const player = $('#player'); let playerClose = null;
function openPlayer(node, onClose, scene = false) { lastFocus = document.activeElement; playerClose = onClose; player.classList.toggle('scene', scene); player.innerHTML = ''; player.append(...node); player.classList.add('on'); player.setAttribute('aria-hidden', 'false'); setBg(true); player.focus({ preventScroll: true }); }
function closePlayer() {
  if (!player.classList.contains('on')) return;
  player.classList.remove('on'); player.setAttribute('aria-hidden', 'true'); document.activeElement?.blur(); setBg(false); restoreFocus();
  const f = playerClose; playerClose = null; f && f();
}

/* ---------- лента ---------- */
const CAT = { eco: 'Экономика', geo: 'Геополитика', history: 'История', world: 'Мир', news: 'Новость' };
const kindOf = c => CAT[c] ? c : 'world';
const tone = c => `var(--${kindOf(c)})`;
const hexOf = c => getComputedStyle(document.documentElement).getPropertyValue(`--${kindOf(c)}`).trim();
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const day = iso => { const [, m, d] = String(iso).split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };
const hash = t => [...String(t)].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 1000003, 7);
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c}`;
const NEWS = D.news || [];
const itemById = Object.fromEntries([...D.facts, ...NEWS].map(f => [f.id, f]));
/* свежие заголовки: приходят только в установленной версии, последние хранятся на устройстве */
const LIVE_KEY = 'krugozor.news';
function addLive(items) {
  let n = 0;
  for (const it of items) {
    if (!it || !it.id || !it.title || !/^\d{4}-\d{2}-\d{2}$/.test(it.date) || !/^https:\/\//.test(it.url) || itemById[it.id]) continue;
    D.sources[it.id] = [it.source || 'Новости ООН', it.url];
    const item = { id: it.id, cat: 'news', date: it.date, title: it.title, text: it.text || '', src: it.id, iso: '' };
    NEWS.push(item); itemById[item.id] = item; n++;
  }
  return n;
}
const cachedLive = () => { try { const a = JSON.parse(localStorage.getItem(LIVE_KEY)); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
if (window.KZ_NEWS_URL) addLive(cachedLive());
const feed = $('#feed');
let factQ = [], newsQ = [], quizQ = [], teaserQ = [], countryQ = [], count = 0;
const bySeen = (a, b) => (S.seen[a.id] || 0) - (S.seen[b.id] || 0);
const nextFact = () => { if (!factQ.length) factQ = shuffle(D.facts).sort(bySeen); return factQ.shift(); };
const nextNews = () => { if (!newsQ.length) newsQ = [...NEWS].sort((a, b) => bySeen(a, b) || b.date.localeCompare(a.date)); return newsQ.shift(); };
const nextQuiz = () => { if (!quizQ.length) quizQ = shuffle(D.lessons.flatMap(l => l.quiz.map(q => ({ l, q })))); return quizQ.shift(); };
const lessonRank = l => S.lessons[l.id] ? 2 : S.pos[l.id] ? 0 : 1;
const nextLesson = () => { if (!teaserQ.length) teaserQ = shuffle(D.lessons).sort((a, b) => lessonRank(a) - lessonRank(b)); return teaserQ.shift(); };
const nextCountry = () => { if (!countryQ.length) countryQ = shuffle(C.filter(c => !['XK', 'TW', 'PS', 'IL'].includes(c.id))); return countryQ.shift(); };
const words = t => String(Array.isArray(t) ? t.join(' ') : t || '').split(/\s+/).length;
const mins = l => Math.max(3, Math.round(l.cards.reduce((n, c) => n + words(c[0]) + words(c[1]) + (c[2] ? words(c[2]) : 0), 0) / 150 + (l.quiz.length + l.cards.filter(c => c[2]).length) * .35 + (l.order ? 1 : 0)));

/* Обложка карточки: рельеф в горизонталях, у каждой свой (метод марширующих квадратов) */
const MS = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2], [2, 3], [0, 2], [0, 1, 2, 3], [1, 2], [3, 1], [0, 1], [3, 0], []];
function art(canvas, seed, color) {
  const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
  const d = Math.min(devicePixelRatio || 1, 1.5); canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
  const c = canvas.getContext('2d'); c.scale(d, d);
  const rnd = seeded(seed % 100000 + 1);
  const peaks = [0, 1, 2, 3].map(i => ({ x: (i ? rnd() : .2 + rnd() * .6) * w, y: (i ? rnd() : .25 + rnd() * .4) * h, r: (.2 + rnd() * .3) * Math.max(w, h), a: i ? .35 + rnd() * .6 : 1.25 }));
  const f1 = 30 + rnd() * 30, f2 = 24 + rnd() * 24, s1 = rnd() * 6, s2 = rnd() * 6;
  const step = 8, nx = Math.ceil(w / step) + 1, ny = Math.ceil(h / step) + 1, F = new Float32Array(nx * ny);
  let max = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = i * step, y = j * step;
    let v = .09 * Math.sin(x / f1 + s1 + Math.sin(y / f2)) * Math.cos(y / f2 + s2);
    for (const p of peaks) v += p.a * Math.exp(-2.4 * ((x - p.x) ** 2 + (y - p.y) ** 2) / (p.r * p.r));
    F[j * nx + i] = v; if (v > max) max = v;
  }
  c.strokeStyle = color; c.lineCap = 'round';
  for (let k = 1; k < 13; k++) {
    const L = max * k / 13; c.beginPath();
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const o = j * nx + i, a = F[o], b = F[o + 1], e = F[o + nx + 1], g = F[o + nx];
      const seg = MS[(a > L) | (b > L) << 1 | (e > L) << 2 | (g > L) << 3]; if (!seg.length) continue;
      const x = i * step, y = j * step, at = (p, q) => step * (L - p) / (q - p);
      const pt = n => n === 0 ? [x + at(a, b), y] : n === 1 ? [x + step, y + at(b, e)] : n === 2 ? [x + at(g, e), y + step] : [x, y + at(a, g)];
      for (let n = 0; n < seg.length; n += 2) { const [px, py] = pt(seg[n]), [qx, qy] = pt(seg[n + 1]); c.moveTo(px, py); c.lineTo(qx, qy); }
    }
    const bold = k % 4 === 0;
    c.globalAlpha = (bold ? .5 : .18) + .22 * k / 13; c.lineWidth = bold ? 1.7 : 1; c.stroke();
  }
  c.globalAlpha = 1; c.fillStyle = color; c.beginPath(); c.arc(peaks[0].x, peaks[0].y, 3.5, 0, 7); c.fill();
}

function factCard(f) {
  const news = f.cat === 'news', saved = S.saved.includes(f.id);
  const size = (f.title.length > 60 || f.title.length + f.text.length > 190 ? ' long' : '') + (f.title.length > 80 ? ' huge' : '') + (f.src === f.id ? ' live' : '');
  const n = el(`<div class="slot" data-fact="${f.id}"><article class="card fit${size}" style="--c:${tone(f.cat)}">
    <div class="art"><canvas></canvas></div>
    <div class="body"><span class="chip">${news ? `Новость, ${day(f.date)}` : CAT[kindOf(f.cat)]}</span><h2>${esc(f.title)}</h2><p>${esc(f.text)}</p>${srcLink(f.src)}</div>
    <div class="acts"><button class="btn save ${saved ? 'saved' : ''}" aria-pressed="${saved}">${saved ? 'Сохранено' : 'Сохранить'}</button>${f.iso && byId[f.iso] ? '<button class="btn map">На карте</button>' : ''}</div></article></div>`);
  $('.save', n).onclick = e => {
    const i = S.saved.indexOf(f.id); i < 0 ? S.saved.push(f.id) : S.saved.splice(i, 1); save();
    e.target.classList.toggle('saved', i < 0); e.target.textContent = i < 0 ? 'Сохранено' : 'Сохранить'; e.target.setAttribute('aria-pressed', i < 0);
  };
  const m = $('.map', n); if (m) m.onclick = () => { show('mapView'); requestAnimationFrame(() => openCountry(f.iso)); };
  n.draw = () => { const cv = $('canvas', n), col = hexOf(f.cat); if (!(f.iso && byId[f.iso] && Globe.mini(cv, f.iso, col))) art(cv, hash(f.id), col); };
  return n;
}
function optionsBlock(q, box, after) {
  const order = shuffle(q[1].map((t, i) => ({ t, ok: i === 0 })));
  box.innerHTML = order.map(o => `<button class="opt" data-ok="${o.ok ? 1 : 0}">${esc(o.t)}</button>`).join('');
  $$('.opt', box).forEach(b => b.onclick = () => {
    const ok = b.dataset.ok === '1'; box.classList.add('done');
    $('[data-ok="1"]', box).classList.add('good'); if (!ok) b.classList.add('wrong');
    act(); after(ok);
  });
}
function quizCard({ l, q }) {
  const n = el(`<div class="slot"><article class="card" style="--c:${tone(l.track)}"><div class="body mid">
    <span class="chip">Проверь себя: ${esc(l.title)}</span><h2>${esc(q[0])}</h2><div class="opts"></div><p class="why small" aria-live="polite" hidden></p></div>
    <div class="acts"><button class="btn">Открыть урок</button></div></article></div>`);
  optionsBlock(q, $('.opts', n), ok => { const w = $('.why', n); w.hidden = false; w.textContent = (ok ? 'Верно. ' : 'Не совсем. ') + q[2]; });
  $('.acts button', n).onclick = () => openLesson(l);
  return n;
}
function coverCard(cat, emoji, body, acts, seed) {
  const n = el(`<div class="slot"><article class="card" style="--c:${tone(cat)}"><div class="art"><canvas></canvas><span class="emoji" aria-hidden="true">${emoji}</span></div>
    <div class="body">${body}</div><div class="acts">${acts}</div></article></div>`);
  n.draw = () => art($('canvas', n), hash(seed), hexOf(cat));
  return n;
}
function lessonCard(l) {
  const at = S.pos[l.id];
  const n = coverCard(l.track, l.emoji, `<span class="chip">${CAT[kindOf(l.track)]}, урок на ${mins(l)} мин</span><h2>${esc(l.title)}</h2><p>${esc(l.sub)}</p>`,
    `<button class="btn primary">${S.lessons[l.id] ? 'Пройти ещё раз' : at ? 'Продолжить урок' : 'Начать урок'}</button>`, l.id);
  $('button', n).onclick = () => openLesson(l);
  return n;
}
function countryCard(c) {
  const n = coverCard('world', c.flag, `<span class="chip">Страна</span><h2>${esc(c.name)}</h2><p class="a">Помните столицу этой страны?</p>`,
    '<button class="btn primary rev">Показать</button><button class="btn map">На карте</button>', c.id);
  $('.rev', n).onclick = e => { $('.a', n).innerHTML = `Столица: <b>${esc(c.cap)}</b>.${c.capnote ? ' ' + esc(c.capnote) : ''}`; e.target.disabled = true; act(); };
  $('.map', n).onclick = () => { show('mapView'); requestAnimationFrame(() => openCountry(c.id)); };
  return n;
}
function restCard() {
  const n = coverCard('geo', '🌤️', '<span class="chip">Пауза</span><h2>Ещё 20 карточек позади</h2><p>Можно спокойно закрыть приложение, а можно проверить, что осталось в голове.</p>',
    '<button class="btn primary">Полететь на «Орбиту»</button>', 'rest' + count);
  $('button', n).onclick = () => show('orbitView');
  return n;
}

const seenIO = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return; const n = e.target;
  if (!n.counted) {
    n.timer = setTimeout(() => {
      n.counted = true; act();
      const id = n.dataset.fact; if (id) { S.seen[id] = (S.seen[id] || 0) + 1; save(); }
    }, 1500);
  }
}), { root: feed, threshold: .7 });
const leaveIO = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) clearTimeout(e.target.timer); }), { root: feed, threshold: .3 });
/* обложки рисуются по одной и только когда лента стоит, чтобы свайп не спотыкался */
const paintQ = new Set(); let painting = 0, scrolling = 0;
const kick = () => { if (!painting && !scrolling && paintQ.size) painting = requestAnimationFrame(paintStep); };
function paintLater(n) { paintQ.add(n); kick(); }
function paintStep() {
  painting = 0; if (scrolling) return;
  for (const n of paintQ) { paintQ.delete(n); if (n.near) { n.draw(); n.painted = true; break; } }
  kick();
}
feed.addEventListener('scroll', () => { clearTimeout(scrolling); scrolling = setTimeout(() => { scrolling = 0; kick(); }, 110); }, { passive: true });
const paintIO = new IntersectionObserver(es => es.forEach(e => {
  const n = e.target; if (!n.draw) return;
  n.near = e.isIntersecting;
  if (n.near) { if (!n.painted) paintLater(n); }
  else if (n.painted) { const cv = $('canvas', n); cv.width = cv.height = 0; n.painted = false; }
}), { root: feed, rootMargin: '100% 0px' });
const moreIO = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { moreIO.disconnect(); more(); } }, { root: feed, rootMargin: '0px 0px 300% 0px' });
const PLAN = ['news', 'fact', 'quiz', 'fact', 'country', 'news', 'lesson', 'fact', 'quiz', 'fact'];
function more() {
  let last;
  for (let i = 0; i < 10; i++) {
    let k = PLAN[count % PLAN.length];
    if (k === 'news' && !NEWS.length) k = 'fact';
    last = k === 'news' ? factCard(nextNews()) : k === 'fact' ? factCard(nextFact()) : k === 'quiz' ? quizCard(nextQuiz()) : k === 'country' ? countryCard(nextCountry()) : lessonCard(nextLesson());
    feed.append(last); seenIO.observe(last); leaveIO.observe(last); paintIO.observe(last); count++;
    if (count % 20 === 0) { const r = restCard(); feed.append(r); paintIO.observe(r); last = r; }
  }
  moreIO.observe(last);
}

/* ---------- уроки ---------- */
const TRACKS = [['eco', 'Экономика'], ['geo', 'Геополитика'], ['history', 'История']];
$$('.seg button').forEach(b => b.onclick = () => {
  $$('.seg button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
  const l = b.dataset.seg === 'lessons';
  feed.style.display = l ? 'none' : ''; $('#lessonList').hidden = !l; if (l) lessonList();
});
function lessonList() {
  const row = l => {
    const p = S.lessons[l.id], at = S.pos[l.id];
    return `<button class="row" data-l="${l.id}" style="--c:${tone(l.track)}"><span class="em" aria-hidden="true">${l.emoji}</span><span class="t"><b>${esc(l.title)}</b><small>${at && !p ? `Продолжить с карточки ${at + 1}` : esc(l.sub)}</small></span><span class="st ${p ? 'ok' : ''}">${p ? `✓ ${p.score}/${l.quiz.length}` : `${mins(l)} мин`}</span></button>`;
  };
  $('#lessonList').innerHTML = `<div class="wrap">${TRACKS.map(([t, name]) => { const list = D.lessons.filter(l => l.track === t); return list.length ? `<h3>${name}</h3><div class="grid">${list.map(row).join('')}</div>` : ''; }).join('')}</div>`;
  $$('#lessonList .row').forEach(b => b.onclick = () => openLesson(lessonById[b.dataset.l]));
}
const era = (y, about) => `${about ? 'около ' : ''}${Math.abs(y)} ${about ? 'года' : 'год'}${y < 0 ? ' до н. э.' : ''}`;
function openLesson(l) {
  const checks = l.cards.filter(c => c[2]), texts = l.cards.filter(c => !c[2]);
  const why = '<p class="why" aria-live="polite" hidden></p>';
  const body = [
    `<div class="em" aria-hidden="true">${l.emoji}</div><h2>${esc(l.title)}</h2><p class="sub">${esc(l.sub)}.</p><p class="sub">Примерно ${mins(l)} мин: ${plural(texts.length, 'карточка', 'карточки', 'карточек')}, ${plural(checks.length + l.quiz.length, 'вопрос', 'вопроса', 'вопросов')}${l.order ? ' и задание на порядок событий' : ''}.</p><button class="btn resume" hidden></button>`,
    ...l.cards.map(c => c[2] ? `<p class="small sub">Проверка по ходу урока</p><h3>${esc(c[0])}</h3><div class="opts" data-c></div>${why}` : `<h2>${esc(c[0])}</h2><p>${esc(c[1])}</p>`),
    ...(l.order ? [`<h2>Расставьте по порядку</h2><p class="sub">Нажимайте события от самого раннего к самому позднему.</p><div class="opts order">${shuffle(l.order).map(([y, t, a]) => `<button class="opt" data-y="${y}" data-a="${a || ''}">${esc(t)}</button>`).join('')}</div><p class="why" aria-live="polite"></p>`] : []),
    ...l.quiz.map((q, i) => `<p class="small sub">Вопрос ${i + 1} из ${l.quiz.length}</p><h3>${esc(q[0])}</h3><div class="opts" data-q="${i}"></div>${why}`),
    `<div class="em" aria-hidden="true">🎯</div><h2 class="endT"></h2><p class="endP sub"></p><h3>Что было в уроке</h3><ul class="facts">${texts.map(c => `<li>${esc(c[0])}</li>`).join('')}</ul><div>${l.src.map(k => `<div>${srcLink(k)}</div>`).join('')}</div>`
  ];
  const total = body.length; let cur = 0, score = 0;
  const answered = new Set();
  const head = el(`<div class="phead"><button class="close" aria-label="Закрыть урок">✕</button><div class="prog" aria-hidden="true"><i></i></div><span class="num small sub"></span></div>`);
  const pages = el(`<div class="pages" style="--c:${tone(l.track)}">${body.map(h => `<section class="page"><div>${h}</div></section>`).join('')}</div>`);
  const foot = el(`<div class="pfoot"><button class="btn back">Назад</button><button class="btn primary next">Дальше</button></div>`);
  const say = (box, ok, text) => { const w = box.nextElementSibling; w.hidden = false; w.textContent = (ok ? 'Верно. ' : 'Не совсем. ') + text; };
  $$('.opts[data-c]', pages).forEach((box, k) => optionsBlock(checks[k], box, ok => say(box, ok, checks[k][2])));
  $$('.opts[data-q]', pages).forEach(box => {
    const i = +box.dataset.q;
    optionsBlock(l.quiz[i], box, ok => { answered.add(i); if (ok) score++; say(box, ok, l.quiz[i][2]); end(); });
  });
  const ob = $('.order', pages);
  if (ob) {
    const years = l.order.map(o => o[0]).sort((a, b) => a - b); let k = 0;
    $$('button', ob).forEach(b => b.onclick = () => {
      const note = ob.nextElementSibling, y = +b.dataset.y;
      if (b.classList.contains('good')) return;
      if (y !== years[k]) { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); note.textContent = 'Есть событие раньше этого.'; return; }
      b.classList.add('good'); b.insertAdjacentHTML('beforeend', ` <small>${era(y, b.dataset.a)}</small>`); ob.insertBefore(b, ob.children[k]); k++;
      note.textContent = k === years.length ? 'Всё по порядку.' : '';
      if (k === years.length) act();
    });
  }
  function end() {
    const full = answered.size === l.quiz.length;
    $('.endT', pages).textContent = full ? `${score} из ${l.quiz.length}` : 'Почти всё';
    $('.endP', pages).textContent = full ? 'Урок пройден. Вопросы по этой теме встретятся в ленте и в игре «Орбита».' : 'Ответьте на все вопросы в конце, чтобы урок засчитался.';
    if (full) { S.lessons[l.id] = { score: Math.max(score, S.lessons[l.id]?.score || 0) }; delete S.pos[l.id]; save(); }
  }
  const mark = () => {
    $('.prog i', head).style.transform = `scaleX(${(cur + 1) / total})`;
    $('.num', head).textContent = `${cur + 1}/${total}`;
    $('.back', foot).disabled = cur === 0;
    $('.next', foot).textContent = cur === total - 1 ? 'Готово' : 'Дальше';
    if (cur > 0 && cur < total - 1 && answered.size < l.quiz.length) { S.pos[l.id] = Math.max(S.pos[l.id] || 0, cur); save(); }
  };
  const go = (i, smooth = !RM) => pages.scrollTo({ left: i * pages.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  pages.addEventListener('scroll', () => { const i = Math.round(pages.scrollLeft / pages.clientWidth); if (i !== cur) { cur = i; mark(); } }, { passive: true });
  $('.next', foot).onclick = () => cur === total - 1 ? closePlayer() : go(cur + 1);
  $('.back', foot).onclick = () => go(cur - 1);
  $('.close', head).onclick = closePlayer;
  const at = S.pos[l.id], res = $('.resume', pages);
  if (at > 0 && at < total - 1) { res.hidden = false; res.textContent = `Продолжить с карточки ${at + 1}`; res.onclick = () => go(at, false); }
  end(); mark();
  openPlayer([head, pages, foot], () => { if (!$('#lessonList').hidden) lessonList(); });
}

/* ---------- профиль ---------- */
$('#meBtn').onclick = () => {
  const learned = C.filter(c => (S.geo[c.id] || 0) >= 2).length;
  const saved = S.saved.map(id => itemById[id]).filter(Boolean);
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return { v: S.days[dkey(d)] || 0, l: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][d.getDay()] }; });
  const tile = (a, b) => `<div class="tile"><small>${a}</small><b>${b}</b></div>`;
  const newest = NEWS.reduce((m, n) => n.date > m ? n.date : m, '');
  openSheet(`<h2>Мой прогресс</h2>
    <div class="bento">
      <div class="tile wide"><small>Карточек сегодня</small><b>${S.days[dkey()] || 0} <i>из ${GOAL}</i></b>
        <div class="week" role="img" aria-label="Карточки за неделю: ${week.map(w => `${w.l} ${w.v}`).join(', ')}">${week.map((w, i) => `<span class="${i === 6 ? 'now' : ''}"><u><i style="transform:scaleY(${Math.max(.05, Math.min(1, w.v / GOAL))})"></i></u>${w.l}</span>`).join('')}</div></div>
      ${tile('Дней подряд', streak())}${tile('Уроков пройдено', `${Object.keys(S.lessons).length} <i>из ${D.lessons.length}</i>`)}${tile('Стран выучено', `${learned} <i>из ${C.length}</i>`)}${tile('Рекорд высоты', `${nf(S.best)} <i>км</i>`)}
    </div>
    <div class="block"><h3>Тема оформления</h3><div class="seg3" role="group" aria-label="Тема оформления">${[['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, t]) => `<button data-set="${k}" aria-pressed="${S.theme === k}">${t}</button>`).join('')}</div></div>
    <div class="block"><h3>Сохранённое</h3>${saved.length ? `<ul class="facts">${saved.map(f => `<li><b>${esc(f.title)}</b><br>${esc(f.text)}<br>${srcLink(f.src)}</li>`).join('')}</ul>` : '<p class="sub">Пока пусто. Нажмите «Сохранить» на карточке в ленте.</p>'}</div>
    <div class="block"><h3>Откуда данные</h3><p class="small sub">Население и ВВП стран: Всемирный банк, 2025 год. Рост, инфляция, госдолг и безработица: МВФ, выпуск октября 2026, цифры за 2026 год прогнозные. История и устройство стран: CIA World Factbook (издание закрыто в феврале 2026). Новости: на ${day(newest)} ${newest.slice(0, 4)} года.${window.KZ_NEWS_URL ? ' Свежие заголовки приходят из ленты «Новости ООН».' : ''} Ссылка на источник есть на каждой карточке и в конце урока.</p></div>
    <p class="small sub">Прогресс хранится только в этом браузере.</p>
    <button class="btn wide" id="reset">Сбросить прогресс</button>`, { modal: true, full: true });
  $$('#sheetBody [data-set]').forEach(b => b.onclick = () => { S.theme = b.dataset.set; save(); applyTheme(); $$('#sheetBody [data-set]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  let armed = false;
  $('#reset').onclick = e => {
    if (!armed) { armed = true; e.target.textContent = 'Нажмите ещё раз, чтобы стереть всё'; return; }
    try { localStorage.removeItem(KEY); } catch (_) {}
    location.reload();
  };
};

/* ---------- карта ---------- */
const wide = () => innerWidth >= 960;
let quiz = null, toastT;
function toast(t) { const n = $('#toast'); n.textContent = t; n.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('on'), 3600); }
const refreshLearned = () => { Globe.G.learned = new Set(C.filter(c => (S.geo[c.id] || 0) >= 2).map(c => c.id)); Globe.draw(); };
const money = v => v >= 1e12 ? `$${(v / 1e12).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} трлн` : v >= 1e9 ? `$${(v / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} млрд` : `$${nf(v / 1e6)} млн`;
const people = v => v >= 1e9 ? `${(v / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} млрд` : v >= 1e6 ? `${(v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} млн` : nf(v);
const pct = v => `${v.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`;

function countryHTML(c) {
  const stat = (a, b, note) => b ? `<div class="stat"><small>${a}</small><b>${b}</b>${note ? `<em>${note}</em>` : ''}</div>` : '';
  const two = (a, x) => x && x[0] != null ? stat(a, pct(x[0]), x[1] != null ? `в 2025: ${pct(x[1])}` : '') : '';
  const block = (h, t) => t ? `<div class="block"><h3>${h}</h3>${t}</div>` : '';
  const nb = C.filter(k => c.borders.includes(k.iso3));
  const econ = c.gdp || c.growth;
  return `<div class="chead"><span class="fl" aria-hidden="true">${c.flag}</span><div><h2>${esc(c.name)}</h2><div class="sub">Столица: ${esc(c.cap)}</div></div></div>
  ${c.capnote ? `<p class="small sub">${esc(c.capnote)}</p>` : ''}
  ${c.note ? `<div class="note">${esc(c.note)}</div>` : ''}
  ${c.news?.length ? `<div class="block now"><h3>Что нового</h3>${c.news.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
  <div class="stats">${stat('Население', c.pop && people(c.pop), c.popy ? `${c.popy} год` : '')}${stat('Площадь', (c.area < 10 ? c.area.toLocaleString('ru-RU') : nf(c.area)) + ' км²')}${stat('ВВП', c.gdp && money(c.gdp), '2025 год')}${stat('ВВП на душу', c.pc && '$' + nf(c.pc), '2025 год')}${two('Рост экономики, 2026', c.growth)}${two('Инфляция, 2026', c.infl)}${two('Госдолг к ВВП, 2026', c.debt)}${two('Безработица, 2026', c.unemp)}</div>
  <p class="small sub">${econ ? 'Показатели за 2026 год: прогноз МВФ, октябрь 2026.' : 'МВФ и Всемирный банк сейчас не публикуют экономические оценки по этой стране.'}</p>
  ${block('История', c.history && `<p>${esc(c.history)}</p>`)}
  ${block('Экономика', c.economy && `<p>${esc(c.economy)}</p>`)}
  ${block('Интересные факты', c.facts?.length && `<ul class="facts">${c.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>`)}
  ${block('Что продаёт миру', c.exports.length && `<div class="tags">${c.exports.map(x => `<span>${esc(x)}</span>`).join('')}</div>`)}
  ${block('Устройство', `<p>${esc(c.gov)}${c.lang.length ? `. Языки: ${esc(c.lang.join(', '))}` : ''}${c.cur.length ? `. Валюта: ${esc(c.cur.join(', '))}` : ''}.</p>`)}
  ${block('Соседи', nb.length && `<div class="tags">${nb.map(k => `<button data-go="${k.id}">${k.flag} ${esc(k.name)}</button>`).join('')}</div>`)}
  <p class="small sub">Источники: <a href="${esc(D.sources.weo[1])}" target="_blank" rel="noopener">МВФ</a>, <a href="${esc(D.sources.wb[1])}" target="_blank" rel="noopener">Всемирный банк</a>, <a href="${esc(D.sources.fb[1])}" target="_blank" rel="noopener">CIA World Factbook</a>.</p>`;
}
function focusCountry(c) {
  const side = wide();
  Globe.fly({ ll: c.ll, zoom: Globe.zoomFor(c) * (side ? 1 : .9), offX: side ? -200 : 0, offY: side ? 0 : -Globe.G.h * .24 });
}
function openCountry(id) {
  const c = byId[id]; if (!c) return;
  Globe.G.sel = id; Globe.G.good = Globe.G.bad = null; $('#trainBtn').hidden = true;
  focusCountry(c);
  openSheet(countryHTML(c), { side: true, onClose: () => { Globe.G.sel = null; $('#trainBtn').hidden = !!quiz; Globe.fly({ offX: 0, offY: 0 }); } });
  $$('#sheetBody [data-go]').forEach(b => b.onclick = () => { sheetClose = null; openCountry(b.dataset.go); });
}

/* поиск */
const norm = s => String(s).toLowerCase().replace(/ё/g, 'е').replace(/й/g, 'и').replace(/[^a-zа-я0-9]/g, '');
$('#q').addEventListener('input', e => {
  const v = norm(e.target.value), box = $('#qRes');
  const found = v ? C.filter(c => [c.name, c.cap, ...c.syn].some(n => norm(n).startsWith(v))).slice(0, 8) : [];
  box.hidden = !v;
  box.innerHTML = found.map(c => `<button data-id="${c.id}"><span>${c.flag}</span><span>${esc(c.name)} <small class="sub">${esc(c.cap)}</small></span></button>`).join('') || '<button disabled>Ничего не найдено</button>';
  $$('[data-id]', box).forEach(b => b.onclick = () => { box.hidden = true; $('#q').value = ''; $('#q').blur(); openCountry(b.dataset.id); });
});
$('#zin').onclick = () => Globe.zoomBy(1.6); $('#zout').onclick = () => Globe.zoomBy(1 / 1.6);

/* тренировка */
const REGIONS = [['all', 'Весь мир', [30, 20], 1], ['Europe', 'Европа', [52, 17], 2.6], ['Asia', 'Азия', [30, 85], 1.3], ['Africa', 'Африка', [3, 18], 1.5], ['Americas', 'Америка', [8, -78], 1], ['Oceania', 'Океания', [-18, 160], 1.5]];
const MODES = [['find', '📍', 'Найди на карте', 'Ткните в нужную страну'], ['cap', '🏛️', 'Назови столицу', 'Четыре варианта'], ['rev', '🔁', 'Страна по столице', 'Обратная задача'], ['flag', '🚩', 'Угадай флаг', 'Чей это флаг']];
let region = 'all';
$('#trainBtn').onclick = () => {
  openSheet(`<h2>Тренировка</h2><div class="tags" id="regs">${REGIONS.map(r => `<button data-r="${r[0]}">${r[1]}</button>`).join('')}</div>
    <div class="grid">${MODES.map(m => `<button class="row" data-m="${m[0]}"><span class="em" aria-hidden="true">${m[1]}</span><span class="t"><b>${m[2]}</b><small>${m[3]}</small></span></button>`).join('')}</div>
    <p class="small sub">10 вопросов. Страны с ошибками выпадают чаще. После двух верных ответов страна подсвечивается на глобусе как выученная.</p>`, { modal: true, full: innerHeight < 800 });
  const mark = () => $$('#regs button').forEach(b => { const on = b.dataset.r === region; b.style.background = on ? 'var(--acc)' : ''; b.style.color = on ? '#fff' : ''; b.setAttribute('aria-pressed', on); });
  mark();
  $$('#regs button').forEach(b => b.onclick = () => { region = b.dataset.r; mark(); });
  $$('[data-m]').forEach(b => b.onclick = () => startQuiz(b.dataset.m));
};
function pickTargets(pool) {
  return pool.map(c => ({ c, k: -Math.log(Math.random()) / (S.geo[c.id] === undefined ? 2 : S.geo[c.id] < 2 ? 3 : .6) })).sort((a, b) => a.k - b.k).slice(0, 10).map(x => x.c);
}
function startQuiz(mode) {
  closeSheet();
  const pool = C.filter(c => !['XK', 'TW', 'PS', 'IL'].includes(c.id) && (region === 'all' || c.region === region));
  quiz = { mode, pool, list: pickTargets(pool), i: 0, score: 0, miss: [] };
  $('.search').hidden = true; $('#trainBtn').hidden = true; $('#quizBar').hidden = false;
  ask();
}
function endQuiz() {
  quiz = null; const G = Globe.G; G.sel = G.good = G.bad = null;
  $('#quizBar').hidden = true; $('.search').hidden = false; $('#trainBtn').hidden = false; Globe.fly({ offX: 0, offY: 0, zoom: 1 });
}
function ask() {
  const q = quiz, c = q.list[q.i], G = Globe.G; q.done = false; G.sel = G.good = G.bad = null;
  const reg = REGIONS.find(r => r[0] === region);
  const bar = $('#quizBar');
  const title = { find: `Где находится ${esc(c.name)}?`, cap: `${c.flag} ${esc(c.name)}: столица?`, rev: `${esc(c.cap)} — столица какой страны?`, flag: `<span style="font-size:64px;display:block;text-align:center">${c.flag}</span>` }[q.mode];
  bar.innerHTML = `<div class="head"><span>${q.i + 1} из ${q.list.length} · верно ${q.score}</span><button aria-label="Закончить тренировку">✕</button></div><h3>${title}</h3><div class="opts"></div><div class="fb" aria-live="polite"></div>`;
  $('.head button', bar).onclick = endQuiz;
  if (q.mode === 'find') { $('.opts', bar).remove(); Globe.fly({ ll: reg[2], zoom: reg[3], offX: 0, offY: 40 }); return; }
  if (q.mode === 'cap') { G.sel = c.id; Globe.fly({ ll: c.ll, zoom: Globe.zoomFor(c), offX: 0, offY: G.h * .16 }); }
  else Globe.fly({ ll: reg[2], zoom: reg[3], offX: 0, offY: G.h * .16 });
  const near = shuffle(q.pool.filter(k => k.id !== c.id && k.region === c.region && k.cap !== c.cap));
  const opts = shuffle([c, ...near.slice(0, 3)]);
  $('.opts', bar).innerHTML = opts.map(k => `<button class="opt" data-id="${k.id}">${esc(q.mode === 'cap' ? k.cap : k.name)}</button>`).join('');
  $$('.opt', bar).forEach(b => b.onclick = () => {
    $('.opts', bar).classList.add('done'); $(`[data-id="${c.id}"]`, bar).classList.add('good');
    if (b.dataset.id !== c.id) b.classList.add('wrong');
    answer(b.dataset.id === c.id);
  });
}
function answer(ok, tapped) {
  const q = quiz, c = q.list[q.i], G = Globe.G; q.done = true;
  S.geo[c.id] = Math.max(0, Math.min(3, (S.geo[c.id] || 0) + (ok ? 1 : -1))); act();
  if (ok) q.score++; else q.miss.push(c);
  G.sel = null; G.good = c.id; G.bad = tapped && tapped !== c.id ? tapped : null;
  refreshLearned();
  if (q.mode === 'find') Globe.fly({ ll: c.ll, zoom: Globe.zoomFor(c), offY: 40 });
  else Globe.fly({ ll: c.ll, zoom: Globe.zoomFor(c), offY: G.h * .16 });
  const extra = q.mode === 'find' ? (ok ? 'Верно!' : tapped && byId[tapped] ? `Это ${byId[tapped].name}. Правильное место подсвечено зелёным.` : 'Мимо. Правильное место подсвечено зелёным.') + ` Столица: ${c.cap}.`
    : ok ? 'Верно!' : `Правильно: ${q.mode === 'cap' ? c.cap : c.name}.`;
  const last = q.i === q.list.length - 1;
  const fb = $('#quizBar .fb');
  fb.innerHTML = `<p class="small" style="margin-bottom:10px">${esc(extra)}</p><button class="btn primary wide">${last ? 'Итог' : 'Дальше'}</button>`;
  $('button', fb).onclick = () => { if (!last) { q.i++; ask(); } else quizResult(); };
}
function quizResult() {
  const q = quiz, mode = q.mode; endQuiz();
  openSheet(`<h2>${q.score} из ${q.list.length}</h2><p class="sub">${q.score === q.list.length ? 'Без единой ошибки.' : 'Страны ниже ещё вернутся в следующих тренировках.'}</p>
    <div class="tags">${q.miss.map(c => `<button data-go="${c.id}">${c.flag} ${esc(c.name)} — ${esc(c.cap)}</button>`).join('')}</div>
    <button class="btn primary wide" id="again">Ещё 10</button>`, { modal: true });
  $('#again').onclick = () => startQuiz(mode);
  $$('#sheetBody [data-go]').forEach(b => b.onclick = () => { closeSheet(); openCountry(b.dataset.go); });
}
Globe.G.onTap = h => {
  if (quiz) {
    if (quiz.mode !== 'find' || quiz.done) return;
    const c = quiz.list[quiz.i];
    if (h.note) { toast(h.note); return; }
    answer(h.id === c.id, h.id); return;
  }
  $('#qRes').hidden = true;
  if (h.note) { closeSheet(); toast(h.note); } else { sheetClose = null; openCountry(h.id); }
};

/* ---------- игра «Орбита» ---------- */
const TIERS = [null, ['Взлёт', 100, 'var(--t1)'], ['Облака', 250, 'var(--t2)'], ['Стратосфера', 450, 'var(--geo)'], ['Орбита', 700, 'var(--eco)'], ['Дальний космос', 1000, 'var(--history)']];
const START = Date.UTC(2026, 11, 28);
const dayNo = () => { const d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - START) / 864e5) + 1; };
const seeded = seed => { let s = (seed * 7919 + 101) % 2147483647; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
function daySet(n) {
  const rnd = seeded(n + 3); for (let i = 0; i < 5; i++) rnd();
  const terms = shuffle(D.prompts.filter(p => p.kind === 'term'), rnd).slice(0, 2);
  const lands = shuffle(D.prompts.filter(p => p.kind === 'country'), rnd).slice(0, 5);
  return shuffle([...terms, ...lands], rnd);
}
const lev = (a, b) => {
  let p2 = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(cur[j - 1] + 1, p[j] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], p2[j - 2] + 1);
    }
    p2 = p; p = cur;
  }
  return p[b.length];
};
const COUNTRY_NAMES = C.flatMap(c => [c.name, ...c.syn].map(n => ({ n: norm(n), id: c.id })));
function match(prompt, text) {
  const v = norm(text); if (v.length < 2) return { err: 'Введите ответ' };
  const list = prompt.kind === 'country'
    ? COUNTRY_NAMES
    : prompt.answers.flatMap((a, i) => [a.a, ...a.alt].map(n => ({ n: norm(n), id: i })));
  let found = list.find(x => x.n === v);
  if (!found) {
    const tol = v.length >= 10 ? 2 : v.length >= 5 ? 1 : 0;
    const near = list.map(x => ({ x, d: Math.abs(x.n.length - v.length) > tol ? 99 : lev(v, x.n) })).filter(o => o.d <= tol).sort((a, b) => a.d - b.d);
    if (near.length && (near.length === 1 || near[0].d < near[1].d || near[0].x.id === near[1].x.id)) found = near[0].x;
  }
  if (!found) return { err: prompt.kind === 'country' ? 'Не узнал такую страну. Проверьте написание.' : 'Такого ответа нет в списке. Попробуйте иначе.' };
  if (prompt.kind === 'country') {
    const t = prompt.ids[found.id], name = byId[found.id].name;
    return t ? { key: found.id, name, tier: t } : { err: `${name} — не подходит под вопрос` };
  }
  const a = prompt.answers[found.id];
  return { key: found.id, name: a.a, tier: a.t };
}
function rarer(prompt, key, tier) {
  const all = prompt.kind === 'country'
    ? Object.entries(prompt.ids).map(([id, t]) => ({ k: id, n: byId[id].name, t }))
    : prompt.answers.map((a, i) => ({ k: i, n: a.a, t: a.t }));
  return shuffle(all.filter(a => a.k !== key && a.t >= Math.max(tier, 3))).sort((a, b) => b.t - a.t).slice(0, 3).map(a => a.n);
}

function skyDraw(cv, alt, t = 0) {
  const r = { width: cv.clientWidth, height: cv.clientHeight }; if (!r.width) return;
  const d = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
  const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
  const w = r.width, h = r.height, k = Math.min(1, alt / 4200);
  const mix = (a, b) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`;
  const g = c.createLinearGradient(0, 0, 0, h);
  const light = document.documentElement.dataset.kz === 'light';
  g.addColorStop(0, light ? mix([30, 68, 148], [9, 14, 44]) : mix([12, 28, 66], [2, 3, 8])); g.addColorStop(1, light ? mix([62, 112, 196], [28, 44, 100]) : mix([40, 92, 170], [8, 9, 26]));
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const rnd = seeded(5);
  for (let i = 0; i < 160; i++) {
    const x = rnd() * w, y = (rnd() * h + alt * .08 * (.3 + rnd())) % h;
    c.fillStyle = `rgba(230,238,255,${(.12 + .8 * k) * rnd()})`; c.beginPath(); c.arc(x, y, rnd() * 1.6 + .3, 0, 7); c.fill();
  }
  const R = Math.max(w, h) * .9, cy = h + R - h * (.2 - .15 * k);
  const a = c.createRadialGradient(w / 2, cy, R, w / 2, cy, R * 1.07);
  a.addColorStop(0, 'rgba(120,190,255,.7)'); a.addColorStop(1, 'rgba(120,190,255,0)');
  c.fillStyle = a; c.beginPath(); c.arc(w / 2, cy, R * 1.07, 0, 7); c.fill();
  const e = c.createLinearGradient(0, cy - R, 0, h); e.addColorStop(0, '#1d4f8f'); e.addColorStop(1, '#06122b');
  c.fillStyle = e; c.beginPath(); c.arc(w / 2, cy, R, 0, 7); c.fill();
}

function orbitStart() {
  const n = dayNo(), done = S.daily[n];
  const box = $('#oStart');
  box.innerHTML = `<div><h1>Орбита</h1><p class="sub">7 вопросов по 25 секунд.<br>Чем реже верный ответ, тем выше полёт.</p>
    <button class="btn primary wide" id="daily">${done === undefined ? `Полёт дня № ${n}` : `День № ${n}: ${nf(done)} км · ещё раз`}</button>
    <div class="three"><button class="btn" id="free">Свободный</button><button class="btn" id="themes">По темам</button><button class="btn" id="past">Архив</button></div>
    ${S.best ? `<p class="small sub">Ваш рекорд: ${nf(S.best)} км из 7 000</p>` : ''}
    <details><summary>Как играть</summary><p>Напишите один верный ответ и нажмите «Ответить». Если он не подошёл, можно пробовать дальше, пока идёт время. Высота за ответ: ${TIERS.slice(1).map(t => `${t[0]} — ${t[1]} км`).join(', ')}. Редкость оценивает само приложение по известности ответа, это не статистика игроков.</p></details></div>`;
  $('#daily').onclick = () => play(daySet(n), done === undefined ? n : 0);
  $('#free').onclick = () => play(shuffle(D.prompts).slice(0, 7), 0);
  $('#themes').onclick = () => {
    const items = D.lessons.filter(l => D.prompts.some(p => p.lesson === l.id));
    openSheet(`<h2>По темам</h2><div class="grid">${items.map(l => `<button class="row" data-t="${l.id}"><span class="em" aria-hidden="true">${l.emoji}</span><span class="t"><b>${esc(l.title)}</b><small>Вопросов: ${D.prompts.filter(p => p.lesson === l.id).length}</small></span></button>`).join('')}</div>`, { modal: true, full: true });
    $$('#sheetBody [data-t]').forEach(b => b.onclick = () => { closeSheet(); play(shuffle(D.prompts.filter(p => p.lesson === b.dataset.t)).slice(0, 7), 0); });
  };
  $('#past').onclick = () => {
    const days = Array.from({ length: Math.min(n - 1, 30) }, (_, i) => n - 1 - i);
    openSheet(`<h2>Архив</h2>${days.length ? `<div class="grid">${days.map(k => `<button class="row" data-d="${k}"><span class="t"><b>Полёт № ${k}</b><small>${S.daily[k] === undefined ? 'ещё не пройден' : nf(S.daily[k]) + ' км'}</small></span><span class="st">›</span></button>`).join('')}</div>` : '<p class="sub">Прошлые полёты появятся здесь с завтрашнего дня.</p>'}`, { modal: true });
    $$('#sheetBody [data-d]').forEach(b => b.onclick = () => { closeSheet(); play(daySet(+b.dataset.d), S.daily[b.dataset.d] === undefined ? +b.dataset.d : 0); });
  };
  requestAnimationFrame(() => skyDraw($('#hero'), 1200));
}

function play(set, rankedDay) {
  let i = 0, total = 0, shownAlt = 0, timer = 0, raf = 0, t0 = 0, open = false;
  const results = [];
  const cv = el('<canvas id="sky" aria-hidden="true"></canvas>');
  const head = el(`<div class="phead"><button class="close" aria-label="Выйти из игры">✕</button><span class="num"></span><span class="alt">0 км</span></div>`);
  const game = el('<div class="game"><div></div></div>'), box = game.firstElementChild;
  const stop = () => { clearInterval(timer); timer = 0; open = false; };
  const climb = to => {
    cancelAnimationFrame(raf); const from = shownAlt, s = performance.now();
    const step = now => {
      const k = RM ? 1 : Math.min(1, Math.max(0, (now - s) / 900)), e = 1 - Math.pow(1 - k, 3);
      shownAlt = from + (to - from) * e; skyDraw(cv, shownAlt); $('.alt', head).textContent = nf(shownAlt) + ' км';
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  function question() {
    const p = set[i]; $('.num', head).textContent = `${i + 1} / ${set.length}`;
    box.innerHTML = `<div class="qcard"><h2>${esc(p.q)}</h2></div>
      <div class="timer"><i></i></div><div class="small sub left" aria-live="off">25 с</div>
      <form class="ans"><input type="text" name="answer" placeholder="Ваш ответ…" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send" aria-label="Ваш ответ"><button class="btn primary" type="submit">Ответить</button></form>
      <div class="msg" role="status"></div><button class="btn skip">Пропустить</button>`;
    const input = $('input', box);
    $('form', box).onsubmit = e => {
      e.preventDefault(); if (!open) return;
      const m = match(p, input.value);
      if (m.err) { $('.msg', box).textContent = m.err; const f = $('form', box); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); input.select(); return; }
      reveal(m);
    };
    $('.skip', box).onclick = () => reveal(null);
    t0 = Date.now(); open = true; clearInterval(timer);
    timer = setInterval(() => {
      const left = 25 - (Date.now() - t0) / 1000;
      if (left <= 0) return reveal(null);
      $('.timer i', box).style.transform = `scaleX(${left / 25})`; $('.timer', box).classList.toggle('low', left < 8);
      $('.left', box).textContent = Math.ceil(left) + ' с';
    }, 100);
    input.focus({ preventScroll: true });
  }
  function reveal(m) {
    if (!open) return; stop();
    const p = set[i], km = m ? TIERS[m.tier][1] : 0; total += km;
    const more = rarer(p, m?.key, m?.tier || 1);
    results.push({ p, m, km });
    act();
    document.activeElement?.blur();
    box.innerHTML = `<div class="qcard"><p class="sub small">${esc(p.q)}</p>
      <div class="tier" style="color:${m ? TIERS[m.tier][2] : 'var(--sub)'}">${m ? TIERS[m.tier][0] : 'Без ответа'}</div>
      <h2>${m ? esc(m.name) : '—'}</h2><p style="font-size:24px;font-weight:700">+${nf(km)} км</p>
      ${more.length ? `<p class="small sub">Можно было ещё: ${more.map(esc).join(', ')}</p>` : ''}
      ${p.note ? `<p class="small sub">${esc(p.note)}</p>` : ''}<p>${srcLink(p.src)}</p></div>
      <button class="btn primary wide">${i === set.length - 1 ? 'Итог полёта' : 'Дальше'}</button>`;
    $('button', box).onclick = () => { if (++i < set.length) question(); else finish(); };
    climb(total);
  }
  function finish() {
    if (rankedDay) S.daily[rankedDay] = total;
    S.best = Math.max(S.best, total); save();
    $('.num', head).textContent = 'Итог';
    const weak = [...results].sort((a, b) => a.km - b.km)[0], lesson = lessonById[weak.p.lesson];
    const share = `Орбита${rankedDay ? ' № ' + rankedDay : ''}: ${nf(total)} км\n` + results.map(r => r.m ? ['', '🔵', '⚪', '🟢', '🟠', '🟣'][r.m.tier] : '⚫').join('');
    box.innerHTML = `<p class="sub">Высота полёта</p><div class="total">${nf(total)}&nbsp;км</div>
      ${results.map(r => `<div class="res"><span>${esc(r.p.q)}<br><b>${r.m ? esc(r.m.name) : '—'}</b></span><span style="color:${r.m ? TIERS[r.m.tier][2] : 'var(--sub)'};white-space:nowrap">+${nf(r.km)}</span></div>`).join('')}
      <button class="btn primary wide learn">Подтянуть тему: ${esc(lesson.title)}</button>
      <button class="btn wide share">Скопировать результат</button><button class="btn wide done">Готово</button>`;
    game.scrollTop = 0;
    $('.learn', box).onclick = () => { closePlayer(); setTimeout(() => openLesson(lesson), 520); };
    $('.share', box).onclick = async e => {
      try { await navigator.clipboard.writeText(share); e.target.textContent = 'Скопировано'; }
      catch (_) { e.target.outerHTML = `<p class="small" style="white-space:pre-line;user-select:text">${esc(share)}</p>`; }
    };
    $('.done', box).onclick = closePlayer;
  }
  $('.close', head).onclick = closePlayer;
  openPlayer([cv, head, game], () => { stop(); cancelAnimationFrame(raf); orbitStart(); }, true);
  requestAnimationFrame(() => skyDraw(cv, 0));
  question();
}

/* ---------- запуск ---------- */
const globeOK = !!M110 && Globe.init($('#globe'), C, M110);
let detail = false;
function loadDetail() {
  if (detail || !globeOK) return; detail = true;
  fetch('g50.bin').then(r => { if (!r.ok) throw new Error('g50'); return r.arrayBuffer(); }).then(Globe.setDetail).catch(() => { detail = false; });
}
applyTheme(); refreshLearned(); ring(); more();
let liveAt = 0;
function loadLive() {
  if (!window.KZ_NEWS_URL || Date.now() - liveAt < 18e5) return;
  liveAt = Date.now();
  fetch(window.KZ_NEWS_URL, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(j => {
    if (!j?.items?.length) return;
    const keep = cachedLive().filter(o => S.saved.includes(o.id) && !j.items.some(i => i.id === o.id));
    try { localStorage.setItem(LIVE_KEY, JSON.stringify(j.items.concat(keep))); } catch (_) {}
    if (addLive(j.items)) { newsQ = []; toast('В ленте появились свежие новости'); }
  }).catch(() => { liveAt = 0; });
}
loadLive();
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadLive(); });
$('#splash').classList.add('off');
setTimeout(loadDetail, 2500);
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(repaint, 150); });
})();
