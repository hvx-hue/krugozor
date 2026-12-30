// установка, работа без сети и обновления
(() => {
  navigator.storage?.persist?.().catch(() => {});
  if (!('serviceWorker' in navigator)) return;
  const first = !navigator.serviceWorker.controller;
  const note = (text, button) => {
    const n = document.createElement('div'); n.className = 'offline-ok'; n.setAttribute('role', 'status'); n.textContent = text;
    if (button) { const b = document.createElement('button'); b.textContent = button; b.onclick = () => location.reload(); n.append(b); }
    else setTimeout(() => n.remove(), 5000);
    document.body.append(n);
  };
  let told = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!first && !told) { told = true; note('Вышла новая версия', 'Обновить'); } });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    return navigator.serviceWorker.ready;
  }).then(() => { if (first) note('Готово: приложение сохранено и работает без интернета'); }).catch(() => {});
})();
