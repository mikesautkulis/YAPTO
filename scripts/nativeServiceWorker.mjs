/**
 * Generates a minimal, self-destructing Service Worker emitted as `dist/sw.js`
 * exclusively for native Android APK builds (`VITE_NATIVE_APK=true`).
 *
 * If an earlier APK registered a Workbox-precaching `sw.js` on `https://localhost/`,
 * installing this worker breaks the stale cache loop even when the old JS bundle
 * is trapped in `workbox-precache-*`: it skips waiting, deletes `workbox-*` and
 * `yapto-*` caches, unregisters itself, and reloads same-origin window clients once
 * so they load straight from Capacitor's fresh APK assets.
 */
export function buildNativeCleanupServiceWorkerJs() {
  return `// Self-destructing cleanup-only Service Worker for native Android APK builds.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        if (typeof caches !== 'undefined' && caches.keys && caches.delete) {
          const keys = await caches.keys();
          const staleKeys = keys.filter((key) => /^(?:workbox-|yapto-)/i.test(key));
          await Promise.all(staleKeys.map((key) => caches.delete(key).catch(() => false)));
        }
      } catch {
        // Ignore CacheStorage cleanup errors
      }

      try {
        if (self.registration && self.registration.unregister) {
          await self.registration.unregister();
        }
      } catch {
        // Ignore unregister errors
      }

      try {
        if (self.clients && self.clients.matchAll) {
          const windowClients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          const origin = self.location ? self.location.origin : '';
          await Promise.all(
            windowClients.map((client) => {
              try {
                if (origin && client.url && !client.url.startsWith(origin)) {
                  return Promise.resolve();
                }
                if (typeof client.navigate === 'function' && client.url) {
                  return client.navigate(client.url).catch(() => null);
                }
              } catch {
                // Ignore client navigation errors
              }
              return Promise.resolve();
            })
          );
        }
      } catch {
        // Ignore clients lookup errors
      }
    })()
  );
});
`;
}
