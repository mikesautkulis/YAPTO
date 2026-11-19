import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import {
  QUICK_ADD_BROADCAST_CHANNEL,
  QUICK_ADD_NOTIFICATION_TAG,
  QuickAddBroadcastMessage,
  QuickAddTarget,
  buildQuickAddNotificationPayload,
  enqueueQuickAddCapture,
  getPinnedNotificationConfig,
  setPinnedNotificationConfig,
} from './utils/notificationQuickAdd';

interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwWindowClient {
  id: string;
  url: string;
  focused?: boolean;
  focus(): Promise<SwWindowClient>;
  postMessage(message: unknown): void;
}

interface SwClients {
  matchAll(options?: {
    type?: 'window' | 'worker' | 'all';
    includeUncontrolled?: boolean;
  }): Promise<SwWindowClient[]>;
  openWindow(url: string): Promise<SwWindowClient | null>;
}

interface SwNotificationInstance {
  tag?: string;
  data?: { url?: string };
  close(): void;
}

interface SwNotificationEvent extends SwExtendableEvent {
  action: string;
  reply?: string;
  notification: SwNotificationInstance;
}

interface SwExtendableMessageEvent extends SwExtendableEvent {
  data?: {
    type?: string;
    statusMessage?: string;
  };
}

interface SwRegistration {
  showNotification(title: string, options?: NotificationOptions): Promise<void>;
  getNotifications(filter?: { tag?: string }): Promise<SwNotificationInstance[]>;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  location: Location;
  registration: SwRegistration;
  clients: SwClients;
  skipWaiting(): Promise<void>;
  addEventListener(type: 'notificationclick', listener: (event: SwNotificationEvent) => void): void;
  addEventListener(type: 'message', listener: (event: SwExtendableMessageEvent) => void): void;
}

const sw = self as unknown as SwGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SwGlobalScope).__WB_MANIFEST);
sw.skipWaiting();
clientsClaim();

// Network-first for HTML page navigation so offline launches always resolve
registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    url.origin === sw.location.origin &&
    !url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'yapto-pages-cache',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Cache Google Fonts stylesheets and font files
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({
    cacheName: 'yapto-google-fonts-stylesheets',
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'yapto-google-fonts-webfonts',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
      new ExpirationPlugin({
        maxEntries: 16,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  })
);

async function showPersistentQuickAddNotification(statusMessage?: string): Promise<void> {
  const { title, options } = buildQuickAddNotificationPayload(statusMessage);
  try {
    await sw.registration.showNotification(title, options as NotificationOptions);
  } catch {
    await sw.registration.showNotification(title, {
      ...options,
      actions: [
        { action: 'save-todo', title: 'Save Todo' },
        { action: 'save-note', title: 'Save Note' },
      ],
    } as NotificationOptions);
  }
}

async function notifyClients(message: QuickAddBroadcastMessage): Promise<SwWindowClient[]> {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(QUICK_ADD_BROADCAST_CHANNEL);
      channel.postMessage(message);
      channel.close();
    } catch {
      // Ignore BroadcastChannel fallback error
    }
  }

  const windowClients = await sw.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });

  for (const client of windowClients) {
    client.postMessage(message);
  }

  return windowClients;
}

async function handleNotificationClick(event: SwNotificationEvent): Promise<void> {
  event.notification.close();

  const action = event.action;
  const replyText = typeof event.reply === 'string' ? event.reply.trim() : '';
  const isPinned = await getPinnedNotificationConfig();

  if ((action === 'save-todo' || action === 'save-note') && replyText.length > 0) {
    const target: QuickAddTarget = action === 'save-todo' ? 'todo' : 'note';
    const capture = {
      id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      target,
      text: replyText,
      createdAt: Date.now(),
    };

    await enqueueQuickAddCapture(capture);
    await notifyClients({
      type: 'YAPTO_PENDING_CAPTURES',
      capture,
    });

    if (isPinned) {
      const preview = replyText.length > 44 ? `${replyText.slice(0, 44)}...` : replyText;
      const targetLabel = target === 'todo' ? 'Todo' : 'Daily Note';
      await showPersistentQuickAddNotification(
        `Saved ${targetLabel}: "${preview}" — Ready for next entry.`
      );
    }
    return;
  }

  // Body click or action click without inline text: keep notification pinned if enabled
  if (isPinned) {
    await showPersistentQuickAddNotification();
  }

  const presetTarget: QuickAddTarget = action === 'save-note' ? 'note' : 'todo';
  const targetUrl = `/?quick-add=1&target=${presetTarget}`;
  const windowClients = await sw.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });

  const existingClient =
    windowClients.find((c) => c.url.startsWith(sw.location.origin)) || windowClients[0];

  if (existingClient) {
    existingClient.postMessage({
      type: 'YAPTO_OPEN_QUICK_CAPTURE',
      target: presetTarget,
    } satisfies QuickAddBroadcastMessage);
    await existingClient.focus();
    return;
  }

  await sw.clients.openWindow(targetUrl);
}

sw.addEventListener('notificationclick', (event: SwNotificationEvent) => {
  event.waitUntil(handleNotificationClick(event));
});

sw.addEventListener('message', (event: SwExtendableMessageEvent) => {
  const msgType = event.data?.type;
  if (msgType === 'SKIP_WAITING') {
    event.waitUntil(sw.skipWaiting());
  } else if (msgType === 'YAPTO_PIN_NOTIFICATION') {
    event.waitUntil(
      setPinnedNotificationConfig(true).then(() =>
        showPersistentQuickAddNotification(event.data?.statusMessage)
      )
    );
  } else if (msgType === 'YAPTO_DISMISS_NOTIFICATION') {
    event.waitUntil(
      setPinnedNotificationConfig(false).then(async () => {
        const list = await sw.registration.getNotifications({ tag: QUICK_ADD_NOTIFICATION_TAG });
        list.forEach((n) => n.close());
      })
    );
  }
});
