export type ShortcutCategory = 'formatting' | 'headings' | 'lists' | 'view' | 'workspace';

export type ShortcutId =
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'code'
  | 'codeBlock'
  | 'link'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'clearHeading'
  | 'checklist'
  | 'bulletList'
  | 'numberedList'
  | 'quote'
  | 'indent'
  | 'outdent'
  | 'moveUp'
  | 'moveDown'
  | 'splitPreview'
  | 'togglePreview'
  | 'formatNote'
  | 'find'
  | 'replace'
  | 'save'
  | 'undo'
  | 'redo'
  | 'quickSwitcher'
  | 'keyboardShortcuts'
  | 'navigateBack'
  | 'navigateForward';

export interface ShortcutEntry {
  id: ShortcutId;
  label: string;
  description: string;
  category: ShortcutCategory;
  chords: string[];
  aliases?: string[];
}

export const SHORTCUT_CATEGORY_META: Array<{ id: ShortcutCategory; label: string }> = [
  { id: 'formatting', label: 'Inline Formatting & Code' },
  { id: 'headings', label: 'Headings & Structure' },
  { id: 'lists', label: 'Lists, Checkboxes & Indent' },
  { id: 'view', label: 'View & Document' },
  { id: 'workspace', label: 'Workspace Navigation' },
];

