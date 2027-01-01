import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, CheckSquare, FilePlus, FolderOpen, Share2, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import {
  formatShareTodoLine,
  IncomingSharePayload,
  normalizeIncomingSharePayload,
  ShareCaptureDestination,
} from '../utils/shareCapture';
import { getLocalTodayString } from '../utils/dateFormatter';
import { parseNaturalLanguageTodoDates } from '../utils/naturalLanguageDates';
import { sanitizeSingleLineCapture } from '../utils/notificationQuickAddCore';
import { NaturalDatePreviewBar } from './ui/NaturalDatePreviewBar';

interface ShareCaptureModalProps {
  isOpen: boolean;
  payload: IncomingSharePayload | null;
  theme: ThemeDefinition;
  todoFileName: string;
  dailyFileName: string;
  todoPosition: 'top' | 'bottom';
  dailyPosition: 'top' | 'bottom';
  newNoteFilenameFormat: string;
  newNoteFileExtension: string;
  existingFolders: string[];
  isWorkspaceLoading?: boolean;
  onSaveDaily: (text: string) => void;
  onSaveTodo: (text: string, options?: { skipNaturalDateParse?: boolean }) => void;
  onCreateNote: (options: {
    name: string;
    path: string;
    content: string;
    openAfterSave: boolean;
  }) => void;
  onClose: () => void;
}

const PRIORITY_OPTIONS = ['', 'A', 'B', 'C'] as const;

