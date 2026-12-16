import { Dispatch, MutableRefObject, SetStateAction, useCallback, useRef } from 'react';
import { AppSettings, AppTab, NoteFile, ToastOptions } from '../types';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';
import { buildDailyNoteHeader, getLocalTodayString } from '../utils/dateFormatter';
import {
  buildDailyTemplateBody,
  ensureDailyHeadingForDate,
  purgeEmptyDailySections,
} from '../utils/dailyNotes';
import {
  appendCompletedTasksToDailyNoteContent,
  findDailyNotesNote,
  findDoneNote,
  findTodoNote,
  getDailyNotesFilePath,
  getDoneFilePath,
  getTodoFilePath,
  parsePathAndName,
  removeCompletedTaskFromDailyNoteContent,
  restoreDoneLineToActive,
} from '../utils/filePaths';
import { insertTodoTask, moveSelectedDailyTasksToTodo } from '../utils/quickAddService';
import { isCancelledTodoLine, isClosedTodoLine } from '../utils/todoStatus';

interface UseTaskAndDailyWorkflowsOptions {
  notes: NoteFile[];
  notesRef: MutableRefObject<NoteFile[]>;
  settings: AppSettings;
  settingsRef: MutableRefObject<AppSettings>;
  directoryStateRef: MutableRefObject<WorkspaceDirectoryState>;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  ensureOpenTab: (noteId?: string) => void;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  setActiveNoteId: Dispatch<SetStateAction<string>>;
  setActiveTab: Dispatch<SetStateAction<AppTab>>;
  handleContentChange: (newContent: string, explicitNoteId?: string) => void;
  showToast: (msg: string, options?: ToastOptions) => void;
}

