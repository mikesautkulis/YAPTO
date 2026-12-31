import { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Calendar, Check, CheckSquare, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { parseNaturalLanguageTodoDates } from '../utils/naturalLanguageDates';
import { QuickAddTarget, sanitizeSingleLineCapture } from '../utils/notificationQuickAdd';
import { useEscapeKey } from './ui/ModalShell';
import { NaturalDatePreviewBar } from './ui/NaturalDatePreviewBar';

interface NotificationQuickAddModalProps {
  isOpen: boolean;
  initialText?: string;
  theme: ThemeDefinition;
  todoFileName: string;
  dailyFileName: string;
  todoPosition: 'top' | 'bottom';
  dailyPosition: 'top' | 'bottom';
  autoClose?: boolean;
  onSaveTodo: (text: string, options?: { skipNaturalDateParse?: boolean }) => void;
  onSaveNote: (text: string) => void;
  onClose: () => void;
}

export function NotificationQuickAddModal({
  isOpen,
  initialText,
  theme,
  todoFileName,
  dailyFileName,
  todoPosition,
  dailyPosition,
  autoClose = true,
  onSaveTodo,
  onSaveNote,
  onClose,
}: NotificationQuickAddModalProps) {
  const [text, setText] = useState('');
  const [keepLiteralDates, setKeepLiteralDates] = useState(false);
  const [showChoiceHint, setShowChoiceHint] = useState(false);
  const [lastSavedNotice, setLastSavedNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saveNoteButtonRef = useRef<HTMLButtonElement>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) {
      setShowChoiceHint(false);
      setLastSavedNotice(null);
      setKeepLiteralDates(false);
      return;
    }
    if (typeof initialText === 'string' && initialText.trim()) {
      setText(sanitizeSingleLineCapture(initialText));
      setShowChoiceHint(true);
    }
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [isOpen, initialText]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const trimmed = sanitizeSingleLineCapture(text);
  const parsedTodoDates = useMemo(() => parseNaturalLanguageTodoDates(trimmed), [trimmed]);

  if (!isOpen) return null;

  const submitAs = (target: QuickAddTarget) => {
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }

    setShowChoiceHint(false);
    if (target === 'note') {
      onSaveNote(trimmed);
    } else {
      const payload =
        !keepLiteralDates && parsedTodoDates.changed ? parsedTodoDates.resolvedLine : trimmed;
      onSaveTodo(payload, { skipNaturalDateParse: true });
    }
    setText('');
    setKeepLiteralDates(false);

    if (autoClose) {
      onClose();
    } else {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
      setLastSavedNotice(
        target === 'note' ? `Saved Note to ${dailyFileName}` : `Saved Todo to ${todoFileName}`
      );
      noticeTimerRef.current = setTimeout(() => {
        setLastSavedNotice(null);
      }, 2400);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/60 px-safe sm:px-4 pt-[calc(2.5rem+var(--safe-area-top,0px))] sm:pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-capture-title"
        className="w-full max-w-lg max-h-[calc(100dvh-3.5rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-y-auto rounded-[2px] border animate-in fade-in zoom-in-95 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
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
            <h2 id="quick-capture-title" className="text-sm font-bold truncate">
              Quick Add
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Add"
            className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!trimmed) {
              inputRef.current?.focus();
              return;
            }
            setShowChoiceHint(true);
            saveNoteButtonRef.current?.focus();
          }}
          className="p-4 space-y-3"
        >
          <div
            className="flex items-center gap-2 px-3 py-2.5 rounded-[2px] border"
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
                const singleLine = e.target.value.replace(/[\r\n]+/g, ' ');
                setText(singleLine);
                if (showChoiceHint) setShowChoiceHint(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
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
                  setKeepLiteralDates(false);
                  setShowChoiceHint(false);
                  inputRef.current?.focus();
                }}
                aria-label="Clear text"
                className="p-1 rounded-[2px] opacity-60 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <NaturalDatePreviewBar
            parsed={parsedTodoDates}
            keepLiteral={keepLiteralDates}
            onToggleKeepLiteral={() => setKeepLiteralDates((prev) => !prev)}
            theme={theme}
            labelPrefix="Inbox dates"
          />

          <div className="grid grid-cols-2 gap-2.5">
            <button
              ref={saveNoteButtonRef}
              type="button"
              disabled={!trimmed}
              onClick={() => submitAs('note')}
              className="min-h-[52px] px-3.5 py-2.5 rounded-[2px] flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:brightness-110 focus:outline-none"
              style={{
                backgroundColor: trimmed ? theme.accentTonal : theme.bgSurfaceContainer,
                color: trimmed ? theme.accent : theme.textPrimary,
              }}
            >
              <span className="text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                <Calendar size={15} className="shrink-0" />
                <span>Save Note</span>
              </span>
              <span
                className="text-[10px] opacity-80 truncate max-w-full"
                style={{ color: theme.textSecondary }}
              >
                {dailyFileName} · {dailyPosition}
              </span>
            </button>

            <button
              type="button"
              disabled={!trimmed}
              onClick={() => submitAs('todo')}
              className="min-h-[52px] px-3.5 py-2.5 rounded-[2px] flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:brightness-110 focus:outline-none"
              style={{
                backgroundColor: trimmed ? theme.accentTonal : theme.bgSurfaceContainer,
                color: trimmed ? theme.accent : theme.textPrimary,
              }}
            >
              <span className="text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                <CheckSquare size={15} className="shrink-0" />
                <span>Save to Inbox</span>
              </span>
              <span
                className="text-[10px] opacity-80 truncate max-w-full"
                style={{ color: theme.textSecondary }}
              >
                {todoFileName} · {todoPosition}
              </span>
            </button>
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5"
            style={{ color: theme.textSecondary }}
          >
            {lastSavedNotice ? (
              <span
                className="font-semibold flex items-center gap-1"
                style={{ color: theme.accent }}
              >
                <Check size={12} />
                {lastSavedNotice}
              </span>
            ) : showChoiceHint && trimmed ? (
              <span className="font-semibold" style={{ color: theme.accent }}>
                Tap Save Note or Save to Inbox to save your entry
              </span>
            ) : (
              <span>Choose Save Note or Save to Inbox according to Quick Add rules</span>
            )}
            <span className="opacity-75">Esc: close</span>
          </div>
        </form>
      </div>
    </div>
  );
}
