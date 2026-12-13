import {
  useEffect,
  useMemo,
  useState,
  useCallback,
  MutableRefObject,
  Dispatch,
  SetStateAction,
} from 'react';
import { AppSettings, NoteFile } from '../types';
import { findDailyNotesNote, getDailyNotesFilePath, parsePathAndName } from '../utils/filePaths';
import {
  markDailyReminderLineDoneInContent,
  parseDailyNoteReminders,
} from '../utils/dailyReminders';
import { PendingReminderAction } from '../utils/notificationQuickAdd';
import {
  clearReminderSnooze,
  recordReminderSnooze,
  stopWebDailyReminderScheduler,
  syncWebDailyReminders,
} from '../services/dailyReminderService';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { syncNativeDailyReminders } from '../services/yaptoNativeBridge';

interface UseDailyRemindersControllerOptions {
  notes: NoteFile[];
  notesRef: MutableRefObject<NoteFile[]>;
  settings: AppSettings;
  settingsRef: MutableRefObject<AppSettings>;
  directoryStatus: string;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  refreshDirectorySilently: () => Promise<void>;
  showToast: (msg: string) => void;
}

export function useDailyRemindersController({
  notes,
  notesRef,
  settings,
  settingsRef,
  directoryStatus,
  recentLocalEditTimestampsRef,
  setNotes,
  refreshDirectorySilently,
  showToast,
}: UseDailyRemindersControllerOptions) {
  const [reminderSyncNonce, setReminderSyncNonce] = useState(0);

  const parsedDailyReminders = useMemo(() => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote) return [];
    return parseDailyNoteReminders(dailyNote.content, settings);
  }, [notes, settings.dailyNotesDateFormat, settings.dailyNotesFileName]);

  useEffect(() => {
    if (directoryStatus !== 'ready' && directoryStatus !== 'memory') {
      stopWebDailyReminderScheduler();
      return;
    }

    syncWebDailyReminders(parsedDailyReminders, settings);

    if (isNativeAndroidApp()) {
      const dailyNote = findDailyNotesNote(notesRef.current, settings);
      const { path: dailyPath, name: dailyName } = dailyNote
        ? { path: dailyNote.path || '/', name: dailyNote.name }
        : parsePathAndName(getDailyNotesFilePath(settings));
      void syncNativeDailyReminders({
        enabled: settings.dailyRemindersEnabled ?? true,
        snoozeMinutes: settings.dailyReminderSnoozeMinutes ?? 15,
        dailyNoteName: dailyName,
        dailyNotePath: dailyPath,
        reminders: parsedDailyReminders.map((r) => ({
          id: r.id,
          dedupeKey: r.dedupeKey,
          lineIndex: r.lineIndex,
          targetDateIso: r.targetDateIso,
          time24: r.time24,
          displayTime: r.displayTime,
          fireAtMs: r.fireAtMs,
          title: r.title,
          admonitionSymbol: r.admonitionSymbol,
          hasExplicitDate: r.hasExplicitDate,
        })),
      });
    }
  }, [
    parsedDailyReminders,
    settings.dailyRemindersEnabled,
    settings.dailyReminderSnoozeMinutes,
    settings.dailyNotesFileName,
    directoryStatus,
    reminderSyncNonce,
  ]);

  useEffect(() => {
    return () => {
      stopWebDailyReminderScheduler();
    };
  }, []);

  const applyPendingReminderActions = useCallback(
    (actions: PendingReminderAction[]) => {
      if (!actions || actions.length === 0) return;

      const cfg = settingsRef.current;
      const markDoneActions = actions.filter((a) => a.action === 'mark-done');
      const snoozeActions = actions.filter((a) => a.action === 'snooze');
      let markedCount = 0;
      let needsDiskRefresh = false;

      const unappliedDone = markDoneActions.filter((a) => !a.appliedToDisk);
      for (const item of markDoneActions) {
        clearReminderSnooze(item.dedupeKey);
        if (item.appliedToDisk) {
          needsDiskRefresh = true;
        }
      }

      if (unappliedDone.length > 0) {
        setNotes((prevNotes) => {
          const dailyNote = findDailyNotesNote(prevNotes, cfg);
          if (!dailyNote) return prevNotes;
          let nextContent = dailyNote.content;
          let changed = false;

          for (const item of unappliedDone) {
            const res = markDailyReminderLineDoneInContent(nextContent, {
              lineIndex: item.lineIndex,
              dedupeKey: item.dedupeKey,
              targetDateIso: item.targetDateIso,
              time24: item.time24,
              settings: cfg,
            });
            if (res.changed) {
              nextContent = res.updatedContent;
              changed = true;
              markedCount++;
            }
          }

          if (!changed) return prevNotes;
          const now = Date.now();
          recentLocalEditTimestampsRef.current.set(dailyNote.id, now);
          return prevNotes.map((n) =>
            n.id === dailyNote.id
              ? { ...n, content: nextContent, modifiedAt: now, syncStatus: 'modified' as const }
              : n
          );
        });
      }

      let lastSnoozeMin = 15;
      let snoozedCount = 0;
      for (const item of snoozeActions) {
        const targetMs =
          typeof item.snoozeUntilMs === 'number' && item.snoozeUntilMs > 0
            ? item.snoozeUntilMs
            : Date.now() + (item.snoozeMinutes || cfg.dailyReminderSnoozeMinutes || 15) * 60_000;
        if (item.dedupeKey) {
          recordReminderSnooze(item.dedupeKey, targetMs, item.lineIndex);
          snoozedCount++;
          lastSnoozeMin = item.snoozeMinutes || cfg.dailyReminderSnoozeMinutes || 15;
        }
      }

      if (snoozedCount > 0) {
        setReminderSyncNonce((n) => n + 1);
      }

      if (needsDiskRefresh) {
        void refreshDirectorySilently();
        markedCount += markDoneActions.filter((a) => a.appliedToDisk).length;
      }

      if (markedCount > 0) {
        showToast(
          markedCount === 1 ? 'Marked reminder done' : `Marked ${markedCount} reminders done`
        );
      } else if (snoozedCount > 0) {
        showToast(`Snoozed reminder for ${lastSnoozeMin}m`);
      }
    },
    [
      notesRef,
      recentLocalEditTimestampsRef,
      refreshDirectorySilently,
      setNotes,
      settingsRef,
      showToast,
    ]
  );

  const bumpReminderSync = useCallback(() => {
    setReminderSyncNonce((n) => n + 1);
  }, []);

  return {
    parsedDailyReminders,
    applyPendingReminderActions,
    reminderSyncNonce,
    bumpReminderSync,
  };
}
