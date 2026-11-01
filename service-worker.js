self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith("promessa-club"))
          .map((name) => caches.delete(name)),
      );
      await self.registration.unregister();
      await self.clients.claim();
    })(),
  );
});
