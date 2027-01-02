import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from '@codemirror/commands';
import { syntaxHighlighting } from '@codemirror/language';
import {
  closeSearchPanel,
  openSearchPanel,
  search,
  searchKeymap,
  searchPanelOpen,
} from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { AppSettings, getEffectiveFontSize, NoteFile, ThemeDefinition } from '../../types';
import { getNoteCodeLanguageId } from '../../utils/filePaths';
import { loadCodeLanguage, resolveCodeLanguage } from '../../utils/codeHighlighting';
import { evaluateCodeFileSize, formatApproximateFileSize } from '../../utils/largeFileGuard';
import { buildCodeEditorTheme, buildCodeHighlightStyle } from './codeEditorTheme';

export interface CodeFileEditorHandle {
  undo: () => void;
  redo: () => void;
  openFind: (withReplace?: boolean) => void;
  toggleFind: (withReplace?: boolean) => void;
}

interface CodeFileEditorProps {
  note: NoteFile;
  theme: ThemeDefinition;
  settings: AppSettings;
  onChange: (nextContent: string, explicitNoteId?: string) => void;
  onSave?: () => void;
  onFocusChange?: (focused: boolean) => void;
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
}

function reportCursor(state: EditorState, cb?: (pos: { line: number; col: number }) => void): void {
  if (!cb) return;
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  cb({ line: line.number, col: head - line.from + 1 });
}

