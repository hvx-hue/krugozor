// установка и работа без сети
if ('serviceWorker' in navigator) {
  const first = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!first) return;
    const n = document.createElement('div'); n.className = 'offline-ok'; n.setAttribute('role', 'status');
    n.textContent = 'Готово: приложение сохранено и работает без интернета';
    document.body.append(n); setTimeout(() => n.remove(), 5000);
  }).catch(() => {});
}
navigator.storage?.persist?.().catch(() => {});
