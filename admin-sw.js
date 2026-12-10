/* Service worker for the admin page: it makes the page installable as an app, shows notifications
   ("dishes are ready", "new request") and says plainly when there is no internet. It caches nothing:
   every page and every number always comes fresh from the internet. Tapping a notification opens (or brings back) the admin page. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const page = list.find(c => /admin\.html/.test(c.url));
    return page ? page.focus() : self.clients.openWindow("admin.html");
  }));
});

// No internet: a short page in English and Amharic instead of the browser's error (pages only; data requests are left alone)
const OFFLINE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Selam Staff</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f7e8e8;color:#1b1b1b;text-align:center}
main{background:#fff;padding:32px;border-radius:12px;max-width:340px}h1{font-size:1.2rem;color:#8a0303}button{background:#8a0303;color:#fff;border:0;border-radius:8px;padding:12px 20px;font-size:1rem}</style></head>
<body><main><h1>No internet</h1><p>Check the Wi-Fi or mobile data, then try again.</p><p>ኢንተርኔት የለም። ዋይፋዩን ወይም የሞባይል ዳታውን ያረጋግጡ፤ ከዚያ እንደገና ይሞክሩ።</p>
<button onclick="location.reload()">Try again · እንደገና</button></main></body></html>`;
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
