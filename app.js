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
let C, D, T110;
try {
  const get = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r.json(); };
  [C, D, T110] = await Promise.all(['countries.json', 'content.json', 'w110.json'].map(get));
} catch (e) {
  $('#splashText').textContent = 'Не удалось загрузить данные. Проверьте интернет и обновите страницу.';
  return;
}
const byId = Object.fromEntries(C.map(c => [c.id, c]));
const lessonById = Object.fromEntries(D.lessons.map(l => [l.id, l]));
const srcLink = k => { const s = D.sources[k]; return s ? `<a class="src" href="${esc(s[1])}" target="_blank" rel="noopener">Источник: ${esc(s[0])} ↗</a>` : ''; };

/* ---------- сохранение ---------- */
const KEY = 'krugozor.v1';
const S = { seen: {}, saved: [], lessons: {}, geo: {}, days: {}, daily: {}, best: 0 };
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

/* ---------- вкладки ---------- */
const views = ['feedView', 'mapView', 'orbitView'];
function show(id) {
  const i = views.indexOf(id);
  $$('.view').forEach(v => v.classList.toggle('on', v.id === id));
  $$('.tabs button').forEach((b, n) => { b.classList.toggle('on', n === i); b.setAttribute('aria-selected', n === i); });
  $('.tabs .pill').style.transform = `translateX(${i * 100}%)`;
  closeSheet();
  if (id === 'mapView') requestAnimationFrame(() => { Globe.resize(); });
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
function openPlayer(node, onClose) { lastFocus = document.activeElement; playerClose = onClose; player.innerHTML = ''; player.append(...node); player.classList.add('on'); player.setAttribute('aria-hidden', 'false'); setBg(true); player.focus({ preventScroll: true }); }
function closePlayer() {
  if (!player.classList.contains('on')) return;
  player.classList.remove('on'); player.setAttribute('aria-hidden', 'true'); document.activeElement?.blur(); setBg(false); restoreFocus();
  const f = playerClose; playerClose = null; f && f();
}

/* ---------- лента ---------- */
const CAT = { eco: 'Экономика', geo: 'Геополитика', history: 'История', world: 'Мир' };
const COLOR = { eco: '#ffb454', geo: '#52d6c4', history: '#c39bff', world: '#74b6ff' };
const feed = $('#feed');
let factQ = [], quizQ = [], teaserQ = [], countryQ = [], count = 0;
const nextFact = () => { if (!factQ.length) factQ = shuffle(D.facts).sort((a, b) => (S.seen[a.id] || 0) - (S.seen[b.id] || 0)); return factQ.shift(); };
const nextQuiz = () => { if (!quizQ.length) quizQ = shuffle(D.lessons.flatMap(l => l.quiz.map(q => ({ l, q })))); return quizQ.shift(); };
const nextLesson = () => { if (!teaserQ.length) teaserQ = shuffle(D.lessons).sort((a, b) => !!S.lessons[a.id] - !!S.lessons[b.id]); return teaserQ.shift(); };
const nextCountry = () => { if (!countryQ.length) countryQ = shuffle(C.filter(c => !['XK', 'TW', 'PS', 'IL'].includes(c.id))); return countryQ.shift(); };

function art(canvas, seed, color) {
  const r = { width: canvas.clientWidth, height: canvas.clientHeight }; if (!r.width || !r.height) return;
  const d = Math.min(devicePixelRatio || 1, 2); canvas.width = r.width * d; canvas.height = r.height * d;
  const c = canvas.getContext('2d'); c.scale(d, d);
  let s = seed * 997 + 13; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const x = r.width / 2, y = r.height / 2, R = Math.min(x, y) * .34;
  const g = c.createRadialGradient(x - R * .4, y - R * .4, 2, x, y, R);
  g.addColorStop(0, '#fff'); g.addColorStop(.2, color); g.addColorStop(1, '#0c1530');
  c.shadowColor = color; c.shadowBlur = 40; c.fillStyle = g; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); c.shadowBlur = 0;
  for (let i = 0; i < 3; i++) {
    const a = rnd() * 3.14, rx = R * (1.5 + i * .55), ry = rx * (.22 + rnd() * .25);
    c.strokeStyle = 'rgba(220,232,255,.28)'; c.lineWidth = 1; c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, 7); c.stroke();
    const t = rnd() * 6.28, px = x + rx * Math.cos(t) * Math.cos(a) - ry * Math.sin(t) * Math.sin(a), py = y + rx * Math.cos(t) * Math.sin(a) + ry * Math.sin(t) * Math.cos(a);
    c.fillStyle = color; c.beginPath(); c.arc(px, py, 4.5, 0, 7); c.fill();
  }
}

