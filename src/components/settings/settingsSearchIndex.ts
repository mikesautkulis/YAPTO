export type SettingsCategoryId =
  'look' | 'editor' | 'tasks' | 'daily' | 'capture' | 'sync' | 'files' | 'about';

export type DailyNotesSubTab = 'format' | 'calendar' | 'reminders';

export const ALL_SETTINGS_CATEGORY_IDS: SettingsCategoryId[] = [
  'look',
  'editor',
  'tasks',
  'daily',
  'capture',
  'sync',
  'files',
  'about',
];

export interface SettingsCategoryTarget {
  category: SettingsCategoryId;
  dailyTab?: DailyNotesSubTab;
}

export const CATEGORY_ALIAS_MAP: Record<string, SettingsCategoryTarget> = {
  look: { category: 'look' },
  appearance: { category: 'look' },
  theme: { category: 'look' },
  typography: { category: 'look' },
  bottomNav: { category: 'look' },
  editor: { category: 'editor' },
  csv: { category: 'editor' },
  formatting: { category: 'editor' },
  spellcheck: { category: 'editor' },
  markdownBar: { category: 'editor' },
  toolbarsAndTasks: { category: 'editor' },
  helperBars: { category: 'editor' },
  tasks: { category: 'tasks' },
  tags: { category: 'tasks' },
  todo: { category: 'tasks' },
  todoBar: { category: 'tasks' },
  daily: { category: 'daily', dailyTab: 'format' },
  dailyNotes: { category: 'daily', dailyTab: 'format' },
  dailyReview: { category: 'daily', dailyTab: 'format' },
  dailyCalendar: { category: 'daily', dailyTab: 'calendar' },
  dailyReminders: { category: 'daily', dailyTab: 'reminders' },
  capture: { category: 'capture' },
  quickAdd: { category: 'capture' },
  notifications: { category: 'capture' },
  pwa: { category: 'capture' },
  sync: { category: 'sync' },
  syncAndBackup: { category: 'sync' },
  cloudSync: { category: 'sync' },
  backup: { category: 'sync' },
  files: { category: 'files' },
  workspace: { category: 'files' },
  corePaths: { category: 'files' },
  newNote: { category: 'files' },
  templates: { category: 'files' },
  snapshots: { category: 'files' },
  about: { category: 'about' },
};

export function resolveSettingsCategoryTarget(rawId: string): SettingsCategoryTarget {
  if (rawId in CATEGORY_ALIAS_MAP) {
    return CATEGORY_ALIAS_MAP[rawId];
  }
  if (ALL_SETTINGS_CATEGORY_IDS.includes(rawId as SettingsCategoryId)) {
    return { category: rawId as SettingsCategoryId };
  }
  return { category: 'look' };
}

export interface SettingsSubSectionIndex {
  label: string;
  keywords: string[];
  dailyTab?: DailyNotesSubTab;
}

export interface SettingsCategoryIndexEntry {
  id: SettingsCategoryId;
  title: string;
  keywords: string[];
  subSections: SettingsSubSectionIndex[];
}

