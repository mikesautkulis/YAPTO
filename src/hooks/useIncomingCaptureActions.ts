import {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppSettings, AppTab, NoteFile, ThemeDefinition, ToastOptions } from '../types';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';
import {
  findDailyNotesNote,
  findDoneNote,
  findTodoNote,
  formatNoteRelativePath,
  getDailyNotesFilePath,
  getDoneFilePath,
  getTodoFilePath,
  normalizeFolderPath,
  parsePathAndName,
  resolveNoteTab,
} from '../utils/filePaths';
import { insertDailyNoteEntry, insertTodoTask } from '../utils/quickAddService';
import {
  PendingQuickAddCapture,
  PendingReminderAction,
  QuickAddTarget,
  pinQuickAddNotification,
  sanitizeSingleLineCapture,
} from '../utils/notificationQuickAdd';
import { IncomingSharePayload, parseShareTargetSearchParams } from '../utils/shareCapture';
import {
  clearReminderSnooze,
  getReminderSnoozeMap,
  recordReminderSnooze,
} from '../services/dailyReminderService';
import {
  applyPendingWidgetActionsToDocuments,
  buildTodayWidgetSnapshot,
  PendingWidgetAction,
} from '../utils/todayWidget';
import { AgendaSnoozeMap } from '../utils/todayAgenda';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import {
  NativeWidgetOpenItemPayload,
  normalizeShortcutAction,
  syncNativeTodayWidget,
  YaptoShortcutLaunch,
} from '../services/yaptoNativeBridge';
import { useQuickCaptureBridge } from './useQuickCaptureBridge';

interface UseIncomingCaptureActionsOptions {
  notes: NoteFile[];
  notesRef: MutableRefObject<NoteFile[]>;
  settings: AppSettings;
  settingsRef: MutableRefObject<AppSettings>;
  currentTheme: ThemeDefinition;
  directoryState: WorkspaceDirectoryState;
  directoryStateRef: MutableRefObject<WorkspaceDirectoryState>;
  directoryStatusRef: MutableRefObject<string>;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  reminderSyncNonce: number;
  bumpReminderSync: () => void;
  ensureOpenTab: (noteId?: string) => void;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  setActiveNoteId: Dispatch<SetStateAction<string>>;
  setActiveTab: Dispatch<SetStateAction<AppTab>>;
  setIsQuickSwitcherOpen: Dispatch<SetStateAction<boolean>>;
  onSelectNote: (noteId: string) => void;
  onTabChange: (tab: AppTab) => void;
  applyPendingReminderActions: (actions: PendingReminderAction[]) => void;
  refreshDirectorySilently: () => Promise<void>;
  showToast: (msg: string, options?: ToastOptions) => void;
}

