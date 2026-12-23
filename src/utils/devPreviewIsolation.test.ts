import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanupNativeServiceWorkersAndCaches,
  isEmbeddedPreviewFrame,
  resolveServiceWorkerStartupAction,
  unregisterDevServiceWorkers,
} from './notificationQuickAddCore';
import { patchDisabledHmrViteClient } from './viteClientPatch';
import { buildNativeCleanupServiceWorkerJs } from '../../scripts/nativeServiceWorker.mjs';

test('isEmbeddedPreviewFrame detects top-level vs embedded and cross-origin restricted frames', () => {
  const topWin = {};
  assert.equal(isEmbeddedPreviewFrame({ self: topWin, top: topWin }), false);
  assert.equal(isEmbeddedPreviewFrame({ self: {}, top: topWin }), true);
  assert.equal(
    isEmbeddedPreviewFrame({
      self: {},
      get top() {
        throw new DOMException('Blocked cross-origin frame access', 'SecurityError');
      },
    }),
    true
  );
});

test('resolveServiceWorkerStartupAction gates Service Worker registration in embedded frames and native Android APKs', () => {
  assert.equal(
    resolveServiceWorkerStartupAction({ hasServiceWorker: false, isEmbedded: false, isDev: true }),
    'skip'
  );
  assert.equal(
    resolveServiceWorkerStartupAction({
      hasServiceWorker: true,
      isEmbedded: false,
      isDev: false,
      isNativeAndroid: true,
    }),
    'unregister-native'
  );
  assert.equal(
    resolveServiceWorkerStartupAction({
      hasServiceWorker: true,
      isEmbedded: false,
      isDev: true,
      isNativeAndroid: true,
    }),
    'unregister-native'
  );
  assert.equal(
    resolveServiceWorkerStartupAction({ hasServiceWorker: true, isEmbedded: true, isDev: true }),
    'unregister-dev'
  );
  assert.equal(
    resolveServiceWorkerStartupAction({ hasServiceWorker: true, isEmbedded: true, isDev: false }),
    'skip'
  );
  assert.equal(
    resolveServiceWorkerStartupAction({ hasServiceWorker: true, isEmbedded: false, isDev: true }),
    'register-dev'
  );
  assert.equal(
    resolveServiceWorkerStartupAction({ hasServiceWorker: true, isEmbedded: false, isDev: false }),
    'register-prod'
  );
});

test('unregisterDevServiceWorkers removes only dev-sw registrations and skips production sw.js', async () => {
  const calls: string[] = [];
  const fakeRegs = [
    {
      active: { scriptURL: 'https://example.test/dev-sw.js' },
      unregister: async () => {
        calls.push('dev-active');
        return true;
      },
    },
    {
      waiting: { scriptURL: 'https://example.test/?dev-sw' },
      unregister: async () => {
        calls.push('dev-waiting');
        return true;
      },
    },
    {
      active: { scriptURL: 'https://example.test/sw.js' },
      unregister: async () => {
        calls.push('prod-sw');
        return true;
      },
    },
  ] as unknown as ServiceWorkerRegistration[];

  const removed = await unregisterDevServiceWorkers({
    getRegistrations: async () => fakeRegs,
  });

  assert.equal(removed, 2);
  assert.deepEqual(calls, ['dev-active', 'dev-waiting']);
});

test('cleanupNativeServiceWorkersAndCaches unregisters all Service Workers and deletes Workbox/YAPTO caches', async () => {
  const unregisteredUrls: string[] = [];
  const deletedCaches: string[] = [];

  const res = await cleanupNativeServiceWorkersAndCaches({
    swContainer: {
      getRegistrations: async () =>
        [
          {
            active: { scriptURL: 'https://localhost/sw.js' },
            unregister: async () => {
              unregisteredUrls.push('sw.js');
              return true;
            },
          },
          {
            waiting: { scriptURL: 'https://localhost/dev-sw.js' },
            unregister: async () => {
              unregisteredUrls.push('dev-sw.js');
              return true;
            },
          },
        ] as unknown as ServiceWorkerRegistration[],
    },
    cacheStorage: {
      keys: async () => [
        'workbox-precache-v2-https://localhost/',
        'yapto-pages-cache',
        'yapto-google-fonts-webfonts',
        'unrelated-cache',
      ],
      delete: async (key: string) => {
        deletedCaches.push(key);
        return true;
      },
    },
  });

  assert.equal(res.unregisteredCount, 2);
  assert.equal(res.deletedCachesCount, 3);
  assert.deepEqual(unregisteredUrls, ['sw.js', 'dev-sw.js']);
  assert.deepEqual(deletedCaches, [
    'workbox-precache-v2-https://localhost/',
    'yapto-pages-cache',
    'yapto-google-fonts-webfonts',
  ]);
});

test('patchDisabledHmrViteClient emits synchronous connect/disconnect to prevent SendBeforeConnectError', () => {
  const clientPath = path.resolve(process.cwd(), 'node_modules/vite/dist/client/client.mjs');
  const rawClient = fs.readFileSync(clientPath, 'utf8');
  const patched = patchDisabledHmrViteClient(rawClient);

  assert.notEqual(patched, rawClient);
  assert.match(
    patched,
    /const transport = normalizeModuleRunnerTransport\(\{ connect\(\) \{\}, disconnect\(\) \{\}, send\(\) \{\} \}\);\s*let willUnload = false;/
  );
  assert.equal(patched.includes('async connect() {}, async disconnect()'), false);
});

test('Worker Quick Add core and Service Worker stay free of Capacitor and DOM bridge imports', () => {
  const swSource = fs.readFileSync(path.resolve(process.cwd(), 'src/sw.ts'), 'utf8');
  const coreSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/notificationQuickAddCore.ts'),
    'utf8'
  );
  const mainActivitySource = fs.readFileSync(
    path.resolve(process.cwd(), 'android-overlay/java/app/yapto/notes/MainActivity.java'),
    'utf8'
  );

  assert.equal(swSource.includes("from './utils/notificationQuickAdd'"), false);
  assert.equal(swSource.includes("from './utils/notificationQuickAddCore'"), true);
  assert.equal(coreSource.includes('@capacitor'), false);
  assert.equal(coreSource.includes('yaptoNativeBridge'), false);
  assert.match(mainActivitySource, /clearWebViewCacheOnVersionChange/);
  assert.match(mainActivitySource, /webView\.clearCache\(true\)/);
  assert.match(mainActivitySource, /LOAD_NO_CACHE/);
  assert.match(mainActivitySource, /webView\.post\(webView::reload\)/);
});

test('native Android APK cleanup Service Worker deletes caches, unregisters, and never precaches', () => {
  const swJs = buildNativeCleanupServiceWorkerJs();
  const apkWorkflow = fs.readFileSync(
    path.resolve(process.cwd(), '.github/workflows/android-apk.yml'),
    'utf8'
  );
  const viteConfig = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');

  assert.equal(swJs.includes('precacheAndRoute'), false);
  assert.match(swJs, /self\.skipWaiting\(\)/);
  assert.match(swJs, /workbox-\|yapto-/);
  assert.match(swJs, /self\.registration\.unregister\(\)/);
  assert.match(swJs, /client\.navigate\(client\.url\)/);
  assert.match(viteConfig, /VITE_NATIVE_APK/);
  assert.match(apkWorkflow, /VITE_NATIVE_APK:\s*'true'/);
  assert.match(apkWorkflow, /Verify Cleanup-Only Service Worker in Android Assets/);
});