export const SETTINGS_SEARCH_INDEX: Record<SettingsCategoryId, SettingsCategoryIndexEntry> = {
  look: {
    id: 'look',
    title: 'Look',
    keywords: [
      'look',
      'appearance',
      'theme',
      'color',
      'dark',
      'light',
      'auto',
      'system',
      'adaptive',
      'brightness',
      'low-light',
      'night',
      'font',
      'size',
      'typography',
      'icon',
      'bottom nav',
      'catppuccin',
      'mocha',
      'latte',
      'amoled',
      'pure white',
      'tokyo',
      'gruvbox',
      'material',
      'one dark',
      'one light',
      'dracula',
      'nord',
      'solarized',
      'github',
      'vscode',
    ],
    subSections: [
      {
        label: 'Theme & Palette',
        keywords: [
          'theme',
          'palette',
          'dark',
          'light',
          'auto',
          'follow system',
          'daytime',
          'low-light',
          'adaptive',
          'contrast',
          'colors',
          'styling',
        ],
      },
      {
        label: 'App Launcher Icon',
        keywords: [
          'launcher icon',
          'app icon',
          'line-art',
          'transparent',
          'pin shortcut',
          'home screen',
          'favorites',
        ],
      },
      {
        label: 'Typography',
        keywords: ['font', 'size', 'monospace', 'sans', 'serif', 'typography', 'px'],
      },
      {
        label: 'Mobile Bottom Nav',
        keywords: ['bottom nav', 'navigation', 'mobile bar', 'tabs', 'toolbar'],
      },
    ],
  },
  editor: {
    id: 'editor',
    title: 'Editor',
    keywords: [
      'editor',
      'markdown',
      'preview',
      'cursor',
      'indent',
      'csv',
      'tsv',
      'rainbow',
      'format',
      'prettier',
      'lint',
      'markdownlint',
      'spell',
      'dictionary',
      'unlinked',
      'mentions',
      'backlinks',
      'helper bar',
      'toolbar',
    ],
    subSections: [
      {
        label: 'View & Cursor',
        keywords: [
          'edit',
          'preview',
          'markdown view',
          'cursor',
          'remember',
          'indent',
          'spaces',
          'tab',
          'unlinked mentions',
          'mentions',
          'backlinks',
        ],
      },
      {
        label: 'CSV Syntax Highlighting',
        keywords: [
          'csv',
          'tsv',
          'columns',
          'header',
          'highlight',
          'syntax colors',
          'rainbow',
          'color palette',
        ],
      },
      {
        label: 'Formatting & Lint',
        keywords: [
          'prettier',
          'format on save',
          'semantic line breaks',
          'semantic breaks',
          'sentence wrapping',
          'markdownlint',
          'lint',
          'underlines',
          'ctrl+s',
          'sublist',
          'outdent',
        ],
      },
      {
        label: 'Spell Check & Dictionary',
        keywords: [
          'spell',
          'spellcheck',
          'spell check',
          'spelling',
          'dictionary',
          'custom dictionary',
          'suggestions',
          'underline',
          'todo.txt',
          'typo',
          'offline',
        ],
      },
      {
        label: 'Markdown Helper Bar',
        keywords: [
          'markdown bar',
          'helper bar',
          'toolbar',
          'bold',
          'italic',
          'heading',
          'checklist',
          'wiki-link',
          'hashtag',
          'table',
          'template',
          'asset',
          'attach',
          'presets',
        ],
      },
    ],
  },
  tasks: {
    id: 'tasks',
    title: 'Tasks',
    keywords: [
      'tasks',
      'todo',
      'todo.txt',
      'projects',
      'contexts',
      'tags',
      'hidden',
      'h:1',
      'threshold',
      'someday',
      'completion',
      'helper bar',
      'toolbar',
    ],
    subSections: [
      {
        label: 'Tags (+Projects & @Contexts)',
        keywords: ['projects', 'contexts', '+project', '@context', 'tags', 'custom tags'],
      },
      {
        label: 'Default List Visibility',
        keywords: ['hidden', 'h:1', 'threshold', 'future', 't:', 'someday', '(z)', 'visibility'],
      },
      {
        label: 'Completion & Display Mode',
        keywords: [
          'completion behavior',
          'checkbox',
          'auto-archive',
          'move to bottom',
          'in place',
          'display mode',
          'raw editor',
          'structured list',
        ],
      },
      {
        label: 'Task Helper Bar',
        keywords: [
          'todo bar',
          'helper bar',
          'toolbar',
          'priority',
          'due:',
          't:',
          'rec:',
          'recurrence',
          'sort',
          'archive',
          'cancel',
          'presets',
        ],
      },
    ],
  },
  daily: {
    id: 'daily',
    title: 'Daily',
    keywords: [
      'daily',
      'journal',
      'notes',
      'date',
      'heading',
      'today',
      'inbox',
      'section order',
      'reorder',
      'calendar',
      'events',
      'ics',
      'previous days',
      'review',
      'lookback',
      'reminders',
      'postpone',
    ],
    subSections: [
      {
        label: 'Format & Template',
        keywords: [
          'date format',
          'time format',
          'heading level',
          'h1',
          'h2',
          'h3',
          'archive completed',
          'collapse empty',
          'prepend',
          'append',
          'starter',
          'template',
          'recurring',
          'weekdays',
          'weekends',
          'today',
          'section order',
          'reorder',
          'headings',
          'inbox',
          'previous days',
          'lookback',
          'review',
          'window',
          'days',
          'auto migrate',
          'scheduled',
          '[<]',
          'todo.txt',
          '{{recurring}}',
          '{{date}}',
          '{{time}}',
        ],
        dailyTab: 'format',
      },
      {
        label: 'Calendar Events',
        keywords: [
          'calendar',
          'events',
          'ics',
          'all-day',
          'all day',
          'schedule',
          'import',
          'auto-import',
          'location',
          'subheading',
          'pto',
        ],
        dailyTab: 'calendar',
      },
      {
        label: 'Reminders',
        keywords: [
          'reminder',
          'reminders',
          '@1300',
          '@13:00',
          '@1:00pm',
          'alarm',
          'exact alarm',
          'snooze',
          'quiet hours',
          'postpone',
          'early alert',
          'notification',
          'upcoming',
          'admonition',
        ],
        dailyTab: 'reminders',
      },
    ],
  },
  capture: {
    id: 'capture',
    title: 'Capture',
    keywords: [
      'capture',
      'quick add',
      'notification',
      'tray',
      'tile',
      'shortcut',
      'pwa',
      'install',
      'pin',
    ],
    subSections: [
      {
        label: 'Quick Add (+) Behavior',
        keywords: [
          'quick add',
          'insertion',
          'position',
          'auto-close',
          'keep open',
          'submit',
          'daily notes',
          'todo.txt',
        ],
      },
      {
        label: 'Notification Tray Capture',
        keywords: [
          'notification',
          'pin',
          're-pin',
          'lock screen',
          'inline reply',
          'tray',
          'permission',
          'retry',
        ],
      },
      {
        label: 'Android Tile & Home Shortcuts',
        keywords: [
          'quick tile',
          'quick settings',
          'tile',
          'shade',
          'capture tile',
          'android tile',
          'unlock',
          'shortcut',
          'daily notes',
        ],
      },
      {
        label: 'Install App (PWA)',
        keywords: ['pwa', 'install', 'install app', 'home screen', 'offline'],
      },
    ],
  },
  sync: {
    id: 'sync',
    title: 'Sync',
    keywords: [
      'sync',
      'github',
      'cloud',
      'backup',
      'restore',
      'export',
      'import',
      '.zip',
      '.json',
      'guide',
    ],
    subSections: [
      {
        label: 'GitHub Repository Sync',
        keywords: ['github', 'repo', 'branch', 'conflict', 'publish guide', 'env'],
      },
      {
        label: 'Local Export & Restore',
        keywords: ['zip', 'json', 'download', 'export', 'import', 'restore', 'archive'],
      },
    ],
  },
  files: {
    id: 'files',
    title: 'Files',
    keywords: [
      'files',
      'workspace',
      'folder',
      'directory',
      'saf',
      'fsa',
      'storage',
      'auto-write',
      'paths',
      'new note',
      'templates',
      'assets',
      'snapshots',
      'launch',
    ],
    subSections: [
      {
        label: 'Notebook Folder (Local Disk)',
        keywords: ['folder', 'directory', 'saf', 'unlink', 'reload', 'permission', 'auto-write'],
      },
      {
        label: 'Core Document Paths',
        keywords: ['path', 'todo.txt', 'done.txt', 'daily-notes.md', 'archive', 'subdirectory'],
      },
      {
        label: 'New Note Creation (+)',
        keywords: [
          'new note',
          'filename',
          'extension',
          '.md',
          '.txt',
          'dialog',
          'instant',
          'YYYY-MM-DD',
        ],
      },
      {
        label: 'Offline Templates, Assets & Snapshots',
        keywords: [
          'templates',
          '/Templates',
          'snippets',
          '{{cursor}}',
          'assets',
          '/assets',
          'snapshots',
          'version history',
          '.yapto',
          'revisions',
        ],
      },
      {
        label: 'Startup Launch Screen',
        keywords: ['launch', 'startup', 'default screen', 'today', 'todo.txt', 'last opened'],
      },
    ],
  },
  about: {
    id: 'about',
    title: 'About',
    keywords: [
      'about',
      'yapto',
      'readme',
      'quick start',
      'changelog',
      "what's new",
      'whats new',
      'release notes',
      'updates',
      'version',
      'documentation',
      'user guide',
      'github',
      'project',
      'license',
      'plain text',
      'formats',
      'wiki-links',
      'extensions',
      'html',
      'pdf',
    ],
    subSections: [
      {
        label: "What's New & Changelog",
        keywords: [
          'changelog',
          "what's new",
          'whats new',
          'release notes',
          'updates',
          'version',
          'history',
        ],
      },
      {
        label: 'README & Quick Start',
        keywords: ['readme', 'quick start', 'user guide', 'documentation', 'github', 'project'],
      },
      {
        label: 'Formats & Capabilities',
        keywords: ['.md', '.txt', '.csv', 'todo.txt', 'markdownlint', 'prettier', 'html', 'pdf'],
      },
    ],
  },
};

