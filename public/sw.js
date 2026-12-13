/* Service worker de BITACORA: recibe las notificaciones push y abre la app al tocarlas. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { cuerpo: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(d.titulo || "BITACORA", {
    body: d.cuerpo || "", icon: "/icons/icon-192.png", badge: "/icons/favicon-64.png",
    tag: d.etiqueta || "bitacora", data: { url: d.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
    for (const v of ventanas) { if (v.url.startsWith(self.location.origin) && "focus" in v) { v.navigate(destino); return v.focus(); } }
    return self.clients.openWindow(destino);
  }));
});
