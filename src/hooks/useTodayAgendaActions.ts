import { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { AppSettings, AppTab, CalendarEventItem, NoteFile, ToastOptions } from '../types';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';
import { getLocalTodayString } from '../utils/dateFormatter';
import {
  findDailyNotesNote,
  findDoneNote,
  findTodoNote,
  getDailyNotesFilePath,
  getTodoFilePath,
  parsePathAndName,
  removeCompletedTaskFromDailyNoteContent,
  restoreDoneLineToActive,
} from '../utils/filePaths';
import { insertTodoTask, moveSelectedDailyTasksToTodo } from '../utils/quickAddService';
import { applyTodoCheckboxToggleToDocument } from '../utils/todoStatus';
import {
  reorderDailyChecklistItemWithinSubheading,
  TodayReminderAgendaItem,
  toggleDailyChecklistMarkerAtLine,
} from '../utils/todayAgenda';
import {
  batchUpdatePreviousDayItemStatus,
  markDailyLinesScheduled,
  PreviousDayTargetStatus,
  setDailyCheckboxLineMarkerInContent,
  toggleDailyCheckboxLineAdmonitionInContent,
  updatePreviousDayItemStatus,
} from '../utils/dailyNotes';
import { CheckboxAdmonitionSymbol, MarkdownCheckboxMarker } from '../utils/markdownCheckboxes';
import {
  commitDraftTodosToContent,
  formatDraftTodoLine,
  parseSelectionToDraftTodoItems,
} from '../utils/todoSelectionExport';
import {
  adjustReminderTimingInContent,
  DailyChecklistInlineEditDraft,
  ReminderInlineEditDraft,
  ReminderTimingAdjustment,
  TodoInlineEditDraft,
  updateDailyChecklistLineInContent,
  updateReminderLineInContent,
  updateTodoLineInContent,
} from '../utils/todayInlineEdit';
import {
  formatCalendarEventToTodoLine,
  spliceCalendarEventsIntoDailyNote,
} from '../utils/dailyCalendar';
import { markDailyReminderLineDoneInContent } from '../utils/dailyReminders';
import {
  clearReminderSnooze,
  getReminderSnoozeMap,
  recordReminderSnooze,
} from '../services/dailyReminderService';

interface UseTodayAgendaActionsOptions {
  notesRef: MutableRefObject<NoteFile[]>;
  settingsRef: MutableRefObject<AppSettings>;
  directoryStateRef: MutableRefObject<WorkspaceDirectoryState>;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  ensureOpenTab: (noteId?: string) => void;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  setActiveNoteId: Dispatch<SetStateAction<string>>;
  setActiveTab: Dispatch<SetStateAction<AppTab>>;
  setPendingNoteLineJump: Dispatch<
    SetStateAction<{ noteId: string; lineIndex: number; token: number } | null>
  >;
  bumpReminderSync: () => void;
  handleAutoArchiveTodoTask: (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => void;
  handleOpenDoneFile: () => void;
  handleSelectNoteAtLine: (noteId: string, lineIndex: number) => void;
  openDailyNotesAtLine: (lineIndex: number) => void;
  showToast: (msg: string, options?: ToastOptions) => void;
}

export function useTodayAgendaActions({
  notesRef,
  settingsRef,
  directoryStateRef,
  recentLocalEditTimestampsRef,
  ensureOpenTab,
  setNotes,
  setSettings,
  setActiveNoteId,
  setActiveTab,
  setPendingNoteLineJump,
  bumpReminderSync,
  handleAutoArchiveTodoTask,
  handleOpenDoneFile,
  handleSelectNoteAtLine,
  openDailyNotesAtLine,
  showToast,
}: UseTodayAgendaActionsOptions) {
  const handleTodayToggleTodo = (source: 'todo' | 'done', lineNumber: number) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const todoFile = findTodoNote(latestNotes, cfg);
    const doneFile = findDoneNote(latestNotes, cfg);
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    const todayStr = getLocalTodayString();

    if (source === 'done') {
      if (!doneFile) return;
      const doneLines = doneFile.content.split('\n');
      const idx = lineNumber - 1;
      if (idx < 0 || idx >= doneLines.length) return;
      const rawLine = doneLines[idx];
      const restoredTask = restoreDoneLineToActive(rawLine);
      if (!restoredTask) return;

      const prevTodoId = todoFile?.id ?? null;
      const prevTodoContent = todoFile ? todoFile.content : null;
      const prevDoneContent = doneFile.content;
      const prevDailyId = dailyFile?.id ?? null;
      const prevDailyContent = dailyFile ? dailyFile.content : null;

      doneLines.splice(idx, 1);
      const trimmedDone = doneLines.join('\n').trim();
      const updatedDoneContent = trimmedDone ? `${doneLines.join('\n').replace(/\n+$/, '')}\n` : '';
      const updatedTodoContent = insertTodoTask(
        todoFile ? todoFile.content : '',
        restoredTask,
        cfg.quickAddTodoPosition ?? 'top'
      );
      const updatedDailyContent = dailyFile
        ? removeCompletedTaskFromDailyNoteContent(dailyFile.content, rawLine)
        : undefined;

      const nowMs = Date.now();
      const createdTodoId = prevTodoId || `note-todo-${nowMs}`;

      if (todoFile) recentLocalEditTimestampsRef.current.set(todoFile.id, nowMs);
      recentLocalEditTimestampsRef.current.set(doneFile.id, nowMs);
      if (dailyFile) recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);

      setNotes((prev) => {
        const next = prev.map((n) => {
          if (n.id === doneFile.id) {
            return {
              ...n,
              content: updatedDoneContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          if (todoFile && n.id === todoFile.id) {
            return {
              ...n,
              content: updatedTodoContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          if (
            dailyFile &&
            n.id === dailyFile.id &&
            updatedDailyContent !== undefined &&
            updatedDailyContent !== n.content
          ) {
            return {
              ...n,
              content: updatedDailyContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            };
          }
          return n;
        });

        if (!todoFile) {
          const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
          next.unshift({
            id: createdTodoId,
            name: todoName,
            path: todoPath,
            content: updatedTodoContent,
            modifiedAt: nowMs,
            createdAt: nowMs,
            isTodo: true,
            isDiskFile: directoryStateRef.current.status === 'ready',
            tags: ['tasks'],
            syncStatus: 'modified',
          });
        }
        return next;
      });

      showToast(`Restored task to ${todoFile?.name || 'todo.txt'}`, {
        actionLabel: 'Undo',
        onAction: () => {
          const undoTs = Date.now();
          setNotes((prev) => {
            const filtered =
              prevTodoId === null ? prev.filter((n) => n.id !== createdTodoId) : prev;
            return filtered.map((n) => {
              if (n.id === doneFile.id) {
                return {
                  ...n,
                  content: prevDoneContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                };
              }
              if (prevTodoId && n.id === prevTodoId && prevTodoContent !== null) {
                return {
                  ...n,
                  content: prevTodoContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                };
              }
              if (prevDailyId && n.id === prevDailyId && prevDailyContent !== null) {
                return {
                  ...n,
                  content: prevDailyContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                };
              }
              return n;
            });
          });
        },
      });
      return;
    }

    if (!todoFile) return;
    const prevTodoContent = todoFile.content;
    const res = applyTodoCheckboxToggleToDocument(
      prevTodoContent,
      lineNumber,
      todayStr,
      cfg.todoCompletionBehavior || 'in-place'
    );
    if (!res) return;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(todoFile.id, nowMs);

    if (res.archivedLine) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === todoFile.id
            ? { ...n, content: res.updatedDoc, modifiedAt: nowMs, syncStatus: 'modified' as const }
            : n
        )
      );
      handleAutoArchiveTodoTask(res.archivedLine, prevTodoContent, res.spawnedRecurring);
      return;
    }

    setNotes((prev) =>
      prev.map((n) =>
        n.id === todoFile.id
          ? { ...n, content: res.updatedDoc, modifiedAt: nowMs, syncStatus: 'modified' as const }
          : n
      )
    );

    const toastMessage =
      res.nextStatus === 'active'
        ? 'Reopened task'
        : res.spawnedRecurring
          ? 'Completed & scheduled next recurrence'
          : 'Completed task';

    showToast(toastMessage, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(todoFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === todoFile.id
              ? {
                  ...n,
                  content: prevTodoContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                }
              : n
          )
        );
      },
    });
  };

  const handleTodayToggleDailyItem = (lineIndex: number) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const res = toggleDailyChecklistMarkerAtLine(prevContent, lineIndex, cfg);
    if (!res.changed) return;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast(res.nextIsDone ? 'Checked off Daily Note item' : 'Reopened Daily Note item', {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        bumpReminderSync();
      },
    });
  };

  const handleTodaySendDailyChecklistToTodo = (lineIndex: number) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    if (!dailyFile) return;

    const existingTodo = findTodoNote(latestNotes, cfg);
    const prevDailyContent = dailyFile.content;
    const prevTodoId = existingTodo?.id ?? null;
    const prevTodoContent = existingTodo ? existingTodo.content : null;

    const result = moveSelectedDailyTasksToTodo(prevDailyContent, prevTodoContent ?? '', cfg, [
      lineIndex,
    ]);
    if (result.movedCount === 0) return;

    const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
    const nowMs = Date.now();
    const createdTodoId = prevTodoId || `note-todo-${nowMs}`;

    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    recentLocalEditTimestampsRef.current.set(createdTodoId, nowMs);

    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === dailyFile.id && result.updatedDailyContent !== n.content) {
          return {
            ...n,
            content: result.updatedDailyContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        if (prevTodoId && n.id === prevTodoId) {
          return {
            ...n,
            content: result.updatedTodoContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!prevTodoId) {
        next.unshift({
          id: createdTodoId,
          name: todoName,
          path: todoPath,
          content: result.updatedTodoContent,
          modifiedAt: nowMs,
          createdAt: nowMs,
          isTodo: true,
          isDiskFile: directoryStateRef.current.status === 'ready',
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }
      return next;
    });
    bumpReminderSync();

    showToast(`Moved item to ${todoName}`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        if (prevTodoId) {
          recentLocalEditTimestampsRef.current.set(prevTodoId, undoTs);
        }
        setNotes((prev) => {
          const filtered = prevTodoId === null ? prev.filter((n) => n.id !== createdTodoId) : prev;
          return filtered.map((n) => {
            if (n.id === dailyFile.id) {
              return {
                ...n,
                content: prevDailyContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            if (prevTodoId && n.id === prevTodoId && prevTodoContent !== null) {
              return {
                ...n,
                content: prevTodoContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            return n;
          });
        });
        bumpReminderSync();
      },
    });
  };

  const handleTodayMarkReminderDone = (reminder: TodayReminderAgendaItem) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const prevSnooze = getReminderSnoozeMap()[reminder.dedupeKey];
    const res = markDailyReminderLineDoneInContent(prevContent, {
      lineIndex: reminder.lineIndex,
      dedupeKey: reminder.dedupeKey,
      targetDateIso: reminder.sectionDateIso,
      time24: reminder.time24,
      settings: cfg,
    });
    if (!res.changed) return;

    clearReminderSnooze(reminder.dedupeKey);
    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast(`Marked "${reminder.title}" done`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        if (prevSnooze) {
          recordReminderSnooze(reminder.dedupeKey, prevSnooze.fireAtMs, prevSnooze.lineIndex);
        }
        bumpReminderSync();
      },
    });
  };

  const handleTodayAdjustReminderTiming = (
    reminder: TodayReminderAgendaItem,
    adjustment: ReminderTimingAdjustment
  ) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const res = adjustReminderTimingInContent(
      prevContent,
      reminder.lineIndex,
      reminder.rawLine,
      adjustment,
      cfg
    );
    if (res.error) {
      showToast(res.error);
      return;
    }
    if (!res.changed) return;

    const isTimeShift = adjustment.kind === 'postpone' || adjustment.kind === 'postpone-offset';
    const prevSnooze = isTimeShift ? getReminderSnoozeMap()[reminder.dedupeKey] : undefined;
    if (isTimeShift) {
      clearReminderSnooze(reminder.dedupeKey, true);
    }

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast(res.summary || `Updated timing for "${reminder.title}"`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        if (prevSnooze) {
          recordReminderSnooze(reminder.dedupeKey, prevSnooze.fireAtMs, prevSnooze.lineIndex);
        }
        bumpReminderSync();
      },
    });
  };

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

  const handleJumpToTabLine = (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    if (target === 'done') {
      const doneFile = findDoneNote(latestNotes, cfg);
      if (doneFile) {
        handleSelectNoteAtLine(doneFile.id, lineIndex);
      } else {
        handleOpenDoneFile();
      }
      return;
    }
    if (target === 'daily-notes') {
      openDailyNotesAtLine(lineIndex);
      return;
    }
    const todoFile = findTodoNote(latestNotes, cfg);
    if (todoFile) {
      ensureOpenTab(todoFile.id);
      setActiveNoteId(todoFile.id);
      setSettings((prev) =>
        prev.lastOpenedFileId === todoFile.id ? prev : { ...prev, lastOpenedFileId: todoFile.id }
      );
      setPendingNoteLineJump({
        noteId: todoFile.id,
        lineIndex: Math.max(0, lineIndex),
        token: Date.now(),
      });
    }
    setActiveTab('todo');
  };

  const handleTodayReorderDailyChecklist = (sourceLineIndex: number, targetLineIndex: number) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const res = reorderDailyChecklistItemWithinSubheading(
      prevContent,
      sourceLineIndex,
      targetLineIndex,
      cfg
    );
    if (!res.changed) return;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast('Reordered Daily Checklist item', {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        bumpReminderSync();
      },
    });
  };

  const handleTodayEditTodoTask = (
    lineNumber: number,
    expectedRawLine: string,
    draft: TodoInlineEditDraft
  ): string | null => {
    const cfg = settingsRef.current;
    const todoFile = findTodoNote(notesRef.current, cfg);
    if (!todoFile) return 'todo.txt not found.';

    const prevContent = todoFile.content;
    const res = updateTodoLineInContent(prevContent, lineNumber, expectedRawLine, draft);
    if (res.error) return res.error;
    if (!res.changed) return null;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(todoFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === todoFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );

    showToast('Updated task', {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(todoFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === todoFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
      },
    });
    return null;
  };

  const handleTodayEditReminder = (
    reminder: TodayReminderAgendaItem,
    draft: ReminderInlineEditDraft
  ): string | null => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return 'daily-notes.md not found.';

    const prevContent = dailyFile.content;
    const prevSnooze = getReminderSnoozeMap()[reminder.dedupeKey];
    const res = updateReminderLineInContent(
      prevContent,
      reminder.lineIndex,
      reminder.rawLine,
      draft,
      cfg
    );
    if (res.error) return res.error;
    if (!res.changed) return null;

    clearReminderSnooze(reminder.dedupeKey);
    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast('Updated reminder', {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        if (prevSnooze) {
          recordReminderSnooze(reminder.dedupeKey, prevSnooze.fireAtMs, prevSnooze.lineIndex);
        }
        bumpReminderSync();
      },
    });
    return null;
  };

  const handleTodayEditDailyChecklist = (
    lineIndex: number,
    expectedRawLine: string,
    draft: DailyChecklistInlineEditDraft
  ): string | null => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return 'daily-notes.md not found.';

    const prevContent = dailyFile.content;
    const res = updateDailyChecklistLineInContent(
      prevContent,
      lineIndex,
      expectedRawLine,
      draft,
      cfg
    );
    if (res.error) return res.error;
    if (!res.changed) return null;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    const toastMessage = res.movedToDateIso
      ? `Moved item to ${res.movedToDateIso}`
      : 'Updated Daily Checklist item';
    if (draft.marker === '<' && cfg.autoMigrateScheduledToTodo) {
      const updatedLines = res.updatedContent.replace(/\r\n?/g, '\n').split('\n');
      const targetBodyNorm = draft.body.trim();
      const targetIdx =
        !res.movedToDateIso && updatedLines[lineIndex]?.includes('[<]')
          ? lineIndex
          : updatedLines.findIndex((ln) => ln.includes('[<]') && ln.includes(targetBodyNorm));
      if (targetIdx !== -1) {
        handleTodayAutoMigrateScheduledLines([targetIdx], {
          overrideDailyContent: res.updatedContent,
        });
        return null;
      }
    }
    showToast(toastMessage, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        bumpReminderSync();
      },
    });
    return null;
  };

  const handleTodayUpdatePreviousDayItemStatus = (
    lineIndex: number,
    targetMarker: PreviousDayTargetStatus
  ) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const res = updatePreviousDayItemStatus(prevContent, lineIndex, targetMarker, cfg);
    if (!res.changed) {
      if (res.reason === 'invalid-line' || res.reason === 'not-past-section') {
        showToast('Could not locate that Daily Notes item. Please refresh and try again.');
      } else if (res.reason === 'already-in-today') {
        showToast('That item is already listed in Today.');
      }
      return;
    }

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    const statusLabel =
      targetMarker === 'x'
        ? 'Done'
        : targetMarker === '/'
          ? 'In Progress'
          : targetMarker === '-'
            ? 'Cancelled'
            : targetMarker === '>'
              ? 'Deferred'
              : targetMarker === '<'
                ? 'Scheduled'
                : 'Unchecked';

    const message =
      targetMarker === '>'
        ? 'Marked deferred on past day'
        : targetMarker === '<'
          ? 'Marked scheduled on past day'
          : res.reason === 'already-in-today'
            ? 'Marked past item [>] (already in Today)'
            : res.pastLineAction === 'deferred'
              ? `Marked ${statusLabel} in Today (past day marked [>])`
              : res.previousMarker === '/'
                ? `Marked ${statusLabel} in Today (kept [/] on past day)`
                : `Marked ${statusLabel} in Today (kept [>] on past day)`;

    showToast(message, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        bumpReminderSync();
      },
    });
  };

  const handleTodaySetDailyMarker = (
    lineIndex: number,
    expectedRawLine: string,
    targetMarker: MarkdownCheckboxMarker
  ) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const res = setDailyCheckboxLineMarkerInContent(
      prevContent,
      lineIndex,
      expectedRawLine,
      targetMarker
    );
    if (res.error) {
      showToast(res.error);
      return;
    }
    if (!res.changed) return;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    const label =
      targetMarker === 'x'
        ? 'Done'
        : targetMarker === '/'
          ? 'In Progress'
          : targetMarker === '-'
            ? 'Cancelled'
            : targetMarker === '>'
              ? 'Deferred'
              : targetMarker === '<'
                ? 'Scheduled'
                : 'Unchecked';
    showToast(`Marked ${label}`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        bumpReminderSync();
      },
    });
  };

  const handleTodayToggleDailyAdmonition = (
    lineIndex: number,
    expectedRawLine: string,
    symbol: CheckboxAdmonitionSymbol
  ) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile) return;

    const prevContent = dailyFile.content;
    const res = toggleDailyCheckboxLineAdmonitionInContent(
      prevContent,
      lineIndex,
      expectedRawLine,
      symbol
    );
    if (res.error) {
      showToast(res.error);
      return;
    }
    if (!res.changed) return;

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    showToast('Updated item admonition', {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: prevContent, modifiedAt: undoTs, syncStatus: 'modified' as const }
              : n
          )
        );
        bumpReminderSync();
      },
    });
  };

  const handleTodayBatchUpdatePreviousDayStatus = (
    lineIndices: number[],
    targetMarker: PreviousDayTargetStatus
  ) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    if (!dailyFile || lineIndices.length === 0) return;

    const prevContent = dailyFile.content;
    const res = batchUpdatePreviousDayItemStatus(prevContent, lineIndices, targetMarker, cfg);
    if (!res.changed) {
      showToast('No items needed updating.');
      return;
    }

    const nowMs = Date.now();
    recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === dailyFile.id
          ? {
              ...n,
              content: res.updatedContent,
              modifiedAt: nowMs,
              syncStatus: 'modified' as const,
            }
          : n
      )
    );
    bumpReminderSync();

    const label =
      targetMarker === 'x'
        ? 'Done'
        : targetMarker === '/'
          ? 'In Progress'
          : targetMarker === '-'
            ? 'Cancelled'
            : targetMarker === '>'
              ? 'Deferred'
              : targetMarker === '<'
                ? 'Scheduled'
                : 'Today';
    const count = res.updatedCount;
    showToast(`Updated ${count} item${count === 1 ? '' : 's'} (${label})`, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? {
                  ...n,
                  content: prevContent,
                  modifiedAt: undoTs,
                  syncStatus: 'modified' as const,
                }
              : n
          )
        );
        bumpReminderSync();
      },
    });
  };

  const handleTodayMigrateDailyLinesToTodo = (
    lineIndices: number[],
    formattedLines: string[],
    overrideDailyContent?: string
  ) => {
    const cfg = settingsRef.current;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    const todoFile = findTodoNote(notesRef.current, cfg);
    const todoPath = getTodoFilePath(cfg);
    const todoName = todoFile?.name || parsePathAndName(todoPath).name || 'todo.txt';

    const prevDailyContent = dailyFile?.content ?? '';
    const baseDailyContent = overrideDailyContent ?? prevDailyContent;
    const prevTodoContent = todoFile?.content ?? '';

    const position = cfg.quickAddTodoPosition ?? 'top';
    const todoRes = commitDraftTodosToContent(prevTodoContent, formattedLines, position);
    const dailyRes = dailyFile
      ? markDailyLinesScheduled(baseDailyContent, lineIndices)
      : { updatedContent: baseDailyContent, changed: false, updatedCount: 0 };

    if (todoRes.addedCount === 0 && !dailyRes.changed) {
      showToast(
        todoRes.skippedCount > 0 ? `Already present in ${todoName}.` : 'No new tasks to add.'
      );
      return;
    }

    const nowMs = Date.now();
    const createdTodoId = todoFile ? null : `todo-note-${nowMs}`;

    if (dailyFile && dailyRes.changed) {
      recentLocalEditTimestampsRef.current.set(dailyFile.id, nowMs);
    }
    if (todoFile && todoRes.addedCount > 0) {
      recentLocalEditTimestampsRef.current.set(todoFile.id, nowMs);
    }

    setNotes((prev) => {
      let next = prev.map((n) => {
        if (dailyFile && dailyRes.changed && n.id === dailyFile.id) {
          return {
            ...n,
            content: dailyRes.updatedContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        if (todoFile && todoRes.addedCount > 0 && n.id === todoFile.id) {
          return {
            ...n,
            content: todoRes.updatedTodoContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!todoFile && todoRes.addedCount > 0 && createdTodoId) {
        const { path: parsedTodoPath, name: parsedTodoName } = parsePathAndName(todoPath);
        next = [
          ...next,
          {
            id: createdTodoId,
            name: parsedTodoName,
            path: parsedTodoPath,
            content: todoRes.updatedTodoContent,
            modifiedAt: nowMs,
            createdAt: nowMs,
            isTodo: true,
            isDiskFile: directoryStateRef.current.status === 'ready',
            tags: ['tasks'],
            syncStatus: 'modified' as const,
          },
        ];
      }
      return next;
    });
    bumpReminderSync();

    const msg =
      todoRes.addedCount > 0
        ? `Scheduled ${todoRes.addedCount} task${todoRes.addedCount === 1 ? '' : 's'} to ${todoName}${
            todoRes.skippedCount > 0 ? ` (${todoRes.skippedCount} duplicate skipped)` : ''
          }`
        : `Marked ${dailyRes.updatedCount} item${dailyRes.updatedCount === 1 ? '' : 's'} [<] (already in ${todoName})`;

    showToast(msg, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        if (dailyFile && dailyRes.changed) {
          recentLocalEditTimestampsRef.current.set(dailyFile.id, undoTs);
        }
        if (todoFile && todoRes.addedCount > 0) {
          recentLocalEditTimestampsRef.current.set(todoFile.id, undoTs);
        }
        setNotes((prev) => {
          let restored = prev.filter((n) => (createdTodoId ? n.id !== createdTodoId : true));
          restored = restored.map((n) => {
            if (dailyFile && dailyRes.changed && n.id === dailyFile.id) {
              return {
                ...n,
                content: prevDailyContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            if (todoFile && todoRes.addedCount > 0 && n.id === todoFile.id) {
              return {
                ...n,
                content: prevTodoContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            return n;
          });
          return restored;
        });
        bumpReminderSync();
      },
    });
  };

  const handleTodayAutoMigrateScheduledLines = (
    lineIndices: number[],
    options?: { overrideDailyContent?: string; forceEvenIfDisabled?: boolean }
  ) => {
    const cfg = settingsRef.current;
    if (!options?.forceEvenIfDisabled && !cfg.autoMigrateScheduledToTodo) return;
    const dailyFile = findDailyNotesNote(notesRef.current, cfg);
    const sourceContent = options?.overrideDailyContent ?? dailyFile?.content ?? '';
    if (!sourceContent || lineIndices.length === 0) return;

    const lines = sourceContent.replace(/\r\n?/g, '\n').split('\n');
    const uniqueIndices = Array.from(new Set(lineIndices))
      .filter((idx) => idx >= 0 && idx < lines.length)
      .sort((a, b) => a - b);
    const formattedLines: string[] = [];
    const validIndices: number[] = [];

    for (const idx of uniqueIndices) {
      const rawLine = lines[idx];
      if (!rawLine || !rawLine.trim()) continue;
      const bundle = parseSelectionToDraftTodoItems(sourceContent, rawLine, idx, cfg);
      if (bundle.items.length === 0) continue;
      validIndices.push(idx);
      for (const item of bundle.items) {
        const formatted = formatDraftTodoLine(item);
        if (formatted.trim()) {
          formattedLines.push(formatted);
        }
      }
    }

    if (validIndices.length === 0 || formattedLines.length === 0) return;
    handleTodayMigrateDailyLinesToTodo(validIndices, formattedLines, options?.overrideDailyContent);
  };

  return {
    handleTodayToggleTodo,
    handleTodayToggleDailyItem,
    handleTodayUpdatePreviousDayItemStatus,
    handleTodaySetDailyMarker,
    handleTodayToggleDailyAdmonition,
    handleTodayBatchUpdatePreviousDayStatus,
    handleTodayMigrateDailyLinesToTodo,
    handleTodayAutoMigrateScheduledLines,
    handleTodayReorderDailyChecklist,
    handleTodayEditTodoTask,
    handleTodayEditReminder,
    handleTodayEditDailyChecklist,
    handleTodaySendDailyChecklistToTodo,
    handleTodayMarkReminderDone,
    handleTodayAdjustReminderTiming,
    handleTodaySaveCalendarEventToDaily,
    handleTodayCopyCalendarEventToTodo,
    handleJumpToTabLine,
  };
}
