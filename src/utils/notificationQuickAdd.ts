import { isNativeAndroidApp } from './nativeRuntime';
import {
  dismissNativeQuickAddNotification,
  drainNativeQuickAddCaptures,
  drainNativeReminderActions,
  ensureNativeQuickAddNotificationPinned,
  getNativeNotificationStatus,
  pinNativeQuickAddNotification,
  requestAndPinNativeQuickAddNotification,
} from '../services/yaptoNativeBridge';

export const QUICK_ADD_NOTIFICATION_TAG = 'yapto-quick-add';
export const DAILY_REMINDER_NOTIFICATION_TAG_PREFIX = 'yapto-daily-reminder-';
export const QUICK_ADD_BROADCAST_CHANNEL = 'yapto-quick-add';
export const QUICK_ADD_DB_NAME = 'yapto_notification_queue';
export const QUICK_ADD_DB_VERSION = 2;
export const QUICK_ADD_CAPTURE_STORE = 'pending_captures';
export const QUICK_ADD_CONFIG_STORE = 'notification_config';
export const REMINDER_ACTION_STORE = 'pending_reminder_actions';

export type QuickAddTarget = 'todo' | 'note';
export type DailyReminderActionType = 'mark-done' | 'snooze';

export interface PendingQuickAddCapture {
  id: string;
  target: QuickAddTarget;
  text: string;
  createdAt: number;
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
export const QUICK_CAPTURE_POPUP_QUERY = 'quick-capture-popup';
export const NOTES_SYNC_BROADCAST_CHANNEL = 'yapto-notes-sync';

const PINNED_CONFIG_KEY = 'quick_add_pinned';
const INLINE_REPLY_SUPPORT_KEY = 'quick_add_inline_reply_supported';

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

export async function drainQuickAddCaptures(): Promise<PendingQuickAddCapture[]> {
  const nativeCaptures = isNativeAndroidApp() ? await drainNativeQuickAddCaptures() : [];
  if (typeof indexedDB === 'undefined') return nativeCaptures;
  const db = await openQueueDb();
  try {
    const idbCaptures = await new Promise<PendingQuickAddCapture[]>((resolve, reject) => {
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
    return [...nativeCaptures, ...idbCaptures].sort(
      (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
    );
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

export async function drainPendingReminderActions(): Promise<PendingReminderAction[]> {
  const nativeActions = isNativeAndroidApp() ? await drainNativeReminderActions() : [];
  if (typeof indexedDB === 'undefined') {
    return nativeActions.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }
  const db = await openQueueDb();
  try {
    const idbActions = await new Promise<PendingReminderAction[]>((resolve, reject) => {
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
    return [...nativeActions, ...idbActions].sort(
      (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
    );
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

export function detectNotificationInlineReplySupport(): NotificationInlineReplySupport {
  if (isNativeAndroidApp()) {
    return 'supported';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }

  const maxActions =
    'maxActions' in Notification
      ? ((Notification as unknown as { maxActions?: number }).maxActions ?? 0)
      : 'actions' in Notification.prototype
        ? 2
        : 0;

  if (maxActions < 2) {
    return 'unsupported';
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroidChromium =
    /Android/i.test(ua) &&
    /Chrome|Chromium|EdgA|SamsungBrowser|Brave/i.test(ua) &&
    !/Firefox|FxiOS/i.test(ua);

  return isAndroidChromium ? 'supported' : 'actions-only';
}

export function sanitizeSingleLineCapture(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').trim();
}

function resolveBaseUrlPath(): string {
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
      title: 'Save Todo',
      type: 'text',
      placeholder: 'Task for todo.txt...',
    },
  ];

  const defaultBody = inlineReplySupported
    ? 'Expand and tap Save Note or Save Todo to type an entry directly without opening the app.'
    : 'Tap to open Compact Quick Capture (Save Note or Save Todo) without launching the full editor.';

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

export function isEmbeddedPreviewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isNotificationQuickAddSupported(): boolean {
  if (isNativeAndroidApp()) {
    return true;
  }
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator
  );
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (isNativeAndroidApp()) {
    return 'default';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function resolveNotificationQuickAddStatus(): Promise<{
  permission: NotificationPermission | 'unsupported';
  inlineReplySupported: NotificationInlineReplySupport;
  isNativeAndroid: boolean;
}> {
  if (isNativeAndroidApp()) {
    const status = await getNativeNotificationStatus();
    return {
      permission: status?.permission || 'default',
      inlineReplySupported: 'supported',
      isNativeAndroid: true,
    };
  }
  return {
    permission: getNotificationPermissionState(),
    inlineReplySupported: detectNotificationInlineReplySupport(),
    isNativeAndroid: false,
  };
}

let lastServiceWorkerError: string | null = null;

function formatServiceWorkerError(err: unknown): string {
  if (err instanceof Error) {
    const prefix = err.name && !err.message.startsWith(err.name) ? `${err.name}: ` : '';
    return `${prefix}${err.message}`.trim() || 'Unknown Service Worker error.';
  }
  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }
  return 'Service Worker registration failed.';
}

export async function registerDevServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    lastServiceWorkerError = 'Service Workers are not supported in this browser.';
    return null;
  }

  const baseUrl = resolveBaseUrlPath();
  lastServiceWorkerError = null;
  try {
    return await navigator.serviceWorker.register(`${baseUrl}dev-sw.js`, { scope: baseUrl });
  } catch (err) {
    lastServiceWorkerError = formatServiceWorkerError(err);
    return null;
  }
}

async function waitForServiceWorkerRegistration(
  timeoutMs: number = 6000
): Promise<{ registration: ServiceWorkerRegistration | null; error?: string }> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return {
      registration: null,
      error: 'Service Workers are not supported in this browser.',
    };
  }

  try {
    let existing = await navigator.serviceWorker.getRegistration();
    const needsClassicDevRegistration =
      import.meta.env.DEV &&
      (!existing ||
        (!existing.active && !existing.installing && !existing.waiting) ||
        Boolean(existing.active?.scriptURL.includes('?dev-sw')));

    if (needsClassicDevRegistration) {
      const registered = await registerDevServiceWorker();
      if (registered) {
        existing = registered;
      } else if (!existing?.active) {
        return {
          registration: null,
          error: lastServiceWorkerError || 'Service Worker registration failed.',
        };
      }
    }

    if (existing?.active) {
      return { registration: existing };
    }

    const pendingWorker = existing?.installing || existing?.waiting || null;
    let stateError: string | undefined;

    const workerReadyPromise = new Promise<ServiceWorkerRegistration | null>((resolve) => {
      let settled = false;
      const finish = (reg: ServiceWorkerRegistration | null) => {
        if (!settled) {
          settled = true;
          resolve(reg);
        }
      };

      void navigator.serviceWorker.ready
        .then((readyReg) => finish(readyReg))
        .catch((err) => {
          stateError = formatServiceWorkerError(err);
          finish(null);
        });

      if (pendingWorker) {
        const onStateChange = () => {
          if (pendingWorker.state === 'activated' && existing?.active) {
            pendingWorker.removeEventListener('statechange', onStateChange);
            finish(existing);
          } else if (pendingWorker.state === 'redundant') {
            pendingWorker.removeEventListener('statechange', onStateChange);
            stateError =
              lastServiceWorkerError || 'Service Worker installation failed and became redundant.';
            finish(null);
          }
        };
        pendingWorker.addEventListener('statechange', onStateChange);
      }

      setTimeout(() => {
        if (!stateError) {
          stateError =
            lastServiceWorkerError ||
            'Service Worker timed out before activating. Tap Retry to re-register.';
        }
        finish(null);
      }, timeoutMs);
    });

    const resolved = await workerReadyPromise;
    if (resolved?.active) {
      return { registration: resolved };
    }
    if (existing?.active) {
      return { registration: existing };
    }

    return {
      registration: null,
      error:
        stateError ||
        lastServiceWorkerError ||
        'Service Worker could not be activated in this browser.',
    };
  } catch (err) {
    return {
      registration: null,
      error: formatServiceWorkerError(err),
    };
  }
}

export async function pinQuickAddNotification(
  statusMessage?: string
): Promise<{ ok: boolean; error?: string }> {
  if (isNativeAndroidApp()) {
    await setPinnedNotificationConfig(true);
    await setInlineReplySupportConfig(true);
    return pinNativeQuickAddNotification(statusMessage);
  }

  if (!isNotificationQuickAddSupported()) {
    return {
      ok: false,
      error: 'Notifications or Service Workers are not supported in this browser.',
    };
  }

  if (Notification.permission !== 'granted') {
    return {
      ok: false,
      error: isEmbeddedPreviewFrame()
        ? 'Notifications are blocked inside embedded preview frames. Use "Open in Standalone Tab" to grant permission and pin.'
        : 'Notification permission has not been granted.',
    };
  }

  const inlineSupport = detectNotificationInlineReplySupport();
  await setPinnedNotificationConfig(true);
  await setInlineReplySupportConfig(inlineSupport === 'supported');

  const { registration: reg, error: swError } = await waitForServiceWorkerRegistration();
  if (!reg) {
    return {
      ok: false,
      error: isEmbeddedPreviewFrame()
        ? 'Service Worker registration is restricted inside this embedded frame. Use "Open in Standalone Tab" to test pinning.'
        : swError || 'Service Worker failed to initialize. Please retry.',
    };
  }

  const { title, options } = buildQuickAddNotificationPayload(
    statusMessage,
    inlineSupport === 'supported'
  );

  try {
    await reg.showNotification(title, options as NotificationOptions);
    return { ok: true };
  } catch (err) {
    // Fallback 1: button-only actions (browsers without inline text reply)
    try {
      await reg.showNotification(title, {
        ...options,
        actions: [
          { action: 'save-note', title: 'Save Note' },
          { action: 'save-todo', title: 'Save Todo' },
        ],
      } as NotificationOptions);
      return { ok: true };
    } catch {
      // Fallback 2: basic notification without actions (e.g. Firefox desktop/Android)
      try {
        const { actions: _actions, ...basicOptions } = options;
        await reg.showNotification(title, basicOptions as NotificationOptions);
        return { ok: true };
      } catch (fallbackErr) {
        return {
          ok: false,
          error: formatServiceWorkerError(fallbackErr ?? err),
        };
      }
    }
  }
}

export async function enableAndPinQuickAddNotification(): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (isNativeAndroidApp()) {
    const nativeResult = await requestAndPinNativeQuickAddNotification();
    await setPinnedNotificationConfig(nativeResult.ok);
    await setInlineReplySupportConfig(true);
    return nativeResult;
  }

  if (!isNotificationQuickAddSupported()) {
    return {
      ok: false,
      permission: 'unsupported',
      error: 'Browser notifications are not supported on this device.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== 'granted') {
    await setPinnedNotificationConfig(false);
    return {
      ok: false,
      permission,
      error: isEmbeddedPreviewFrame()
        ? 'Notifications are blocked inside embedded preview frames. Use "Open in Standalone Tab" below to allow notifications and test pinning.'
        : permission === 'denied'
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

export async function retryEnableAndPinQuickAddNotification(): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  lastServiceWorkerError = null;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const existing = await navigator.serviceWorker.getRegistration();
      if (existing && (!existing.active || existing.active.scriptURL.includes('?dev-sw'))) {
        await existing.unregister();
      }
    } catch {
      // Continue cleanly to re-registration attempt
    }
  }
  return enableAndPinQuickAddNotification();
}

export async function ensureQuickAddNotificationPinnedIfMissing(): Promise<void> {
  if (isNativeAndroidApp()) {
    await setPinnedNotificationConfig(true);
    await ensureNativeQuickAddNotificationPinned();
    return;
  }

  if (!isNotificationQuickAddSupported() || Notification.permission !== 'granted') {
    return;
  }

  await setPinnedNotificationConfig(true);
  const { registration: reg } = await waitForServiceWorkerRegistration(3000);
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
  if (isNativeAndroidApp()) {
    await dismissNativeQuickAddNotification();
    return;
  }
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

export function notifyPendingQuickAddCaptures(target?: QuickAddTarget): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(QUICK_ADD_BROADCAST_CHANNEL);
    channel.postMessage({
      type: 'YAPTO_PENDING_CAPTURES',
      target,
    } satisfies QuickAddBroadcastMessage);
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function notifyOtherTabsNotesUpdated(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(NOTES_SYNC_BROADCAST_CHANNEL);
    channel.postMessage({ type: 'YAPTO_NOTES_UPDATED', updatedAt: Date.now() });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors
  }
}

export function subscribeToNotesUpdatedBroadcast(onUpdated: () => void): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(NOTES_SYNC_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
        if (event.data?.type === 'YAPTO_NOTES_UPDATED') {
          onUpdated();
        }
      };
      cleanups.push(() => channel.close());
    } catch {
      // Ignore BroadcastChannel errors
    }
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export function subscribeToDailyReminderEvents(
  onPendingActions: () => void,
  onOpenDailyReminder: (payload: { lineIndex: number; reminderId?: string }) => void
): () => void {
  const cleanups: Array<() => void> = [];

  const handleMessage = (data: ReminderBroadcastMessage | undefined) => {
    if (!data) return;
    if (data.type === 'YAPTO_PENDING_REMINDER_ACTIONS') {
      onPendingActions();
    } else if (data.type === 'YAPTO_OPEN_DAILY_REMINDER') {
      onOpenDailyReminder({
        lineIndex: typeof data.lineIndex === 'number' ? data.lineIndex : 0,
        reminderId: data.reminderId,
      });
    }
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(QUICK_ADD_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent<ReminderBroadcastMessage>) => {
        handleMessage(event.data);
      };
      cleanups.push(() => channel.close());
    } catch {
      // Ignore BroadcastChannel errors
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    const handleSwMessage = (event: MessageEvent<ReminderBroadcastMessage>) => {
      handleMessage(event.data);
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    cleanups.push(() => navigator.serviceWorker.removeEventListener('message', handleSwMessage));
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export function notifyPendingReminderActions(action?: PendingReminderAction): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(QUICK_ADD_BROADCAST_CHANNEL);
    channel.postMessage({
      type: 'YAPTO_PENDING_REMINDER_ACTIONS',
      action,
    } satisfies ReminderBroadcastMessage);
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors
  }
}
