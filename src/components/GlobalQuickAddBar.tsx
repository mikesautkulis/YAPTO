import React, { useState, useRef, useEffect, useImperativeHandle, forwardRef } from 'react';
import { Plus, CheckSquare, Calendar, FileText } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { toggleHiddenTagOnLine } from '../utils/todoHidden';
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

export interface GlobalQuickAddBarHandle {
  insertTextAtCursor: (text: string) => void;
  insertFormatting: (prefix: string, suffix?: string, defaultText?: string) => void;
  toggleLinePrefix: (prefix: string) => void;
  cycleChecklist: () => void;
  setCheckboxState: (marker: MarkdownCheckboxMarker) => void;
  toggleAdmonition: (symbol: CheckboxAdmonitionSymbol) => void;
  setHeadingLevel: (level: 1 | 2 | 3 | 4 | 5 | 6) => void;
  setPriority: (letter: string) => void;
  setDueDate: (dateVal: string) => void;
  setThresholdDate: (dateVal: string) => void;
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
  (
    { isOpen, onClose, onSubmit, theme, targetFileName, targetType, insertionPositionText },
    ref
  ) => {
    const [value, setValue] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    // Focus input when opened
    useEffect(() => {
      if (isOpen) {
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    }, [isOpen]);

    useImperativeHandle(ref, () => ({
      insertTextAtCursor: (text: string) => {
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
        const insertion = `${needsSpaceBefore ? ' ' : ''}${text}${needsSpaceAfter ? ' ' : ''}`;

        const newText = before + insertion + after;
        setValue(newText);
        const newCursorPos = start + insertion.length;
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

      setHeadingLevel: (level: 1 | 2 | 3 | 4 | 5 | 6) => {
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
        const dueRegex = /\bdue:\S+/;
        const tag = `due:${dateVal}`;
        setValue((prev) => {
          if (dueRegex.test(prev)) return prev.replace(dueRegex, tag);
          return prev ? `${prev.trim()} ${tag}` : tag;
        });
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      },

      setThresholdDate: (dateVal: string) => {
        const threshRegex = /\bt:\S+/;
        const tag = `t:${dateVal}`;
        setValue((prev) => {
          if (threshRegex.test(prev)) return prev.replace(threshRegex, tag);
          return prev ? `${prev.trim()} ${tag}` : tag;
        });
        requestAnimationFrame(() => {
          inputRef.current?.focus();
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

    const getPlaceholder = () => {
      if (targetType === 'todo') {
        return 'Quick add task (e.g. Call doctor @phone)... (Esc to close)';
      }
      if (targetType === 'daily') {
        return "Add to today's daily log... (Esc to close)";
      }
      return `Add line to ${targetFileName}... (Esc to close)`;
    };

    const TargetIcon =
      targetType === 'todo' ? CheckSquare : targetType === 'daily' ? Calendar : FileText;

    return (
      <div
        className="w-full border-t shrink-0 select-none shadow-md z-30 transition-all animate-in slide-in-from-bottom-2 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        {/* Single-row compact input dock */}
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5 px-2.5 py-1.5">
          <div
            className="flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <TargetIcon size={15} className="shrink-0 opacity-70" style={{ color: theme.accent }} />
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                }
              }}
              placeholder={getPlaceholder()}
              className="w-full bg-transparent outline-none font-medium placeholder:opacity-50"
              style={{ color: theme.textPrimary }}
            />
          </div>

          <button
            type="submit"
            disabled={!value.trim()}
            title="Add (Enter)"
            className="h-8 px-3 rounded-xl text-xs font-bold shrink-0 transition-transform active:scale-95 flex items-center gap-1 shadow-xs disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            <Plus size={15} strokeWidth={2.5} />
            <span className="hidden sm:inline">Add</span>
          </button>
        </form>
      </div>
    );
  }
);

GlobalQuickAddBar.displayName = 'GlobalQuickAddBar';
