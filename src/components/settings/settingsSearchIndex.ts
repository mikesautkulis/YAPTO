export type SettingsCategoryId =
  'workspace' | 'appearance' | 'dailyNotes' | 'toolbarsAndTasks' | 'syncAndBackup' | 'about';

export type DailyNotesSubTab = 'format' | 'calendar' | 'reminders';
export type ToolbarsActionTab = 'markdown' | 'todo' | 'bottomNav';

export const ALL_SETTINGS_CATEGORY_IDS: SettingsCategoryId[] = [
  'workspace',
  'appearance',
  'dailyNotes',
  'toolbarsAndTasks',
  'syncAndBackup',
  'about',
];

export const CATEGORY_ALIAS_MAP: Record<
  string,
  {
    category: SettingsCategoryId;
    dailyTab?: DailyNotesSubTab;
    toolbarTab?: ToolbarsActionTab;
  }
> = {
  workspace: { category: 'workspace' },
  corePaths: { category: 'workspace' },
  newNote: { category: 'workspace' },
  appearance: { category: 'appearance' },
  typography: { category: 'appearance' },
  theme: { category: 'appearance' },
  dailyNotes: { category: 'dailyNotes' },
  dailyCalendar: { category: 'dailyNotes', dailyTab: 'calendar' },
  dailyReview: { category: 'dailyNotes', dailyTab: 'format' },
  dailyReminders: { category: 'dailyNotes', dailyTab: 'reminders' },
  toolbarsAndTasks: { category: 'toolbarsAndTasks' },
  helperBars: { category: 'toolbarsAndTasks' },
  quickAdd: { category: 'toolbarsAndTasks' },
  syncAndBackup: { category: 'syncAndBackup' },
  cloudSync: { category: 'syncAndBackup' },
  backup: { category: 'syncAndBackup' },
  about: { category: 'about' },
};

export interface SettingsSubSectionIndex {
  label: string;
  keywords: string[];
  dailyTab?: DailyNotesSubTab;
  toolbarTab?: ToolbarsActionTab;
}

export interface SettingsCategoryIndexEntry {
  id: SettingsCategoryId;
  title: string;
  keywords: string[];
  subSections: SettingsSubSectionIndex[];
}

const SETTINGS_SEARCH_INDEX: Record<SettingsCategoryId, SettingsCategoryIndexEntry> = {
  workspace: {
    id: 'workspace',
    title: 'Workspace & Files',
    keywords: [
      'workspace',
      'folder',
      'directory',
      'saf',
      'fsa',
      'appdata',
      'sync',
      'files',
      'storage',
      'auto-write',
    ],
    subSections: [
      {
        label: 'Notebook Folder',
        keywords: ['folder', 'directory', 'saf', 'unlink', 'reload', 'permission', 'auto-write'],
      },
      {
        label: 'Core Document Paths',
        keywords: ['path', 'todo.txt', 'done.txt', 'daily-notes.md', 'archive', 'subdirectory'],
      },
      {
        label: 'New Note & Startup',
        keywords: [
          'new note',
          'filename',
          'extension',
          '.md',
          '.txt',
          'dialog',
          'instant',
          'launch',
          'startup',
          'default screen',
          'YYYY-MM-DD',
        ],
      },
      {
        label: 'Templates, Assets & Snapshots',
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
    ],
  },
  appearance: {
    id: 'appearance',
    title: 'Editor & Appearance',
    keywords: [
      'editor',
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
        label: 'Editor Behavior',
        keywords: [
          'edit',
          'preview',
          'markdown view',
          'cursor',
          'remember',
          'indent',
          'spaces',
          'tab',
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
    ],
  },
  dailyNotes: {
    id: 'dailyNotes',
    title: 'Daily Notes & Reminders',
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
  toolbarsAndTasks: {
    id: 'toolbarsAndTasks',
    title: 'Toolbars, Tasks & Quick Add',
    keywords: ['toolbars', 'helper bar', 'tasks', 'todo.txt', 'quick add', 'notifications', 'pwa'],
    subSections: [
      {
        label: 'Markdown Helper Bar',
        keywords: [
          'markdown bar',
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
          'prettier',
          'format',
          'presets',
        ],
        toolbarTab: 'markdown',
      },
      {
        label: 'Todo.txt Helper Bar',
        keywords: [
          'todo bar',
          'priority',
          'due:',
          't:',
          'rec:',
          'recurrence',
          'sort',
          'archive',
          'cancel',
        ],
        toolbarTab: 'todo',
      },
      {
        label: 'Mobile Bottom Nav',
        keywords: ['bottom nav', 'navigation', 'mobile bar', 'tabs'],
        toolbarTab: 'bottomNav',
      },
      {
        label: '+Projects & @Contexts',
        keywords: ['projects', 'contexts', '+project', '@context', 'tags', 'custom tags'],
      },
      {
        label: 'Task Visibility',
        keywords: [
          'hidden',
          'h:1',
          'threshold',
          'future',
          't:',
          'completion behavior',
          'auto-archive',
          'move to bottom',
          'in place',
        ],
      },
      {
        label: 'Quick Add & Tray',
        keywords: [
          'quick add',
          'insertion',
          'auto-close',
          'notification',
          'pin',
          'lock screen',
          'inline reply',
          'pwa',
          'install app',
        ],
      },
      {
        label: 'Quick Settings Tile',
        keywords: [
          'quick tile',
          'quick settings',
          'tile',
          'shade',
          'capture tile',
          'android tile',
          'unlock',
        ],
      },
    ],
  },
  syncAndBackup: {
    id: 'syncAndBackup',
    title: 'Sync & Backups',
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
        label: 'GitHub Sync',
        keywords: ['github', 'repo', 'branch', 'conflict', 'publish guide', 'env'],
      },
      {
        label: 'Export & Restore',
        keywords: ['zip', 'json', 'download', 'export', 'import', 'restore', 'archive'],
      },
    ],
  },
  about: {
    id: 'about',
    title: 'About YAPTO',
    keywords: [
      'about',
      'yapto',
      'readme',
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
        label: 'README & GitHub Project',
        keywords: ['readme', 'user guide', 'documentation', 'github', 'project', 'license'],
      },
      {
        label: 'Formats & Capabilities',
        keywords: ['.md', '.txt', 'todo.txt', 'markdownlint', 'prettier', 'html', 'pdf'],
      },
    ],
  },
};

export interface CategorySearchMatchResult {
  matches: boolean;
  matchedSubLabels: string[];
  suggestedDailyTab?: DailyNotesSubTab;
  suggestedToolbarTab?: ToolbarsActionTab;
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
  const suggestedToolbarTab = matchedSubs.find((s) => s.toolbarTab)?.toolbarTab;

  return {
    matches: true,
    matchedSubLabels: matchedSubs.map((s) => s.label),
    suggestedDailyTab,
    suggestedToolbarTab,
  };
}
