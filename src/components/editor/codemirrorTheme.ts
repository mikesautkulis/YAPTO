import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { csvHeaderTag, csvRainbowTags, getCsvRainbowPalette } from '../../utils/csvLanguage';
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

export function createEditorThemeStyles(
  theme: ThemeDefinition,
  fontSize: number,
  fontFamily: 'monospace' | 'sans' | 'serif'
) {
  const isDark = theme.type === 'dark';
  const fontCss = getFontFamilyCss(fontFamily);
  const effectiveFontSize = getEffectiveFontSize(fontSize);

  return {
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
      width: '20px',
      paddingLeft: '2px',
      paddingRight: '2px',
    },
    '.cm-foldGutter .cm-gutterElement': {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: 'pointer',
      color: theme.textSecondary,
      transition: 'opacity 0.15s ease, color 0.15s ease',
    },
    '.cm-foldGutter .cm-gutterElement .cm-foldChevron': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '16px',
      height: '16px',
      opacity: '0.55',
      transition: 'opacity 0.15s ease, color 0.15s ease',
    },
    '.cm-foldGutter .cm-gutterElement .cm-foldChevron-closed': {
      opacity: '0.95',
      color: theme.accent,
    },
    '.cm-foldGutter .cm-gutterElement:hover .cm-foldChevron': {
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
      outline: isDark ? '1px solid rgba(250, 204, 21, 0.45)' : '1px solid rgba(202, 138, 4, 0.45)',
      borderRadius: '2px',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: theme.accentTonal,
      outline: `1px solid ${theme.accent}`,
      borderRadius: '2px',
    },
    // Wiki-links & internal Markdown note links styling
    '.cm-wikilink': {
      color: theme.syntax.link,
      textDecoration: 'underline',
      textDecorationStyle: 'dashed',
      textUnderlineOffset: '3px',
      fontWeight: '600',
      cursor: 'pointer',
    },
    '.cm-mdlink': {
      color: theme.syntax.link,
      textDecoration: 'underline',
      textUnderlineOffset: '3px',
      cursor: 'pointer',
    },
    // Markdown #tag tokens & active navigation match (borderless flat tint)
    '.cm-hashtag': {
      color: theme.syntax.link,
      backgroundColor: theme.accentTonal,
      borderRadius: '3px',
      padding: '0 4px',
      fontWeight: '600',
      cursor: 'pointer',
    },
    '.cm-hashtag-active': {
      textDecoration: 'underline',
      textUnderlineOffset: '3px',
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
    // Todo.txt Syntax classes (AA+ calibrated for both dark low-light and bright daylight themes)
    '.cm-todo-pri-a': {
      color: isDark ? '#f87171' : '#b91c1c',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(248, 113, 113, 0.2)' : 'rgba(185, 28, 28, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-b': {
      color: isDark ? '#fbbf24' : '#92400e',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.2)' : 'rgba(146, 64, 14, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-c': {
      color: isDark ? '#34d399' : '#047857',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.2)' : 'rgba(4, 120, 87, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-d': {
      color: isDark ? '#56ccf2' : '#0369a1',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(86, 204, 242, 0.2)' : 'rgba(3, 105, 161, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-l': {
      color: isDark ? '#a5b4fc' : '#4338ca',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(165, 180, 252, 0.2)' : 'rgba(67, 56, 202, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-w': {
      color: isDark ? '#fdba74' : '#c2410c',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(253, 186, 116, 0.2)' : 'rgba(194, 65, 12, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-z': {
      color: theme.textSecondary,
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(100, 116, 139, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-other': {
      color: isDark ? '#d8b4fe' : '#7e22ce',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(216, 180, 254, 0.18)' : 'rgba(126, 34, 206, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-date': {
      color: isDark ? '#56ccf2' : '#0369a1',
      fontWeight: '600',
      fontVariantNumeric: 'tabular-nums',
    },
    '.cm-todo-project': {
      color: isDark ? '#34d399' : '#047857',
      fontWeight: '600',
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(4, 120, 87, 0.1)',
      padding: '1px 5px',
      borderRadius: '4px',
      cursor: 'pointer',
    },
    '.cm-todo-context': {
      color: isDark ? '#22d3ee' : '#0e7490',
      fontWeight: '600',
      backgroundColor: isDark ? 'rgba(34, 211, 238, 0.14)' : 'rgba(14, 116, 144, 0.1)',
      padding: '1px 5px',
      borderRadius: '4px',
      cursor: 'pointer',
    },
    '.cm-todo-project[data-todo-project]:hover, .cm-todo-context[data-todo-context]:hover': {
      textDecoration: 'underline',
      textUnderlineOffset: '2px',
    },
    '.cm-todo-due': {
      color: isDark ? '#fbbf24' : '#92400e',
      fontWeight: '600',
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(146, 64, 14, 0.1)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-threshold': {
      color: isDark ? '#c084fc' : '#7e22ce',
      fontWeight: '600',
      backgroundColor: isDark ? 'rgba(192, 132, 252, 0.14)' : 'rgba(126, 34, 206, 0.1)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    // Date proximity tiers based on Priority color ramp
    '.cm-todo-date-tier-a': {
      color: isDark ? '#f87171' : '#b91c1c',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(248, 113, 113, 0.22)' : 'rgba(185, 28, 28, 0.14)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-date-tier-a.cm-todo-date-overdue': {
      color: isDark ? '#fca5a5' : '#991b1b',
      fontWeight: '800',
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.3)' : 'rgba(185, 28, 28, 0.2)',
      outline: isDark ? '1px solid rgba(248, 113, 113, 0.55)' : '1px solid rgba(185, 28, 28, 0.45)',
    },
    '.cm-todo-date-tier-b': {
      color: isDark ? '#fbbf24' : '#92400e',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.2)' : 'rgba(146, 64, 14, 0.14)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-date-tier-c': {
      color: isDark ? '#34d399' : '#047857',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.2)' : 'rgba(4, 120, 87, 0.14)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-date-tier-d': {
      color: isDark ? '#56ccf2' : '#0369a1',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(86, 204, 242, 0.2)' : 'rgba(3, 105, 161, 0.14)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-date-tier-e': {
      color: isDark ? '#d8b4fe' : '#7e22ce',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(216, 180, 254, 0.18)' : 'rgba(126, 34, 206, 0.13)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-pri-tag': {
      color: isDark ? '#f472b6' : '#be185d',
      fontWeight: '600',
    },
    '.cm-todo-rec': {
      color: isDark ? '#a5b4fc' : '#4338ca',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(165, 180, 252, 0.18)' : 'rgba(67, 56, 202, 0.11)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-hidden-tag': {
      color: theme.textSecondary,
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(100, 116, 139, 0.12)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-hidden-visible-line': {
      opacity: '0.72',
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
        ? '1px solid rgba(255, 255, 255, 0.12)'
        : '1px solid rgba(0, 0, 0, 0.11)',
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
        ? '1px solid rgba(255, 255, 255, 0.12)'
        : '1px solid rgba(0, 0, 0, 0.11)',
      cursor: 'pointer',
      userSelect: 'none',
    },
    '.cm-todo-subline-closed': {
      opacity: '0.64',
    },
    '.cm-todo-subline-hidden': {
      opacity: '0.72',
    },
    '.cm-todo-subline-sep': {
      opacity: '0.62',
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
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.11)',
      padding: '1px 5px',
      borderRadius: '4px',
    },
    '.cm-todo-subdate-hint': {
      opacity: '0.92',
    },
    '.cm-todo-subdate-hint-overdue': {
      color: isDark ? '#fca5a5' : '#b91c1c',
      fontWeight: '600',
      opacity: '1',
    },
    '.cm-todo-done-line': {
      opacity: '0.64',
      textDecoration: 'line-through',
    },
    '.cm-todo-done-mark': {
      color: isDark ? '#34d399' : '#047857',
      fontWeight: '700',
      textDecoration: 'none',
    },
    '.cm-todo-cancelled-line': {
      opacity: '0.64',
      textDecoration: 'line-through',
    },
    '.cm-todo-cancelled-mark': {
      color: isDark ? '#fda4af' : '#be123c',
      fontWeight: '700',
      textDecoration: 'none',
    },
    '.cm-todo-cancelled-tag': {
      color: isDark ? '#fda4af' : '#be123c',
      fontWeight: '700',
      backgroundColor: isDark ? 'rgba(251, 113, 133, 0.18)' : 'rgba(190, 18, 60, 0.11)',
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
    '.cm-todo-task-checkbox': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '16px',
      height: '16px',
      marginRight: '8px',
      verticalAlign: '-2px',
      borderRadius: '3px',
      border: `1.5px solid ${theme.textSecondary}`,
      backgroundColor: 'transparent',
      color: theme.accentForeground,
      cursor: 'pointer',
      padding: '0',
      userSelect: 'none',
      touchAction: 'manipulation',
      flexShrink: '0',
      transition: 'border-color 120ms ease, background-color 120ms ease',
    },
    '.cm-todo-task-checkbox:hover': {
      borderColor: theme.accent,
    },
    '.cm-todo-task-checkbox:focus': {
      outline: 'none',
    },
    '.cm-todo-task-checkbox-checked': {
      borderColor: theme.accent,
      backgroundColor: theme.accent,
    },
    '.cm-todo-task-checkbox-cancelled': {
      borderColor: theme.textSecondary,
      backgroundColor: 'transparent',
      color: theme.textSecondary,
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
    '.cm-task-marker span:not(.cm-task-marker-glyph)': {
      color: 'inherit',
      textDecoration: 'none !important',
    },
    '.cm-inline-code': {
      backgroundColor: theme.syntax.inlineCodeBg,
      borderRadius: '3px',
      padding: '0 3px',
    },
    '.cm-inline-code > span': {
      backgroundColor: 'transparent',
    },
    '.cm-line.cm-fenced-code-line': {
      backgroundColor: theme.codeBg,
    },
    '.cm-fenced-code-text': {
      color: theme.textPrimary,
    },
    '.cm-fenced-code-text, .cm-fenced-code-text > span': {
      backgroundColor: 'transparent',
      padding: '0',
      borderRadius: '0',
    },
    '.cm-fenced-code-meta, .cm-fenced-code-meta > span': {
      color: theme.textSecondary,
      backgroundColor: 'transparent',
      padding: '0',
    },
    // Markdown task marker tokens (unboxed, three-part syntax: listMarker hyphen, textSecondary brackets, contrasting inner glyph)
    '.cm-task-marker': {
      display: 'inline-block',
      verticalAlign: 'baseline',
      fontFamily: getFontFamilyCss('monospace'),
      fontWeight: '600',
      color: theme.textSecondary,
      textDecoration: 'none !important',
      cursor: 'pointer',
    },
    '.cm-task-marker, .cm-task-marker *': {
      textDecoration: 'none !important',
    },
    '.cm-task-marker-unchecked, .cm-task-marker-checked, .cm-task-marker-in-progress, .cm-task-marker-deferred, .cm-task-marker-scheduled, .cm-task-marker-cancelled':
      {
        color: theme.textSecondary,
      },
    '.cm-task-marker-glyph, .cm-task-marker .cm-task-marker-glyph, .cm-task-marker .cm-task-marker-glyph span':
      {
        display: 'inline-block',
        verticalAlign: 'baseline',
        color: isDark ? '#fbbf24' : '#b45309',
        fontWeight: '700',
        textDecoration: 'none !important',
      },
    '.cm-task-marker-glyph, .cm-task-marker-glyph *': {
      textDecoration: 'none !important',
    },
    '.cm-task-marker-glyph-unchecked, .cm-task-marker .cm-task-marker-glyph-unchecked, .cm-task-marker .cm-task-marker-glyph-unchecked span':
      {
        color: theme.textSecondary,
        fontWeight: '600',
      },
    '.cm-task-body-cancelled': {
      textDecoration: 'line-through',
    },
    '.cm-task-admonition': {
      display: 'inline-block',
      minWidth: '1.15em',
      textAlign: 'center',
      padding: '0 3px',
      borderRadius: '3px',
      fontFamily: getFontFamilyCss('monospace'),
      fontWeight: '700',
      cursor: 'pointer',
    },
    '.cm-task-admonition-important': {
      color: isDark ? '#f87171' : '#b91c1c',
      backgroundColor: isDark ? 'rgba(239, 68, 68, 0.20)' : 'rgba(185, 28, 28, 0.12)',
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
      color: theme.syntax.link,
      backgroundColor: theme.accentTonal,
      borderRadius: '3px',
      padding: '0 4px',
    },
    '.cm-daily-heading-meta': {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      marginLeft: '10px',
      fontSize: '0.72em',
      fontWeight: '500',
      lineHeight: '1.3',
      verticalAlign: 'middle',
      userSelect: 'none',
    },
    '.cm-daily-heading-count': {
      fontFamily: getFontFamilyCss('monospace'),
      fontVariantNumeric: 'tabular-nums',
      fontWeight: '600',
      color: theme.textSecondary,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.05)',
      borderRadius: '3px',
      padding: '1px 6px',
    },
    '.cm-daily-heading-count-complete': {
      color: isDark ? '#34d399' : '#047857',
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.16)' : 'rgba(4, 120, 87, 0.1)',
    },
    '.cm-daily-heading-roll': {
      fontFamily: getFontFamilyCss('sans'),
      fontWeight: '600',
      color: theme.accent,
      backgroundColor: theme.accentTonal,
      border: 'none',
      borderRadius: '3px',
      padding: '1px 7px',
      cursor: 'pointer',
      touchAction: 'manipulation',
      transition: 'filter 120ms ease',
    },
    '.cm-daily-heading-roll:hover': {
      filter: 'brightness(1.1)',
    },
  };
}

function getEditorSpellcheckLang(): string {
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    const trimmed = navigator.language.trim();
    if (trimmed) return trimmed;
  }
  return 'en-US';
}

