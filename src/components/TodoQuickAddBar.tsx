import React, { useState, useRef, useImperativeHandle, forwardRef } from 'react';
import { Plus } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { toggleHiddenTagOnLine } from '../utils/todoHidden';

export interface TodoQuickAddBarHandle {
  insertTextAtCursor: (text: string) => void;
  setPriority: (letter: string) => void;
  setDueDate: (dateVal: string) => void;
  setThresholdDate: (dateVal: string) => void;
  setRecurrence: (pattern: string) => void;
  toggleHidden: () => void;
  focus: () => void;
}

interface TodoQuickAddBarProps {
  theme: ThemeDefinition;
  onAddTask: (taskLine: string) => void;
  onFocusChange?: (focused: boolean) => void;
}

export const TodoQuickAddBar = forwardRef<TodoQuickAddBarHandle, TodoQuickAddBarProps>(
  ({ theme, onAddTask, onFocusChange }, ref) => {
    const [taskText, setTaskText] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    const todayStr = new Date().toISOString().split('T')[0];

    useImperativeHandle(ref, () => ({
      insertTextAtCursor: (text: string) => {
        const input = inputRef.current;
        if (!input) {
          setTaskText((prev) => (prev ? `${prev.trim()} ${text} ` : `${text} `));
          return;
        }

        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? input.value.length;
        const before = taskText.slice(0, start);
        const after = taskText.slice(end);

        // Ensure proper spacing around inserted tag or prefix
        const needsSpaceBefore = before.length > 0 && !before.endsWith(' ');
        const needsSpaceAfter = after.length > 0 && !after.startsWith(' ');
        const insertion = `${needsSpaceBefore ? ' ' : ''}${text}${needsSpaceAfter ? ' ' : ''}`;

        const newText = before + insertion + after;
        setTaskText(newText);

        const newCursorPos = start + insertion.length;
        setTimeout(() => {
          input.focus();
          input.setSelectionRange(newCursorPos, newCursorPos);
        }, 10);
      },

      setPriority: (letter: string) => {
        const upper = letter.toUpperCase().trim();
        const current = taskText.trim();
        const priRegex = /^\([A-Za-z]\)\s+/;

        if (!upper) {
          // Clear priority
          if (priRegex.test(current)) {
            setTaskText(current.replace(priRegex, ''));
          }
        } else {
          // Set or replace priority
          if (priRegex.test(current)) {
            setTaskText(current.replace(priRegex, `(${upper}) `));
          } else {
            setTaskText(`(${upper}) ${current}`);
          }
        }

        setTimeout(() => {
          inputRef.current?.focus();
        }, 10);
      },

      setDueDate: (dateVal: string) => {
        const current = taskText.trim();
        const dueRegex = /\bdue:\S+/;
        const dueTag = `due:${dateVal}`;

        if (dueRegex.test(current)) {
          setTaskText(current.replace(dueRegex, dueTag));
        } else {
          setTaskText(current ? `${current} ${dueTag}` : dueTag);
        }

        setTimeout(() => {
          inputRef.current?.focus();
        }, 10);
      },

      setThresholdDate: (dateVal: string) => {
        const current = taskText.trim();
        const threshRegex = /\bt:\S+/;
        const threshTag = `t:${dateVal}`;

        if (threshRegex.test(current)) {
          setTaskText(current.replace(threshRegex, threshTag));
        } else {
          setTaskText(current ? `${current} ${threshTag}` : threshTag);
        }

        setTimeout(() => {
          inputRef.current?.focus();
        }, 10);
      },

      setRecurrence: (pattern: string) => {
        const current = taskText.trim();
        const recRegex = /(?:^|\s)rec:\S+/;
        const trimmedPattern = pattern.trim();

        if (!trimmedPattern) {
          setTaskText(current.replace(recRegex, '').trim());
        } else {
          const recTag = `rec:${trimmedPattern}`;
          if (recRegex.test(current)) {
            setTaskText(
              current.replace(recRegex, (match) => (match.startsWith(' ') ? ` ${recTag}` : recTag))
            );
          } else {
            setTaskText(current ? `${current} ${recTag}` : recTag);
          }
        }

        setTimeout(() => {
          inputRef.current?.focus();
        }, 10);
      },

      toggleHidden: () => {
        setTaskText((prev) => toggleHiddenTagOnLine(prev));
        setTimeout(() => {
          inputRef.current?.focus();
        }, 10);
      },

      focus: () => {
        inputRef.current?.focus();
      },
    }));

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = taskText.trim();
      if (!trimmed) return;

      // Automatically add creation date (todayStr) per Todo.txt standard
      const priMatch = trimmed.match(/^\(([A-Za-z])\)\s+/);
      let fullTask = '';

      if (priMatch) {
        const priorityPrefix = priMatch[0]; // e.g. "(A) "
        const textAfterPri = trimmed.substring(priorityPrefix.length);
        const hasDateAfterPri = /^\d{4}-\d{2}-\d{2}\s+/.test(textAfterPri);

        if (!hasDateAfterPri) {
          fullTask = `${priorityPrefix}${todayStr} ${textAfterPri}`;
        } else {
          fullTask = trimmed;
        }
      } else {
        const hasDateAtStart = /^\d{4}-\d{2}-\d{2}\s+/.test(trimmed);
        if (!hasDateAtStart) {
          fullTask = `${todayStr} ${trimmed}`;
        } else {
          fullTask = trimmed;
        }
      }

      onAddTask(fullTask.trim());
      setTaskText('');
      inputRef.current?.focus();
    };

    return (
      <div
        className="px-2 py-1.5 border-t shrink-0 select-none z-10 transition-colors"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          {/* Single-row task description text input */}
          <div
            className="flex-1 flex items-center px-2.5 py-1 rounded-lg border text-xs"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={taskText}
              onChange={(e) => setTaskText(e.target.value)}
              onFocus={() => onFocusChange?.(true)}
              onBlur={() => {
                // Slight delay before considering quick add blurred so button clicks register
                setTimeout(() => {
                  if (document.activeElement !== inputRef.current) {
                    onFocusChange?.(false);
                  }
                }, 150);
              }}
              placeholder="Add a task (e.g. Call client +work @calls due:today)..."
              className="w-full bg-transparent outline-none font-medium"
              style={{ color: theme.textPrimary }}
            />
          </div>

          {/* Compact Add button */}
          <button
            type="submit"
            disabled={!taskText.trim()}
            title="Add task"
            className="w-8 h-8 rounded-xl text-xs font-bold shrink-0 transition-transform active:scale-90 flex items-center justify-center shadow-xs disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            <Plus size={16} strokeWidth={2.5} />
          </button>
        </form>
      </div>
    );
  }
);
