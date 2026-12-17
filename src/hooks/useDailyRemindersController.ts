import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  MutableRefObject,
  Dispatch,
  SetStateAction,
} from 'react';
import { AppSettings, NoteFile } from '../types';
import { findDailyNotesNote, getDailyNotesFilePath, parsePathAndName } from '../utils/filePaths';
import {
  expandDailyReminderTriggers,
  markDailyReminderLineDoneInContent,
  parseDailyNoteReminders,
} from '../utils/dailyReminders';
import {
  buildDailyRemindersSyncSignature,
  createDebouncedReminderSyncController,
} from '../utils/dailyReminderSync';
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
  isEditorFocused?: boolean;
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
  isEditorFocused = false,
  recentLocalEditTimestampsRef,
  setNotes,
  refreshDirectorySilently,
  showToast,
}: UseDailyRemindersControllerOptions) {
  const [reminderSyncNonce, setReminderSyncNonce] = useState(0);
  const syncControllerRef = useRef(createDebouncedReminderSyncController());
  const isEditorFocusedRef = useRef(isEditorFocused);
  isEditorFocusedRef.current = isEditorFocused;
  const prevEditorFocusedRef = useRef(isEditorFocused);

  const dailyNote = useMemo(
    () => findDailyNotesNote(notes, settings),
    [notes, settings.dailyNotesFileName]
  );

  const parsedDailyReminders = useMemo(() => {
    if (!dailyNote) return [];
    return parseDailyNoteReminders(dailyNote.content, settings);
  }, [dailyNote?.content, settings.dailyNotesDateFormat]);

  const dailyNoteMeta = useMemo(() => {
    return dailyNote
      ? { path: dailyNote.path || '/', name: dailyNote.name }
      : parsePathAndName(getDailyNotesFilePath(settings));
  }, [dailyNote?.path, dailyNote?.name, settings.dailyNotesFileName]);

  const remindersSyncSignature = useMemo(() => {
    return buildDailyRemindersSyncSignature({
      enabled: settings.dailyRemindersEnabled ?? true,
      snoozeMinutes: settings.dailyReminderSnoozeMinutes ?? 15,
      dailyNoteName: dailyNoteMeta.name,
      dailyNotePath: dailyNoteMeta.path,
      reminders: parsedDailyReminders,
      syncNonce: reminderSyncNonce,
    });
  }, [
    settings.dailyRemindersEnabled,
    settings.dailyReminderSnoozeMinutes,
    dailyNoteMeta.name,
    dailyNoteMeta.path,
    parsedDailyReminders,
    reminderSyncNonce,
  ]);

  useEffect(() => {
    if (directoryStatus !== 'ready' && directoryStatus !== 'memory') {
      syncControllerRef.current.reset();
      stopWebDailyReminderScheduler();
      return;
    }

    const executeSync = () => {
      syncWebDailyReminders(parsedDailyReminders, settingsRef.current);

      if (isNativeAndroidApp()) {
        const expandedTriggers = expandDailyReminderTriggers(parsedDailyReminders);
        void syncNativeDailyReminders({
          enabled: settingsRef.current.dailyRemindersEnabled ?? true,
          snoozeMinutes: settingsRef.current.dailyReminderSnoozeMinutes ?? 15,
          dailyNoteName: dailyNoteMeta.name,
          dailyNotePath: dailyNoteMeta.path,
          reminders: expandedTriggers.map((r) => ({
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
    };

    syncControllerRef.current.schedule(
      remindersSyncSignature,
      isEditorFocusedRef.current,
      executeSync
    );
  }, [
    remindersSyncSignature,
    parsedDailyReminders,
    dailyNoteMeta.name,
    dailyNoteMeta.path,
    directoryStatus,
    settingsRef,
  ]);

  useEffect(() => {
    if (prevEditorFocusedRef.current && !isEditorFocused) {
      syncControllerRef.current.flush();
    }
    prevEditorFocusedRef.current = isEditorFocused;
  }, [isEditorFocused]);

  useEffect(() => {
    const controller = syncControllerRef.current;
    return () => {
      controller.cancel();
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
        clearReminderSnooze(item.dedupeKey, true);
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

  const flushReminderSync = useCallback(() => {
    syncControllerRef.current.flush();
  }, []);

  return {
    parsedDailyReminders,
    applyPendingReminderActions,
    reminderSyncNonce,
    bumpReminderSync,
    flushReminderSync,
  };
}
