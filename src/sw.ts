import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import {
  PendingReminderAction,
  QUICK_ADD_BROADCAST_CHANNEL,
  QUICK_ADD_NOTIFICATION_TAG,
  QUICK_CAPTURE_POPUP_QUERY,
  QuickAddBroadcastMessage,
  QuickAddTarget,
  ReminderBroadcastMessage,
  buildQuickAddNotificationPayload,
  enqueuePendingReminderAction,
  enqueueQuickAddCapture,
  getInlineReplySupportConfig,
  getPinnedNotificationConfig,
  sanitizeSingleLineCapture,
  setPinnedNotificationConfig,
} from './utils/notificationQuickAddCore';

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

interface SwNotificationData {
  url?: string;
  kind?: string;
  reminderId?: string;
  dedupeKey?: string;
  targetDateIso?: string;
  time24?: string;
  lineIndex?: number;
  title?: string;
  snoozeMinutes?: number;
}

interface SwNotificationInstance {
  tag?: string;
  data?: SwNotificationData;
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
  scope?: string;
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
const wbManifest = (self as unknown as SwGlobalScope).__WB_MANIFEST;

cleanupOutdatedCaches();
if (Array.isArray(wbManifest) && wbManifest.length > 0) {
  precacheAndRoute(wbManifest);
}
sw.skipWaiting();
clientsClaim();

// Network-first for HTML page navigation so offline launches always resolve
registerRoute(
  ({ request, url }) => {
    const scopePath = sw.registration?.scope ? new URL(sw.registration.scope).pathname : '/';
    const apiPrefix = scopePath.endsWith('/') ? `${scopePath}api/` : `${scopePath}/api/`;
    return (
      request.mode === 'navigate' &&
      url.origin === sw.location.origin &&
      !url.pathname.startsWith(apiPrefix) &&
      !url.pathname.startsWith('/api/')
    );
  },
  new NetworkFirst({
    cacheName: 'yapto-pages-cache',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Cache-first for on-demand hashed chunks excluded from eager install precache
// (markdownlint, prettier, spell dictionary, ZIP tooling, and lazy grammars)
registerRoute(
  ({ request, url }) =>
    url.origin === sw.location.origin &&
    url.pathname.includes('/assets/') &&
    (request.destination === 'script' || request.destination === 'style'),
  new CacheFirst({
    cacheName: 'yapto-lazy-assets',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
      new ExpirationPlugin({
        maxEntries: 90,
        maxAgeSeconds: 60 * 60 * 24 * 90,
      }),
    ],
  })
);

// Cache-first for on-demand hashed chunks excluded from eager install precache
// (markdownlint, prettier, spell dictionary, ZIP tooling, and lazy grammars)
registerRoute(
  ({ request, url }) =>
    url.origin === sw.location.origin &&
    url.pathname.includes('/assets/') &&
    (request.destination === 'script' || request.destination === 'style'),
  new CacheFirst({
    cacheName: 'yapto-lazy-assets',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
      new ExpirationPlugin({
        maxEntries: 90,
        maxAgeSeconds: 60 * 60 * 24 * 90,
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

function isWorkerInlineReplySupportedFallback(): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroidChromium =
    /Android/i.test(ua) &&
    /Chrome|Chromium|EdgA|SamsungBrowser|Brave/i.test(ua) &&
    !/Firefox|FxiOS/i.test(ua);
  const maxActions =
    typeof Notification !== 'undefined' && 'maxActions' in Notification
      ? ((Notification as unknown as { maxActions?: number }).maxActions ?? 0)
      : 0;
  return isAndroidChromium && maxActions >= 2;
}

async function resolveWorkerInlineReplySupported(): Promise<boolean> {
  const stored = await getInlineReplySupportConfig();
  if (stored !== null) return stored;
  return isWorkerInlineReplySupportedFallback();
}

async function showPersistentQuickAddNotification(statusMessage?: string): Promise<void> {
  const inlineSupported = await resolveWorkerInlineReplySupported();
  const { title, options } = buildQuickAddNotificationPayload(statusMessage, inlineSupported);
  try {
    await sw.registration.showNotification(title, options as NotificationOptions);
  } catch {
    try {
      await sw.registration.showNotification(title, {
        ...options,
        actions: [
          { action: 'save-note', title: 'Save Note' },
          { action: 'save-todo', title: 'Save to Inbox' },
        ],
      } as NotificationOptions);
    } catch {
      const { actions: _actions, ...basicOptions } = options;
      await sw.registration.showNotification(title, basicOptions as NotificationOptions);
    }
  }
}

async function notifyClients(
  message: QuickAddBroadcastMessage | ReminderBroadcastMessage
): Promise<SwWindowClient[]> {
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

async function handleDailyReminderNotificationClick(
  event: SwNotificationEvent,
  data: SwNotificationData
): Promise<void> {
  const action = event.action;
  const lineIndex = typeof data.lineIndex === 'number' && data.lineIndex >= 0 ? data.lineIndex : 0;
  const reminderId = typeof data.reminderId === 'string' ? data.reminderId : '';
  const dedupeKey = typeof data.dedupeKey === 'string' ? data.dedupeKey : '';
  const targetDateIso = typeof data.targetDateIso === 'string' ? data.targetDateIso : '';
  const time24 = typeof data.time24 === 'string' ? data.time24 : '';
  const title = typeof data.title === 'string' ? data.title : 'Daily Reminder';
  const snoozeMinutes =
    typeof data.snoozeMinutes === 'number' && data.snoozeMinutes > 0 ? data.snoozeMinutes : 15;

  if (action === 'mark-done' || action === 'snooze') {
    const now = Date.now();
    const pending: PendingReminderAction = {
      id: `remact-${now}-${Math.random().toString(36).slice(2, 7)}`,
      action,
      reminderId,
      dedupeKey,
      targetDateIso,
      time24,
      lineIndex,
      title,
      ...(action === 'snooze'
        ? { snoozeMinutes, snoozeUntilMs: now + snoozeMinutes * 60_000 }
        : {}),
      createdAt: now,
      appliedToDisk: false,
    };
    await enqueuePendingReminderAction(pending);
    await notifyClients({
      type: 'YAPTO_PENDING_REMINDER_ACTIONS',
      action: pending,
    });
    return;
  }

  // Notification body tap -> focus existing main window (non-popup) or open Daily Notes at lineIndex
  const windowClients = await sw.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  const mainClient = windowClients.find((c) => !c.url.includes(QUICK_CAPTURE_POPUP_QUERY)) || null;

  if (mainClient) {
    try {
      await mainClient.focus();
      mainClient.postMessage({
        type: 'YAPTO_OPEN_DAILY_REMINDER',
        lineIndex,
        reminderId,
      } satisfies ReminderBroadcastMessage);
      return;
    } catch {
      // Fallback to openWindow below if focus fails
    }
  }

  const baseHref = sw.registration?.scope || `${sw.location.origin}/`;
  const targetUrl = new URL(`?reminder-line=${encodeURIComponent(String(lineIndex))}`, baseHref)
    .href;
  try {
    await sw.clients.openWindow(targetUrl);
  } catch {
    // Ignore if opening window is restricted in this background context
  }
}

async function handleNotificationClick(event: SwNotificationEvent): Promise<void> {
  event.notification.close();

  if (event.notification.data?.kind === 'daily-reminder') {
    await handleDailyReminderNotificationClick(event, event.notification.data);
    return;
  }

  const action = event.action;
  const replyText = sanitizeSingleLineCapture(typeof event.reply === 'string' ? event.reply : '');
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

  // Body click or action click without inline text:
  const inlineSupported = await resolveWorkerInlineReplySupported();

  // On Chrome Android (inline reply supported): keep the app closed and re-pin prompt
  if (inlineSupported) {
    if (isPinned) {
      await showPersistentQuickAddNotification(
        'Expand notification and tap Save Note or Save to Inbox to type directly without opening the app.'
      );
    }
    return;
  }

  // On browsers without inline text input (Firefox / Desktop): open ONLY the compact Quick Capture popup
  // without launching or focusing the full main editor workspace
  const baseHref = sw.registration?.scope || `${sw.location.origin}/`;
  const popupUrl = new URL(`?${QUICK_CAPTURE_POPUP_QUERY}=1`, baseHref).href;
  const windowClients = await sw.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  const existingPopupClient = windowClients.find((c) =>
    c.url.includes(`${QUICK_CAPTURE_POPUP_QUERY}=1`)
  );

  let openedPopup = false;
  if (existingPopupClient) {
    try {
      await existingPopupClient.focus();
      openedPopup = true;
    } catch {
      openedPopup = false;
    }
  }

  if (!openedPopup) {
    try {
      await sw.clients.openWindow(popupUrl);
    } catch {
      // Ignore if window open is restricted in background environment
    }
  }

  if (isPinned) {
    await showPersistentQuickAddNotification();
  }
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
