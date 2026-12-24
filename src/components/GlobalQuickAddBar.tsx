import React, { useState, useRef, useEffect, useImperativeHandle, forwardRef } from 'react';
import { Plus, CheckSquare, Calendar, FileText } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { toggleHiddenTagOnLine } from '../utils/todoHidden';
import { addTodoTagToLine, setTodoDateTagOnLine } from '../utils/todoTags';
import {
  LineTransformResult,
  cycleChecklistTransform,
  mapCursorAfterPrefixChange,
  setCheckboxStateTransform,
  setHeadingLevelTransform,
  toggleAdmonitionTransform,
  toggleLinePrefixTransform,
} from '../utils/markdownLineTransform';
import { CheckboxAdmonitionSymbol, MarkdownCheckboxMarker } from '../utils/markdownCheckboxes';
import { getQuickAddPlaceholder } from '../utils/quickAddService';
import { getLocalTodayString } from '../utils/dateFormatter';
import { isNativeAndroidApp } from '../utils/nativeRuntime';

function detectCompactMobile(): boolean {
  if (isNativeAndroidApp()) return true;
  if (typeof window === 'undefined') return false;
  const narrowViewport = window.innerWidth < 640;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  return narrowViewport || coarsePointer;
}

export interface GlobalQuickAddBarHandle {
  insertTextAtCursor: (text: string, cursorOffset?: number | null) => void;
  insertFormatting: (prefix: string, suffix?: string, defaultText?: string) => void;
  toggleLinePrefix: (prefix: string) => void;
  cycleChecklist: () => void;
  setCheckboxState: (marker: MarkdownCheckboxMarker) => void;
  toggleAdmonition: (symbol: CheckboxAdmonitionSymbol) => void;
  setHeadingLevel: (level: 0 | 1 | 2 | 3 | 4 | 5 | 6) => void;
  setPriority: (letter: string) => void;
  setDueDate: (dateVal: string) => void;
  setThresholdDate: (dateVal: string) => void;
  insertTag: (prefix: '+' | '@', name?: string) => void;
  setRecurrence: (pattern: string) => void;
  toggleHidden: () => void;
  focus: () => void;
  clear: () => void;
}

interface GlobalQuickAddBarProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (text: string) => void;
  theme: ThemeDefinition;
  targetFileName: string;
  targetType: 'todo' | 'daily' | 'markdown';
  insertionPositionText?: string;
}

