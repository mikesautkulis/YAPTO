import { ParsedDailyReminder } from './dailyReminders';

export const REMINDER_SYNC_DEBOUNCE_MS = 1000;

export function buildDailyRemindersSyncSignature(options: {
  enabled: boolean;
  snoozeMinutes: number;
  dailyNoteName: string;
  dailyNotePath: string;
  reminders: ParsedDailyReminder[];
  syncNonce?: number;
}): string {
  const {
    enabled,
    snoozeMinutes,
    dailyNoteName,
    dailyNotePath,
    reminders,
    syncNonce = 0,
  } = options;
  const rows = reminders
    .map(
      (r) =>
        `${r.dedupeKey}|${r.fireAtMs}|${r.endTime24 ?? ''}|${r.offsetLabels.join(',')}|${r.lineIndex}|${r.admonitionSymbol ?? ''}|${r.hasExplicitDate ? '1' : '0'}|${r.title}`
    )
    .join('\n');
  return `${enabled ? '1' : '0'}|${snoozeMinutes}|${dailyNotePath}|${dailyNoteName}|${syncNonce}\n${rows}`;
}

export interface DebouncedReminderSyncController {
  schedule: (signature: string, isEditorFocused: boolean, execute: () => void) => void;
  flush: () => boolean;
  cancel: () => void;
  reset: () => void;
  hasPending: () => boolean;
}

export function createDebouncedReminderSyncController(
  debounceMs: number = REMINDER_SYNC_DEBOUNCE_MS
): DebouncedReminderSyncController {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let pendingExecute: (() => void) | null = null;
  let pendingSignature: string | null = null;
  let lastSyncedSignature: string | null = null;

  const clearTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const runPending = (): boolean => {
    clearTimer();
    const fn = pendingExecute;
    const sig = pendingSignature;
    pendingExecute = null;
    pendingSignature = null;
    if (!fn) return false;
    lastSyncedSignature = sig;
    fn();
    return true;
  };

  return {
    schedule(signature: string, isEditorFocused: boolean, execute: () => void) {
      if (lastSyncedSignature === signature && pendingSignature === null) {
        return;
      }

      if (lastSyncedSignature === null || !isEditorFocused) {
        clearTimer();
        pendingExecute = null;
        pendingSignature = null;
        lastSyncedSignature = signature;
        execute();
        return;
      }

      if (pendingSignature === signature && timerId !== null) {
        return;
      }

      clearTimer();
      pendingExecute = execute;
      pendingSignature = signature;
      timerId = setTimeout(() => {
        timerId = null;
        runPending();
      }, debounceMs);
    },
    flush() {
      return runPending();
    },
    cancel() {
      clearTimer();
      pendingExecute = null;
      pendingSignature = null;
    },
    reset() {
      clearTimer();
      pendingExecute = null;
      pendingSignature = null;
      lastSyncedSignature = null;
    },
    hasPending() {
      return pendingExecute !== null;
    },
  };
}
