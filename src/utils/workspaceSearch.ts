import { AppSettings, AppTab, NoteFile } from '../types';
import { formatNoteRelativePath, isTodoOrDoneNote } from './filePaths';

export type SearchIconKind =
  | 'today'
  | 'todo'
  | 'done'
  | 'daily'
  | 'note'
  | 'files'
  | 'settings'
  | 'quick-add'
  | 'new-note'
  | 'sync'
  | 'templates'
  | 'version-history'
  | 'keyboard';

export interface WorkspaceFileResult {
  id: string;
  kind: 'note' | 'hub';
  title: string;
  subtitle: string;
  meta: string;
  isOpenTab?: boolean;
  isActive?: boolean;
  icon: SearchIconKind;
  noteId?: string;
  tab?: AppTab;
}

export interface TextHighlightRange {
  start: number;
  end: number;
}

export interface WorkspaceContentMatch {
  id: string;
  noteId: string;
  noteName: string;
  relPath: string;
  icon: 'todo' | 'done' | 'daily' | 'note';
  lineIndex: number; // 0-indexed
  lineNumber: number; // 1-indexed
  snippet: string;
  highlightRanges: TextHighlightRange[];
}

export type WorkspaceCommandId =
  | 'today'
  | 'quick-add'
  | 'daily-notes'
  | 'todo'
  | 'done'
  | 'files'
  | 'settings'
  | 'new-note'
  | 'sync'
  | 'templates'
  | 'version-history'
  | 'keyboard-shortcuts';

export interface WorkspaceSearchCommand {
  id: string;
  commandId: WorkspaceCommandId;
  title: string;
  subtitle: string;
  shortcut?: string;
  icon: SearchIconKind;
}

export interface WorkspaceSearchResult {
  mode: 'browse' | 'search' | 'command';
  fileItems: WorkspaceFileResult[];
  contentMatches: WorkspaceContentMatch[];
  commands: WorkspaceSearchCommand[];
  totalContentMatches: number;
}

const MAX_MATCHES_PER_NOTE = 4;
const MAX_TOTAL_CONTENT_MATCHES = 60;
const MAX_SNIPPET_LENGTH = 112;

function getNoteIconKind(
  note: NoteFile,
  settings: AppSettings
): 'todo' | 'done' | 'daily' | 'note' {
  const lowerName = note.name.toLowerCase();
  if (lowerName === 'todo.txt' || Boolean(note.isTodo)) return 'todo';
  if (lowerName === 'done.txt') return 'done';
  if (
    Boolean(note.isQuickNote) ||
    lowerName.includes('daily-notes') ||
    lowerName === settings.dailyNotesFileName.toLowerCase()
  ) {
    return 'daily';
  }
  return 'note';
}