export const KEYBOARD_SHORTCUTS: ShortcutEntry[] = [
  {
    id: 'bold',
    label: 'Bold',
    description: 'Wrap or unwrap selection with **bold** markers',
    category: 'formatting',
    chords: ['Mod-b'],
    aliases: ['strong', 'emphasis', 'asterisk'],
  },
  {
    id: 'italic',
    label: 'Italic',
    description: 'Wrap or unwrap selection with _italic_ markers',
    category: 'formatting',
    chords: ['Mod-i'],
    aliases: ['emphasis', 'slant', 'underscore'],
  },
  {
    id: 'strikethrough',
    label: 'Strikethrough',
    description: 'Wrap or unwrap selection with ~~strikethrough~~ markers',
    category: 'formatting',
    chords: ['Mod-Shift-x'],
    aliases: ['strike', 'tilde', 'cross out'],
  },
  {
    id: 'code',
    label: 'Inline Code',
    description: 'Wrap or unwrap selection with inline `code` backticks',
    category: 'formatting',
    chords: ['Mod-e'],
    aliases: ['backtick', 'monospace', 'snippet'],
  },
  {
    id: 'codeBlock',
    label: 'Fenced Code Block',
    description: 'Wrap selection or insert a fenced ``` code block',
    category: 'formatting',
    chords: ['Mod-Alt-c'],
    aliases: ['fence', 'pre', 'syntax highlight', 'javascript', 'python'],
  },
  {
    id: 'link',
    label: 'Insert Hyperlink',
    description: 'Format selection as [link title](url) and focus the URL',
    category: 'formatting',
    chords: ['Mod-Shift-k'],
    aliases: ['url', 'href', 'hyperlink', 'anchor'],
  },
  {
    id: 'h1',
    label: 'Heading 1',
    description: 'Set or toggle # Heading 1 on current lines',
    category: 'headings',
    chords: ['Mod-Alt-1'],
    aliases: ['h1', 'title', 'header'],
  },
  {
    id: 'h2',
    label: 'Heading 2',
    description: 'Set or toggle ## Heading 2 on current lines',
    category: 'headings',
    chords: ['Mod-Alt-2'],
    aliases: ['h2', 'section', 'header'],
  },
  {
    id: 'h3',
    label: 'Heading 3',
    description: 'Set or toggle ### Heading 3 on current lines',
    category: 'headings',
    chords: ['Mod-Alt-3'],
    aliases: ['h3', 'subsection', 'header'],
  },
  {
    id: 'h4',
    label: 'Heading 4',
    description: 'Set or toggle #### Heading 4 on current lines',
    category: 'headings',
    chords: ['Mod-Alt-4'],
    aliases: ['h4', 'header'],
  },
  {
    id: 'h5',
    label: 'Heading 5',
    description: 'Set or toggle ##### Heading 5 on current lines',
    category: 'headings',
    chords: ['Mod-Alt-5'],
    aliases: ['h5', 'header'],
  },
  {
    id: 'h6',
    label: 'Heading 6',
    description: 'Set or toggle ###### Heading 6 on current lines',
    category: 'headings',
    chords: ['Mod-Alt-6'],
    aliases: ['h6', 'header'],
  },
  {
    id: 'clearHeading',
    label: 'Clear Heading',
    description: 'Remove heading # markers back to plain paragraph text',
    category: 'headings',
    chords: ['Mod-Alt-0'],
    aliases: ['paragraph', 'normal text', 'plain', 'unheading'],
  },
  {
    id: 'checklist',
    label: 'Toggle / Cycle Checklist',
    description: 'Cycle bullet, unchecked (- [ ]), checked (- [x]), and plain line',
    category: 'lists',
    chords: ['Mod-Enter'],
    aliases: ['checkbox', 'task', 'todo', 'check', 'done'],
  },
  {
    id: 'bulletList',
    label: 'Bullet List',
    description: 'Toggle unordered - list prefix across selected lines',
    category: 'lists',
    chords: ['Mod-Shift-8'],
    aliases: ['unordered', 'dash', 'ul'],
  },
  {
    id: 'numberedList',
    label: 'Numbered List',
    description: 'Toggle ordered 1. list numbering across selected lines',
    category: 'lists',
    chords: ['Mod-Shift-7'],
    aliases: ['ordered', 'ol', 'digits'],
  },
  {
    id: 'quote',
    label: 'Blockquote',
    description: 'Toggle > blockquote prefix across selected lines',
    category: 'lists',
    chords: ['Mod-Shift-.'],
    aliases: ['blockquote', 'cite', 'callout'],
  },
  {
    id: 'indent',
    label: 'Indent Line / Item',
    description: 'Indent active lines using configured width (spaces or tab)',
    category: 'lists',
    chords: ['Tab', 'Mod-]'],
    aliases: ['nest', 'sublist', 'tab'],
  },
  {
    id: 'outdent',
    label: 'Outdent Line / Sublist',
    description:
      'Outdent active lines and nested sublists automatically (configurable in Settings)',
    category: 'lists',
    chords: ['Shift-Tab', 'Mod-['],
    aliases: ['unindent', 'dedent', 'promote', 'sublist'],
  },
  {
    id: 'moveUp',
    label: 'Move Line Up',
    description: 'Move current line or selected block up one line',
    category: 'lists',
    chords: ['Alt-ArrowUp'],
    aliases: ['reorder', 'swap up'],
  },
  {
    id: 'moveDown',
    label: 'Move Line Down',
    description: 'Move current line or selected block down one line',
    category: 'lists',
    chords: ['Alt-ArrowDown'],
    aliases: ['reorder', 'swap down'],
  },
  {
    id: 'splitPreview',
    label: 'Toggle Split Preview',
    description: 'Show or hide live side-by-side Markdown preview',
    category: 'view',
    chords: ['Mod-\\'],
    aliases: ['side by side', 'columns', 'pane'],
  },
  {
    id: 'togglePreview',
    label: 'Toggle Reading Preview',
    description: 'Switch between source Markdown editor and reading preview',
    category: 'view',
    chords: ['Mod-Alt-p'],
    aliases: ['read', 'render', 'edit mode'],
  },
  {
    id: 'formatNote',
    label: 'Format Note (Prettier)',
    description: 'Clean up headings, spacing, tables, and lists with Prettier',
    category: 'view',
    chords: ['Mod-Shift-f'],
    aliases: ['prettier', 'beautify', 'tidy'],
  },
  {
    id: 'find',
    label: 'Find in Note',
    description: 'Open in-note search bar',
    category: 'view',
    chords: ['Mod-f'],
    aliases: ['search'],
  },
  {
    id: 'replace',
    label: 'Find & Replace',
    description: 'Open in-note search and replace bar',
    category: 'view',
    chords: ['Mod-h'],
    aliases: ['substitute'],
  },
  {
    id: 'save',
    label: 'Save to Disk',
    description: 'Flush pending changes and write note to linked folder or disk',
    category: 'view',
    chords: ['Mod-s'],
    aliases: ['write', 'export'],
  },
  {
    id: 'undo',
    label: 'Undo',
    description: 'Step backward through editor edit history',
    category: 'view',
    chords: ['Mod-z'],
  },
  {
    id: 'redo',
    label: 'Redo',
    description: 'Step forward through editor edit history',
    category: 'view',
    chords: ['Mod-y', 'Mod-Shift-z'],
  },
  {
    id: 'quickSwitcher',
    label: 'Fast Switcher & Commands',
    description: 'Search files, note text, or > workspace commands globally',
    category: 'workspace',
    chords: ['Mod-p', 'Mod-k'],
    aliases: ['palette', 'jump', 'open note'],
  },
  {
    id: 'keyboardShortcuts',
    label: 'Keyboard Shortcuts',
    description: 'Open or close this searchable keyboard shortcuts reference',
    category: 'workspace',
    chords: ['Mod-/', 'F1'],
    aliases: ['help', 'keybinds', 'cheatsheet', 'hotkeys'],
  },
  {
    id: 'navigateBack',
    label: 'Navigate Back',
    description: 'Step backward through recently visited notes and headings',
    category: 'workspace',
    chords: ['Alt-ArrowLeft'],
    aliases: ['history', 'previous', 'backlink'],
  },
  {
    id: 'navigateForward',
    label: 'Navigate Forward',
    description: 'Step forward through note navigation history',
    category: 'workspace',
    chords: ['Alt-ArrowRight'],
    aliases: ['history', 'next'],
  },
];

