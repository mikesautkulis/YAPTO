import { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { AppSettings, NoteFile, ToastOptions } from '../../types';
import { WorkspaceDirectoryState } from '../../services/directoryStorageService';
import {
  findDailyNotesNote,
  findTodoNote,
  getTodoFilePath,
  parsePathAndName,
} from '../../utils/filePaths';
import {
  batchUpdatePreviousDayItemStatus,
  markDailyLinesScheduled,
  PreviousDayTargetStatus,
  setDailyCheckboxLineMarkerInContent,
  toggleDailyCheckboxLineAdmonitionInContent,
  updatePreviousDayItemStatus,
} from '../../utils/dailyNotes';
import { CheckboxAdmonitionSymbol, MarkdownCheckboxMarker } from '../../utils/markdownCheckboxes';
import {
  commitDraftTodosToContent,
  formatDraftTodoLine,
  parseSelectionToDraftTodoItems,
} from '../../utils/todoSelectionExport';

export interface UseTodayDailyMigrationsOptions {
  notesRef: MutableRefObject<NoteFile[]>;
  settingsRef: MutableRefObject<AppSettings>;
  directoryStateRef: MutableRefObject<WorkspaceDirectoryState>;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  bumpReminderSync: () => void;
  showToast: (msg: string, options?: ToastOptions) => void;
}

function getMarkerLabel(marker: MarkdownCheckboxMarker | PreviousDayTargetStatus): string {
  return marker === 'x'
    ? 'Done'
    : marker === '/'
      ? 'In Progress'
      : marker === '-'
        ? 'Cancelled'
        : marker === '>'
          ? 'Deferred'
          : marker === '<'
            ? 'Scheduled'
            : 'Unchecked';
}

export function useTodayDailyMigrations({
  notesRef,
  settingsRef,
  directoryStateRef,
  recentLocalEditTimestampsRef,
  setNotes,
  bumpReminderSync,
  showToast,
}: UseTodayDailyMigrationsOptions) {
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

    const statusLabel = getMarkerLabel(targetMarker);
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

    showToast(`Marked ${getMarkerLabel(targetMarker)}`, {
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

    const label = targetMarker === ' ' ? 'Today' : getMarkerLabel(targetMarker);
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
    handleTodayUpdatePreviousDayItemStatus,
    handleTodaySetDailyMarker,
    handleTodayToggleDailyAdmonition,
    handleTodayBatchUpdatePreviousDayStatus,
    handleTodayMigrateDailyLinesToTodo,
    handleTodayAutoMigrateScheduledLines,
  };
}
