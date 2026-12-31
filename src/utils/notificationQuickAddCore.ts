export const QUICK_ADD_NOTIFICATION_TAG = 'yapto-quick-add';
export const DAILY_REMINDER_NOTIFICATION_TAG_PREFIX = 'yapto-daily-reminder-';
export const QUICK_ADD_BROADCAST_CHANNEL = 'yapto-quick-add';
export const QUICK_CAPTURE_POPUP_QUERY = 'quick-capture-popup';

const QUICK_ADD_DB_NAME = 'yapto_notification_queue';
const QUICK_ADD_DB_VERSION = 2;
const QUICK_ADD_CAPTURE_STORE = 'pending_captures';
const QUICK_ADD_CONFIG_STORE = 'notification_config';
const REMINDER_ACTION_STORE = 'pending_reminder_actions';

const PINNED_CONFIG_KEY = 'quick_add_pinned';
const INLINE_REPLY_SUPPORT_KEY = 'quick_add_inline_reply_supported';

export type QuickAddTarget = 'todo' | 'note';
export type DailyReminderActionType = 'mark-done' | 'snooze';

export interface PendingQuickAddCapture {
  id: string;
  target: QuickAddTarget;
  text: string;
  createdAt: number;
  skipNaturalDateParse?: boolean;
}

export interface PendingReminderAction {
  id: string;
  action: DailyReminderActionType;
  reminderId: string;
  dedupeKey: string;
  targetDateIso: string;
  time24: string;
  lineIndex: number;
  title: string;
  snoozeMinutes?: number;
  snoozeUntilMs?: number;
  createdAt: number;
  appliedToDisk?: boolean;
}

export interface QuickAddNotificationAction {
  action: 'save-todo' | 'save-note';
  title: string;
  type?: 'button' | 'text';
  placeholder?: string;
}

export interface QuickAddBroadcastMessage {
  type: 'YAPTO_PENDING_CAPTURES' | 'YAPTO_OPEN_QUICK_CAPTURE';
  target?: QuickAddTarget;
  capture?: PendingQuickAddCapture;
}

export type ReminderBroadcastMessage =
  | {
      type: 'YAPTO_PENDING_REMINDER_ACTIONS';
      action?: PendingReminderAction;
    }
  | {
      type: 'YAPTO_OPEN_DAILY_REMINDER';
      lineIndex: number;
      reminderId?: string;
    };

export type NotificationInlineReplySupport = 'supported' | 'actions-only' | 'unsupported';
export type ServiceWorkerStartupAction =
  'register-dev' | 'register-prod' | 'unregister-dev' | 'unregister-native' | 'skip';

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const request = indexedDB.open(QUICK_ADD_DB_NAME, QUICK_ADD_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(QUICK_ADD_CAPTURE_STORE)) {
        db.createObjectStore(QUICK_ADD_CAPTURE_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(QUICK_ADD_CONFIG_STORE)) {
        db.createObjectStore(QUICK_ADD_CONFIG_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(REMINDER_ACTION_STORE)) {
        db.createObjectStore(REMINDER_ACTION_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function enqueueQuickAddCapture(capture: PendingQuickAddCapture): Promise<void> {
  const db = await openQueueDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUICK_ADD_CAPTURE_STORE, 'readwrite');
      tx.objectStore(QUICK_ADD_CAPTURE_STORE).put(capture);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to queue capture.'));
    });
  } finally {
    db.close();
  }
}

export async function drainIndexedDbQuickAddCaptures(): Promise<PendingQuickAddCapture[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openQueueDb();
  try {
    return await new Promise<PendingQuickAddCapture[]>((resolve, reject) => {
      const tx = db.transaction(QUICK_ADD_CAPTURE_STORE, 'readwrite');
      const store = tx.objectStore(QUICK_ADD_CAPTURE_STORE);
      const getAllReq = store.getAll();
      let items: PendingQuickAddCapture[] = [];

      getAllReq.onsuccess = () => {
        const raw = Array.isArray(getAllReq.result) ? getAllReq.result : [];
        items = [...raw].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        if (items.length > 0) {
          store.clear();
        }
      };

      tx.oncomplete = () => resolve(items);
      tx.onerror = () => reject(tx.error ?? new Error('Failed to drain queued captures.'));
    });
  } finally {
    db.close();
  }
}