export const CodeFileEditor = forwardRef<CodeFileEditorHandle, CodeFileEditorProps>(
  (
    { note, theme, settings, onChange, onSave, onFocusChange, onHistoryChange, onCursorChange },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const noteIdRef = useRef(note.id);
    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const onFocusChangeRef = useRef(onFocusChange);
    const onHistoryChangeRef = useRef(onHistoryChange);
    const onCursorChangeRef = useRef(onCursorChange);
    const languageCompartmentRef = useRef(new Compartment());
    const themeCompartmentRef = useRef(new Compartment());
    const highlightCompartmentRef = useRef(new Compartment());
    const isApplyingExternalRef = useRef(false);
    const hasPendingDocChangeRef = useRef(false);
    const lastCommittedContentRef = useRef(note.content);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastHistoryRef = useRef<{ canUndo: boolean; canRedo: boolean }>({
      canUndo: false,
      canRedo: false,
    });
    const [forceHighlight, setForceHighlight] = useState(false);

    noteIdRef.current = note.id;
    onChangeRef.current = onChange;
    onSaveRef.current = onSave;
    onFocusChangeRef.current = onFocusChange;
    onHistoryChangeRef.current = onHistoryChange;
    onCursorChangeRef.current = onCursorChange;

    const languageId = getNoteCodeLanguageId(note) || 'text';
    const resolvedMeta = resolveCodeLanguage(languageId);
    const effectiveFontSize = getEffectiveFontSize(settings.fontSize);

    const sizeGuard = useMemo(() => evaluateCodeFileSize(note.content), [note.content]);
    const shouldPauseHighlight = sizeGuard.isLarge && !forceHighlight;

    useEffect(() => {
      setForceHighlight(false);
    }, [note.id]);

    const openFindPanel = (withReplace: boolean = false) => {
      const view = viewRef.current;
      if (!view) return;
      openSearchPanel(view);
      requestAnimationFrame(() => {
        const selector = withReplace
          ? '.cm-search input[name="replace"]'
          : '.cm-search input[name="search"]';
        const input = view.dom.querySelector<HTMLInputElement>(selector);
        input?.focus();
        input?.select();
      });
    };

    useImperativeHandle(ref, () => ({
      undo: () => {
        const view = viewRef.current;
        if (view) {
          undo(view);
          view.focus();
        }
      },
      redo: () => {
        const view = viewRef.current;
        if (view) {
          redo(view);
          view.focus();
        }
      },
      openFind: (withReplace?: boolean) => openFindPanel(Boolean(withReplace)),
      toggleFind: (withReplace?: boolean) => {
        const view = viewRef.current;
        if (!view) return;
        if (searchPanelOpen(view.state)) {
          closeSearchPanel(view);
          view.focus();
        } else {
          openFindPanel(Boolean(withReplace));
        }
      },
    }));

    useEffect(() => {
      const parent = containerRef.current;
      if (!parent) return;

      const initialGuard = evaluateCodeFileSize(note.content);
      const initialLang = initialGuard.isLarge ? null : resolveCodeLanguage(languageId).language;

      const capturedNoteId = note.id;
      lastCommittedContentRef.current = note.content;
      hasPendingDocChangeRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const flushPendingChange = () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        if (hasPendingDocChangeRef.current) {
          hasPendingDocChangeRef.current = false;
          const activeView = viewRef.current;
          if (activeView) {
            const nextDoc = activeView.state.doc.toString();
            if (nextDoc !== lastCommittedContentRef.current) {
              lastCommittedContentRef.current = nextDoc;
              onChangeRef.current(nextDoc, capturedNoteId);
            }
          }
        }
      };

      const state = EditorState.create({
        doc: note.content,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          drawSelection(),
          history(),
          closeBrackets(),
          search({ top: true }),
          EditorView.lineWrapping,
          EditorView.scrollMargins.of(() => ({ top: 44, bottom: 72 })),
          languageCompartmentRef.current.of(initialLang ? [initialLang] : []),
          themeCompartmentRef.current.of(buildCodeEditorTheme(theme, effectiveFontSize)),
          highlightCompartmentRef.current.of(syntaxHighlighting(buildCodeHighlightStyle(theme))),
          keymap.of([
            {
              key: 'Mod-s',
              run: () => {
                flushPendingChange();
                onSaveRef.current?.();
                return true;
              },
            },
            {
              key: 'Mod-h',
              run: () => {
                openFindPanel(true);
                return true;
              },
            },
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
          ]),
          EditorView.domEventHandlers({
            focus: () => {
              onFocusChangeRef.current?.(true);
              return false;
            },
            blur: () => {
              flushPendingChange();
              onFocusChangeRef.current?.(false);
              return false;
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !isApplyingExternalRef.current) {
              hasPendingDocChangeRef.current = true;
              if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
              }
              debounceTimerRef.current = setTimeout(flushPendingChange, 150);
            }
            if (update.docChanged && onHistoryChangeRef.current) {
              const canUndo = undoDepth(update.state) > 0;
              const canRedo = redoDepth(update.state) > 0;
              if (
                canUndo !== lastHistoryRef.current.canUndo ||
                canRedo !== lastHistoryRef.current.canRedo
              ) {
                lastHistoryRef.current = { canUndo, canRedo };
                onHistoryChangeRef.current({ canUndo, canRedo });
              }
            }
            if (update.docChanged || update.selectionSet) {
              reportCursor(update.state, onCursorChangeRef.current);
            }
          }),
        ],
      });

      const view = new EditorView({ state, parent });
      viewRef.current = view;
      lastHistoryRef.current = {
        canUndo: undoDepth(view.state) > 0,
        canRedo: redoDepth(view.state) > 0,
      };
      onHistoryChangeRef.current?.(lastHistoryRef.current);
      reportCursor(view.state, onCursorChangeRef.current);

      return () => {
        flushPendingChange();
        view.destroy();
        viewRef.current = null;
        if (lastHistoryRef.current.canUndo || lastHistoryRef.current.canRedo) {
          lastHistoryRef.current = { canUndo: false, canRedo: false };
          onHistoryChangeRef.current?.({ canUndo: false, canRedo: false });
        }
      };
      // Recreate editor state cleanly when switching notes
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [note.id]);

    // Sync external content changes (e.g., reload from disk / undo)
    useEffect(() => {
      if (note.content === lastCommittedContentRef.current) return;
      const view = viewRef.current;
      if (!view) return;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      hasPendingDocChangeRef.current = false;
      lastCommittedContentRef.current = note.content;
      const current = view.state.doc.toString();
      if (current === note.content) return;
      isApplyingExternalRef.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: note.content },
      });
      isApplyingExternalRef.current = false;
    }, [note.content]);

    // Sync theme and font size updates
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: [
          themeCompartmentRef.current.reconfigure(buildCodeEditorTheme(theme, effectiveFontSize)),
          highlightCompartmentRef.current.reconfigure(
            syntaxHighlighting(buildCodeHighlightStyle(theme))
          ),
        ],
      });
    }, [theme, effectiveFontSize]);

    // Load and attach the matching CodeMirror language grammar (unless paused for large files)
    useEffect(() => {
      let active = true;
      const view = viewRef.current;
      if (!view) return;

      if (shouldPauseHighlight) {
        view.dispatch({
          effects: languageCompartmentRef.current.reconfigure([]),
        });
        return;
      }

      const sync = resolveCodeLanguage(languageId).language;
      if (sync) {
        view.dispatch({
          effects: languageCompartmentRef.current.reconfigure([sync]),
        });
        return;
      }

      view.dispatch({
        effects: languageCompartmentRef.current.reconfigure([]),
      });

      void loadCodeLanguage(languageId).then((loaded) => {
        if (!active || !loaded || !viewRef.current) return;
        viewRef.current.dispatch({
          effects: languageCompartmentRef.current.reconfigure([loaded]),
        });
      });

      return () => {
        active = false;
      };
    }, [languageId, note.id, shouldPauseHighlight]);

    return (
      <div
        className="flex-1 flex flex-col min-h-0 min-w-0"
        style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
      >
        <div
          className="px-3.5 py-2 border-b flex items-center justify-between gap-2 text-xs shrink-0"
          style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold truncate" style={{ color: theme.textPrimary }}>
              {note.name}
            </span>
            <span aria-hidden="true" style={{ color: theme.textSecondary }}>
              ·
            </span>
            <span className="shrink-0" style={{ color: theme.accent }}>
              {shouldPauseHighlight ? `${resolvedMeta.label} (Plain)` : resolvedMeta.label}
            </span>
          </div>
          <span
            className="text-[11px] tabular-nums shrink-0"
            style={{ color: theme.textSecondary }}
          >
            {sizeGuard.lineCount} {sizeGuard.lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>

        {sizeGuard.isLarge && (
          <div
            className="px-3.5 py-1.5 border-b flex items-center justify-between gap-2 text-[11px] shrink-0"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            <span className="truncate">
              {shouldPauseHighlight
                ? `Large file (${formatApproximateFileSize(sizeGuard.byteSize)}). Syntax colors are paused for speed.`
                : `Syntax colors enabled for large file (${formatApproximateFileSize(sizeGuard.byteSize)}).`}
            </span>
            <button
              type="button"
              onClick={() => setForceHighlight((prev) => !prev)}
              className="shrink-0 font-semibold px-2 py-0.5 rounded-[2px] cursor-pointer hover:brightness-110"
              style={{ color: theme.accent, backgroundColor: theme.accentTonal }}
            >
              {shouldPauseHighlight ? 'Enable colors' : 'Pause colors'}
            </button>
          </div>
        )}

        <div ref={containerRef} className="flex-1 min-h-0 overflow-hidden" />
      </div>
    );
  }
);

CodeFileEditor.displayName = 'CodeFileEditor';
