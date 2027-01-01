import { useMemo } from 'react';
import { AppSettings, AppTab, NoteFile } from '../types';
import {
  findDailyNotesNote,
  findDoneNote,
  findTodoNote,
  getDoneFilePath,
  getNoteCodeLanguageId,
  getTodoFilePath,
  isCsvNote,
  isHighlightedCodeNote,
  isPlainTextNote,
} from '../utils/filePaths';
import { countHiddenTodoLines } from '../utils/todoHidden';
import { extractReviewableDailyItems } from '../utils/dailyNotes';

export function scrollPreviewHeadingIntoView(text: string): void {
  setTimeout(() => {
    const headingElements = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    const target = headingElements.find((el) => el.textContent?.trim().includes(text));
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, 60);
}

export function useWorkspaceDocumentContext({
  notes,
  activeNote,
  settings,
  activeTab,
}: {
  notes: NoteFile[];
  activeNote: NoteFile;
  settings: AppSettings;
  activeTab: AppTab;
}) {
  const isTodoOrDone = activeTab === 'todo' || activeTab === 'done';
  const isMarkdownOrDaily = activeTab === 'daily-notes' || activeTab === 'editor';

  const matchedTodoNote = useMemo(() => findTodoNote(notes, settings), [notes, settings]);
  const matchedDoneNote = useMemo(() => findDoneNote(notes, settings), [notes, settings]);
  const matchedDailyNote = useMemo(() => findDailyNotesNote(notes, settings), [notes, settings]);

  const todoNote = matchedTodoNote || activeNote;

  const doneNote = useMemo<NoteFile>(() => {
    return (
      matchedDoneNote || {
        id: 'done-placeholder',
        name: getDoneFilePath(settings).split('/').pop() || 'done.txt',
        path: '/',
        content: '',
        modifiedAt: Date.now(),
        createdAt: Date.now(),
      }
    );
  }, [matchedDoneNote, settings]);

  const dailyNote = matchedDailyNote || activeNote;
  const activeTodoDocument = activeTab === 'done' ? doneNote : todoNote;

  const hiddenTodoCount = useMemo(
    () => (isTodoOrDone ? countHiddenTodoLines(activeTodoDocument.content).hiddenCount : 0),
    [isTodoOrDone, activeTodoDocument.content]
  );

  const currentDocumentNote = useMemo(() => {
    if (activeTab === 'daily-notes') return dailyNote;
    if (activeTab === 'todo') return todoNote;
    if (activeTab === 'done') return doneNote;
    return activeNote;
  }, [activeTab, dailyNote, todoNote, doneNote, activeNote]);

  const isCsvDoc = isMarkdownOrDaily && isCsvNote(currentDocumentNote);
  const isCodeDoc = isMarkdownOrDaily && isHighlightedCodeNote(currentDocumentNote);
  const codeLanguageId = isCodeDoc ? getNoteCodeLanguageId(currentDocumentNote) : null;
  const isPlainTextDoc = isMarkdownOrDaily && isPlainTextNote(currentDocumentNote, settings);
  const isDailyNotesView = activeTab === 'daily-notes' || currentDocumentNote.id === dailyNote.id;

  const shouldComputeRollover = isDailyNotesView || activeTab === 'today';

  const pendingRolloverCount = useMemo(() => {
    if (!shouldComputeRollover) return 0;
    return extractReviewableDailyItems(dailyNote.content, settings).length;
  }, [shouldComputeRollover, dailyNote.content, settings]);

  const rolloverTodoFileName = useMemo(
    () => matchedTodoNote?.name || getTodoFilePath(settings).split('/').pop() || 'todo.txt',
    [matchedTodoNote, settings]
  );

  return {
    isTodoOrDone,
    isMarkdownOrDaily,
    isPlainTextDoc,
    isCsvDoc,
    isCodeDoc,
    codeLanguageId,
    todoNote,
    doneNote,
    dailyNote,
    activeTodoDocument,
    currentDocumentNote,
    isDailyNotesView,
    hiddenTodoCount,
    pendingRolloverCount,
    rolloverTodoFileName,
  };
}
