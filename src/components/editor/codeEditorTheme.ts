import { HighlightStyle } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { ThemeDefinition } from '../../types';

export function buildCodeHighlightStyle(theme: ThemeDefinition) {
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

export function buildCodeEditorTheme(theme: ThemeDefinition, fontSize: number) {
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
        padding: '12px 16px 64px 10px',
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
      '.cm-panels': {
        backgroundColor: theme.bgSurface,
        color: theme.textPrimary,
        borderBottom: `1px solid ${theme.border}`,
      },
      '.cm-panels.cm-panels-top': {
        borderBottom: `1px solid ${theme.border}`,
      },
      '.cm-search': {
        padding: '8px 10px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px',
        fontSize: '12px',
      },
      '.cm-search input[type="text"], .cm-search .cm-textfield': {
        backgroundColor: theme.bgCanvas,
        color: theme.textPrimary,
        border: `1px solid ${theme.border}`,
        borderRadius: '2px',
        padding: '5px 8px',
        fontSize: '12px',
        minHeight: '32px',
        outline: 'none',
      },
      '.cm-search input[type="text"]:focus, .cm-search .cm-textfield:focus': {
        borderColor: theme.accent,
      },
      '.cm-search button, .cm-search .cm-button': {
        backgroundColor: theme.bgSurfaceContainer,
        backgroundImage: 'none',
        color: theme.textPrimary,
        border: `1px solid ${theme.border}`,
        borderRadius: '2px',
        padding: '4px 9px',
        fontSize: '12px',
        minHeight: '32px',
        cursor: 'pointer',
      },
      '.cm-search button[name="close"]': {
        marginLeft: 'auto',
        backgroundColor: 'transparent',
        borderColor: 'transparent',
        fontSize: '16px',
        minWidth: '32px',
      },
      '.cm-search label': {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        fontSize: '11px',
        color: theme.textSecondary,
        cursor: 'pointer',
      },
      '.cm-searchMatch': {
        backgroundColor: theme.accentTonal,
        outline: `1px solid ${theme.accent}`,
      },
      '.cm-searchMatch-selected': {
        backgroundColor: theme.accent,
        color: theme.accentForeground,
      },
      '&.cm-focused': {
        outline: 'none',
      },
    },
    { dark: theme.type === 'dark' }
  );
}
