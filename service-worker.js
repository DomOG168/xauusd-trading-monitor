self.addEventListener('install', event => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('push', event => {
  let data = {}; try { data = event.data ? event.data.json() : {}; } catch (_) {}
  const title = data.title || 'XAUUSD Scanner';
  const options = { body: data.body || 'A new XAUUSD setup candidate was detected.', tag: data.tag || 'xauusd-watch', renotify: false, data: data.data || { url: './' }, icon: './icon.png', badge: './icon.png' };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener('notificationclick', event => {
  event.notification.close(); const url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil((async () => { const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true }); for (const win of wins) { if ('focus' in win) { await win.focus(); if ('navigate' in win) await win.navigate(url); return; } } if (clients.openWindow) await clients.openWindow(url); })());
});