function mergeHighlightRanges(ranges: TextHighlightRange[]): TextHighlightRange[] {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: TextHighlightRange[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

function buildLineSnippet(
  rawLine: string,
  tokens: string[]
): { snippet: string; highlightRanges: TextHighlightRange[] } | null {
  const normalized = rawLine.replace(/\t/g, '  ');
  const trimmedLeading = normalized.replace(/^\s+/, '');
  const trimmed = trimmedLeading.trimEnd();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const rawRanges: TextHighlightRange[] = [];

  for (const token of tokens) {
    let searchFrom = 0;
    let foundToken = false;
    while (searchFrom < lower.length) {
      const idx = lower.indexOf(token, searchFrom);
      if (idx === -1) break;
      foundToken = true;
      rawRanges.push({ start: idx, end: idx + token.length });
      searchFrom = idx + Math.max(1, token.length);
    }
    if (!foundToken) {
      return null;
    }
  }

  const merged = mergeHighlightRanges(rawRanges);
  if (trimmed.length <= MAX_SNIPPET_LENGTH) {
    return { snippet: trimmed, highlightRanges: merged };
  }

  const firstHit = merged[0]?.start ?? 0;
  const halfWindow = Math.floor(MAX_SNIPPET_LENGTH * 0.35);
  let sliceStart = Math.max(0, firstHit - halfWindow);
  let sliceEnd = Math.min(trimmed.length, sliceStart + MAX_SNIPPET_LENGTH);
  if (sliceEnd - sliceStart < MAX_SNIPPET_LENGTH && sliceStart > 0) {
    sliceStart = Math.max(0, sliceEnd - MAX_SNIPPET_LENGTH);
  }

  const prefixEllipsis = sliceStart > 0 ? '...' : '';
  const suffixEllipsis = sliceEnd < trimmed.length ? '...' : '';
  const core = trimmed.slice(sliceStart, sliceEnd);
  const offset = prefixEllipsis.length - sliceStart;

  const adjustedRanges: TextHighlightRange[] = [];
  for (const r of merged) {
    const clippedStart = Math.max(r.start, sliceStart);
    const clippedEnd = Math.min(r.end, sliceEnd);
    if (clippedEnd > clippedStart) {
      adjustedRanges.push({
        start: clippedStart + offset,
        end: clippedEnd + offset,
      });
    }
  }

  return {
    snippet: `${prefixEllipsis}${core}${suffixEllipsis}`,
    highlightRanges: adjustedRanges,
  };
}

const WORKSPACE_COMMANDS: WorkspaceSearchCommand[] = [
  {
    id: 'cmd:today',
    commandId: 'today',
    title: 'Open Today Agenda',
    subtitle: 'Unified due/overdue tasks, Daily checklist, and @time reminders',
    icon: 'today',
  },
  {
    id: 'cmd:quick-add',
    commandId: 'quick-add',
    title: 'Quick Capture',
    subtitle: 'Open Quick Capture popup for Tasks or Daily Notes',
    icon: 'quick-add',
  },
  {
    id: 'cmd:daily-notes',
    commandId: 'daily-notes',
    title: 'Open Daily Notes',
    subtitle: 'Jump to today section in daily-notes.md',
    icon: 'daily',
  },
  {
    id: 'cmd:todo',
    commandId: 'todo',
    title: 'Open Tasks (todo.txt)',
    subtitle: 'Switch to active task list',
    icon: 'todo',
  },
  {
    id: 'cmd:done',
    commandId: 'done',
    title: 'Open Done Archive (done.txt)',
    subtitle: 'Inspect completed & archived tasks',
    icon: 'done',
  },
  {
    id: 'cmd:files',
    commandId: 'files',
    title: 'Open Notebook / Files',
    subtitle: 'Browse workspace folders & #tags',
    icon: 'files',
  },
  {
    id: 'cmd:new-note',
    commandId: 'new-note',
    title: 'Create New Note',
    subtitle: 'Create a formatted Markdown note in the workspace',
    icon: 'new-note',
  },
  {
    id: 'cmd:templates',
    commandId: 'templates',
    title: 'Insert Template or Snippet',
    subtitle: 'Expand a /Templates or /Templates/Snippets file at cursor',
    icon: 'templates',
  },
  {
    id: 'cmd:version-history',
    commandId: 'version-history',
    title: 'Open Local Version Snapshots',
    subtitle: 'Browse .yapto/snapshots revisions with line-diff & recovery',
    icon: 'version-history',
  },
  {
    id: 'cmd:sync',
    commandId: 'sync',
    title: 'Run GitHub Sync',
    subtitle: 'Pull & push workspace notes with connected repository',
    icon: 'sync',
  },
  {
    id: 'cmd:keyboard-shortcuts',
    commandId: 'keyboard-shortcuts',
    title: 'Keyboard Shortcuts',
    subtitle: 'Browse Markdown formatting, heading, list, and view keybinds',
    icon: 'keyboard',
  },
  {
    id: 'cmd:settings',
    commandId: 'settings',
    title: 'Open Settings',
    subtitle: 'Preferences, themes, storage & sync',
    icon: 'settings',
  },
];

export function searchWorkspaceNotes(
  notes: NoteFile[],
  rawQuery: string,
  openTabIds: string[],
  activeNoteId: string,
  settings: AppSettings
): WorkspaceSearchResult {
  const trimmedQuery = rawQuery.trim();
  const isCommandMode = trimmedQuery.startsWith('>');

  if (isCommandMode) {
    const cmdTokens = trimmedQuery.slice(1).trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matchedCommands = WORKSPACE_COMMANDS.filter((cmd) => {
      if (cmdTokens.length === 0) return true;
      const hay = `${cmd.title} ${cmd.subtitle} ${cmd.commandId}`.toLowerCase();
      return cmdTokens.every((t) => hay.includes(t));
    });
    return {
      mode: 'command',
      fileItems: [],
      contentMatches: [],
      commands: matchedCommands,
      totalContentMatches: 0,
    };
  }

  const openSet = new Set(openTabIds);
  const openOrder = new Map<string, number>();
  openTabIds.forEach((id, idx) => openOrder.set(id, idx));

  const orderedNotes = [...notes].sort((a, b) => {
    const aOpen = openSet.has(a.id);
    const bOpen = openSet.has(b.id);
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    if (aOpen && bOpen) {
      return (openOrder.get(a.id) ?? 0) - (openOrder.get(b.id) ?? 0);
    }
    return b.modifiedAt - a.modifiedAt;
  });

  const tokens = trimmedQuery.toLowerCase().split(/\s+/).filter(Boolean);

  const noteItems: WorkspaceFileResult[] = orderedNotes
    .filter((note) => {
      if (tokens.length === 0) return true;
      const rel = formatNoteRelativePath(note.path, note.name).toLowerCase();
      const nameLower = note.name.toLowerCase();
      return tokens.every((tok) => rel.includes(tok) || nameLower.includes(tok));
    })
    .map((note) => {
      const rel = formatNoteRelativePath(note.path, note.name);
      const lineCount = note.content ? note.content.split('\n').length : 0;
      return {
        id: `note:${note.id}`,
        kind: 'note',
        title: note.name,
        subtitle: rel === note.name ? '/' : rel,
        meta: `${lineCount}L${isTodoOrDoneNote(note, settings) ? ' · txt' : ' · md'}`,
        isOpenTab: openSet.has(note.id),
        isActive: note.id === activeNoteId,
        icon: getNoteIconKind(note, settings),
        noteId: note.id,
      };
    });

  const rawHubs: WorkspaceFileResult[] = [
    {
      id: 'hub:today',
      kind: 'hub',
      title: 'Today Agenda',
      subtitle: 'Due tasks, @time reminders & Today checklist',
      meta: 'today',
      icon: 'today',
      tab: 'today',
    },
    {
      id: 'hub:files',
      kind: 'hub',
      title: 'Notebook / Files',
      subtitle: 'Workspace index & folder manager',
      meta: `${notes.length} files`,
      icon: 'files',
      tab: 'files',
    },
    {
      id: 'hub:settings',
      kind: 'hub',
      title: 'Settings',
      subtitle: 'Preferences, themes, storage & sync',
      meta: 'config',
      icon: 'settings',
      tab: 'settings',
    },
  ];

  const hubItems: WorkspaceFileResult[] = rawHubs.filter((hub) => {
    if (tokens.length === 0) return true;
    const hay = `${hub.title} ${hub.subtitle}`.toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });

  const fileItems = [...noteItems, ...hubItems];

  if (tokens.length === 0) {
    return {
      mode: 'browse',
      fileItems,
      contentMatches: [],
      commands: [],
      totalContentMatches: 0,
    };
  }

  const contentMatches: WorkspaceContentMatch[] = [];
  let totalContentMatches = 0;

  for (const note of orderedNotes) {
    if (!note.content) continue;
    const lowerContent = note.content.toLowerCase();
    if (!tokens.every((tok) => lowerContent.includes(tok))) {
      continue;
    }

    const lines = note.content.split('\n');
    const relPath = formatNoteRelativePath(note.path, note.name);
    const icon = getNoteIconKind(note, settings);
    let matchesInNote = 0;

    for (let i = 0; i < lines.length; i++) {
      const lineLower = lines[i].toLowerCase();
      if (!tokens.every((tok) => lineLower.includes(tok))) {
        continue;
      }

      totalContentMatches++;
      if (
        matchesInNote < MAX_MATCHES_PER_NOTE &&
        contentMatches.length < MAX_TOTAL_CONTENT_MATCHES
      ) {
        const snippetInfo = buildLineSnippet(lines[i], tokens);
        if (snippetInfo) {
          contentMatches.push({
            id: `match:${note.id}:${i}`,
            noteId: note.id,
            noteName: note.name,
            relPath,
            icon,
            lineIndex: i,
            lineNumber: i + 1,
            snippet: snippetInfo.snippet,
            highlightRanges: snippetInfo.highlightRanges,
          });
          matchesInNote++;
        }
      }
    }
  }

  return {
    mode: 'search',
    fileItems,
    contentMatches,
    commands: [],
    totalContentMatches,
  };
}