const SHORTCUT_BY_ID = new Map<ShortcutId, ShortcutEntry>(
  KEYBOARD_SHORTCUTS.map((entry) => [entry.id, entry])
);

export function isApplePlatform(platformHint?: string): boolean {
  if (typeof platformHint === 'string') {
    return /mac|iphone|ipad|ipod/i.test(platformHint);
  }
  if (typeof navigator !== 'undefined') {
    const navPlatform =
      (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
        ?.platform ||
      navigator.platform ||
      navigator.userAgent ||
      '';
    return /mac|iphone|ipad|ipod/i.test(navPlatform);
  }
  return false;
}

function formatKeyToken(token: string, isApple: boolean): string {
  switch (token) {
    case 'Mod':
      return isApple ? '⌘' : 'Ctrl';
    case 'Shift':
      return isApple ? '⇧' : 'Shift';
    case 'Alt':
      return isApple ? '⌥' : 'Alt';
    case 'Ctrl':
      return isApple ? '⌃' : 'Ctrl';
    case 'Enter':
      return isApple ? '↩' : 'Enter';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Tab':
      return isApple ? '⇥' : 'Tab';
    case 'Escape':
      return 'Esc';
    default:
      return token.length === 1 && /[a-z]/.test(token) ? token.toUpperCase() : token;
  }
}

export function formatChordKeycaps(chord: string, isApple: boolean = isApplePlatform()): string[] {
  return chord
    .split('-')
    .filter(Boolean)
    .map((part) => formatKeyToken(part, isApple));
}

function formatChordDisplay(chord: string, isApple: boolean = isApplePlatform()): string {
  const parts = formatChordKeycaps(chord, isApple);
  return isApple ? parts.join('') : parts.join('+');
}

export function getPrimaryShortcutDisplay(
  id: ShortcutId,
  isApple: boolean = isApplePlatform()
): string | null {
  const entry = SHORTCUT_BY_ID.get(id);
  if (!entry || entry.chords.length === 0) return null;
  return formatChordDisplay(entry.chords[0], isApple);
}

export function getShortcutTooltip(
  id: ShortcutId,
  baseLabel: string,
  isApple: boolean = isApplePlatform()
): string {
  const entry = SHORTCUT_BY_ID.get(id);
  if (!entry || entry.chords.length === 0) return baseLabel;
  const formatted = entry.chords.map((c) => formatChordDisplay(c, isApple)).join(' / ');
  return `${baseLabel} · ${formatted}`;
}

export function filterShortcutEntries(
  rawQuery: string,
  entries: ShortcutEntry[] = KEYBOARD_SHORTCUTS,
  isApple: boolean = isApplePlatform()
): ShortcutEntry[] {
  const tokens = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return entries;

  const categoryLabels = new Map(SHORTCUT_CATEGORY_META.map((c) => [c.id, c.label]));

  return entries.filter((entry) => {
    const keyText = entry.chords
      .flatMap((c) => [c, formatChordDisplay(c, isApple), formatChordDisplay(c, false)])
      .join(' ');
    const hay = [
      entry.label,
      entry.description,
      categoryLabels.get(entry.category) || '',
      entry.aliases?.join(' ') || '',
      keyText,
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((tok) => hay.includes(tok));
  });
}

/**
 * Matches global desktop/web keyboard shortcuts (`Mod-\`, `Mod-Alt-P`, `Mod-/`, `F1`)
 * safely across browser keyboard layouts and Apple/Windows/Linux platforms.
 */
export function matchGlobalWorkspaceShortcut(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>
):
  | 'quickSwitcher'
  | 'splitPreview'
  | 'togglePreview'
  | 'keyboardShortcuts'
  | 'navigateBack'
  | 'navigateForward'
  | null {
  if (e.key === 'F1' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
    return 'keyboardShortcuts';
  }

  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    if (e.key === 'ArrowLeft') {
      return 'navigateBack';
    }
    if (e.key === 'ArrowRight') {
      return 'navigateForward';
    }
  }

  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return null;

  const lowerKey = e.key.toLowerCase();

  if (!e.shiftKey && !e.altKey) {
    if (lowerKey === 'p' || lowerKey === 'k') {
      return 'quickSwitcher';
    }
    if (e.key === '\\' || e.code === 'Backslash') {
      return 'splitPreview';
    }
    if (e.key === '/' || e.code === 'Slash') {
      return 'keyboardShortcuts';
    }
  }

  if (e.altKey && !e.shiftKey && (lowerKey === 'p' || e.code === 'KeyP')) {
    return 'togglePreview';
  }

  return null;
}