export const GlobalQuickAddBar = forwardRef<GlobalQuickAddBarHandle, GlobalQuickAddBarProps>(
  ({ isOpen, onClose, onSubmit, theme, targetFileName, targetType }, ref) => {
    const [value, setValue] = useState('');
    const [compactMobile, setCompactMobile] = useState<boolean>(detectCompactMobile);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
      if (typeof window === 'undefined') return;
      const syncCompactMode = () => {
        setCompactMobile(detectCompactMobile());
      };
      window.addEventListener('resize', syncCompactMode);
      return () => window.removeEventListener('resize', syncCompactMode);
    }, []);

    // Focus input when opened
    useEffect(() => {
      if (isOpen) {
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    }, [isOpen]);

    useImperativeHandle(ref, () => ({
      insertTextAtCursor: (text: string, cursorOffset?: number | null) => {
        const input = inputRef.current;
        if (!input) {
          setValue((prev) => (prev ? `${prev.trim()} ${text} ` : `${text} `));
          return;
        }

        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? input.value.length;
        const before = value.slice(0, start);
        const after = value.slice(end);

        const needsSpaceBefore =
          before.length > 0 && !before.endsWith(' ') && !text.startsWith(' ');
        const needsSpaceAfter = after.length > 0 && !after.startsWith(' ') && !text.endsWith(' ');
        const prefixSpace = needsSpaceBefore ? ' ' : '';
        const suffixSpace = needsSpaceAfter ? ' ' : '';
        const insertion = `${prefixSpace}${text}${suffixSpace}`;

        const newText = before + insertion + after;
        setValue(newText);
        const targetOffset =
          typeof cursorOffset === 'number' && cursorOffset >= 0 && cursorOffset <= text.length
            ? cursorOffset
            : text.length + suffixSpace.length;
        const newCursorPos = start + prefixSpace.length + targetOffset;
        requestAnimationFrame(() => {
          input.focus();
          input.setSelectionRange(newCursorPos, newCursorPos);
        });
      },

      insertFormatting: (prefix: string, suffix: string = '', defaultText: string = '') => {
        const input = inputRef.current;
        if (!input) {
          setValue((prev) => `${prefix}${prev || defaultText}${suffix}`);
          return;
        }
        const start = input.selectionStart ?? 0;
        const end = input.selectionEnd ?? 0;
        const hasSelection = start !== end;
        const selected = hasSelection ? value.slice(start, end) : defaultText;
        const before = value.slice(0, start);
        const after = value.slice(end);

        const replacement = `${prefix}${selected}${suffix}`;
        setValue(before + replacement + after);
        const selStart = start + prefix.length;
        const selEnd = selStart + selected.length;
        requestAnimationFrame(() => {
          input.focus();
          input.setSelectionRange(selStart, selEnd);
        });
      },

      toggleLinePrefix: (prefix: string) => {
        const applyTransform = (transform: (text: string) => LineTransformResult) => {
          const input = inputRef.current;
          const currentVal = input ? input.value : value;
          const start = input?.selectionStart ?? currentVal.length;
          const end = input?.selectionEnd ?? currentVal.length;
          const { newText, mapOffset } = transform(currentVal);
          const nextStart = mapOffset(start);
          const nextEnd = mapOffset(end);
          setValue(newText);
          requestAnimationFrame(() => {
            if (inputRef.current) {
              inputRef.current.focus();
              inputRef.current.setSelectionRange(nextStart, nextEnd);
            }
          });
        };

        applyTransform((text) => toggleLinePrefixTransform(text, prefix));
      },

      cycleChecklist: () => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? currentVal.length;
        const { newText, mapOffset } = cycleChecklistTransform(currentVal);
        const nextStart = mapOffset(start);
        const nextEnd = mapOffset(end);
        setValue(newText);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(nextStart, nextEnd);
          }
        });
      },

      setCheckboxState: (marker: MarkdownCheckboxMarker) => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? currentVal.length;
        const { newText, mapOffset } = setCheckboxStateTransform(currentVal, marker);
        const nextStart = mapOffset(start);
        const nextEnd = mapOffset(end);
        setValue(newText);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(nextStart, nextEnd);
          }
        });
      },

      toggleAdmonition: (symbol: CheckboxAdmonitionSymbol) => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? currentVal.length;
        const { newText, mapOffset } = toggleAdmonitionTransform(currentVal, symbol);
        const nextStart = mapOffset(start);
        const nextEnd = mapOffset(end);
        setValue(newText);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(nextStart, nextEnd);
          }
        });
      },

      setHeadingLevel: (level: 0 | 1 | 2 | 3 | 4 | 5 | 6) => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? currentVal.length;
        const { newText, mapOffset } = setHeadingLevelTransform(currentVal, level);
        const nextStart = mapOffset(start);
        const nextEnd = mapOffset(end);
        setValue(newText);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(nextStart, nextEnd);
          }
        });
      },

      setPriority: (letter: string) => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? currentVal.length;
        const upper = letter.toUpperCase().trim();
        const priMatch = currentVal.match(/^(\([A-Za-z]\)\s+)/);
        const oldPrefix = priMatch ? priMatch[1] : '';
        const body = currentVal.slice(oldPrefix.length);
        const newPrefix = upper ? `(${upper}) ` : '';
        const newText = `${newPrefix}${body}`;
        const nextStart = mapCursorAfterPrefixChange(
          0,
          oldPrefix.length,
          newPrefix.length,
          body,
          start,
          newText.length
        );
        const nextEnd = mapCursorAfterPrefixChange(
          0,
          oldPrefix.length,
          newPrefix.length,
          body,
          end,
          newText.length
        );
        setValue(newText);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(nextStart, nextEnd);
          }
        });
      },

      setDueDate: (dateVal: string) => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? start;
        const res = setTodoDateTagOnLine(currentVal, 'due', dateVal, start, end);
        setValue(res.line);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(res.cursorFrom, res.cursorTo);
          }
        });
      },

      setThresholdDate: (dateVal: string) => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? start;
        const res = setTodoDateTagOnLine(currentVal, 't', dateVal, start, end);
        setValue(res.line);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(res.cursorFrom, res.cursorTo);
          }
        });
      },

      insertTag: (tagPrefix: '+' | '@', name: string = '') => {
        const input = inputRef.current;
        const currentVal = input ? input.value : value;
        const start = input?.selectionStart ?? currentVal.length;
        const end = input?.selectionEnd ?? start;
        const res = addTodoTagToLine(currentVal, tagPrefix, name, start, end);
        setValue(res.line);
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.focus();
            inputRef.current.setSelectionRange(res.cursorFrom, res.cursorTo);
          }
        });
      },

      setRecurrence: (pattern: string) => {
        const recRegex = /\s*rec:\S+/g;
        setValue((prev) => {
          const cleaned = prev.replace(recRegex, '').trim();
          if (!pattern) return cleaned;
          const tag = `rec:${pattern}`;
          return cleaned ? `${cleaned} ${tag}` : tag;
        });
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      },

      toggleHidden: () => {
        setValue((prev) => toggleHiddenTagOnLine(prev));
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      },

      focus: () => {
        inputRef.current?.focus();
      },

      clear: () => {
        setValue('');
      },
    }));

    if (!isOpen) return null;

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = value.trim();
      if (!trimmed) return;
      onSubmit(trimmed);
      setValue('');
    };

    const placeholder = getQuickAddPlaceholder(targetType, targetFileName, compactMobile);

    const TargetIcon =
      targetType === 'todo' ? CheckSquare : targetType === 'daily' ? Calendar : FileText;

    return (
      <div
        className="w-full border-t shrink-0 select-none z-30"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        {/* Single-row compact input dock */}
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5 px-2.5 py-1.5">
          <div
            className="flex-1 min-w-0 h-9 flex items-center gap-2 px-2.5 rounded-[2px] border text-xs"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <TargetIcon size={15} className="shrink-0 opacity-70" style={{ color: theme.accent }} />
            <input
              ref={inputRef}
              type="text"
              inputMode="text"
              autoCorrect="on"
              autoCapitalize="sentences"
              spellCheck={true}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                }
              }}
              placeholder={placeholder}
              className="w-full min-w-0 bg-transparent outline-none font-medium placeholder:opacity-50 truncate"
              style={{ color: theme.textPrimary }}
            />
          </div>

          {targetType === 'todo' &&
            (() => {
              const todayIso = getLocalTodayString();
              const hasDueToday = new RegExp(`\\bdue:${todayIso}\\b`).test(value);
              return (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const nextDate = hasDueToday ? '' : todayIso;
                    const input = inputRef.current;
                    const currentVal = input ? input.value : value;
                    const start = input?.selectionStart ?? currentVal.length;
                    const end = input?.selectionEnd ?? start;
                    const res = setTodoDateTagOnLine(currentVal, 'due', nextDate, start, end);
                    setValue(res.line);
                    requestAnimationFrame(() => {
                      if (inputRef.current) {
                        inputRef.current.focus();
                        inputRef.current.setSelectionRange(res.cursorFrom, res.cursorTo);
                      }
                    });
                  }}
                  aria-pressed={hasDueToday}
                  title={
                    hasDueToday
                      ? `Remove due:${todayIso}`
                      : `Optional: add due:${todayIso} (creation date is added automatically)`
                  }
                  className="h-9 px-2 rounded-[2px] border text-[11px] font-semibold shrink-0 whitespace-nowrap cursor-pointer transition-colors"
                  style={{
                    borderColor: hasDueToday ? theme.accent : theme.border,
                    backgroundColor: hasDueToday ? theme.accentTonal : 'transparent',
                    color: hasDueToday ? theme.accent : theme.textSecondary,
                  }}
                >
                  due:today
                </button>
              );
            })()}

          <button
            type="submit"
            disabled={!value.trim()}
            title="Add (Enter)"
            aria-label="Submit quick add"
            className="h-9 min-w-[44px] sm:min-w-0 px-3 rounded-[2px] text-xs font-bold shrink-0 flex items-center justify-center gap-1 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
          >
            <Plus size={16} strokeWidth={2.5} />
            <span className="hidden sm:inline">Add</span>
          </button>
        </form>
      </div>
    );
  }
);

GlobalQuickAddBar.displayName = 'GlobalQuickAddBar';
