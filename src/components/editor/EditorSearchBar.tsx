import React, { useState, useEffect, useRef, useMemo } from 'react';
import { EditorView } from '@codemirror/view';
import {
  SearchQuery,
  setSearchQuery,
  findNext,
  findPrevious,
  replaceNext,
  replaceAll,
} from '@codemirror/search';
import { ChevronUp, ChevronDown, X, Replace, CaseSensitive, Regex } from 'lucide-react';
import { ThemeDefinition } from '../../types';

interface EditorSearchBarProps {
  isOpen: boolean;
  viewRef: React.RefObject<EditorView | null>;
  docVersion: number;
  theme: ThemeDefinition;
  initialShowReplace?: boolean;
  onClose: () => void;
}

export const EditorSearchBar: React.FC<EditorSearchBarProps> = ({
  isOpen,
  viewRef,
  docVersion,
  theme,
  initialShowReplace = false,
  onClose,
}) => {
  const [queryText, setQueryText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegexp, setUseRegexp] = useState(false);
  const [showReplace, setShowReplace] = useState(initialShowReplace);
  const [selectionTick, setSelectionTick] = useState(0);
  const findInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (initialShowReplace) setShowReplace(true);
      const view = viewRef.current;
      if (view) {
        const sel = view.state.selection.main;
        if (sel.from !== sel.to && sel.to - sel.from < 120) {
          const selectedText = view.state.sliceDoc(sel.from, sel.to);
          if (!selectedText.includes('\n')) {
            setQueryText(selectedText);
          }
        }
      }
      setTimeout(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      }, 20);
    } else {
      const view = viewRef.current;
      if (view) {
        view.dispatch({
          effects: setSearchQuery.of(new SearchQuery({ search: '' })),
        });
      }
    }
  }, [isOpen, initialShowReplace, viewRef]);

  // Sync query to CodeMirror SearchQuery
  const compiledQuery = useMemo(() => {
    try {
      return new SearchQuery({
        search: queryText,
        replace: replaceText,
        caseSensitive,
        regexp: useRegexp,
      });
    } catch {
      return null;
    }
  }, [queryText, replaceText, caseSensitive, useRegexp]);

  useEffect(() => {
    if (!isOpen) return;
    const view = viewRef.current;
    if (!view || !compiledQuery) return;
    view.dispatch({ effects: setSearchQuery.of(compiledQuery) });
  }, [isOpen, compiledQuery, viewRef]);

  const matchStats = useMemo(() => {
    const view = viewRef.current;
    if (!isOpen || !view || !queryText || !compiledQuery || !compiledQuery.valid) {
      return {
        total: 0,
        activeIndex: 0,
        invalidRegex: useRegexp && queryText.length > 0 && !compiledQuery?.valid,
      };
    }
    try {
      const cursor = compiledQuery.getCursor(view.state.doc);
      const sel = view.state.selection.main;
      let total = 0;
      let activeIndex = 0;
      let step = cursor.next();
      while (!step.done) {
        total++;
        if (
          activeIndex === 0 &&
          ((step.value.from === sel.from && step.value.to === sel.to) ||
            step.value.from >= sel.from)
        ) {
          activeIndex = total;
        }
        if (total >= 2000) break;
        step = cursor.next();
      }
      return { total, activeIndex, invalidRegex: false };
    } catch {
      return { total: 0, activeIndex: 0, invalidRegex: true };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, queryText, compiledQuery, docVersion, selectionTick, viewRef]);

  const handleFindNext = () => {
    const view = viewRef.current;
    if (!view || !queryText) return;
    findNext(view);
    setSelectionTick((t) => t + 1);
  };

  const handleFindPrev = () => {
    const view = viewRef.current;
    if (!view || !queryText) return;
    findPrevious(view);
    setSelectionTick((t) => t + 1);
  };

  const handleReplaceNext = () => {
    const view = viewRef.current;
    if (!view || !queryText) return;
    replaceNext(view);
    setSelectionTick((t) => t + 1);
  };

  const handleReplaceAll = () => {
    const view = viewRef.current;
    if (!view || !queryText) return;
    replaceAll(view);
    setSelectionTick((t) => t + 1);
  };

  const handleClose = () => {
    const view = viewRef.current;
    onClose();
    view?.focus();
  };

  if (!isOpen) return null;

  return (
    <div
      className="px-2.5 py-2 border-b shrink-0 space-y-1.5 select-none z-20"
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          handleClose();
        }
      }}
    >
      <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
        <div
          className="flex items-center gap-1.5 flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border text-xs"
          style={{
            backgroundColor: theme.bgCanvas,
            borderColor: matchStats.invalidRegex ? '#ef4444' : theme.border,
          }}
        >
          <input
            ref={findInputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) handleFindPrev();
                else handleFindNext();
              }
            }}
            placeholder="Find in file..."
            className="w-full bg-transparent outline-none text-xs font-mono"
          />
          <span
            className="text-[11px] font-mono tabular-nums shrink-0 opacity-70 whitespace-nowrap"
            style={{ color: matchStats.invalidRegex ? '#ef4444' : theme.textSecondary }}
          >
            {matchStats.invalidRegex
              ? 'Invalid regex'
              : queryText
                ? matchStats.total > 0
                  ? `${matchStats.activeIndex || 1} / ${matchStats.total}`
                  : '0 matches'
                : ''}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCaseSensitive((v) => !v)}
            className="p-1.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: caseSensitive ? theme.accentTonal : 'transparent',
              borderColor: caseSensitive ? theme.accent : theme.border,
              color: caseSensitive ? theme.accent : theme.textSecondary,
            }}
            title="Match Case"
            aria-label="Match Case"
          >
            <CaseSensitive size={14} />
          </button>

          <button
            type="button"
            onClick={() => setUseRegexp((v) => !v)}
            className="p-1.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: useRegexp ? theme.accentTonal : 'transparent',
              borderColor: useRegexp ? theme.accent : theme.border,
              color: useRegexp ? theme.accent : theme.textSecondary,
            }}
            title="Use Regular Expression"
            aria-label="Use Regular Expression"
          >
            <Regex size={14} />
          </button>

          <button
            type="button"
            onClick={handleFindPrev}
            disabled={!queryText || matchStats.total === 0}
            className="p-1.5 rounded-lg border hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 transition-colors cursor-pointer shrink-0"
            style={{ borderColor: theme.border }}
            title="Previous Match (Shift+Enter)"
            aria-label="Previous Match"
          >
            <ChevronUp size={14} />
          </button>

          <button
            type="button"
            onClick={handleFindNext}
            disabled={!queryText || matchStats.total === 0}
            className="p-1.5 rounded-lg border hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 transition-colors cursor-pointer shrink-0"
            style={{ borderColor: theme.border }}
            title="Next Match (Enter)"
            aria-label="Next Match"
          >
            <ChevronDown size={14} />
          </button>

          <button
            type="button"
            onClick={() => setShowReplace((v) => !v)}
            className="p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0"
            style={{
              backgroundColor: showReplace ? theme.accentTonal : 'transparent',
              borderColor: showReplace ? theme.accent : theme.border,
              color: showReplace ? theme.accent : theme.textSecondary,
            }}
            title="Toggle Replace"
            aria-label="Toggle Replace"
          >
            <Replace size={14} />
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 opacity-70 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
            title="Close Find & Replace (Esc)"
            aria-label="Close Find"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {showReplace && (
        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
          <div
            className="flex items-center flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border text-xs"
            style={{
              backgroundColor: theme.bgCanvas,
              borderColor: theme.border,
            }}
          >
            <input
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleReplaceNext();
                }
              }}
              placeholder="Replace with..."
              className="w-full bg-transparent outline-none text-xs font-mono"
            />
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleReplaceNext}
              disabled={!queryText || matchStats.total === 0}
              className="px-2.5 py-1 rounded-lg border text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              style={{ borderColor: theme.border }}
            >
              Replace
            </button>
            <button
              type="button"
              onClick={handleReplaceAll}
              disabled={!queryText || matchStats.total === 0}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold disabled:opacity-35 transition-transform active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: theme.accent,
                color: theme.type === 'dark' ? '#000000' : '#ffffff',
              }}
            >
              Replace All
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
