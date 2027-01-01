import React, { useEffect, useRef } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, redoDepth, undoDepth } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { searchKeymap } from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import { AppSettings, getEffectiveFontSize, NoteFile, ThemeDefinition } from '../../types';
import { getNoteCodeLanguageId } from '../../utils/filePaths';
import { loadCodeLanguage, resolveCodeLanguage } from '../../utils/codeHighlighting';

interface CodeFileEditorProps {
  note: NoteFile;
  theme: ThemeDefinition;
  settings: AppSettings;
  onChange: (nextContent: string, explicitNoteId?: string) => void;
  onSave?: () => void;
  onFocusChange?: (focused: boolean) => void;
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
}

function buildCodeHighlightStyle(theme: ThemeDefinition) {
  const isDark = theme.type === 'dark';
  return HighlightStyle.define([
    {
      tag: [
        tags.keyword,
        tags.controlKeyword,
        tags.definitionKeyword,
        tags.moduleKeyword,
        tags.operatorKeyword,
      ],
      color: theme.syntax.keyword,
    },
    {
      tag: [tags.string, tags.special(tags.string), tags.attributeValue],
      color: theme.syntax.string,
    },
    {
      tag: [tags.number, tags.integer, tags.float, tags.bool, tags.null, tags.atom],
      color: theme.syntax.number,
    },
    {
      tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
      color: theme.syntax.comment,
      fontStyle: 'italic',
    },
    {
      tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
      color: theme.syntax.heading,
    },
    {
      tag: [tags.special(tags.variableName), tags.standard(tags.variableName)],
      color: theme.syntax.inlineCode,
    },
    {
      tag: [tags.typeName, tags.className, tags.namespace, tags.attributeName],
      color: theme.syntax.bold,
    },
    {
      tag: [tags.propertyName, tags.definition(tags.variableName)],
      color: theme.syntax.link,
    },
    { tag: [tags.tagName], color: theme.syntax.heading },
    { tag: [tags.regexp, tags.escape], color: theme.syntax.inlineCode },
    { tag: [tags.operator], color: theme.syntax.keyword },
    {
      tag: [tags.punctuation, tags.bracket, tags.separator, tags.meta, tags.macroName],
      color: theme.textSecondary,
    },
    {
      tag: [tags.invalid],
      color: isDark ? '#f87171' : '#dc2626',
      fontWeight: '700',
    },
    {
      tag: [tags.link, tags.url],
      color: theme.syntax.link,
      textDecoration: 'underline',
    },
  ]);
}

function buildCodeEditorTheme(theme: ThemeDefinition, fontSize: number) {
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: theme.bgCanvas,
        color: theme.textPrimary,
        fontSize: `${fontSize}px`,
      },
      '.cm-scroller': {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontVariantNumeric: 'tabular-nums',
        lineHeight: '1.6',
        overflow: 'auto',
      },
      '.cm-content': {
        padding: '12px 16px 48px 10px',
        caretColor: theme.accent,
      },
      '.cm-gutters': {
        backgroundColor: theme.bgSurface,
        color: theme.textSecondary,
        borderRight: `1px solid ${theme.border}`,
        fontSize: '11px',
        userSelect: 'none',
      },
      '.cm-activeLine': {
        backgroundColor: theme.activeLineBg,
      },
      '.cm-activeLineGutter': {
        backgroundColor: theme.activeLineBg,
        color: theme.textPrimary,
      },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
        backgroundColor: theme.selectionBg,
      },
      '.cm-cursor': {
        borderLeftColor: theme.accent,
      },
      '&.cm-focused': {
        outline: 'none',
      },
    },
    { dark: theme.type === 'dark' }
  );
}

export const CodeFileEditor: React.FC<CodeFileEditorProps> = ({
  note,
  theme,
  settings,
  onChange,
  onSave,
  onFocusChange,
  onHistoryChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const noteIdRef = useRef(note.id);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onFocusChangeRef = useRef(onFocusChange);
  const onHistoryChangeRef = useRef(onHistoryChange);
  const languageCompartmentRef = useRef(new Compartment());
  const themeCompartmentRef = useRef(new Compartment());
  const highlightCompartmentRef = useRef(new Compartment());
  const isApplyingExternalRef = useRef(false);

  noteIdRef.current = note.id;
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onFocusChangeRef.current = onFocusChange;
  onHistoryChangeRef.current = onHistoryChange;

  const languageId = getNoteCodeLanguageId(note) || 'text';
  const resolvedMeta = resolveCodeLanguage(languageId);
  const effectiveFontSize = getEffectiveFontSize(settings.fontSize);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const initialLang = resolveCodeLanguage(languageId).language;

    const state = EditorState.create({
      doc: note.content,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        closeBrackets(),
        EditorView.lineWrapping,
        languageCompartmentRef.current.of(initialLang ? [initialLang] : []),
        themeCompartmentRef.current.of(buildCodeEditorTheme(theme, effectiveFontSize)),
        highlightCompartmentRef.current.of(syntaxHighlighting(buildCodeHighlightStyle(theme))),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current?.();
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
            onFocusChangeRef.current?.(false);
            return false;
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isApplyingExternalRef.current) {
            onChangeRef.current(update.state.doc.toString(), noteIdRef.current);
          }
          if (update.docChanged || update.transactions.length > 0) {
            onHistoryChangeRef.current?.({
              canUndo: undoDepth(update.state) > 0,
              canRedo: redoDepth(update.state) > 0,
            });
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;
    onHistoryChangeRef.current?.({
      canUndo: undoDepth(view.state) > 0,
      canRedo: redoDepth(view.state) > 0,
    });

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate editor state cleanly when switching notes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  // Sync external content changes (e.g., reload from disk / undo)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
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

  // Load and attach the matching CodeMirror language grammar
  useEffect(() => {
    let active = true;
    const view = viewRef.current;
    if (!view) return;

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
  }, [languageId, note.id]);

  const lineCount = note.content.length === 0 ? 1 : note.content.split('\n').length;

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
            {resolvedMeta.label}
          </span>
        </div>
        <span className="text-[11px] tabular-nums shrink-0" style={{ color: theme.textSecondary }}>
          {lineCount} {lineCount === 1 ? 'line' : 'lines'}
        </span>
      </div>

      <div ref={containerRef} className="flex-1 min-h-0 overflow-hidden" />
    </div>
  );
};
