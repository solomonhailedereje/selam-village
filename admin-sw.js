/* Service worker for the admin page: only so phones can show "dishes are ready" notifications to waiters.
   It caches nothing. Tapping a notification opens (or brings back) the admin page. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const page = list.find(c => /admin\.html/.test(c.url));
    return page ? page.focus() : self.clients.openWindow("admin.html");
  }));
});
