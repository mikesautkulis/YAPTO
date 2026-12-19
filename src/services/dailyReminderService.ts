import { AppSettings } from '../types';
import {
  ExpandedDailyReminderTrigger,
  ParsedDailyReminder,
  deferTimestampPastQuietHours,
  expandDailyReminderTriggers,
  isSiblingReminderDedupeKey,
} from '../utils/dailyReminders';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { DAILY_REMINDER_NOTIFICATION_TAG_PREFIX } from '../utils/notificationQuickAddCore';

const FIRED_LEDGER_STORAGE_KEY = 'yapto_daily_reminder_fired_v1';
const SNOOZE_MAP_STORAGE_KEY = 'yapto_daily_reminder_snoozed_v1';
const FIRED_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const OVERDUE_GRACE_WINDOW_MS = 12 * 60 * 60 * 1000;
const POLL_INTERVAL_MS = 20_000;
const MAX_TIMEOUT_DELAY_MS = 2_147_483_640; // ~24.8 days (32-bit signed int safe max)

export interface ReminderSnoozeEntry {
  fireAtMs: number;
  lineIndex?: number;
  updatedAt: number;
}

interface FiredLedgerEntry {
  firedAtMs: number;
}

let cachedTriggers: ExpandedDailyReminderTrigger[] = [];
let cachedSettings: Pick<
  AppSettings,
  | 'dailyRemindersEnabled'
  | 'dailyReminderSnoozeMinutes'
  | 'dailyRemindersQuietHoursEnabled'
  | 'dailyRemindersQuietStart'
  | 'dailyRemindersQuietEnd'
> = {
  dailyRemindersEnabled: true,
  dailyReminderSnoozeMinutes: 15,
  dailyRemindersQuietHoursEnabled: false,
  dailyRemindersQuietStart: '22:00',
  dailyRemindersQuietEnd: '07:00',
};
let nextTimerId: ReturnType<typeof setTimeout> | null = null;
let pollIntervalId: ReturnType<typeof setInterval> | null = null;

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / restricted context errors
  }
}

function readFiredLedger(now: number = Date.now()): Record<string, FiredLedgerEntry> {
  const raw = safeReadJson<Record<string, FiredLedgerEntry>>(FIRED_LEDGER_STORAGE_KEY, {});
  const cleaned: Record<string, FiredLedgerEntry> = {};
  let pruned = false;
  for (const [k, v] of Object.entries(raw)) {
    if (v && typeof v.firedAtMs === 'number' && now - v.firedAtMs < FIRED_RETENTION_MS) {
      cleaned[k] = v;
    } else {
      pruned = true;
    }
  }
  if (pruned) {
    safeWriteJson(FIRED_LEDGER_STORAGE_KEY, cleaned);
  }
  return cleaned;
}

function markReminderFired(
  dedupeKey: string,
  scheduledFireAtMs: number,
  now: number = Date.now()
): void {
  const ledger = readFiredLedger(now);
  const key = `${dedupeKey}|${scheduledFireAtMs}`;
  ledger[key] = { firedAtMs: now };
  safeWriteJson(FIRED_LEDGER_STORAGE_KEY, ledger);
}

function hasReminderFired(
  dedupeKey: string,
  scheduledFireAtMs: number,
  now: number = Date.now()
): boolean {
  const ledger = readFiredLedger(now);
  return Boolean(ledger[`${dedupeKey}|${scheduledFireAtMs}`]);
}

export function getReminderSnoozeMap(
  now: number = Date.now()
): Record<string, ReminderSnoozeEntry> {
  const raw = safeReadJson<Record<string, ReminderSnoozeEntry>>(SNOOZE_MAP_STORAGE_KEY, {});
  const cleaned: Record<string, ReminderSnoozeEntry> = {};
  let pruned = false;
  for (const [k, v] of Object.entries(raw)) {
    if (v && typeof v.fireAtMs === 'number' && now - v.fireAtMs < OVERDUE_GRACE_WINDOW_MS) {
      cleaned[k] = v;
    } else {
      pruned = true;
    }
  }
  if (pruned) {
    safeWriteJson(SNOOZE_MAP_STORAGE_KEY, cleaned);
  }
  return cleaned;
}

