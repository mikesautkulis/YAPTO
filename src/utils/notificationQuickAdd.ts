export const QUICK_ADD_NOTIFICATION_TAG = 'yapto-quick-add';
export const QUICK_ADD_BROADCAST_CHANNEL = 'yapto-quick-add';
export const QUICK_ADD_DB_NAME = 'yapto_notification_queue';
export const QUICK_ADD_DB_VERSION = 1;
export const QUICK_ADD_CAPTURE_STORE = 'pending_captures';
export const QUICK_ADD_CONFIG_STORE = 'notification_config';

export type QuickAddTarget = 'todo' | 'note';

export interface PendingQuickAddCapture {
  id: string;
  target: QuickAddTarget;
  text: string;
  createdAt: number;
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

const PINNED_CONFIG_KEY = 'quick_add_pinned';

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

export async function drainQuickAddCaptures(): Promise<PendingQuickAddCapture[]> {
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

export function buildQuickAddNotificationPayload(statusMessage?: string): {
  title: string;
  options: NotificationOptions & { actions: QuickAddNotificationAction[] };
} {
  const actions: QuickAddNotificationAction[] = [
    {
      action: 'save-todo',
      title: 'Save Todo',
      type: 'text',
      placeholder: 'Task for todo.txt...',
    },
    {
      action: 'save-note',
      title: 'Save Note',
      type: 'text',
      placeholder: "Note for today's journal...",
    },
  ];

  return {
    title: 'YAPTO Quick Add',
    options: {
      body:
        statusMessage ||
        'Use Save Todo or Save Note inline reply, or tap to enter a single-line note.',
      tag: QUICK_ADD_NOTIFICATION_TAG,
      icon: '/pwa-192x192.png',
      badge: '/yapto-icon.svg',
      requireInteraction: true,
      silent: true,
      data: { url: '/?quick-add=1' },
      actions,
    },
  };
}

export function isNotificationQuickAddSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator
  );
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

async function waitForServiceWorkerRegistration(
  timeoutMs: number = 4500
): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) {
      return existing;
    }

    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), timeoutMs)
    );
    const resolved = await Promise.race([readyPromise, timeoutPromise]);
    return resolved || existing || null;
  } catch {
    return null;
  }
}

export async function pinQuickAddNotification(
  statusMessage?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isNotificationQuickAddSupported()) {
    return {
      ok: false,
      error: 'Notifications or Service Workers are not supported in this browser.',
    };
  }

  if (Notification.permission !== 'granted') {
    return {
      ok: false,
      error: 'Notification permission has not been granted.',
    };
  }

  await setPinnedNotificationConfig(true);

  const reg = await waitForServiceWorkerRegistration();
  if (!reg) {
    return {
      ok: false,
      error: 'Service Worker is still initializing. Please try again in a moment.',
    };
  }

  try {
    const { title, options } = buildQuickAddNotificationPayload(statusMessage);
    await reg.showNotification(title, options as NotificationOptions);
    return { ok: true };
  } catch (err) {
    // Fallback without text-input actions for desktop browsers that restrict action types
    try {
      const { title, options } = buildQuickAddNotificationPayload(statusMessage);
      await reg.showNotification(title, {
        ...options,
        actions: [
          { action: 'save-todo', title: 'Save Todo' },
          { action: 'save-note', title: 'Save Note' },
        ],
      } as NotificationOptions);
      return { ok: true };
    } catch (fallbackErr) {
      const message =
        fallbackErr instanceof Error
          ? fallbackErr.message
          : err instanceof Error
            ? err.message
            : 'Failed to display persistent notification.';
      return { ok: false, error: message };
    }
  }
}

export async function enableAndPinQuickAddNotification(): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (!isNotificationQuickAddSupported()) {
    return {
      ok: false,
      permission: 'unsupported',
      error: 'Browser notifications are not supported on this device.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    await setPinnedNotificationConfig(false);
    return {
      ok: false,
      permission,
      error:
        permission === 'denied'
          ? 'Notifications are blocked in browser or Android site settings.'
          : 'Notification permission request was dismissed.',
    };
  }

  const res = await pinQuickAddNotification();
  return {
    ok: res.ok,
    permission,
    error: res.error,
  };
}

export async function ensureQuickAddNotificationPinnedIfMissing(): Promise<void> {
  if (!isNotificationQuickAddSupported() || Notification.permission !== 'granted') {
    return;
  }

  await setPinnedNotificationConfig(true);
  const reg = await waitForServiceWorkerRegistration(2500);
  if (!reg) return;

  try {
    const active = await reg.getNotifications({ tag: QUICK_ADD_NOTIFICATION_TAG });
    if (active.length === 0) {
      await pinQuickAddNotification();
    }
  } catch {
    await pinQuickAddNotification();
  }
}

export async function dismissQuickAddNotification(): Promise<void> {
  await setPinnedNotificationConfig(false);
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    const notifications = await reg.getNotifications({ tag: QUICK_ADD_NOTIFICATION_TAG });
    notifications.forEach((n) => n.close());
    reg.active?.postMessage({ type: 'YAPTO_DISMISS_NOTIFICATION' });
  } catch {
    // Ignore errors when clearing notifications
  }
}

export function subscribeToQuickAddCaptureEvents(
  onPendingCaptures: () => void,
  onOpenQuickCapture: (presetTarget?: QuickAddTarget) => void
): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(QUICK_ADD_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent<QuickAddBroadcastMessage>) => {
        if (event.data?.type === 'YAPTO_PENDING_CAPTURES') {
          onPendingCaptures();
        } else if (event.data?.type === 'YAPTO_OPEN_QUICK_CAPTURE') {
          onOpenQuickCapture(event.data.target);
        }
      };
      cleanups.push(() => channel.close());
    } catch {
      // Ignore BroadcastChannel errors on restricted browsers
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    const handleSwMessage = (event: MessageEvent<QuickAddBroadcastMessage>) => {
      if (event.data?.type === 'YAPTO_PENDING_CAPTURES') {
        onPendingCaptures();
      } else if (event.data?.type === 'YAPTO_OPEN_QUICK_CAPTURE') {
        onOpenQuickCapture(event.data.target);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    cleanups.push(() => navigator.serviceWorker.removeEventListener('message', handleSwMessage));
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
