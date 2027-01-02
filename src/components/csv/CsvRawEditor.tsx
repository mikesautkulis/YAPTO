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
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { searchKeymap } from '@codemirror/search';
import { tags } from '@lezer/highlight';
import { AppSettings, ThemeDefinition } from '../../types';
import { CsvDelimiter } from '../../utils/csv';
import {
  createCsvStreamLanguage,
  csvHeaderTag,
  csvRainbowTags,
  getCsvRainbowPalette,
  type CsvColorPalette,
  type CsvTokenizerHighlightMode,
} from '../../utils/csvLanguage';

interface CsvRawEditorProps {
  value: string;
  delimiter: CsvDelimiter;
  hasHeaderRow: boolean;
  highlightMode: CsvTokenizerHighlightMode;
  colorPalette: CsvColorPalette;
  theme: ThemeDefinition;
  settings: AppSettings;
  onChange: (nextValue: string) => void;
  onSave?: () => void;
  onFocusChange?: (focused: boolean) => void;
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
}

function buildCsvHighlightStyle(theme: ThemeDefinition) {
  const rainbow = getCsvRainbowPalette(theme.type);
  return HighlightStyle.define([
    { tag: tags.propertyName, color: theme.syntax.link },
    { tag: tags.string, color: theme.syntax.string },
    { tag: tags.number, color: theme.syntax.number },
    { tag: tags.typeName, color: theme.syntax.bold },
    { tag: tags.tagName, color: theme.syntax.heading },
    { tag: tags.escape, color: theme.syntax.inlineCode },
    { tag: tags.punctuation, color: theme.textSecondary },
    { tag: csvHeaderTag, fontWeight: '700' },
    ...csvRainbowTags.map((tag, index) => ({ tag, color: rainbow[index] })),
  ]);
}

function buildCsvEditorTheme(theme: ThemeDefinition, fontSize: number) {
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

export const CsvRawEditor: React.FC<CsvRawEditorProps> = ({
  value,
  delimiter,
  hasHeaderRow,
  highlightMode,
  colorPalette,
  theme,
  settings,
  onChange,
  onSave,
  onFocusChange,
  onHistoryChange,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef(new Compartment());
  const themeCompartmentRef = useRef(new Compartment());
  const highlightCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onFocusChangeRef = useRef(onFocusChange);
  const onHistoryChangeRef = useRef(onHistoryChange);
  const lastCanUndoRef = useRef(false);
  const externalValueRef = useRef(value);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onFocusChangeRef.current = onFocusChange;
  onHistoryChangeRef.current = onHistoryChange;
  externalValueRef.current = value;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const state = EditorState.create({
      doc: externalValueRef.current,
      extensions: [
        lineNumbers(),
        drawSelection(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        history(),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current?.();
              return true;
            },
          },
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
        ]),
        langCompartmentRef.current.of(
          createCsvStreamLanguage(delimiter, {
            highlightHeaderRow: hasHeaderRow,
            mode: highlightMode,
            palette: colorPalette,
          })
        ),
        highlightCompartmentRef.current.of(syntaxHighlighting(buildCsvHighlightStyle(theme))),
        themeCompartmentRef.current.of(buildCsvEditorTheme(theme, settings.fontSize || 14)),
        EditorView.updateListener.of((update) => {
          if (update.focusChanged) {
            onFocusChangeRef.current?.(update.view.hasFocus);
          }
          if (update.docChanged) {
            const nextDoc = update.state.doc.toString();
            if (nextDoc !== externalValueRef.current) {
              externalValueRef.current = nextDoc;
              onChangeRef.current(nextDoc);
              if (!lastCanUndoRef.current) {
                lastCanUndoRef.current = true;
                onHistoryChangeRef.current?.({ canUndo: true, canRedo: false });
              }
            }
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== value) {
      externalValueRef.current = value;
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: langCompartmentRef.current.reconfigure(
        createCsvStreamLanguage(delimiter, {
          highlightHeaderRow: hasHeaderRow,
          mode: highlightMode,
          palette: colorPalette,
        })
      ),
    });
  }, [delimiter, hasHeaderRow, highlightMode, colorPalette]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        themeCompartmentRef.current.reconfigure(
          buildCsvEditorTheme(theme, settings.fontSize || 14)
        ),
        highlightCompartmentRef.current.reconfigure(
          syntaxHighlighting(buildCsvHighlightStyle(theme))
        ),
      ],
    });
  }, [theme, settings.fontSize]);

  return (
    <div
      ref={hostRef}
      className="flex-1 min-h-0 w-full overflow-hidden"
      style={{ backgroundColor: theme.bgCanvas }}
      aria-label="Raw CSV editor"
    />
  );
};