export interface CategorySearchMatchResult {
  matches: boolean;
  matchedSubLabels: string[];
  suggestedDailyTab?: DailyNotesSubTab;
}

export function matchSettingsCategory(
  id: SettingsCategoryId,
  rawQuery: string,
  extraSummary = ''
): CategorySearchMatchResult {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return { matches: true, matchedSubLabels: [] };
  }

  const tokens = query.split(/\s+/).filter(Boolean);
  const entry = SETTINGS_SEARCH_INDEX[id];

  const categoryHaystack = [
    entry.title,
    extraSummary,
    ...entry.keywords,
    ...entry.subSections.flatMap((sub) => [sub.label, ...sub.keywords]),
  ]
    .join(' ')
    .toLowerCase();

  const allTokensMatch = tokens.every((tok) => categoryHaystack.includes(tok));
  if (!allTokensMatch) {
    return { matches: false, matchedSubLabels: [] };
  }

  const matchedSubs = entry.subSections.filter((sub) => {
    const subHaystack = [sub.label, ...sub.keywords].join(' ').toLowerCase();
    return tokens.some((tok) => subHaystack.includes(tok));
  });

  const suggestedDailyTab = matchedSubs.find((s) => s.dailyTab)?.dailyTab;

  return {
    matches: true,
    matchedSubLabels: matchedSubs.map((s) => s.label),
    suggestedDailyTab,
  };
}