function factCard(f) {
  const color = COLOR[f.cat], saved = S.saved.includes(f.id);
  const n = el(`<div class="slot" data-fact="${f.id}"><article class="card" style="--c:${color}">
    <div class="art"><canvas></canvas></div>
    <div class="body"><span class="chip">${CAT[f.cat]}</span><h2>${esc(f.title)}</h2><p>${esc(f.text)}</p>${srcLink(f.src)}</div>
    <div class="acts"><button class="btn save ${saved ? 'saved' : ''}" aria-pressed="${saved}">${saved ? 'Сохранено' : 'Сохранить'}</button>${f.iso && byId[f.iso] ? '<button class="btn map">На карте</button>' : ''}</div></article></div>`);
  $('.save', n).onclick = e => {
    const i = S.saved.indexOf(f.id); i < 0 ? S.saved.push(f.id) : S.saved.splice(i, 1); save();
    e.target.classList.toggle('saved', i < 0); e.target.textContent = i < 0 ? 'Сохранено' : 'Сохранить'; e.target.setAttribute('aria-pressed', i < 0);
  };
  const m = $('.map', n); if (m) m.onclick = () => { show('mapView'); requestAnimationFrame(() => openCountry(f.iso)); };
  n.draw = () => f.iso && byId[f.iso] ? Globe.mini($('canvas', n), f.iso, color) : art($('canvas', n), +f.id.slice(1), color);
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
  const n = el(`<div class="slot"><article class="card" style="--c:${COLOR[l.track]}"><div class="body mid">
    <span class="chip">Проверь себя · ${esc(l.title)}</span><h2>${esc(q[0])}</h2><div class="opts"></div><p class="why small" aria-live="polite" hidden></p></div>
    <div class="acts"><button class="btn">Открыть урок</button></div></article></div>`);
  optionsBlock(q, $('.opts', n), ok => { const w = $('.why', n); w.hidden = false; w.textContent = (ok ? 'Верно. ' : 'Не совсем. ') + q[2]; });
  $('.acts button', n).onclick = () => openLesson(l);
  return n;
}
function lessonCard(l) {
  const n = el(`<div class="slot"><article class="card" style="--c:${COLOR[l.track]}"><div class="big" aria-hidden="true">${l.emoji}</div>
    <div class="body"><span class="chip">Урок на 3 минуты</span><h2>${esc(l.title)}</h2><p>${esc(l.sub)}</p></div>
    <div class="acts"><button class="btn primary">${S.lessons[l.id] ? 'Пройти ещё раз' : 'Начать урок'}</button></div></article></div>`);
  $('button', n).onclick = () => openLesson(l);
  return n;
}
function countryCard(c) {
  const n = el(`<div class="slot"><article class="card" style="--c:${COLOR.world}"><div class="big" aria-hidden="true">${c.flag}</div>
    <div class="body"><span class="chip">Страна</span><h2>${esc(c.name)}</h2><p class="a">Помните, какая у неё столица?</p></div>
    <div class="acts"><button class="btn primary rev">Показать</button><button class="btn map">На карте</button></div></article></div>`);
  $('.rev', n).onclick = e => { $('.a', n).innerHTML = `Столица — <b>${esc(c.cap)}</b>.${c.capnote ? ' ' + esc(c.capnote) : ''}`; e.target.disabled = true; act(); };
  $('.map', n).onclick = () => { show('mapView'); requestAnimationFrame(() => openCountry(c.id)); };
  return n;
}
function restCard() {
  const n = el(`<div class="slot"><article class="card" style="--c:${COLOR.geo}"><div class="big" aria-hidden="true">🌤️</div>
    <div class="body"><span class="chip">Пауза</span><h2>Ещё 20 карточек позади</h2><p>Можно спокойно закрыть приложение, а можно проверить, что осталось в голове.</p></div>
    <div class="acts"><button class="btn primary">Полететь на «Орбиту»</button></div></article></div>`);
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
const paintIO = new IntersectionObserver(es => es.forEach(e => {
  const n = e.target; if (!n.draw) return;
  if (e.isIntersecting) n.draw();
  else { const cv = $('canvas', n); if (cv) cv.width = cv.height = 0; }
}), { root: feed, rootMargin: '100% 0px' });
const moreIO = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { moreIO.disconnect(); more(); } }, { root: feed, rootMargin: '0px 0px 300% 0px' });
const PLAN = ['fact', 'fact', 'quiz', 'fact', 'country', 'fact', 'lesson', 'fact', 'quiz', 'fact'];
function more() {
  let last;
  for (let i = 0; i < 10; i++) {
    const kind = PLAN[count % PLAN.length];
    last = kind === 'fact' ? factCard(nextFact()) : kind === 'quiz' ? quizCard(nextQuiz()) : kind === 'country' ? countryCard(nextCountry()) : lessonCard(nextLesson());
    feed.append(last); seenIO.observe(last); leaveIO.observe(last); paintIO.observe(last); count++;
    if (count % 20 === 0) { const r = restCard(); feed.append(r); last = r; }
  }
  moreIO.observe(last);
}

