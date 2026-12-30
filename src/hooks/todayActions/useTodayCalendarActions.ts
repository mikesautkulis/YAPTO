import { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { AppSettings, CalendarEventItem, NoteFile, ToastOptions } from '../../types';
import { WorkspaceDirectoryState } from '../../services/directoryStorageService';
import { getLocalTodayString } from '../../utils/dateFormatter';
import {
  findDailyNotesNote,
  findTodoNote,
  getDailyNotesFilePath,
  getTodoFilePath,
  parsePathAndName,
} from '../../utils/filePaths';
import { insertTodoTask } from '../../utils/quickAddService';
import {
  formatCalendarEventToTodoLine,
  spliceCalendarEventsIntoDailyNote,
} from '../../utils/dailyCalendar';

export interface UseTodayCalendarActionsOptions {
  notesRef: MutableRefObject<NoteFile[]>;
  settingsRef: MutableRefObject<AppSettings>;
  directoryStateRef: MutableRefObject<WorkspaceDirectoryState>;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  bumpReminderSync: () => void;
  showToast: (msg: string, options?: ToastOptions) => void;
}

export function useTodayCalendarActions({
  notesRef,
  settingsRef,
  directoryStateRef,
  recentLocalEditTimestampsRef,
  setNotes,
  bumpReminderSync,
  showToast,
}: UseTodayCalendarActionsOptions) {
  const handleTodaySaveCalendarEventToDaily = (event: CalendarEventItem, targetIsoDate: string) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    const prevDailyId = dailyFile?.id ?? null;
    const prevDailyContent = dailyFile ? dailyFile.content : null;

    const result = spliceCalendarEventsIntoDailyNote(
      prevDailyContent ?? '',
      targetIsoDate,
      [event],
      cfg
    );

    if (result.addedCount === 0) {
      showToast('Already saved in Today’s Daily Note');
      return;
    }

    const nowMs = Date.now();
    const { path: dailyPath, name: defaultDailyName } = parsePathAndName(
      getDailyNotesFilePath(cfg)
    );
    const createdDailyId = prevDailyId || `note-daily-${nowMs}`;
    const dailyLabel = dailyFile?.name || defaultDailyName;
    const cleanTitle = event.title?.trim() || '(Untitled event)';

    recentLocalEditTimestampsRef.current.set(createdDailyId, nowMs);

    setNotes((prev) => {
      if (prevDailyId) {
        return prev.map((n) =>
          n.id === prevDailyId
            ? {
                ...n,
                content: result.updatedContent,
                modifiedAt: nowMs,
                syncStatus: 'modified' as const,
              }
            : n
        );
      }
      const newDailyNote: NoteFile = {
        id: createdDailyId,
        name: defaultDailyName,
        path: dailyPath,
        content: result.updatedContent,
        modifiedAt: nowMs,
        createdAt: nowMs,
        isQuickNote: true,
        isDiskFile: directoryStateRef.current.status === 'ready',
        tags: ['journal', 'daily'],
        syncStatus: 'modified',
      };
      return [newDailyNote, ...prev];
    });

    bumpReminderSync();

    showToast(`Saved "${cleanTitle}" to ${dailyLabel}`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        if (prevDailyId) {
          recentLocalEditTimestampsRef.current.set(prevDailyId, undoTs);
        }
        setNotes((prev) => {
          if (prevDailyId === null) {
            return prev.filter((n) => n.id !== createdDailyId);
          }
          return prev.map((n) =>
            n.id === prevDailyId && prevDailyContent !== null
              ? {
                  ...n,
                  content: prevDailyContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                }
              : n
          );
        });
        bumpReminderSync();
      },
    });
  };

  const handleTodayCopyCalendarEventToTodo = (event: CalendarEventItem, targetIsoDate: string) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const todoFile = findTodoNote(latestNotes, cfg);
    const prevTodoId = todoFile?.id ?? null;
    const prevTodoContent = todoFile ? todoFile.content : null;

    const todayIso = getLocalTodayString();
    const taskLine = formatCalendarEventToTodoLine(event, targetIsoDate, todayIso);
    const updatedTodoContent = insertTodoTask(
      prevTodoContent ?? '',
      taskLine,
      cfg.quickAddTodoPosition ?? 'top'
    );

    const nowMs = Date.now();
    const { path: todoPath, name: defaultTodoName } = parsePathAndName(getTodoFilePath(cfg));
    const createdTodoId = prevTodoId || `note-todo-${nowMs}`;
    const todoLabel = todoFile?.name || defaultTodoName;
    const cleanTitle = event.title?.trim() || '(Untitled event)';

    recentLocalEditTimestampsRef.current.set(createdTodoId, nowMs);

    setNotes((prev) => {
      if (prevTodoId) {
        return prev.map((n) =>
          n.id === prevTodoId
            ? {
                ...n,
                content: updatedTodoContent,
                modifiedAt: nowMs,
                syncStatus: 'modified' as const,
              }
            : n
        );
      }
      const newTodoNote: NoteFile = {
        id: createdTodoId,
        name: defaultTodoName,
        path: todoPath,
        content: updatedTodoContent,
        modifiedAt: nowMs,
        createdAt: nowMs,
        isTodo: true,
        isDiskFile: directoryStateRef.current.status === 'ready',
        tags: ['tasks'],
        syncStatus: 'modified',
      };
      return [newTodoNote, ...prev];
    });

    showToast(`Copied "${cleanTitle}" to ${todoLabel}`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        if (prevTodoId) {
          recentLocalEditTimestampsRef.current.set(prevTodoId, undoTs);
        }
        setNotes((prev) => {
          if (prevTodoId === null) {
            return prev.filter((n) => n.id !== createdTodoId);
          }
          return prev.map((n) =>
            n.id === prevTodoId && prevTodoContent !== null
              ? {
                  ...n,
                  content: prevTodoContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                }
              : n
          );
        });
      },
    });
  };

  return {
    handleTodaySaveCalendarEventToDaily,
    handleTodayCopyCalendarEventToTodo,
  };
}
