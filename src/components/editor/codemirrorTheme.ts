import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { ThemeDefinition, getEffectiveFontSize } from '../../types';

function getFontFamilyCss(family: 'monospace' | 'sans' | 'serif'): string {
  switch (family) {
    case 'monospace':
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
    case 'serif':
      return 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif';
    case 'sans':
    default:
      return 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  }
}

export function createEditorTheme(
  theme: ThemeDefinition,
  fontSize: number,
  fontFamily: 'monospace' | 'sans' | 'serif'
) {
  const isDark = theme.type === 'dark';
  const fontCss = getFontFamilyCss(fontFamily);
  const effectiveFontSize = getEffectiveFontSize(fontSize);

  return EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: theme.bgCanvas,
        color: theme.textPrimary,
        fontFamily: fontCss,
        fontSize: `${effectiveFontSize}px`,
        WebkitTextSizeAdjust: '100%',
        MozTextSizeAdjust: 'none',
        textSizeAdjust: 'none',
      },
      '.cm-scroller': {
        fontFamily: fontCss,
        fontSize: `${effectiveFontSize}px`,
        lineHeight: '1.65',
        overflow: 'auto',
        WebkitTextSizeAdjust: '100%',
        MozTextSizeAdjust: 'none',
        textSizeAdjust: 'none',
      },
      '.cm-content': {
        padding: '4px 6px',
        caretColor: theme.accent,
        fontFamily: fontCss,
        fontSize: `${effectiveFontSize}px`,
        WebkitTextSizeAdjust: '100%',
        MozTextSizeAdjust: 'none',
        textSizeAdjust: 'none',
      },
      '.cm-line': {
        padding: '0 2px',
        fontFamily: fontCss,
        fontSize: `${effectiveFontSize}px`,
        WebkitTextSizeAdjust: '100%',
        MozTextSizeAdjust: 'none',
        textSizeAdjust: 'none',
      },
      '&.cm-focused': {
        outline: 'none',
      },
      '.cm-cursor, .cm-dropCursor': {
        borderLeftColor: theme.accent,
        borderLeftWidth: '2.5px',
      },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: theme.selectionBg,
      },
      '&.cm-focused .cm-activeLine': {
        backgroundColor: theme.activeLineBg,
      },
      // Fold Gutter & Placeholder Styles
      '.cm-gutters': {
        backgroundColor: 'transparent',
        borderRight: 'none',
        color: theme.textSecondary,
      },
      '.cm-foldGutter': {
        width: '18px',
        paddingLeft: '2px',
        paddingRight: '2px',
      },
      '.cm-foldGutter .cm-gutterElement': {
        textAlign: 'center',
        cursor: 'pointer',
        opacity: '0.6',
        transition: 'opacity 0.15s ease, color 0.15s ease',
      },
      '.cm-foldGutter .cm-gutterElement:hover': {
        opacity: '1',
        color: theme.accent,
      },
      '.cm-foldPlaceholder': {
        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
        border: `1px solid ${theme.border}`,
        color: theme.accent,
        borderRadius: '2px',
        padding: '0 4px',
        margin: '0 4px',
        fontSize: '0.85em',
        cursor: 'pointer',
      },
      // Search match highlights
      '.cm-searchMatch': {
        backgroundColor: isDark ? 'rgba(250, 204, 21, 0.25)' : 'rgba(234, 179, 8, 0.28)',
        outline: isDark
          ? '1px solid rgba(250, 204, 21, 0.45)'
          : '1px solid rgba(202, 138, 4, 0.45)',
        borderRadius: '2px',
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: theme.accentTonal,
        outline: `1px solid ${theme.accent}`,
        borderRadius: '2px',
      },
      // Wiki-links & internal Markdown note links styling
      '.cm-wikilink': {
        color: theme.accent,
        textDecoration: 'underline',
        textDecorationStyle: 'dashed',
        textUnderlineOffset: '3px',
        fontWeight: '600',
        cursor: 'pointer',
      },
      '.cm-mdlink': {
        color: theme.accent,
        textDecoration: 'underline',
        textUnderlineOffset: '3px',
        cursor: 'pointer',
      },
      // Markdown #tag tokens & active navigation match
      '.cm-hashtag': {
        color: theme.accent,
        backgroundColor: theme.accentTonal,
        borderRadius: '2px',
        padding: '1px 4px',
        fontWeight: '600',
        cursor: 'pointer',
      },
      '.cm-hashtag-active': {
        outline: `1px solid ${theme.accent}`,
        outlineOffset: '1px',
        borderRadius: '2px',
      },
      '.cm-tooltip.cm-tooltip-autocomplete': {
        backgroundColor: theme.bgSurface,
        border: `1px solid ${theme.border}`,
        borderRadius: '2px',
        boxShadow: 'none',
        overflow: 'hidden',
        padding: '2px',
      },
      '.cm-tooltip-autocomplete > ul': {
        fontFamily: fontCss,
        fontSize: '12px',
        maxHeight: '220px',
      },
      '.cm-tooltip-autocomplete > ul > li': {
        color: theme.textPrimary,
        padding: '4px 8px',
        borderRadius: '2px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: theme.accentTonal,
        color: theme.accent,
        fontWeight: '600',
      },
      '.cm-completionDetail': {
        opacity: '0.65',
        fontSize: '11px',
        fontStyle: 'normal',
        fontVariantNumeric: 'tabular-nums',
      },
      // Todo.txt Syntax classes
      '.cm-todo-pri-a': {
        color: '#ef4444',
        fontWeight: '700',
        backgroundColor: 'rgba(239, 68, 68, 0.18)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-b': {
        color: '#f59e0b',
        fontWeight: '700',
        backgroundColor: 'rgba(245, 158, 11, 0.18)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-c': {
        color: '#10b981',
        fontWeight: '700',
        backgroundColor: 'rgba(16, 185, 129, 0.18)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-d': {
        color: '#38bdf8',
        fontWeight: '700',
        backgroundColor: 'rgba(56, 189, 248, 0.18)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-l': {
        color: isDark ? '#818cf8' : '#4f46e5',
        fontWeight: '700',
        backgroundColor: 'rgba(129, 140, 248, 0.18)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-w': {
        color: isDark ? '#fb923c' : '#ea580c',
        fontWeight: '700',
        backgroundColor: 'rgba(251, 146, 60, 0.18)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-z': {
        color: isDark ? '#94a3b8' : '#64748b',
        fontWeight: '700',
        backgroundColor: 'rgba(148, 163, 184, 0.16)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-other': {
        color: '#c084fc',
        fontWeight: '700',
        backgroundColor: 'rgba(192, 132, 252, 0.16)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-date': {
        color: isDark ? '#38bdf8' : '#0284c7',
        fontWeight: '600',
        fontVariantNumeric: 'tabular-nums',
      },
      '.cm-todo-project': {
        color: '#10b981',
        fontWeight: '600',
        backgroundColor: 'rgba(16, 185, 129, 0.12)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-context': {
        color: '#06b6d4',
        fontWeight: '600',
        backgroundColor: 'rgba(6, 182, 212, 0.12)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-due': {
        color: '#f59e0b',
        fontWeight: '600',
        backgroundColor: 'rgba(245, 158, 11, 0.12)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-threshold': {
        color: '#a855f7',
        fontWeight: '600',
        backgroundColor: 'rgba(168, 85, 247, 0.12)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      // Date proximity tiers based on Priority color ramp
      '.cm-todo-date-tier-a': {
        color: '#ef4444',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.20)' : 'rgba(220, 38, 38, 0.16)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-date-tier-a.cm-todo-date-overdue': {
        color: isDark ? '#f87171' : '#b91c1c',
        fontWeight: '800',
        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.28)' : 'rgba(220, 38, 38, 0.22)',
        outline: isDark ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(220, 38, 38, 0.40)',
      },
      '.cm-todo-date-tier-b': {
        color: '#f59e0b',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(245, 158, 11, 0.20)' : 'rgba(217, 119, 6, 0.16)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-date-tier-c': {
        color: '#10b981',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(16, 185, 129, 0.20)' : 'rgba(5, 150, 105, 0.16)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-date-tier-d': {
        color: '#38bdf8',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.20)' : 'rgba(2, 132, 199, 0.16)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-date-tier-e': {
        color: '#c084fc',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(192, 132, 252, 0.18)' : 'rgba(147, 51, 234, 0.14)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-pri-tag': {
        color: '#ec4899',
        fontWeight: '600',
      },
      '.cm-todo-rec': {
        color: isDark ? '#818cf8' : '#4f46e5',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(129, 140, 248, 0.16)' : 'rgba(79, 70, 229, 0.12)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-hidden-tag': {
        color: isDark ? '#94a3b8' : '#475569',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(71, 85, 105, 0.12)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-hidden-visible-line': {
        opacity: '0.62',
      },
      '.cm-todo-hidden-block': {
        height: '0px',
        overflow: 'hidden',
        margin: '0px',
        padding: '0px',
        border: 'none',
        lineHeight: '0',
      },
      '.cm-todo-task-line': {
        borderBottom: isDark
          ? '1px solid rgba(255, 255, 255, 0.08)'
          : '1px solid rgba(0, 0, 0, 0.08)',
        paddingTop: '3px',
        paddingBottom: '5px',
        marginBottom: '2px',
      },
      '.cm-todo-task-line.cm-todo-task-line-has-subline': {
        borderBottom: 'none',
        paddingBottom: '1px',
        marginBottom: '0px',
      },
      '.cm-todo-subline': {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '3px 2px',
        padding: '2px 2px 5px 2px',
        marginBottom: '2px',
        fontSize: '0.8em',
        lineHeight: '1.45',
        fontVariantNumeric: 'tabular-nums',
        color: theme.textSecondary,
        borderBottom: isDark
          ? '1px solid rgba(255, 255, 255, 0.08)'
          : '1px solid rgba(0, 0, 0, 0.08)',
        cursor: 'pointer',
        userSelect: 'none',
      },
      '.cm-todo-subline-closed': {
        opacity: '0.52',
      },
      '.cm-todo-subline-hidden': {
        opacity: '0.62',
      },
      '.cm-todo-subline-sep': {
        opacity: '0.5',
        padding: '0 4px',
      },
      '.cm-todo-subline-item': {
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      },
      '.cm-todo-subdate-token': {
        display: 'inline-block',
      },
      '.cm-todo-subdate-token-muted': {
        color: theme.textSecondary,
        fontWeight: '600',
        backgroundColor: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.10)',
        padding: '1px 5px',
        borderRadius: '4px',
      },
      '.cm-todo-subdate-hint': {
        opacity: '0.88',
      },
      '.cm-todo-subdate-hint-overdue': {
        color: isDark ? '#f87171' : '#b91c1c',
        fontWeight: '600',
        opacity: '1',
      },
      '.cm-todo-done-line': {
        opacity: '0.52',
        textDecoration: 'line-through',
      },
      '.cm-todo-done-mark': {
        color: '#10b981',
        fontWeight: '700',
        textDecoration: 'none',
      },
      '.cm-todo-cancelled-line': {
        opacity: '0.52',
        textDecoration: 'line-through',
      },
      '.cm-todo-cancelled-mark': {
        color: isDark ? '#fb7185' : '#e11d48',
        fontWeight: '700',
        textDecoration: 'none',
      },
      '.cm-todo-cancelled-tag': {
        color: isDark ? '#fb7185' : '#e11d48',
        fontWeight: '700',
        backgroundColor: isDark ? 'rgba(244, 63, 94, 0.16)' : 'rgba(225, 29, 72, 0.12)',
        padding: '1px 5px',
        borderRadius: '4px',
        textDecoration: 'none',
      },
      // Multi-select bulk triage classes
      '.cm-todo-selectable-line': {
        cursor: 'pointer',
        userSelect: 'none',
      },
      '.cm-todo-selected-line': {
        backgroundColor: theme.accentTonal,
        boxShadow: `inset 3px 0 0 ${theme.accent}`,
      },
      '.cm-todo-subline-selected': {
        backgroundColor: theme.accentTonal,
        boxShadow: `inset 3px 0 0 ${theme.accent}`,
        borderBottomColor: theme.accent,
      },
      '.cm-todo-select-box': {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '16px',
        height: '16px',
        marginRight: '8px',
        verticalAlign: '-2px',
        borderRadius: '2px',
        border: `1.5px solid ${theme.textSecondary}`,
        backgroundColor: 'transparent',
        color: theme.accentForeground,
        cursor: 'pointer',
        padding: '0',
        userSelect: 'none',
        flexShrink: '0',
      },
      '.cm-todo-select-box-checked': {
        borderColor: theme.accent,
        backgroundColor: theme.accent,
      },
      // AST list markers (-, *, +, 1.) and fenced code block styling
      '.cm-list-marker': {
        color: theme.syntax.listMarker,
        fontWeight: '600',
      },
      '.cm-list-marker > span': {
        color: 'inherit',
        fontWeight: 'inherit',
      },
      '.cm-task-marker > span': {
        color: 'inherit',
      },
      '.cm-line.cm-fenced-code-line': {
        backgroundColor: theme.codeBg,
      },
      '.cm-fenced-code-text, .cm-fenced-code-text > span': {
        color: theme.textPrimary,
        backgroundColor: 'transparent',
        padding: '0',
        borderRadius: '0',
      },
      '.cm-fenced-code-meta, .cm-fenced-code-meta > span': {
        color: theme.textSecondary,
        backgroundColor: 'transparent',
        padding: '0',
      },
      // Markdown extended checkbox state tokens
      '.cm-task-marker': {
        fontFamily: getFontFamilyCss('monospace'),
        fontWeight: '700',
        borderRadius: '2px',
        padding: '0 3px',
        cursor: 'pointer',
      },
      '.cm-task-marker-unchecked': {
        color: isDark ? '#94a3b8' : '#475569',
        backgroundColor: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.10)',
      },
      '.cm-task-marker-checked': {
        color: isDark ? '#34d399' : '#059669',
        backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : 'rgba(16, 185, 129, 0.14)',
      },
      '.cm-task-marker-in-progress': {
        color: isDark ? '#818cf8' : '#4f46e5',
        backgroundColor: isDark ? 'rgba(99, 102, 241, 0.22)' : 'rgba(79, 70, 229, 0.14)',
      },
      '.cm-task-marker-deferred': {
        color: isDark ? '#fbbf24' : '#b45309',
        backgroundColor: isDark ? 'rgba(245, 158, 11, 0.22)' : 'rgba(245, 158, 11, 0.15)',
      },
      '.cm-task-marker-scheduled': {
        color: isDark ? '#38bdf8' : '#0369a1',
        backgroundColor: isDark ? 'rgba(14, 165, 233, 0.22)' : 'rgba(2, 132, 199, 0.14)',
      },
      '.cm-task-marker-cancelled': {
        color: isDark ? '#fb7185' : '#e11d48',
        backgroundColor: isDark ? 'rgba(244, 63, 94, 0.20)' : 'rgba(225, 29, 72, 0.12)',
      },
      '.cm-task-body-cancelled': {
        textDecoration: 'line-through',
        opacity: '0.56',
      },
      '.cm-task-body-checked': {
        opacity: '0.68',
      },
      '.cm-task-admonition': {
        fontFamily: getFontFamilyCss('monospace'),
        fontWeight: '700',
        borderRadius: '2px',
        padding: '0 4px',
        cursor: 'pointer',
      },
      '.cm-task-admonition-important': {
        color: isDark ? '#f87171' : '#dc2626',
        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.20)' : 'rgba(220, 38, 38, 0.12)',
      },
      '.cm-task-admonition-priority': {
        color: isDark ? '#facc15' : '#a16207',
        backgroundColor: isDark ? 'rgba(234, 179, 8, 0.20)' : 'rgba(202, 138, 4, 0.14)',
      },
      '.cm-task-admonition-question': {
        color: isDark ? '#c084fc' : '#9333ea',
        backgroundColor: isDark ? 'rgba(168, 85, 247, 0.20)' : 'rgba(147, 51, 234, 0.12)',
      },
      '.cm-task-admonition-quote': {
        color: isDark ? '#94a3b8' : '#475569',
        backgroundColor: isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(100, 116, 139, 0.12)',
      },
      '.cm-daily-reminder': {
        fontFamily: getFontFamilyCss('monospace'),
        fontWeight: '600',
        fontVariantNumeric: 'tabular-nums',
        color: theme.accent,
        backgroundColor: theme.accentTonal,
        borderRadius: '2px',
        padding: '0 4px',
        borderBottom: `1px solid ${theme.accent}`,
      },
    },
    { dark: isDark }
  );
}

export function createMarkdownHighlightStyleSpecs(theme: ThemeDefinition) {
  const { syntax } = theme;

  return [
    { tag: tags.meta, color: theme.textSecondary },
    { tag: tags.processingInstruction, color: theme.textSecondary },
    { tag: tags.contentSeparator, color: theme.textSecondary },
    { tag: tags.labelName, color: theme.textSecondary },
    { tag: tags.heading, color: syntax.heading, fontWeight: '700' },
    { tag: tags.heading1, color: syntax.heading, fontWeight: '800', fontSize: '1.25em' },
    { tag: tags.heading2, color: syntax.heading, fontWeight: '750', fontSize: '1.15em' },
    { tag: tags.heading3, color: syntax.heading, fontWeight: '700', fontSize: '1.06em' },
    { tag: tags.heading4, color: syntax.heading, fontWeight: '650' },
    { tag: tags.heading5, color: syntax.heading, fontWeight: '600' },
    { tag: tags.heading6, color: syntax.heading, fontWeight: '600' },
    { tag: tags.quote, color: syntax.quote, fontStyle: 'italic' },
    { tag: tags.strong, fontWeight: '700', color: syntax.bold },
    { tag: tags.emphasis, fontStyle: 'italic', color: syntax.italic },
    { tag: tags.strikethrough, textDecoration: 'line-through', opacity: '0.65' },
    { tag: tags.link, color: syntax.link, textDecoration: 'underline' },
    { tag: tags.url, color: syntax.link, textDecoration: 'underline' },
    {
      tag: tags.monospace,
      color: syntax.inlineCode,
      backgroundColor: syntax.inlineCodeBg,
      borderRadius: '3px',
      padding: '1px 4px',
    },
    { tag: tags.keyword, color: syntax.keyword, fontWeight: '600' },
    { tag: tags.string, color: syntax.string },
    { tag: tags.number, color: syntax.number },
    { tag: tags.bool, color: syntax.number },
    { tag: tags.comment, color: syntax.comment, fontStyle: 'italic' },
  ];
}

export function createMarkdownHighlightStyle(theme: ThemeDefinition) {
  return syntaxHighlighting(HighlightStyle.define(createMarkdownHighlightStyleSpecs(theme)));
}