/* ---------- уроки ---------- */
$$('.seg button').forEach(b => b.onclick = () => {
  $$('.seg button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
  const l = b.dataset.seg === 'lessons';
  feed.style.display = l ? 'none' : ''; $('#lessonList').hidden = !l; if (l) lessonList();
});
function lessonList() {
  const group = (t, name) => `<h3>${name}</h3><div class="grid">${D.lessons.filter(l => l.track === t).map(l => {
    const p = S.lessons[l.id];
    return `<button class="row" data-l="${l.id}"><span class="em" aria-hidden="true">${l.emoji}</span><span class="t"><b>${esc(l.title)}</b><small>${esc(l.sub)}</small></span><span class="st ${p ? 'ok' : ''}">${p ? `✓ ${p.score}/${l.quiz.length}` : '›'}</span></button>`;
  }).join('')}</div>`;
  $('#lessonList').innerHTML = `<div class="wrap">${group('eco', 'Экономика')}${group('geo', 'Геополитика')}</div>`;
  $$('#lessonList .row').forEach(b => b.onclick = () => openLesson(lessonById[b.dataset.l]));
}
function openLesson(l) {
  const total = 1 + l.cards.length + l.quiz.length + 1; let cur = 0, score = 0;
  const answered = new Set();
  const head = el(`<div class="phead"><button class="close" aria-label="Закрыть урок">✕</button><div class="segs">${'<i></i>'.repeat(total)}</div></div>`);
  const pages = el(`<div class="pages" style="--c:${COLOR[l.track]}">
    <section class="page"><div><div class="em" aria-hidden="true">${l.emoji}</div><h2>${esc(l.title)}</h2><p class="sub">${esc(l.sub)}. ${l.cards.length} коротких карточек и ${l.quiz.length} вопроса.</p></div></section>
    ${l.cards.map(c => `<section class="page"><div><h2>${esc(c[0])}</h2><p>${esc(c[1])}</p></div></section>`).join('')}
    ${l.quiz.map((q, i) => `<section class="page"><div><p class="small sub">Вопрос ${i + 1} из ${l.quiz.length}</p><h3>${esc(q[0])}</h3><div class="opts" data-q="${i}"></div><p class="why" aria-live="polite" hidden></p></div></section>`).join('')}
    <section class="page"><div><div class="em" aria-hidden="true">🎯</div><h2 class="endT"></h2><p class="endP sub"></p><div>${l.src.map(k => `<div>${srcLink(k)}</div>`).join('')}</div></div></section></div>`);
  const foot = el(`<div class="pfoot"><button class="btn back">Назад</button><button class="btn primary next">Дальше</button></div>`);
  $$('.opts', pages).forEach(box => {
    const i = +box.dataset.q;
    optionsBlock(l.quiz[i], box, ok => { answered.add(i); if (ok) score++; const w = box.nextElementSibling; w.hidden = false; w.textContent = (ok ? 'Верно. ' : 'Не совсем. ') + l.quiz[i][2]; end(); });
  });
  function end() {
    const full = answered.size === l.quiz.length;
    $('.endT', pages).textContent = full ? `${score} из ${l.quiz.length}` : 'Почти всё';
    $('.endP', pages).textContent = full ? 'Урок пройден. Вопросы по этой теме встретятся в игре «Орбита».' : 'Ответьте на все вопросы, чтобы урок засчитался.';
    if (full) { S.lessons[l.id] = { score: Math.max(score, S.lessons[l.id]?.score || 0) }; save(); }
  }
  const mark = () => {
    $$('.segs i', head).forEach((s, i) => s.classList.toggle('on', i <= cur));
    $('.back', foot).disabled = cur === 0;
    $('.next', foot).textContent = cur === total - 1 ? 'Готово' : 'Дальше';
  };
  const go = i => pages.scrollTo({ left: i * pages.clientWidth, behavior: RM ? 'auto' : 'smooth' });
  pages.addEventListener('scroll', () => { const i = Math.round(pages.scrollLeft / pages.clientWidth); if (i !== cur) { cur = i; mark(); } }, { passive: true });
  $('.next', foot).onclick = () => cur === total - 1 ? closePlayer() : go(cur + 1);
  $('.back', foot).onclick = () => go(cur - 1);
  $('.close', head).onclick = closePlayer;
  end(); mark();
  openPlayer([head, pages, foot], () => { if (!$('#lessonList').hidden) lessonList(); });
}

/* ---------- профиль ---------- */
$('#meBtn').onclick = () => {
  const learned = C.filter(c => (S.geo[c.id] || 0) >= 2).length;
  const saved = S.saved.map(id => D.facts.find(f => f.id === id)).filter(Boolean);
  const stat = (a, b) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`;
  openSheet(`<h2>Мой прогресс</h2>
    <div class="stats">${stat('Карточек сегодня', `${S.days[dkey()] || 0} из ${GOAL}`)}${stat('Дней подряд', streak())}${stat('Уроков пройдено', `${Object.keys(S.lessons).length} из ${D.lessons.length}`)}${stat('Стран выучено', `${learned} из ${C.length}`)}${stat('Рекорд высоты', nf(S.best) + ' км')}</div>
    <div class="block"><h3>Сохранённые факты</h3>${saved.length ? `<ul class="facts">${saved.map(f => `<li><b>${esc(f.title)}</b><br>${esc(f.text)}<br>${srcLink(f.src)}</li>`).join('')}</ul>` : '<p class="sub">Пока пусто. Нажмите «Сохранить» на карточке в ленте.</p>'}</div>
    <div class="block"><h3>Откуда данные</h3><p class="small sub">Страны: CIA World Factbook, последний выпуск (издание закрыто в феврале 2026, цифры в основном за 2024–2025). Уроки и факты: МВФ, ЕЦБ, EIA, МЭА и другие источники, ссылка есть на каждой карточке и в конце урока. Это учебные упрощения, и мир меняется: для важных решений проверяйте свежие данные.</p></div>
    <p class="small sub">Прогресс хранится только в этом браузере.</p>
    <button class="btn wide" id="reset">Сбросить прогресс</button>`, { modal: true, full: true });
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

function countryHTML(c) {
  const stat = (a, b, y) => b ? `<div class="stat"><small>${a}${y ? ', ' + y : ''}</small><b>${b}</b></div>` : '';
  const pctv = x => x && x[0].toLocaleString('ru-RU') + '%';
  const block = (h, t) => t ? `<div class="block"><h3>${h}</h3>${t}</div>` : '';
  const max = Math.max(...c.partners.map(p => p[1]), 1);
  const nb = C.filter(k => c.borders.includes(k.iso3));
  return `<div class="chead"><span class="fl" aria-hidden="true">${c.flag}</span><div><h2>${esc(c.name)}</h2><div class="sub">Столица: ${esc(c.cap)}</div></div></div>
  ${c.capnote ? `<p class="small sub">${esc(c.capnote)}</p>` : ''}
  ${c.note ? `<div class="note">${esc(c.note)}</div>` : ''}
  <div class="stats">${stat('Население', c.pop && people(c.pop))}${stat('Площадь', (c.area < 10 ? c.area.toLocaleString('ru-RU') : nf(c.area)) + ' км²')}${stat('ВВП', c.gdp && money(c.gdp[0]), c.gdp?.[1])}${stat('ВВП на душу по ППС', c.pc && '$' + nf(c.pc[0]), c.pc?.[1])}${stat('Рост экономики', pctv(c.growth), c.growth?.[1])}${stat('Инфляция', pctv(c.infl), c.infl?.[1])}</div>
  ${block('История', c.history && `<p>${esc(c.history)}</p>`)}
  ${block('Экономика', c.economy && `<p>${esc(c.economy)}</p>`)}
  ${block('Интересные факты', c.facts && `<ul class="facts">${c.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>`)}
  ${block('Что продаёт миру', c.exports.length && `<div class="tags">${c.exports.map(x => `<span>${esc(x)}</span>`).join('')}</div>`)}
  ${block('Главные покупатели', c.partners.length && c.partners.map(p => `<div class="bar"><span>${esc(p[0])}</span><span><i style="display:block;width:${p[1] / max * 100}%"></i></span><span>${p[1]}%</span></div>`).join(''))}
  ${block('Устройство', `<p>${esc(c.gov)}${c.lang.length ? `. Языки: ${esc(c.lang.join(', '))}` : ''}${c.cur.length ? `. Валюта: ${esc(c.cur.join(', '))}` : ''}.</p>`)}
  ${block('Соседи', nb.length && `<div class="tags">${nb.map(k => `<button data-go="${k.id}">${k.flag} ${esc(k.name)}</button>`).join('')}</div>`)}
  <p class="small sub">Цифры: CIA World Factbook, выпуск 2026 года. История и факты: краткий пересказ по тому же справочнику с дополнениями из общеизвестных событий. <a href="${D.sources.fb[1]}" target="_blank" rel="noopener">Архив ↗</a></p>`;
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
  const mark = () => $$('#regs button').forEach(b => { const on = b.dataset.r === region; b.style.background = on ? 'var(--acc)' : ''; b.setAttribute('aria-pressed', on); });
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
const TIERS = [null, ['Взлёт', 100, '#8fb8ff'], ['Облака', 250, '#c9e4ff'], ['Стратосфера', 450, '#52d6c4'], ['Орбита', 700, '#ffb454'], ['Дальний космос', 1000, '#d8a7ff']];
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
  g.addColorStop(0, mix([12, 28, 66], [2, 3, 8])); g.addColorStop(1, mix([40, 92, 170], [8, 9, 26]));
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
  openPlayer([cv, head, game], () => { stop(); cancelAnimationFrame(raf); orbitStart(); });
  requestAnimationFrame(() => skyDraw(cv, 0));
  question();
}

/* ---------- запуск ---------- */
Globe.init($('#globe'), C, T110);
refreshLearned();
ring(); more();
$('#splash').classList.add('off');
fetch('w50.json').then(r => r.json()).then(Globe.setDetail).catch(() => {});
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { $$('.slot', feed).forEach(n => { const cv = $('canvas', n); if (cv && cv.width && n.draw) n.draw(); }); if ($('#orbitView').classList.contains('on')) skyDraw($('#hero'), 1200); }, 150); });
})();