export const ANDROID_IME_CONTENT_ATTRIBUTES: Record<string, string> = {
  spellcheck: 'true',
  autocorrect: 'on',
  autocapitalize: 'sentences',
  writingsuggestions: 'true',
  inputmode: 'text',
  lang: getEditorSpellcheckLang(),
};

export function createMobileKeyboardExtension(options?: { nativeSpellcheck?: boolean }) {
  if (options?.nativeSpellcheck === false) {
    return EditorView.contentAttributes.of({
      ...ANDROID_IME_CONTENT_ATTRIBUTES,
      spellcheck: 'false',
    });
  }
  return EditorView.contentAttributes.of(ANDROID_IME_CONTENT_ATTRIBUTES);
}

export function createEditorTheme(
  theme: ThemeDefinition,
  fontSize: number,
  fontFamily: 'monospace' | 'sans' | 'serif'
) {
  return EditorView.theme(createEditorThemeStyles(theme, fontSize, fontFamily), {
    dark: theme.type === 'dark',
  });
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
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: tags.link, color: syntax.link, textDecoration: 'underline' },
    { tag: tags.url, color: syntax.link, textDecoration: 'underline' },
    { tag: tags.monospace, color: syntax.inlineCode },
    { tag: tags.keyword, color: syntax.keyword, fontWeight: '600' },
    { tag: tags.string, color: syntax.string },
    { tag: tags.attributeValue, color: syntax.string },
    { tag: tags.number, color: syntax.number },
    { tag: tags.bool, color: syntax.number },
    { tag: tags.null, color: syntax.number },
    { tag: tags.comment, color: syntax.comment, fontStyle: 'italic' },
    { tag: tags.function(tags.variableName), color: syntax.heading },
    { tag: tags.function(tags.propertyName), color: syntax.heading },
    { tag: tags.special(tags.variableName), color: syntax.link, fontWeight: '600' },
    { tag: tags.standard(tags.variableName), color: syntax.link },
    { tag: tags.typeName, color: syntax.bold },
    { tag: tags.className, color: syntax.bold },
    { tag: tags.namespace, color: syntax.bold },
    { tag: tags.tagName, color: syntax.heading },
    { tag: tags.attributeName, color: syntax.bold },
    { tag: tags.propertyName, color: syntax.link },
    { tag: tags.definition(tags.variableName), color: syntax.heading },
    { tag: tags.regexp, color: syntax.inlineCode },
    { tag: tags.escape, color: syntax.inlineCode },
    { tag: tags.macroName, color: theme.textSecondary },
    { tag: tags.operator, color: syntax.quote },
    { tag: tags.punctuation, color: theme.textSecondary },
    { tag: tags.bracket, color: theme.textSecondary },
    { tag: csvHeaderTag, fontWeight: '700' },
    ...csvRainbowTags.map((tag, index) => ({
      tag,
      color: getCsvRainbowPalette(theme.type)[index],
    })),
  ];
}

export function createMarkdownHighlightStyle(theme: ThemeDefinition) {
  return syntaxHighlighting(HighlightStyle.define(createMarkdownHighlightStyleSpecs(theme)));
}
