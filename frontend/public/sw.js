self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  const data = event.data?.json() || { title: "AgriLink update", body: "You have a new notification." };
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/agrilink-mark.png", data: data.url || "/notifications" }));
});
self.addEventListener("notificationclick", (event) => { event.notification.close(); event.waitUntil(self.clients.openWindow(event.notification.data || "/notifications")); });
