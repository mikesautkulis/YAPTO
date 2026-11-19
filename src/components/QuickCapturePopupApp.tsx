import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Calendar, Check, CheckSquare, Plus, X } from 'lucide-react';
import { StorageService } from '../services/storageService';
import { THEME_PRESETS } from '../utils/themePresets';
import {
  findDailyNotesNote,
  findTodoNote,
  getDailyNotesFilePath,
  getTodoFilePath,
  parsePathAndName,
} from '../utils/filePaths';
import { insertDailyNoteEntry, insertTodoTask } from '../utils/quickAddService';
import {
  QuickAddTarget,
  notifyOtherTabsNotesUpdated,
  pinQuickAddNotification,
  sanitizeSingleLineCapture,
} from '../utils/notificationQuickAdd';

export function QuickCapturePopupApp() {
  const [settings] = useState(() => StorageService.loadSettings());
  const theme = THEME_PRESETS[settings.editorTheme] || THEME_PRESETS['atom-one-dark'];

  const [text, setText] = useState('');
  const [showChoiceHint, setShowChoiceHint] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [closedFallback, setClosedFallback] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saveNoteBtnRef = useRef<HTMLButtonElement>(null);

  const todoTarget = parsePathAndName(getTodoFilePath(settings));
  const dailyTarget = parsePathAndName(getDailyNotesFilePath(settings));
  const todoPosition = settings.quickAddTodoPosition ?? 'top';
  const dailyPosition = settings.quickAddDailyNotesPosition ?? 'top';
  const autoClose = settings.quickAddAutoClose ?? true;

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const attemptClosePopup = (confirmationText: string) => {
    try {
      window.close();
    } catch {
      // Browser may block script-triggered window.close()
    }
    setClosedFallback(confirmationText);
  };

  const handleSave = (target: QuickAddTarget) => {
    const cleanText = sanitizeSingleLineCapture(text);
    if (!cleanText) {
      inputRef.current?.focus();
      return;
    }

    const cfg = StorageService.loadSettings();
    const currentNotes = StorageService.loadNotes();
    const now = Date.now();
    let nextNotes = [...currentNotes];

    if (target === 'todo') {
      const existingTodo = findTodoNote(nextNotes, cfg);
      const pos = cfg.quickAddTodoPosition ?? 'top';
      if (existingTodo) {
        const updatedContent = insertTodoTask(existingTodo.content, cleanText, pos);
        nextNotes = nextNotes.map((n) =>
          n.id === existingTodo.id
            ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
            : n
        );
      } else {
        const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
        nextNotes.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: insertTodoTask('', cleanText, pos),
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }
    } else {
      const existingDaily = findDailyNotesNote(nextNotes, cfg);
      const pos = cfg.quickAddDailyNotesPosition ?? 'top';
      if (existingDaily) {
        const updatedContent = insertDailyNoteEntry(existingDaily.content, cleanText, cfg, pos);
        nextNotes = nextNotes.map((n) =>
          n.id === existingDaily.id
            ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
            : n
        );
      } else {
        const { path: dailyPath, name: dailyName } = parsePathAndName(getDailyNotesFilePath(cfg));
        nextNotes.unshift({
          id: `note-daily-${now}`,
          name: dailyName,
          path: dailyPath,
          content: insertDailyNoteEntry('', cleanText, cfg, pos),
          modifiedAt: now,
          createdAt: now,
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        });
      }
    }

    StorageService.saveNotes(nextNotes);
    notifyOtherTabsNotesUpdated();

    if (
      cfg.notificationQuickAddEnabled &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      const preview = cleanText.length > 44 ? `${cleanText.slice(0, 44)}...` : cleanText;
      const targetLabel = target === 'todo' ? 'Todo' : 'Daily Note';
      void pinQuickAddNotification(`Saved ${targetLabel}: "${preview}" — Ready for next entry.`);
    }

    const confirmationText =
      target === 'note' ? `Saved Note to ${dailyTarget.name}` : `Saved Todo to ${todoTarget.name}`;

    setText('');
    setShowChoiceHint(false);

    if (autoClose) {
      attemptClosePopup(confirmationText);
    } else {
      setSavedBanner(confirmationText);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const trimmed = sanitizeSingleLineCapture(text);

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-4 select-none"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="compact-quick-capture-title"
        className="w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <BellRing size={16} style={{ color: theme.accent }} className="shrink-0" />
            <h1 id="compact-quick-capture-title" className="text-sm font-bold truncate">
              Quick Capture
            </h1>
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded-md border"
              style={{
                borderColor: theme.border,
                color: theme.textSecondary,
                backgroundColor: theme.bgCanvas,
              }}
            >
              Popup
            </span>
          </div>
          <button
            type="button"
            onClick={() => attemptClosePopup('Quick Capture dismissed.')}
            aria-label="Close Quick Capture"
            className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {closedFallback ? (
          <div className="p-5 space-y-4 text-center">
            <div
              className="w-10 h-10 rounded-full mx-auto flex items-center justify-center border"
              style={{
                backgroundColor: theme.accentTonal,
                borderColor: theme.accent,
                color: theme.accent,
              }}
            >
              <Check size={18} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold">{closedFallback}</p>
              <p className="text-xs" style={{ color: theme.textSecondary }}>
                You can close this tab or capture another single-line entry without opening the
                editor.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setClosedFallback(null);
                  setSavedBanner(null);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: theme.accentTonal,
                  borderColor: theme.accent,
                  color: theme.accent,
                }}
              >
                <Plus size={14} />
                <span>Add Another</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.close();
                  } catch {
                    // Ignore blocked close
                  }
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                Close Tab
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!trimmed) {
                inputRef.current?.focus();
                return;
              }
              setShowChoiceHint(true);
              saveNoteBtnRef.current?.focus();
            }}
            className="p-4 space-y-3"
          >
            <div
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl border"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: showChoiceHint && trimmed ? theme.accent : theme.border,
              }}
            >
              <input
                ref={inputRef}
                type="text"
                value={text}
                onChange={(e) => {
                  setText(e.target.value.replace(/[\r\n]+/g, ' '));
                  if (showChoiceHint) setShowChoiceHint(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    attemptClosePopup('Quick Capture dismissed.');
                  }
                }}
                placeholder="Type a single-line entry..."
                className="w-full bg-transparent outline-none text-sm font-medium placeholder:opacity-50"
                style={{ color: theme.textPrimary }}
              />
              {text.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setText('');
                    setShowChoiceHint(false);
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear text"
                  className="p-1 rounded-md opacity-60 hover:opacity-100 cursor-pointer shrink-0"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                ref={saveNoteBtnRef}
                type="button"
                disabled={!trimmed}
                onClick={() => handleSave('note')}
                className="min-h-[52px] px-3.5 py-2.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:brightness-110 focus:outline-none focus:ring-2"
                style={{
                  backgroundColor: trimmed ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: trimmed ? theme.accent : theme.border,
                  color: trimmed ? theme.accent : theme.textPrimary,
                }}
              >
                <span className="text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                  <Calendar size={15} className="shrink-0" />
                  <span>Save Note</span>
                </span>
                <span
                  className="text-[10px] font-mono opacity-80 truncate max-w-full"
                  style={{ color: theme.textSecondary }}
                >
                  {dailyTarget.name} · {dailyPosition}
                </span>
              </button>

              <button
                type="button"
                disabled={!trimmed}
                onClick={() => handleSave('todo')}
                className="min-h-[52px] px-3.5 py-2.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:brightness-110 focus:outline-none focus:ring-2"
                style={{
                  backgroundColor: trimmed ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: trimmed ? theme.accent : theme.border,
                  color: trimmed ? theme.accent : theme.textPrimary,
                }}
              >
                <span className="text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                  <CheckSquare size={15} className="shrink-0" />
                  <span>Save Todo</span>
                </span>
                <span
                  className="text-[10px] font-mono opacity-80 truncate max-w-full"
                  style={{ color: theme.textSecondary }}
                >
                  {todoTarget.name} · {todoPosition}
                </span>
              </button>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5"
              style={{ color: theme.textSecondary }}
            >
              {savedBanner ? (
                <span
                  className="font-semibold flex items-center gap-1"
                  style={{ color: theme.accent }}
                >
                  <Check size={12} />
                  {savedBanner}
                </span>
              ) : showChoiceHint && trimmed ? (
                <span className="font-semibold" style={{ color: theme.accent }}>
                  Tap Save Note or Save Todo to save your entry
                </span>
              ) : (
                <span>Saves directly without opening the full editor</span>
              )}
              <span className="opacity-75">Esc: close</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