export function useIncomingCaptureActions({
  notes,
  notesRef,
  settings,
  settingsRef,
  currentTheme,
  directoryState,
  directoryStateRef,
  directoryStatusRef,
  recentLocalEditTimestampsRef,
  reminderSyncNonce,
  bumpReminderSync,
  ensureOpenTab,
  setNotes,
  setSettings,
  setActiveNoteId,
  setActiveTab,
  setIsQuickSwitcherOpen,
  onSelectNote,
  onTabChange,
  applyPendingReminderActions,
  refreshDirectorySilently,
  showToast,
}: UseIncomingCaptureActionsOptions) {
  const [isNotificationQuickAddOpen, setIsNotificationQuickAddOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('quick-add') === '1';
  });
  const [quickAddInitialText, setQuickAddInitialText] = useState<string>('');
  const [shareCapturePayload, setShareCapturePayload] = useState<IncomingSharePayload | null>(
    () => {
      if (typeof window === 'undefined') return null;
      return parseShareTargetSearchParams(window.location.search);
    }
  );
  const [pendingNoteLineJump, setPendingNoteLineJump] = useState<{
    noteId: string;
    lineIndex: number;
    token: number;
  } | null>(null);
  const [pendingTodoFilterTrigger, setPendingTodoFilterTrigger] = useState<{
    presetId: string;
    token: number;
  } | null>(null);

  const pendingLaunchReminderLineRef = useRef<number | null>(null);
  const pendingLaunchWidgetItemRef = useRef<NativeWidgetOpenItemPayload | null>(null);
  const pendingLaunchShortcutActionRef = useRef<YaptoShortcutLaunch | null>(
    (() => {
      if (typeof window === 'undefined') return null;
      const action = normalizeShortcutAction(
        new URLSearchParams(window.location.search).get('action')
      );
      return action ? { action } : null;
    })()
  );

  const consumeNoteLineJump = useCallback(() => {
    setPendingNoteLineJump(null);
  }, []);

  const consumeTodoFilterTrigger = useCallback(() => {
    setPendingTodoFilterTrigger(null);
  }, []);

  const openDailyNotesAtLine = (lineIndex: number) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (dailyFile) {
      ensureOpenTab(dailyFile.id);
      setActiveNoteId(dailyFile.id);
      setSettings((prev) =>
        prev.lastOpenedFileId === dailyFile.id ? prev : { ...prev, lastOpenedFileId: dailyFile.id }
      );
      setPendingNoteLineJump({
        noteId: dailyFile.id,
        lineIndex: Math.max(0, lineIndex),
        token: Date.now(),
      });
    }
    setActiveTab('daily-notes');
  };

  const applyQuickAddCaptures = (captures: PendingQuickAddCapture[]) => {
    const valid = captures
      .map((c) => ({ ...c, text: sanitizeSingleLineCapture(c.text || '') }))
      .filter((c) => c.text.length > 0);
    if (valid.length === 0) return;

    const cfg = settingsRef.current;
    const todoPosition = cfg.quickAddTodoPosition ?? 'top';
    const dailyPosition = cfg.quickAddDailyNotesPosition ?? 'top';

    setNotes((prevNotes) => {
      let nextNotes = [...prevNotes];
      const now = Date.now();

      for (const item of valid) {
        const cleanText = item.text;
        if (!cleanText) continue;

        if (item.target === 'todo') {
          const existingTodo = findTodoNote(nextNotes, cfg);
          if (existingTodo) {
            const updatedContent = insertTodoTask(existingTodo.content, cleanText, todoPosition);
            recentLocalEditTimestampsRef.current.set(existingTodo.id, now);
            nextNotes = nextNotes.map((n) =>
              n.id === existingTodo.id
                ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
                : n
            );
          } else {
            const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
            const createdId = `note-todo-${now}`;
            recentLocalEditTimestampsRef.current.set(createdId, now);
            nextNotes.unshift({
              id: createdId,
              name: todoName,
              path: todoPath,
              content: insertTodoTask('', cleanText, todoPosition),
              modifiedAt: now,
              createdAt: now,
              isTodo: true,
              isDiskFile: directoryStateRef.current.status === 'ready',
              tags: ['tasks'],
              syncStatus: 'modified',
            });
          }
        } else {
          const existingDaily = findDailyNotesNote(nextNotes, cfg);
          if (existingDaily) {
            const updatedContent = insertDailyNoteEntry(
              existingDaily.content,
              cleanText,
              cfg,
              dailyPosition
            );
            recentLocalEditTimestampsRef.current.set(existingDaily.id, now);
            nextNotes = nextNotes.map((n) =>
              n.id === existingDaily.id
                ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
                : n
            );
          } else {
            const { path: dailyPath, name: dailyName } = parsePathAndName(
              getDailyNotesFilePath(cfg)
            );
            const createdId = `note-daily-${now}`;
            recentLocalEditTimestampsRef.current.set(createdId, now);
            nextNotes.unshift({
              id: createdId,
              name: dailyName,
              path: dailyPath,
              content: insertDailyNoteEntry('', cleanText, cfg, dailyPosition),
              modifiedAt: now,
              createdAt: now,
              isQuickNote: true,
              isDiskFile: directoryStateRef.current.status === 'ready',
              tags: ['journal', 'daily'],
              syncStatus: 'modified',
            });
          }
        }
      }

      return nextNotes;
    });

    if (valid.length === 1) {
      const only = valid[0];
      showToast(
        only.target === 'todo'
          ? `Saved Todo to ${parsePathAndName(getTodoFilePath(cfg)).name}`
          : `Saved Note to today's ${parsePathAndName(getDailyNotesFilePath(cfg)).name}`
      );
    } else {
      showToast(`Imported ${valid.length} Quick Add captures`);
    }
  };

  const handleOpenWidgetItem = (
    payload: NativeWidgetOpenItemPayload,
    explicitNotes?: NoteFile[]
  ) => {
    const cfg = settingsRef.current;
    const sourceNotes = explicitNotes || notesRef.current;
    const isTodo = payload.source === 'todo';
    const targetFile = isTodo
      ? findTodoNote(sourceNotes, cfg)
      : findDailyNotesNote(sourceNotes, cfg);
    if (!targetFile) {
      setActiveTab('today');
      return;
    }

    const lines = targetFile.content.split(/\r?\n/);
    let resolvedLine = isTodo
      ? Math.max(0, (payload.lineNumber ?? 1) - 1)
      : Math.max(0, payload.lineIndex ?? 0);

    if (payload.rawLine) {
      const exactIdx = lines.findIndex((line) => line === payload.rawLine);
      if (exactIdx >= 0) {
        resolvedLine = exactIdx;
      } else {
        const trimmedTarget = payload.rawLine.trim();
        const trimmedIdx = lines.findIndex((line) => line.trim() === trimmedTarget);
        if (trimmedIdx >= 0) {
          resolvedLine = trimmedIdx;
        }
      }
    }

    ensureOpenTab(targetFile.id);
    setActiveNoteId(targetFile.id);
    setSettings((prev) =>
      prev.lastOpenedFileId === targetFile.id ? prev : { ...prev, lastOpenedFileId: targetFile.id }
    );
    setPendingNoteLineJump({
      noteId: targetFile.id,
      lineIndex: resolvedLine,
      token: Date.now(),
    });
    setActiveTab(isTodo ? 'todo' : 'daily-notes');
  };

  const executeShortcutAction = (launch: YaptoShortcutLaunch, explicitNotes?: NoteFile[]) => {
    const cfg = settingsRef.current;
    const sourceNotes = explicitNotes || notesRef.current;
    const { action } = launch;

    if (action === 'quick-capture') {
      setQuickAddInitialText('');
      setIsNotificationQuickAddOpen(true);
      return;
    }

    if (action === 'daily-notes') {
      const dailyFile = findDailyNotesNote(sourceNotes, cfg);
      if (dailyFile) {
        ensureOpenTab(dailyFile.id);
        setActiveNoteId(dailyFile.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === dailyFile.id
            ? prev
            : { ...prev, lastOpenedFileId: dailyFile.id }
        );
      }
      setActiveTab('daily-notes');
      return;
    }

    if (action === 'todo') {
      const todoFile = findTodoNote(sourceNotes, cfg);
      if (todoFile) {
        ensureOpenTab(todoFile.id);
        setActiveNoteId(todoFile.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === todoFile.id ? prev : { ...prev, lastOpenedFileId: todoFile.id }
        );
      }
      setActiveTab('todo');
      return;
    }

    if (action === 'saved-filter') {
      const todoFile = findTodoNote(sourceNotes, cfg);
      if (todoFile) {
        ensureOpenTab(todoFile.id);
        setActiveNoteId(todoFile.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === todoFile.id ? prev : { ...prev, lastOpenedFileId: todoFile.id }
        );
      }
      if (launch.presetId) {
        setPendingTodoFilterTrigger({
          presetId: launch.presetId,
          token: Date.now(),
        });
      }
      setActiveTab('todo');
      return;
    }

    if (action === 'open-note' && launch.relativePath) {
      const normalizedTarget = launch.relativePath.replace(/^\/+/, '').toLowerCase();
      const targetNote = sourceNotes.find((n) => {
        const rel = formatNoteRelativePath(n.path, n.name).replace(/^\/+/, '').toLowerCase();
        return rel === normalizedTarget;
      });
      if (targetNote) {
        ensureOpenTab(targetNote.id);
        setActiveNoteId(targetNote.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === targetNote.id
            ? prev
            : { ...prev, lastOpenedFileId: targetNote.id }
        );
        setActiveTab(resolveNoteTab(targetNote, cfg));
      } else {
        showToast(`Pinned note "${launch.relativePath}" was not found`);
        setActiveTab('files');
      }
      return;
    }

    if (action === 'today') {
      setActiveTab('today');
      return;
    }

    if (action === 'search') {
      setIsQuickSwitcherOpen(true);
    }
  };

  const handleApplyPendingWidgetActions = (actions: PendingWidgetAction[]) => {
    if (actions.length === 0) return;
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const todoFile = findTodoNote(latestNotes, cfg);
    const doneFile = findDoneNote(latestNotes, cfg);
    const dailyFile = findDailyNotesNote(latestNotes, cfg);

    const res = applyPendingWidgetActionsToDocuments({
      todoContent: todoFile?.content ?? '',
      doneContent: doneFile?.content ?? '',
      dailyContent: dailyFile?.content ?? '',
      actions,
      settings: cfg,
    });

    for (const key of res.clearedSnoozeKeys) {
      clearReminderSnooze(key);
    }
    for (const upd of res.snoozeUpdates) {
      recordReminderSnooze(upd.dedupeKey, upd.fireAtMs, upd.lineIndex);
    }

    const nowMs = Date.now();
    if (res.todoChanged || res.doneChanged || res.dailyChanged) {
      setNotes((prev) => {
        let next = prev.map((n) => {
          if (res.todoChanged && todoFile && n.id === todoFile.id) {
            recentLocalEditTimestampsRef.current.set(n.id, nowMs);
            return {
              ...n,
              content: res.todoContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          if (res.doneChanged && doneFile && n.id === doneFile.id) {
            recentLocalEditTimestampsRef.current.set(n.id, nowMs);
            return {
              ...n,
              content: res.doneContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          if (res.dailyChanged && dailyFile && n.id === dailyFile.id) {
            recentLocalEditTimestampsRef.current.set(n.id, nowMs);
            return {
              ...n,
              content: res.dailyContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          return n;
        });

        if (res.doneChanged && !doneFile) {
          const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(cfg));
          const createdDoneId = `note-done-${nowMs}`;
          recentLocalEditTimestampsRef.current.set(createdDoneId, nowMs);
          next = [
            ...next,
            {
              id: createdDoneId,
              name: doneName,
              path: donePath,
              content: res.doneContent,
              modifiedAt: nowMs,
              createdAt: nowMs,
              isTodo: false,
              isDiskFile: directoryStateRef.current.status === 'ready',
              tags: ['tasks'],
              syncStatus: 'modified',
            },
          ];
        }
        return next;
      });
    }

    if (res.appliedDailyCount > 0 || res.appliedReminderCount > 0 || res.appliedSnoozeCount > 0) {
      bumpReminderSync();
    }

    const completedTotal = res.appliedTodoCount + res.appliedDailyCount + res.appliedReminderCount;
    if (completedTotal > 0 && res.appliedSnoozeCount > 0) {
      showToast(
        `Synced ${completedTotal} completed and ${res.appliedSnoozeCount} snoozed widget item${completedTotal + res.appliedSnoozeCount === 1 ? '' : 's'}`
      );
    } else if (completedTotal > 0) {
      showToast(
        `Updated ${completedTotal} item${completedTotal === 1 ? '' : 's'} from Today widget`
      );
    } else if (res.appliedSnoozeCount > 0) {
      showToast(
        `Snoozed ${res.appliedSnoozeCount} reminder${res.appliedSnoozeCount === 1 ? '' : 's'} from widget`
      );
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawReminderLine = params.get('reminder-line');
    if (rawReminderLine !== null) {
      const parsedLine = Number.parseInt(rawReminderLine, 10);
      if (Number.isFinite(parsedLine) && parsedLine >= 0) {
        pendingLaunchReminderLineRef.current = parsedLine;
      }
      params.delete('reminder-line');
    }
    if (params.has('quick-add') || params.has('target') || rawReminderLine !== null) {
      params.delete('quick-add');
      params.delete('target');
      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    if (directoryState.status !== 'ready' && directoryState.status !== 'memory') return;
    const todoDoc = findTodoNote(notes, settings);
    const doneDoc = findDoneNote(notes, settings);
    const dailyDoc = findDailyNotesNote(notes, settings);
    const rawSnoozeMap = getReminderSnoozeMap();
    const snoozeMap: AgendaSnoozeMap = {};
    for (const [k, v] of Object.entries(rawSnoozeMap)) {
      if (v && typeof v.fireAtMs === 'number') {
        snoozeMap[k] = { snoozeUntilMs: v.fireAtMs };
      }
    }
    const snapshot = buildTodayWidgetSnapshot(
      todoDoc?.content ?? '',
      doneDoc?.content ?? '',
      dailyDoc?.content ?? '',
      settings,
      currentTheme,
      new Date(),
      { snoozeMap }
    );
    void syncNativeTodayWidget(snapshot);
  }, [notes, settings, currentTheme, directoryState.status, reminderSyncNonce]);

  useQuickCaptureBridge({
    directoryStatus: directoryState.status,
    directoryStatusRef,
    settingsRef,
    notificationQuickAddEnabled: settings.notificationQuickAddEnabled,
    pendingLaunchReminderLineRef,
    pendingLaunchShortcutActionRef,
    pendingLaunchWidgetItemRef,
    applyQuickAddCaptures,
    applyPendingReminderActions,
    applyPendingWidgetActions: handleApplyPendingWidgetActions,
    openDailyNotesAtLine,
    openWidgetItem: handleOpenWidgetItem,
    executeShortcutAction,
    refreshDirectorySilently,
    openQuickCaptureModal: (initialText) => {
      setQuickAddInitialText(initialText);
      setIsNotificationQuickAddOpen(true);
    },
    openShareCaptureModal: (payload) => {
      setShareCapturePayload(payload);
    },
  });

  const handleSaveShareDailyNote = (multilineText: string) => {
    const clean = multilineText.replace(/\r\n?/g, '\n').trim();
    if (!clean) return;
    const cfg = settingsRef.current;
    const dailyPosition = cfg.quickAddDailyNotesPosition ?? 'top';
    const now = Date.now();
    let targetDailyId = '';

    setNotes((prevNotes) => {
      const existingDaily = findDailyNotesNote(prevNotes, cfg);
      if (existingDaily) {
        targetDailyId = existingDaily.id;
        const updatedContent = insertDailyNoteEntry(
          existingDaily.content,
          clean,
          cfg,
          dailyPosition
        );
        recentLocalEditTimestampsRef.current.set(existingDaily.id, now);
        return prevNotes.map((n) =>
          n.id === existingDaily.id
            ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
            : n
        );
      }

      const { path: dailyPath, name: dailyName } = parsePathAndName(getDailyNotesFilePath(cfg));
      const createdId = `note-daily-${now}`;
      targetDailyId = createdId;
      recentLocalEditTimestampsRef.current.set(createdId, now);
      return [
        {
          id: createdId,
          name: dailyName,
          path: dailyPath,
          content: insertDailyNoteEntry('', clean, cfg, dailyPosition),
          modifiedAt: now,
          createdAt: now,
          isQuickNote: true,
          isDiskFile: directoryStateRef.current.status === 'ready',
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        },
        ...prevNotes,
      ];
    });

    bumpReminderSync();
    const dailyLabel = parsePathAndName(getDailyNotesFilePath(cfg)).name;
    showToast(`Saved shared note to today's ${dailyLabel}`, {
      actionLabel: 'Open',
      onAction: () => {
        if (targetDailyId) {
          onSelectNote(targetDailyId);
        } else {
          onTabChange('daily-notes');
        }
      },
    });
  };

  const handleCreateNoteFromShare = (options: {
    name: string;
    path: string;
    content: string;
    openAfterSave: boolean;
  }) => {
    const normFolder = normalizeFolderPath(options.path || '/');
    const existingSet = new Set(
      notesRef.current.map((n) => formatNoteRelativePath(n.path, n.name).toLowerCase())
    );
    let candidateName = options.name.trim() || 'shared-note.md';
    if (existingSet.has(formatNoteRelativePath(normFolder, candidateName).toLowerCase())) {
      const dotIdx = candidateName.lastIndexOf('.');
      const stem = dotIdx > 0 ? candidateName.slice(0, dotIdx) : candidateName;
      const ext = dotIdx > 0 ? candidateName.slice(dotIdx) : '';
      let counter = 2;
      while (
        existingSet.has(
          formatNoteRelativePath(normFolder, `${stem}-${counter}${ext}`).toLowerCase()
        )
      ) {
        counter++;
      }
      candidateName = `${stem}-${counter}${ext}`;
    }

    const now = Date.now();
    const newNote: NoteFile = {
      id: `note-${now}`,
      name: candidateName,
      path: normFolder,
      content: options.content,
      modifiedAt: now,
      createdAt: now,
      isTodo: false,
      isQuickNote: false,
      isDiskFile: directoryStateRef.current.status === 'ready',
      syncStatus: 'modified',
    };
    recentLocalEditTimestampsRef.current.set(newNote.id, now);
    setNotes((prev) => [newNote, ...prev]);

    if (options.openAfterSave) {
      ensureOpenTab(newNote.id);
      setActiveNoteId(newNote.id);
      setSettings((prev) => ({ ...prev, lastOpenedFileId: newNote.id }));
      setActiveTab('editor');
      showToast(`Created "${candidateName}"`);
    } else {
      showToast(`Saved "${candidateName}"`, {
        actionLabel: 'Open',
        onAction: () => {
          ensureOpenTab(newNote.id);
          setActiveNoteId(newNote.id);
          setSettings((prev) => ({ ...prev, lastOpenedFileId: newNote.id }));
          setActiveTab('editor');
        },
      });
    }
  };

  const handleDirectNotificationQuickAdd = (target: QuickAddTarget, text: string) => {
    applyQuickAddCaptures([
      {
        id: `modal-${Date.now()}`,
        target,
        text,
        createdAt: Date.now(),
      },
    ]);
    if (
      settingsRef.current.notificationQuickAddEnabled &&
      (isNativeAndroidApp() ||
        (typeof Notification !== 'undefined' && Notification.permission === 'granted'))
    ) {
      const preview = text.length > 44 ? `${text.slice(0, 44)}...` : text;
      const targetLabel = target === 'todo' ? 'Todo' : 'Daily Note';
      void pinQuickAddNotification(`Saved ${targetLabel}: "${preview}" — Ready for next entry.`);
    }
  };

  return {
    isNotificationQuickAddOpen,
    setIsNotificationQuickAddOpen,
    quickAddInitialText,
    setQuickAddInitialText,
    shareCapturePayload,
    setShareCapturePayload,
    pendingNoteLineJump,
    setPendingNoteLineJump,
    consumeNoteLineJump,
    pendingTodoFilterTrigger,
    consumeTodoFilterTrigger,
    pendingLaunchReminderLineRef,
    pendingLaunchWidgetItemRef,
    pendingLaunchShortcutActionRef,
    openDailyNotesAtLine,
    handleOpenWidgetItem,
    executeShortcutAction,
    handleSaveShareDailyNote,
    handleCreateNoteFromShare,
    handleDirectNotificationQuickAdd,
  };
}
