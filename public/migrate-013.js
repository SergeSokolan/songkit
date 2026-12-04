/* global self, caches, URL */
// The deployed 0.13.0 worker cached this immutable entry, but its UI cannot
// apply updates outside the drum editor. Only migrate that cache generation.
const legacyEntry = new URL('assets/index-Bz9zZIy8.js', self.registration.scope);
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      if (self.registration.active && (await caches.match(legacyEntry.href))) {
        await self.skipWaiting();
      }
    })(),
  );
});

// A recovery link explicitly opts this window into reopening the editor.
// Other open windows may contain a recording or unfinished edits.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        const url = new URL(client.url);
        if (
          url.origin + url.pathname !== self.registration.scope ||
          url.searchParams.get('view') !== 'editor' ||
          url.searchParams.get('update') !== '1'
        )
          continue;
        url.searchParams.delete('update');
        // Navigation itself can depend on activation finishing.
        void client.navigate(url.href).catch(() => {});
      }
    })(),
  );
});
