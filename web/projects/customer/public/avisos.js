// Recibe los avisos de una tienda, aunque la página esté cerrada. Se registra una vez por tienda y solo conoce su
// dirección: no puede abrir la de otra.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const notice = event.data.json();
  event.waitUntil(
    self.registration.showNotification(notice.title, {
      body: notice.body,
      tag: notice.tag,
      renotify: true,
      lang: 'es-MX',
      icon: '/icono-192.png',
      badge: '/insignia-96.png',
      vibrate: [200, 100, 200, 100, 400],
      data: { path: notice.path },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openOrder(event.notification.data.path));
});

async function openOrder(path) {
  const home = self.registration.scope;
  const wanted = new URL(path, home).href;
  const url = wanted.startsWith(home) ? wanted : home;
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open =
    pages.find((page) => page.url === url) ?? pages.find((page) => page.url.startsWith(home));
  if (open === undefined) {
    return self.clients.openWindow(url);
  }

  await open.focus();
  // La página cambia de pedido sola, sin volver a cargarse.
  open.postMessage({ open: new URL(url).pathname });
}