export function recordReminderSnooze(
  dedupeKey: string,
  fireAtMs: number,
  lineIndex?: number
): void {
  if (!dedupeKey || !Number.isFinite(fireAtMs)) return;
  const current = getReminderSnoozeMap();
  current[dedupeKey] = { fireAtMs, lineIndex, updatedAt: Date.now() };
  safeWriteJson(SNOOZE_MAP_STORAGE_KEY, current);
}

export function clearReminderSnooze(dedupeKey: string, includeSiblings = false): void {
  if (!dedupeKey) return;
  const current = getReminderSnoozeMap();
  let changed = false;
  if (!includeSiblings) {
    if (dedupeKey in current) {
      delete current[dedupeKey];
      changed = true;
    }
  } else {
    for (const key of Object.keys(current)) {
      if (key === dedupeKey || isSiblingReminderDedupeKey(key, dedupeKey)) {
        delete current[key];
        changed = true;
      }
    }
  }
  if (changed) {
    safeWriteJson(SNOOZE_MAP_STORAGE_KEY, current);
  }
}

export function getEffectiveReminderFireMs(
  reminder: ParsedDailyReminder,
  snoozeMap: Record<string, ReminderSnoozeEntry>
): { effectiveFireAtMs: number; isSnoozed: boolean } {
  const snooze = snoozeMap[reminder.dedupeKey];
  if (snooze && snooze.fireAtMs > reminder.fireAtMs) {
    return { effectiveFireAtMs: snooze.fireAtMs, isSnoozed: true };
  }
  return { effectiveFireAtMs: reminder.fireAtMs, isSnoozed: false };
}

export function getWebDailyReminderPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestDailyReminderNotificationPermission(): Promise<{
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'unsupported', error: 'Notifications are not supported in this browser.' };
  }
  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }
  return {
    permission,
    ...(permission === 'denied'
      ? { error: 'Notifications are blocked in browser or site settings.' }
      : {}),
  };
}

function resolveBaseUrlPath(): string {
  try {
    const raw = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
    const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
    return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
  } catch {
    return '/';
  }
}

export function buildDailyReminderNotificationTag(
  reminder: Pick<ParsedDailyReminder, 'dedupeKey' | 'targetDateIso' | 'time24'>
): string {
  const slotKey = reminder.dedupeKey || `${reminder.targetDateIso}|${reminder.time24}`;
  return `${DAILY_REMINDER_NOTIFICATION_TAG_PREFIX}${slotKey}`;
}

async function dispatchWebReminderNotification(
  reminder: ParsedDailyReminder,
  snoozeMinutes: number,
  isSnoozed: boolean
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const baseUrl = resolveBaseUrlPath();
  const cleanTitle =
    reminder.title && !/^reminder(?:\s*\(.*\))?$/i.test(reminder.title.trim())
      ? reminder.title
      : 'Reminder';
  const titleText = isSnoozed ? `Snoozed Reminder · ${reminder.displayTime}` : reminder.displayTime;
  const bodyText = reminder.hasExplicitDate
    ? `${cleanTitle} (${reminder.targetDateIso})`
    : cleanTitle;
  const tag = buildDailyReminderNotificationTag(reminder);
  const data = {
    kind: 'daily-reminder',
    reminderId: reminder.id,
    dedupeKey: reminder.dedupeKey,
    targetDateIso: reminder.targetDateIso,
    time24: reminder.time24,
    lineIndex: reminder.lineIndex,
    title: reminder.title,
    snoozeMinutes,
  };

  const options: NotificationOptions & {
    actions?: Array<{ action: string; title: string }>;
  } = {
    body: bodyText,
    tag,
    icon: `${baseUrl}pwa-192x192.png`,
    badge: `${baseUrl}yapto-icon.svg`,
    requireInteraction: true,
    data,
    actions: [
      { action: 'mark-done', title: 'Mark Done' },
      { action: 'snooze', title: `Snooze ${snoozeMinutes}m` },
    ],
  };

  if (!isNativeAndroidApp() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) {
        try {
          await reg.showNotification(titleText, options);
          return;
        } catch {
          const { actions: _actions, ...basicOptions } = options;
          await reg.showNotification(titleText, basicOptions);
          return;
        }
      }
    } catch {
      // Fallback to window Notification below
    }
  }

  try {
    const { actions: _actions, ...basicOptions } = options;
    const notif = new Notification(titleText, basicOptions);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore window focus restriction
      }
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const ch = new BroadcastChannel('yapto-quick-add');
          ch.postMessage({
            type: 'YAPTO_OPEN_DAILY_REMINDER',
            lineIndex: reminder.lineIndex,
            reminderId: reminder.id,
          });
          ch.close();
        } catch {
          // Ignore BroadcastChannel error
        }
      }
      notif.close();
    };
  } catch {
    // Ignore unsupported Notification constructor error (e.g. Android Chromium)
  }
}

