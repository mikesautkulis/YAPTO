import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Calendar, CheckSquare, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { QuickAddTarget } from '../utils/notificationQuickAdd';

interface NotificationQuickAddModalProps {
  isOpen: boolean;
  initialTarget?: QuickAddTarget;
  theme: ThemeDefinition;
  todoFileName: string;
  dailyFileName: string;
  todoPosition: 'top' | 'bottom';
  dailyPosition: 'top' | 'bottom';
  autoClose?: boolean;
  onSaveTodo: (text: string) => void;
  onSaveNote: (text: string) => void;
  onClose: () => void;
}

export function NotificationQuickAddModal({
  isOpen,
  initialTarget = 'todo',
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
  const [defaultAction, setDefaultAction] = useState<QuickAddTarget>(initialTarget);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDefaultAction(initialTarget);
  }, [initialTarget, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  if (!isOpen) return null;

  const trimmed = text.trim();

  const submitAs = (target: QuickAddTarget) => {
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    setDefaultAction(target);
    if (target === 'todo') {
      onSaveTodo(trimmed);
    } else {
      onSaveNote(trimmed);
    }
    setText('');
    if (autoClose) {
      onClose();
    } else {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 pt-12 sm:pt-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-capture-title"
        className="w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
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
              Quick Capture
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Capture"
            className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAs(defaultAction);
          }}
          className="p-4 space-y-3"
        >
          <div
            className="flex items-center gap-2 px-3 py-2.5 rounded-xl border"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                } else if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault();
                  submitAs(defaultAction === 'todo' ? 'note' : 'todo');
                }
              }}
              placeholder="Single-line task or note..."
              className="w-full bg-transparent outline-none text-sm font-medium placeholder:opacity-50"
              style={{ color: theme.textPrimary }}
            />
            {text.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setText('');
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
              type="button"
              disabled={!trimmed}
              onClick={() => submitAs('todo')}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              style={
                defaultAction === 'todo'
                  ? {
                      backgroundColor: theme.accent,
                      borderColor: theme.accent,
                      color: theme.type === 'dark' ? '#000000' : '#ffffff',
                    }
                  : {
                      backgroundColor: theme.bgSurfaceContainer,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }
              }
            >
              <CheckSquare size={15} className="shrink-0" />
              <span>Save Todo</span>
            </button>

            <button
              type="button"
              disabled={!trimmed}
              onClick={() => submitAs('note')}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              style={
                defaultAction === 'note'
                  ? {
                      backgroundColor: theme.accent,
                      borderColor: theme.accent,
                      color: theme.type === 'dark' ? '#000000' : '#ffffff',
                    }
                  : {
                      backgroundColor: theme.bgSurfaceContainer,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }
              }
            >
              <Calendar size={15} className="shrink-0" />
              <span>Save Note</span>
            </button>
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5"
            style={{ color: theme.textSecondary }}
          >
            <span>
              Todo → <span className="font-mono">{todoFileName}</span> ({todoPosition}) · Note →{' '}
              <span className="font-mono">{dailyFileName}</span> ({dailyPosition})
            </span>
            <span className="opacity-75">Enter: save · Esc: close</span>
          </div>
        </form>
      </div>
    </div>
  );
}