export async function enqueuePendingReminderAction(action: PendingReminderAction): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openQueueDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(REMINDER_ACTION_STORE, 'readwrite');
      tx.objectStore(REMINDER_ACTION_STORE).put(action);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to queue reminder action.'));
    });
  } finally {
    db.close();
  }
}

export async function drainIndexedDbPendingReminderActions(): Promise<PendingReminderAction[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openQueueDb();
  try {
    return await new Promise<PendingReminderAction[]>((resolve, reject) => {
      const tx = db.transaction(REMINDER_ACTION_STORE, 'readwrite');
      const store = tx.objectStore(REMINDER_ACTION_STORE);
      const getAllReq = store.getAll();
      let items: PendingReminderAction[] = [];

      getAllReq.onsuccess = () => {
        const raw = Array.isArray(getAllReq.result) ? getAllReq.result : [];
        items = [...raw].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        if (items.length > 0) {
          store.clear();
        }
      };

      tx.oncomplete = () => resolve(items);
      tx.onerror = () => reject(tx.error ?? new Error('Failed to drain reminder actions.'));
    });
  } finally {
    db.close();
  }
}

export async function setPinnedNotificationConfig(pinned: boolean): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openQueueDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUICK_ADD_CONFIG_STORE, 'readwrite');
      tx.objectStore(QUICK_ADD_CONFIG_STORE).put({
        key: PINNED_CONFIG_KEY,
        pinned: Boolean(pinned),
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to persist notification config.'));
    });
  } finally {
    db.close();
  }
}

export async function getPinnedNotificationConfig(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  const db = await openQueueDb();
  try {
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(QUICK_ADD_CONFIG_STORE, 'readonly');
      const req = tx.objectStore(QUICK_ADD_CONFIG_STORE).get(PINNED_CONFIG_KEY);
      req.onsuccess = () => {
        resolve(Boolean(req.result?.pinned));
      };
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db.close();
  }
}

export async function setInlineReplySupportConfig(supported: boolean): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openQueueDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUICK_ADD_CONFIG_STORE, 'readwrite');
      tx.objectStore(QUICK_ADD_CONFIG_STORE).put({
        key: INLINE_REPLY_SUPPORT_KEY,
        supported: Boolean(supported),
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to persist inline support config.'));
    });
  } finally {
    db.close();
  }
}