function evaluateAndArmNextWebReminder(): void {
  if (nextTimerId !== null) {
    clearTimeout(nextTimerId);
    nextTimerId = null;
  }

  if (isNativeAndroidApp()) {
    return;
  }

  if (cachedSettings.dailyRemindersEnabled === false) {
    return;
  }

  const now = Date.now();
  const snoozeMap = getReminderSnoozeMap(now);
  const snoozeMinutes = cachedSettings.dailyReminderSnoozeMinutes ?? 15;
  let soonestFutureMs: number | null = null;

  for (const rem of cachedTriggers) {
    const raw = getEffectiveReminderFireMs(rem, snoozeMap);
    const effectiveFireAtMs = raw.isSnoozed
      ? raw.effectiveFireAtMs
      : deferTimestampPastQuietHours(
          raw.effectiveFireAtMs,
          cachedSettings.dailyRemindersQuietHoursEnabled,
          cachedSettings.dailyRemindersQuietStart,
          cachedSettings.dailyRemindersQuietEnd
        );
    const delta = effectiveFireAtMs - now;

    if (delta <= 0) {
      const age = now - effectiveFireAtMs;
      if (
        age <= OVERDUE_GRACE_WINDOW_MS &&
        !hasReminderFired(rem.dedupeKey, effectiveFireAtMs, now)
      ) {
        markReminderFired(rem.dedupeKey, effectiveFireAtMs, now);
        if (raw.isSnoozed) {
          clearReminderSnooze(rem.dedupeKey, false);
        }
        void dispatchWebReminderNotification(rem, snoozeMinutes, raw.isSnoozed);
      }
    } else if (soonestFutureMs === null || effectiveFireAtMs < soonestFutureMs) {
      soonestFutureMs = effectiveFireAtMs;
    }
  }

  if (soonestFutureMs !== null) {
    const delayMs = Math.min(Math.max(250, soonestFutureMs - now), MAX_TIMEOUT_DELAY_MS);
    nextTimerId = setTimeout(() => {
      evaluateAndArmNextWebReminder();
    }, delayMs);
  }
}

export function syncWebDailyReminders(
  reminders: ParsedDailyReminder[],
  settings: Pick<
    AppSettings,
    | 'dailyRemindersEnabled'
    | 'dailyReminderSnoozeMinutes'
    | 'dailyRemindersQuietHoursEnabled'
    | 'dailyRemindersQuietStart'
    | 'dailyRemindersQuietEnd'
  >
): void {
  cachedTriggers = expandDailyReminderTriggers(reminders);
  cachedSettings = settings;

  if (isNativeAndroidApp() || settings.dailyRemindersEnabled === false) {
    stopWebDailyReminderScheduler();
    return;
  }

  evaluateAndArmNextWebReminder();

  if (pollIntervalId === null && typeof window !== 'undefined') {
    pollIntervalId = setInterval(() => {
      evaluateAndArmNextWebReminder();
    }, POLL_INTERVAL_MS);
  }
}

export function stopWebDailyReminderScheduler(): void {
  if (nextTimerId !== null) {
    clearTimeout(nextTimerId);
    nextTimerId = null;
  }
  if (pollIntervalId !== null) {
    clearInterval(pollIntervalId);
    pollIntervalId = null;
  }
}