export const ShareCaptureModal: React.FC<ShareCaptureModalProps> = ({
  isOpen,
  payload,
  theme,
  todoFileName,
  dailyFileName,
  todoPosition,
  dailyPosition,
  newNoteFilenameFormat,
  newNoteFileExtension,
  existingFolders,
  isWorkspaceLoading = false,
  onSaveDaily,
  onSaveTodo,
  onCreateNote,
  onClose,
}) => {
  const [destination, setDestination] = useState<ShareCaptureDestination>('daily');
  const [dailyText, setDailyText] = useState('');
  const [todoText, setTodoText] = useState('');
  const [todoPriority, setTodoPriority] = useState<string>('');
  const [todoDueToday, setTodoDueToday] = useState(false);
  const [keepLiteralDates, setKeepLiteralDates] = useState(false);
  const [noteFilename, setNoteFilename] = useState('');
  const [noteFolder, setNoteFolder] = useState('/');
  const [noteBody, setNoteBody] = useState('');
  const [openNoteAfterSave, setOpenNoteAfterSave] = useState(true);

  const dailyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const todoInputRef = useRef<HTMLInputElement>(null);
  const noteFilenameRef = useRef<HTMLInputElement>(null);

  const normalizedDraft = useMemo(() => {
    if (!payload) return null;
    return normalizeIncomingSharePayload(payload, {
      newNoteFilenameFormat,
      newNoteFileExtension,
    });
  }, [payload, newNoteFilenameFormat, newNoteFileExtension]);

  const parsedTodoDates = useMemo(() => parseNaturalLanguageTodoDates(todoText), [todoText]);

  useEffect(() => {
    if (!isOpen || !normalizedDraft) return;
    setDestination('daily');
    setDailyText(normalizedDraft.dailyEntryText);
    setTodoText(normalizedDraft.todoSingleLine);
    setTodoPriority('');
    setTodoDueToday(false);
    setKeepLiteralDates(false);
    setNoteFilename(normalizedDraft.suggestedFilename);
    setNoteFolder('/');
    setNoteBody(normalizedDraft.suggestedNoteBody);
    setOpenNoteAfterSave(true);
  }, [isOpen, normalizedDraft]);

  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      if (destination === 'daily') dailyTextareaRef.current?.focus();
      else if (destination === 'todo') todoInputRef.current?.focus();
      else noteFilenameRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, destination]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const folderChoices = useMemo(() => {
    const unique = new Set<string>(['/']);
    for (const f of existingFolders) {
      if (f && !f.startsWith('/.yapto')) {
        unique.add(f);
      }
    }
    return Array.from(unique).sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));
  }, [existingFolders]);

  if (!isOpen || !payload) return null;

  const todayIso = getLocalTodayString();
  const effectiveTodoBase =
    !keepLiteralDates && parsedTodoDates.changed ? parsedTodoDates.resolvedLine : todoText;
  const formattedTodoPreview = formatShareTodoLine(effectiveTodoBase, {
    priority: todoPriority,
    includeDueToday: todoDueToday && !/\bdue:\d{4}-\d{2}-\d{2}\b/i.test(effectiveTodoBase),
    todayIso,
  });

  const cleanDailyText = dailyText.replace(/\r\n?/g, '\n').trim();
  const cleanNoteBody = noteBody.replace(/\r\n?/g, '\n').trim();
  const cleanNoteFilename = noteFilename.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');

  const canSave =
    !isWorkspaceLoading &&
    (destination === 'daily'
      ? cleanDailyText.length > 0
      : destination === 'todo'
        ? formattedTodoPreview.length > 0
        : cleanNoteFilename.length > 0 && (cleanNoteBody.length > 0 || cleanDailyText.length > 0));

  const handleSave = () => {
    if (!canSave) return;
    if (destination === 'daily') {
      onSaveDaily(cleanDailyText);
      onClose();
      return;
    }
    if (destination === 'todo') {
      onSaveTodo(formattedTodoPreview, { skipNaturalDateParse: true });
      onClose();
      return;
    }
    const ext = newNoteFileExtension.startsWith('.')
      ? newNoteFileExtension
      : `.${newNoteFileExtension || 'md'}`;
    const finalName = /\.[a-z0-9]{1,8}$/i.test(cleanNoteFilename)
      ? cleanNoteFilename
      : `${cleanNoteFilename}${ext}`;
    const finalBody = noteBody.replace(/\r\n?/g, '\n').trimEnd() + '\n';
    onCreateNote({
      name: finalName,
      path: noteFolder || '/',
      content: finalBody,
      openAfterSave: openNoteAfterSave,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 px-safe sm:px-4 pt-[calc(2rem+var(--safe-area-top,0px))] pb-[calc(0.5rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-capture-title"
        className="w-full max-w-lg max-h-[calc(100dvh-2.5rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] flex flex-col overflow-hidden rounded-[2px] border animate-in fade-in slide-in-from-bottom-2 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Share2 size={16} style={{ color: theme.accent }} className="shrink-0" />
            <h2 id="share-capture-title" className="text-sm font-bold truncate">
              Share to YAPTO
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share to YAPTO"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* 3-Destination Segmented Control */}
        <div className="px-4 pt-3 shrink-0">
          <div
            className="grid grid-cols-3 gap-1 p-1 rounded-[2px] border"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            {(
              [
                { id: 'daily', label: 'Daily Note', Icon: Calendar },
                { id: 'todo', label: 'ToDo', Icon: CheckSquare },
                { id: 'note', label: 'New Note', Icon: FilePlus },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = destination === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDestination(id)}
                  className="min-h-[44px] px-2 py-1.5 rounded-[2px] flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? theme.accentTonal : 'transparent',
                    color: active ? theme.accent : theme.textSecondary,
                  }}
                >
                  <Icon size={14} className="shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Destination Body */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
          {destination === 'daily' && (
            <>
              <div
                className="flex items-center justify-between gap-2 text-[11px]"
                style={{ color: theme.textSecondary }}
              >
                <span className="truncate">
                  {dailyFileName} · {dailyPosition === 'top' ? 'Top of Today' : 'End of Today'}
                </span>
                <span>
                  {dailyFileName.trim().toLowerCase().endsWith('.txt')
                    ? 'Multiline plain text'
                    : 'Multiline Markdown'}
                </span>
              </div>
              <textarea
                ref={dailyTextareaRef}
                value={dailyText}
                onChange={(e) => setDailyText(e.target.value)}
                rows={5}
                placeholder="Shared note or link for Today..."
                className="w-full px-3 py-2.5 rounded-[2px] border text-sm leading-relaxed outline-none resize-y min-h-[120px]"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </>
          )}

          {destination === 'todo' && (
            <>
              <div
                className="flex items-center justify-between gap-2 text-[11px]"
                style={{ color: theme.textSecondary }}
              >
                <span className="truncate">
                  {todoFileName} · {todoPosition === 'top' ? 'Top of active' : 'End of active'}
                </span>
                <span>Single-line task</span>
              </div>
              <input
                ref={todoInputRef}
                type="text"
                value={todoText}
                onChange={(e) => setTodoText(sanitizeSingleLineCapture(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canSave) {
                    e.preventDefault();
                    handleSave();
                  }
                }}
                placeholder="Task description, +project, @context..."
                className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border text-sm outline-none"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />

              <NaturalDatePreviewBar
                parsed={parsedTodoDates}
                keepLiteral={keepLiteralDates}
                onToggleKeepLiteral={() => setKeepLiteralDates((prev) => !prev)}
                theme={theme}
                labelPrefix="Inbox dates"
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {PRIORITY_OPTIONS.map((pri) => {
                  const selected = todoPriority === pri;
                  return (
                    <button
                      key={pri || 'none'}
                      type="button"
                      onClick={() => setTodoPriority(pri)}
                      className="min-h-[40px] px-3 rounded-[2px] border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                      style={{
                        backgroundColor: selected ? theme.accentTonal : theme.bgCanvas,
                        borderColor: selected ? theme.accent : theme.border,
                        color: selected ? theme.accent : theme.textSecondary,
                      }}
                    >
                      {pri ? `(${pri})` : 'No Priority'}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setTodoDueToday((prev) => !prev)}
                  className="min-h-[40px] px-3 rounded-[2px] border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                  style={{
                    backgroundColor: todoDueToday ? theme.accentTonal : theme.bgCanvas,
                    borderColor: todoDueToday ? theme.accent : theme.border,
                    color: todoDueToday ? theme.accent : theme.textSecondary,
                  }}
                >
                  due:today
                </button>
              </div>

              {formattedTodoPreview && (
                <div
                  className="px-3 py-2 rounded-[2px] border text-xs font-mono break-all"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textSecondary,
                  }}
                >
                  {formattedTodoPreview}
                </div>
              )}
            </>
          )}

          {destination === 'note' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="share-note-folder"
                    className="block text-[11px] font-medium mb-1"
                    style={{ color: theme.textSecondary }}
                  >
                    Folder
                  </label>
                  <div className="relative flex items-center">
                    <FolderOpen
                      size={14}
                      className="absolute left-2.5 pointer-events-none opacity-65"
                    />
                    <select
                      id="share-note-folder"
                      value={noteFolder}
                      onChange={(e) => setNoteFolder(e.target.value)}
                      className="w-full min-h-[44px] pl-8 pr-2 rounded-[2px] border text-xs outline-none"
                      style={{
                        backgroundColor: theme.bgCanvas,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    >
                      {folderChoices.map((folder) => (
                        <option key={folder} value={folder}>
                          {folder === '/' ? '/ (Root)' : folder}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="share-note-filename"
                    className="block text-[11px] font-medium mb-1"
                    style={{ color: theme.textSecondary }}
                  >
                    File name
                  </label>
                  <input
                    ref={noteFilenameRef}
                    id="share-note-filename"
                    type="text"
                    value={noteFilename}
                    onChange={(e) => setNoteFilename(e.target.value)}
                    placeholder={
                      newNoteFileExtension === '.txt' || newNoteFileExtension === 'txt'
                        ? 'shared-note.txt'
                        : newNoteFileExtension === '.csv' || newNoteFileExtension === 'csv'
                          ? 'shared-note.csv'
                          : 'shared-note.md'
                    }
                    className="w-full min-h-[44px] px-3 rounded-[2px] border text-xs outline-none"
                    style={{
                      backgroundColor: theme.bgCanvas,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="share-note-body"
                  className="block text-[11px] font-medium mb-1"
                  style={{ color: theme.textSecondary }}
                >
                  Note content
                </label>
                <textarea
                  id="share-note-body"
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  rows={6}
                  placeholder={
                    noteFilename.trim().toLowerCase().endsWith('.txt')
                      ? 'Shared note text...'
                      : '# Shared Note...'
                  }
                  className="w-full px-3 py-2.5 rounded-[2px] border text-sm leading-relaxed outline-none resize-y min-h-[132px]"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
              </div>

              <label
                className="flex items-center gap-2.5 min-h-[44px] cursor-pointer text-xs select-none"
                style={{ color: theme.textSecondary }}
              >
                <input
                  type="checkbox"
                  checked={openNoteAfterSave}
                  onChange={(e) => setOpenNoteAfterSave(e.target.checked)}
                  className="w-4 h-4 accent-current"
                  style={{ accentColor: theme.accent }}
                />
                <span>Open new note after saving</span>
              </label>
            </>
          )}
        </div>

        {/* Sticky Bottom Actions */}
        <div
          className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-[2px] border text-xs font-medium cursor-pointer hover:brightness-110 transition-all whitespace-nowrap"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={handleSave}
            className="min-h-[44px] px-5 rounded-[2px] text-xs font-bold cursor-pointer hover:brightness-110 transition-all disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
          >
            {isWorkspaceLoading
              ? 'Loading folder...'
              : destination === 'daily'
                ? 'Save to Daily Note'
                : destination === 'todo'
                  ? 'Save to ToDo'
                  : 'Create Note'}
          </button>
        </div>
      </div>
    </div>
  );
};