export async function getInlineReplySupportConfig(): Promise<boolean | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openQueueDb();
  try {
    return await new Promise<boolean | null>((resolve) => {
      const tx = db.transaction(QUICK_ADD_CONFIG_STORE, 'readonly');
      const req = tx.objectStore(QUICK_ADD_CONFIG_STORE).get(INLINE_REPLY_SUPPORT_KEY);
      req.onsuccess = () => {
        if (req.result && typeof req.result.supported === 'boolean') {
          resolve(req.result.supported);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export function sanitizeSingleLineCapture(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').trim();
}

export function resolveBaseUrlPath(): string {
  try {
    const scope = (globalThis as unknown as { registration?: { scope?: string } }).registration
      ?.scope;
    if (scope) {
      const parsed = new URL(scope);
      return parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;
    }
  } catch {
    // Ignore scope fallback
  }
  try {
    const raw = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
    const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
    return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  } catch {
    return '/';
  }
}

export function buildQuickAddNotificationPayload(
  statusMessage?: string,
  inlineReplySupported: boolean = false
): {
  title: string;
  options: NotificationOptions & { actions: QuickAddNotificationAction[] };
} {
  const baseUrl = resolveBaseUrlPath();
  const actions: QuickAddNotificationAction[] = [
    {
      action: 'save-note',
      title: 'Save Note',
      type: 'text',
      placeholder: "Note for today's journal...",
    },
    {
      action: 'save-todo',
      title: 'Save to Inbox',
      type: 'text',
      placeholder: 'Task for todo.txt Inbox (dated today)...',
    },
  ];

  const defaultBody = inlineReplySupported
    ? 'Expand and tap Save Note or Save to Inbox to type an entry directly without opening the app.'
    : 'Tap to open Compact Quick Capture (Save Note or Save to Inbox) without launching the full editor.';

  return {
    title: 'YAPTO Quick Add',
    options: {
      body: statusMessage || defaultBody,
      tag: QUICK_ADD_NOTIFICATION_TAG,
      icon: `${baseUrl}pwa-192x192.png`,
      badge: `${baseUrl}yapto-icon.svg`,
      requireInteraction: true,
      silent: true,
      data: { url: `${baseUrl}?${QUICK_CAPTURE_POPUP_QUERY}=1` },
      actions,
    },
  };
}

export function isEmbeddedPreviewFrame(win?: { self?: unknown; top?: unknown }): boolean {
  const target = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!target) return false;
  try {
    return target.self !== target.top;
  } catch {
    return true;
  }
}

export function resolveServiceWorkerStartupAction(options: {
  hasServiceWorker: boolean;
  isEmbedded: boolean;
  isDev: boolean;
  isNativeAndroid?: boolean;
}): ServiceWorkerStartupAction {
  if (!options.hasServiceWorker) return 'skip';
  if (options.isNativeAndroid) return 'unregister-native';
  if (options.isEmbedded) {
    return options.isDev ? 'unregister-dev' : 'skip';
  }
  return options.isDev ? 'register-dev' : 'register-prod';
}

export async function unregisterDevServiceWorkers(
  swContainer?: Pick<ServiceWorkerContainer, 'getRegistrations'>
): Promise<number> {
  const container =
    swContainer ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? navigator.serviceWorker
      : undefined);
  if (!container?.getRegistrations) return 0;

  try {
    const registrations = await container.getRegistrations();
    const matches = registrations.filter((reg) => {
      const urls = [
        reg.active?.scriptURL,
        reg.waiting?.scriptURL,
        reg.installing?.scriptURL,
      ].filter((u): u is string => typeof u === 'string');
      return urls.some((u) => u.includes('dev-sw.js') || u.includes('?dev-sw'));
    });
    if (matches.length === 0) return 0;
    const results = await Promise.all(matches.map((reg) => reg.unregister().catch(() => false)));
    return results.filter(Boolean).length;
  } catch {
    return 0;
  }
}

export async function cleanupNativeServiceWorkersAndCaches(options?: {
  swContainer?: Pick<ServiceWorkerContainer, 'getRegistrations'>;
  cacheStorage?: Pick<CacheStorage, 'keys' | 'delete'>;
}): Promise<{ unregisteredCount: number; deletedCachesCount: number }> {
  const swContainer =
    options?.swContainer ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? navigator.serviceWorker
      : undefined);
  const cacheStorage =
    options?.cacheStorage ?? (typeof caches !== 'undefined' ? caches : undefined);

  let unregisteredCount = 0;
  if (swContainer?.getRegistrations) {
    try {
      const registrations = await swContainer.getRegistrations();
      if (registrations.length > 0) {
        const results = await Promise.all(
          registrations.map((reg) => reg.unregister().catch(() => false))
        );
        unregisteredCount = results.filter(Boolean).length;
      }
    } catch {
      // Ignore Service Worker cleanup errors
    }
  }

  let deletedCachesCount = 0;
  if (cacheStorage?.keys && cacheStorage?.delete) {
    try {
      const cacheKeys = await cacheStorage.keys();
      const staleKeys = cacheKeys.filter((key) => /^(?:workbox-|yapto-)/i.test(key));
      if (staleKeys.length > 0) {
        const results = await Promise.all(
          staleKeys.map((key) => cacheStorage.delete(key).catch(() => false))
        );
        deletedCachesCount = results.filter(Boolean).length;
      }
    } catch {
      // Ignore CacheStorage cleanup errors
    }
  }

  return { unregisteredCount, deletedCachesCount };
}