export function useTaskAndDailyWorkflows({
  notes,
  notesRef,
  settings,
  settingsRef,
  directoryStateRef,
  recentLocalEditTimestampsRef,
  ensureOpenTab,
  setNotes,
  setSettings,
  setActiveNoteId,
  setActiveTab,
  handleContentChange,
  showToast,
}: UseTaskAndDailyWorkflowsOptions) {
  const autoImportedIsoDateRef = useRef<string | null>(null);

  const runSilentTodayCalendarAutoImport = useCallback(
    async (targetDailyNoteId: string, todayIso: string) => {
      const currentSettings = settingsRef.current;
      if (!currentSettings.dailyCalendarAutoImportToday) return;
      if (autoImportedIsoDateRef.current === todayIso) return;

      const [
        {
          getCalendarPermissionState,
          getLoadedIcsCalendars,
          isDeviceCalendarNativeSupported,
          loadCalendarEventsForDate,
        },
        { spliceCalendarEventsIntoDailyNote },
      ] = await Promise.all([
        import('../services/calendarService'),
        import('../utils/dailyCalendar'),
      ]);

      const isNative = isDeviceCalendarNativeSupported();
      const hasIcs = getLoadedIcsCalendars().length > 0;
      if (isNative) {
        const perm = await getCalendarPermissionState();
        if (!perm.granted && !hasIcs) return;
      } else if (!hasIcs) {
        return;
      }

      autoImportedIsoDateRef.current = todayIso;
      try {
        const data = await loadCalendarEventsForDate(todayIso);
        if (data.permissionDenied && !hasIcs) return;
        const excludedIds = new Set(currentSettings.dailyCalendarExcludedIds ?? []);
        const includeAllDay = currentSettings.dailyCalendarIncludeAllDay ?? true;
        const filtered = data.events.filter((ev) => {
          if (excludedIds.has(ev.calendarId)) return false;
          if (!includeAllDay && ev.isAllDay) return false;
          return true;
        });
        if (filtered.length === 0) return;

        let addedCount = 0;
        setNotes((prev) =>
          prev.map((n) => {
            if (n.id !== targetDailyNoteId) return n;
            const res = spliceCalendarEventsIntoDailyNote(
              n.content,
              todayIso,
              filtered,
              currentSettings
            );
            addedCount = res.addedCount;
            if (res.addedCount === 0) return n;
            return { ...n, content: res.updatedContent, modifiedAt: Date.now() };
          })
        );
        if (addedCount > 0) {
          showToast(
            `Imported ${addedCount} calendar ${addedCount === 1 ? 'event' : 'events'} for Today`
          );
        }
      } catch {
        // Ignore silent auto-import failures
      }
    },
    [setNotes, settingsRef, showToast]
  );

  const ensureDailyNotesHeader = () => {
    const dailyFile = findDailyNotesNote(notes, settings);

    const now = new Date();
    const todayIso = getLocalTodayString(now);
    const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);

    if (dailyFile) {
      setActiveNoteId(dailyFile.id);
      const result = ensureDailyHeadingForDate(dailyFile.content, todayIso, settings);

      if (result.created) {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: result.updatedContent, modifiedAt: Date.now() }
              : n
          )
        );
        showToast(`Added Daily Notes entry: "${todayHeader}"`);
        if (settings.dailyCalendarAutoImportToday) {
          void runSilentTodayCalendarAutoImport(dailyFile.id, todayIso);
        }
      }
    } else {
      const templateBody = buildDailyTemplateBody(now, settings);
      const initialContent = templateBody
        ? `${todayHeader}\n\n${templateBody}\n`
        : `${todayHeader}\n`;
      const { path: dailyPath, name: dailyName } = parsePathAndName(
        getDailyNotesFilePath(settings)
      );
      const newDailyNote: NoteFile = {
        id: `note-daily-${Date.now()}`,
        name: dailyName,
        path: dailyPath,
        content: initialContent,
        modifiedAt: Date.now(),
        createdAt: Date.now(),
        isQuickNote: true,
        tags: ['journal', 'daily'],
        syncStatus: 'synced',
      };
      setNotes((prev) => [newDailyNote, ...prev]);
      setActiveNoteId(newDailyNote.id);
      setSettings((prev) => ({ ...prev, lastOpenedFileId: newDailyNote.id }));
      showToast(`Created ${newDailyNote.name} with today's header`);
      if (settings.dailyCalendarAutoImportToday) {
        void runSilentTodayCalendarAutoImport(newDailyNote.id, todayIso);
      }
    }
  };

  const handleArchiveDoneTasks = () => {
    const todoNote = findTodoNote(notes, settings);
    if (!todoNote) return;

    const lines = todoNote.content.split('\n');
    const remainingLines: string[] = [];
    const doneLines: string[] = [];

    lines.forEach((line) => {
      if (isClosedTodoLine(line)) {
        doneLines.push(line);
      } else {
        remainingLines.push(line);
      }
    });

    if (doneLines.length === 0) {
      showToast('No completed or cancelled tasks to archive');
      return;
    }

    const existingDone = findDoneNote(notes, settings);
    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    const updatedDoneContent = existingDone
      ? `${existingDone.content.trim()}\n${doneLines.join('\n')}\n`
      : `${doneLines.join('\n')}\n`;

    const existingDaily = findDailyNotesNote(notes, settings);
    let updatedDailyContent = '';
    const now = new Date();
    const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
    const completedOnlyLines = doneLines.filter((l) => !isCancelledTodoLine(l));

    if (settings.archiveToDailyNotes && completedOnlyLines.length > 0) {
      updatedDailyContent = appendCompletedTasksToDailyNoteContent(
        existingDaily ? existingDaily.content : '',
        completedOnlyLines,
        todayHeader,
        settings
      );
    }

    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === todoNote.id) {
          return { ...n, content: remainingLines.join('\n'), modifiedAt: Date.now() };
        }
        if (existingDone && n.id === existingDone.id) {
          return { ...n, content: updatedDoneContent, modifiedAt: Date.now() };
        }
        if (settings.archiveToDailyNotes && existingDaily && n.id === existingDaily.id) {
          return { ...n, content: updatedDailyContent, modifiedAt: Date.now() };
        }
        return n;
      });

      if (!existingDone) {
        next.push({
          id: `note-done-${Date.now()}`,
          name: doneName,
          path: donePath,
          content: updatedDoneContent,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          tags: ['tasks', 'archive'],
          syncStatus: 'modified',
        });
      }

      if (settings.archiveToDailyNotes && completedOnlyLines.length > 0 && !existingDaily) {
        const { path: dailyPath, name: dailyName } = parsePathAndName(
          getDailyNotesFilePath(settings)
        );
        next.push({
          id: `note-daily-${Date.now()}`,
          name: dailyName,
          path: dailyPath,
          content: updatedDailyContent,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    if (settings.archiveToDailyNotes && completedOnlyLines.length > 0) {
      showToast(`Archived ${doneLines.length} tasks to ${doneName} & that day's note`);
    } else {
      showToast(`Archived ${doneLines.length} tasks to ${doneName}`);
    }
  };

  const handleAutoArchiveTodoTask = (
    completedLine: string,
    previousTodoContent: string,
    spawnedRecurring: boolean
  ) => {
    const todoNote = findTodoNote(notes, settings);
    const existingDone = findDoneNote(notes, settings);
    const existingDaily = findDailyNotesNote(notes, settings);

    const prevDoneId = existingDone?.id ?? null;
    const prevDoneContent = existingDone ? existingDone.content : null;
    const prevDailyId = existingDaily?.id ?? null;
    const prevDailyContent = existingDaily ? existingDaily.content : null;

    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    const trimmedDone = existingDone ? existingDone.content.trim() : '';
    const updatedDoneContent = trimmedDone
      ? `${trimmedDone}\n${completedLine}\n`
      : `${completedLine}\n`;

    const now = new Date();
    const nowMs = now.getTime();
    const createdDoneId = prevDoneId || `note-done-${nowMs}`;
    const createdDailyId = prevDailyId || `note-daily-${nowMs}`;

    let updatedDailyContent: string | undefined;
    if (settings.archiveToDailyNotes) {
      const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
      const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
      updatedDailyContent = appendCompletedTasksToDailyNoteContent(
        existingDaily ? existingDaily.content : '',
        [completedLine],
        todayHeader,
        settings
      );
    }

    setNotes((prev) => {
      const next = prev.map((n) => {
        if (existingDone && n.id === existingDone.id) {
          return {
            ...n,
            content: updatedDoneContent,
            modifiedAt: nowMs,
            syncStatus: 'modified' as const,
          };
        }
        if (
          settings.archiveToDailyNotes &&
          existingDaily &&
          n.id === existingDaily.id &&
          updatedDailyContent !== undefined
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

      if (!existingDone) {
        next.push({
          id: createdDoneId,
          name: doneName,
          path: donePath,
          content: updatedDoneContent,
          modifiedAt: nowMs,
          createdAt: nowMs,
          tags: ['tasks', 'archive'],
          syncStatus: 'modified',
        });
      }

      if (settings.archiveToDailyNotes && !existingDaily && updatedDailyContent !== undefined) {
        const { path: dailyPath, name: dailyName } = parsePathAndName(
          getDailyNotesFilePath(settings)
        );
        next.push({
          id: createdDailyId,
          name: dailyName,
          path: dailyPath,
          content: updatedDailyContent,
          modifiedAt: nowMs,
          createdAt: nowMs,
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const msg = spawnedRecurring
      ? `Completed, scheduled next & archived to ${doneName}`
      : `Archived to ${doneName}`;

    showToast(msg, {
      actionLabel: 'Undo',
      onAction: () => {
        const undoTs = Date.now();
        setNotes((prev) => {
          const filtered = prev.filter((n) => {
            if (prevDoneId === null && n.id === createdDoneId) return false;
            if (prevDailyId === null && settings.archiveToDailyNotes && n.id === createdDailyId) {
              return false;
            }
            return true;
          });
          return filtered.map((n) => {
            if (todoNote && n.id === todoNote.id) {
              return {
                ...n,
                content: previousTodoContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            if (prevDoneId && n.id === prevDoneId && prevDoneContent !== null) {
              return {
                ...n,
                content: prevDoneContent,
                modifiedAt: undoTs,
                syncStatus: 'modified' as const,
              };
            }
            if (
              prevDailyId &&
              n.id === prevDailyId &&
              prevDailyContent !== null &&
              settings.archiveToDailyNotes
            ) {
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
  };

  const handleOpenDoneFile = () => {
    const existingDone = findDoneNote(notes, settings);
    if (existingDone) {
      ensureOpenTab(existingDone.id);
      setActiveNoteId(existingDone.id);
      setActiveTab('done');
      setSettings((prev) =>
        prev.lastOpenedFileId === existingDone.id
          ? prev
          : { ...prev, lastOpenedFileId: existingDone.id }
      );
      return;
    }
    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    const newDone: NoteFile = {
      id: `note-done-${Date.now()}`,
      name: doneName,
      path: donePath,
      content: '',
      modifiedAt: Date.now(),
      createdAt: Date.now(),
      tags: ['tasks', 'archive'],
      syncStatus: 'synced',
    };
    setNotes((prev) => [...prev, newDone]);
    ensureOpenTab(newDone.id);
    setActiveNoteId(newDone.id);
    setActiveTab('done');
    setSettings((prev) => ({ ...prev, lastOpenedFileId: newDone.id }));
    showToast(`Opened ${doneName}`);
  };

  const handleRestoreDoneTask = (lineIndex: number, rawLine: string) => {
    const doneNote = findDoneNote(notes, settings);
    if (!doneNote) return;

    const doneLines = doneNote.content.split('\n');
    if (lineIndex < 0 || lineIndex >= doneLines.length) return;

    const targetRaw = doneLines[lineIndex] || rawLine;
    const restoredTask = restoreDoneLineToActive(targetRaw);
    if (!restoredTask) return;

    doneLines.splice(lineIndex, 1);
    const trimmedRemainingDone = doneLines.join('\n').trim();
    const updatedDoneContent = trimmedRemainingDone
      ? `${doneLines.join('\n').replace(/\n+$/, '')}\n`
      : '';

    const todoNote = findTodoNote(notes, settings);
    const position = settings.quickAddTodoPosition ?? 'top';
    const updatedTodoContent = insertTodoTask(
      todoNote ? todoNote.content : '',
      restoredTask,
      position
    );

    const dailyNote = findDailyNotesNote(notes, settings);
    const updatedDailyContent = dailyNote
      ? removeCompletedTaskFromDailyNoteContent(dailyNote.content, targetRaw)
      : undefined;

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === doneNote.id) {
          return {
            ...n,
            content: updatedDoneContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (todoNote && n.id === todoNote.id) {
          return {
            ...n,
            content: updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (
          dailyNote &&
          n.id === dailyNote.id &&
          updatedDailyContent !== undefined &&
          updatedDailyContent !== n.content
        ) {
          return {
            ...n,
            content: updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!todoNote) {
        const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const dailyCleaned = Boolean(
      dailyNote && updatedDailyContent !== undefined && updatedDailyContent !== dailyNote.content
    );
    showToast(
      dailyCleaned
        ? `Restored task to ${todoNote?.name || 'todo.txt'} & cleaned ${dailyNote?.name || 'daily-notes.md'}`
        : `Restored task to ${todoNote?.name || 'todo.txt'}`
    );
  };

  const handleMoveDailyTasksToTodo = (selectedLineIndices: number[]) => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote || selectedLineIndices.length === 0) return;

    const existingTodo = findTodoNote(notes, settings);
    const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
    const result = moveSelectedDailyTasksToTodo(
      dailyNote.content,
      existingTodo ? existingTodo.content : '',
      settings,
      selectedLineIndices
    );

    if (result.movedCount === 0) return;

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === dailyNote.id && result.updatedDailyContent !== n.content) {
          return {
            ...n,
            content: result.updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (existingTodo && n.id === existingTodo.id) {
          return {
            ...n,
            content: result.updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!existingTodo) {
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: result.updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    if (result.preservedSignatures.length > 0) {
      setSettings((prev) => {
        const existingIgnored = prev.ignoredRolloverTasks ?? [];
        const merged = Array.from(new Set([...existingIgnored, ...result.preservedSignatures]));
        if (merged.length === existingIgnored.length) return prev;
        return {
          ...prev,
          ignoredRolloverTasks: merged,
        };
      });
    }

    const todoLabel = existingTodo?.name || todoName;
    const taskNoun = result.movedCount === 1 ? 'task' : 'tasks';
    if (result.preservedSignatures.length === result.movedCount) {
      showToast(`Copied ${result.movedCount} ${taskNoun} to ${todoLabel} (past-day record kept)`);
    } else {
      showToast(`Moved ${result.movedCount} ${taskNoun} to ${todoLabel}`);
    }
  };

  const handleCommitSelectionToTodo = async (formattedLines: string[]) => {
    if (formattedLines.length === 0) return;

    const { commitDraftTodosToContent } = await import('../utils/todoSelectionExport');
    const latestNotes = notesRef.current;
    const latestSettings = settingsRef.current;
    const existingTodo = findTodoNote(latestNotes, latestSettings);
    const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(latestSettings));
    const position = latestSettings.quickAddTodoPosition ?? 'top';
    const result = commitDraftTodosToContent(
      existingTodo ? existingTodo.content : '',
      formattedLines,
      position
    );

    const todoLabel = existingTodo?.name || todoName;
    if (result.addedCount === 0) {
      if (result.skippedCount > 0) {
        showToast(`Already in ${todoLabel}`);
      }
      return;
    }

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (existingTodo && n.id === existingTodo.id) {
          return {
            ...n,
            content: result.updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!existingTodo) {
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: result.updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const taskNoun = result.addedCount === 1 ? 'task' : 'tasks';
    if (result.skippedCount > 0) {
      showToast(
        `Added ${result.addedCount} ${taskNoun} to ${todoLabel} (${result.skippedCount} duplicate skipped)`
      );
    } else {
      showToast(`Added ${result.addedCount} ${taskNoun} to ${todoLabel}`);
    }
  };

  const handleRestoreDoneTasksBatch = (selectedLineNumbers: number[], rawLines: string[]) => {
    const doneNote = findDoneNote(notes, settings);
    if (!doneNote || selectedLineNumbers.length === 0) return;

    const doneLines = doneNote.content.split('\n');
    const selectedSet = new Set(
      selectedLineNumbers.map((n) => n - 1).filter((idx) => idx >= 0 && idx < doneLines.length)
    );
    if (selectedSet.size === 0) return;

    const targetRawLines = Array.from(selectedSet)
      .sort((a, b) => a - b)
      .map((idx) => doneLines[idx] || rawLines[0] || '')
      .filter((l) => l.trim().length > 0);
    const restoredTasks = targetRawLines
      .map((raw) => restoreDoneLineToActive(raw))
      .filter((l) => l.length > 0);
    if (restoredTasks.length === 0) return;

    const remainingDoneLines = doneLines.filter((_, idx) => !selectedSet.has(idx));
    const trimmedRemainingDone = remainingDoneLines.join('\n').trim();
    const updatedDoneContent = trimmedRemainingDone
      ? `${remainingDoneLines.join('\n').replace(/\n+$/, '')}\n`
      : '';

    const todoNote = findTodoNote(notes, settings);
    const position = settings.quickAddTodoPosition ?? 'top';
    let updatedTodoContent = todoNote ? todoNote.content : '';
    const orderedForInsert = position === 'top' ? [...restoredTasks].reverse() : restoredTasks;
    for (const taskLine of orderedForInsert) {
      updatedTodoContent = insertTodoTask(updatedTodoContent, taskLine, position);
    }

    const dailyNote = findDailyNotesNote(notes, settings);
    let updatedDailyContent = dailyNote ? dailyNote.content : undefined;
    if (dailyNote && updatedDailyContent !== undefined) {
      for (const raw of targetRawLines) {
        updatedDailyContent = removeCompletedTaskFromDailyNoteContent(updatedDailyContent, raw);
      }
    }

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === doneNote.id) {
          return {
            ...n,
            content: updatedDoneContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (todoNote && n.id === todoNote.id) {
          return {
            ...n,
            content: updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (
          dailyNote &&
          n.id === dailyNote.id &&
          updatedDailyContent !== undefined &&
          updatedDailyContent !== n.content
        ) {
          return {
            ...n,
            content: updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!todoNote) {
        const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const taskNoun = restoredTasks.length === 1 ? 'task' : 'tasks';
    showToast(`Restored ${restoredTasks.length} ${taskNoun} to ${todoNote?.name || 'todo.txt'}`);
  };

  const handleSendTodoTasksToDailyNote = async (rawLines: string[]) => {
    if (rawLines.length === 0) return;
    const { insertRawTodoLinesIntoDailyNote } = await import('../utils/todoBulkTriage');
    const latestNotes = notesRef.current;
    const latestSettings = settingsRef.current;
    const existingDaily = findDailyNotesNote(latestNotes, latestSettings);
    const { path: dailyPath, name: dailyName } = parsePathAndName(
      getDailyNotesFilePath(latestSettings)
    );
    const { updatedContent, addedCount } = insertRawTodoLinesIntoDailyNote(
      existingDaily ? existingDaily.content : '',
      rawLines,
      latestSettings,
      new Date()
    );
    if (addedCount === 0) return;

    const now = Date.now();
    setNotes((prev) => {
      if (existingDaily) {
        return prev.map((n) =>
          n.id === existingDaily.id
            ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' as const }
            : n
        );
      }
      return [
        ...prev,
        {
          id: `note-daily-${now}`,
          name: dailyName,
          path: dailyPath,
          content: updatedContent,
          modifiedAt: now,
          createdAt: now,
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        },
      ];
    });

    const targetLabel = existingDaily?.name || dailyName;
    const taskNoun = addedCount === 1 ? 'task' : 'tasks';
    showToast(`Copied ${addedCount} ${taskNoun} to ${targetLabel}`);
  };

  const handlePurgeEmptyDailyDays = () => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote) return;

    const { updatedContent, purgedCount } = purgeEmptyDailySections(dailyNote.content, settings);
    if (purgedCount === 0 || updatedContent === dailyNote.content) {
      showToast('No empty past days to purge');
      return;
    }

    handleContentChange(updatedContent, dailyNote.id);
    showToast(
      `Purged ${purgedCount} empty ${purgedCount === 1 ? 'day' : 'days'} from ${dailyNote.name}`
    );
  };

  const handleEnsureTodayDailySection = () => {
    const cfg = settingsRef.current;
    const latestNotes = notesRef.current;
    const dailyFile = findDailyNotesNote(latestNotes, cfg);
    const now = new Date();
    const todayIso = getLocalTodayString(now);
    const dateHeaderLevel = cfg.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, cfg.dailyNotesDateFormat, dateHeaderLevel);
    const ts = now.getTime();

    if (dailyFile) {
      const result = ensureDailyHeadingForDate(dailyFile.content, todayIso, cfg);
      if (result.created) {
        recentLocalEditTimestampsRef.current.set(dailyFile.id, ts);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id
              ? { ...n, content: result.updatedContent, modifiedAt: ts, syncStatus: 'modified' }
              : n
          )
        );
        showToast(`Added "${todayHeader}" to ${dailyFile.name}`);
        if (cfg.dailyCalendarAutoImportToday) {
          void runSilentTodayCalendarAutoImport(dailyFile.id, todayIso);
        }
      }
      return;
    }

    const templateBody = buildDailyTemplateBody(now, cfg);
    const initialContent = templateBody
      ? `${todayHeader}\n\n${templateBody}\n`
      : `${todayHeader}\n`;
    const { path: dailyPath, name: dailyName } = parsePathAndName(getDailyNotesFilePath(cfg));
    const newId = `note-daily-${ts}`;
    recentLocalEditTimestampsRef.current.set(newId, ts);
    const newDailyNote: NoteFile = {
      id: newId,
      name: dailyName,
      path: dailyPath,
      content: initialContent,
      modifiedAt: ts,
      createdAt: ts,
      isQuickNote: true,
      isDiskFile: directoryStateRef.current.status === 'ready',
      tags: ['journal', 'daily'],
      syncStatus: 'modified',
    };
    setNotes((prev) => [newDailyNote, ...prev]);
    showToast(`Created ${dailyName} with today's header`);
    if (cfg.dailyCalendarAutoImportToday) {
      void runSilentTodayCalendarAutoImport(newId, todayIso);
    }
  };

  return {
    ensureDailyNotesHeader,
    handleArchiveDoneTasks,
    handleAutoArchiveTodoTask,
    handleOpenDoneFile,
    handleRestoreDoneTask,
    handleRestoreDoneTasksBatch,
    handleMoveDailyTasksToTodo,
    handleCommitSelectionToTodo,
    handleSendTodoTasksToDailyNote,
    handlePurgeEmptyDailyDays,
    handleEnsureTodayDailySection,
  };
}
