import { TodoFilterState } from '../types';
import { getContentCacheKey } from './contentDigest';
import { getLocalDateOffsetString, getLocalTodayString } from './dateFormatter';
import { isHiddenTodoLine } from './todoHidden';
import { getTodoLineStatus } from './todoStatus';

export interface ParsedTodoLine {
  raw: string;
  isEmpty: boolean;
  isDone: boolean;
  isCancelled: boolean;
  priority: string | null;
  creationDate: string | null;
  dueDate: string | null;
  thresholdDate: string | null;
  projects: string[];
  contexts: string[];
  hasRecurrence: boolean;
  isHidden: boolean;
}

export function getTodoPriorityColor(
  letter: string,
  isLightTheme: boolean = false
): { color: string; bg: string } {
  const upper = letter.toUpperCase();
  if (upper === 'A') return { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.20)' };
  if (upper === 'B') return { color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.20)' };
  if (upper === 'C') return { color: '#10b981', bg: 'rgba(16, 185, 129, 0.20)' };
  if (upper === 'D') return { color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.20)' };
  if (upper === 'L') {
    return {
      color: isLightTheme ? '#4f46e5' : '#818cf8',
      bg: 'rgba(129, 140, 248, 0.20)',
    };
  }
  if (upper === 'W') {
    return {
      color: isLightTheme ? '#ea580c' : '#fb923c',
      bg: 'rgba(251, 146, 60, 0.20)',
    };
  }
  if (upper === 'Z') {
    return {
      color: isLightTheme ? '#64748b' : '#94a3b8',
      bg: 'rgba(148, 163, 184, 0.18)',
    };
  }
  return { color: '#c084fc', bg: 'rgba(192, 132, 252, 0.18)' };
}

export interface TodoFacets {
  totalTasks: number;
  activeCount: number;
  completedCount: number;
  cancelledCount: number;
  hiddenCount: number;
  overdueCount: number;
  dueTodayCount: number;
  dueWeekCount: number;
  futureThresholdCount: number;
  recurringCount: number;
  priorities: { letter: string; count: number }[];
  projects: { name: string; count: number }[];
  contexts: { name: string; count: number }[];
}

export function createDefaultTodoFilter(showHiddenTasks: boolean = false): TodoFilterState {
  return {
    query: '',
    status: 'all',
    priorityMode: 'all',
    priorities: [],
    projects: [],
    projectMode: 'any',
    contexts: [],
    contextMode: 'any',
    dueFilter: 'all',
    thresholdFilter: 'all',
    recurrenceFilter: 'all',
    hiddenFilter: showHiddenTasks ? 'include' : 'exclude',
    creationFilter: 'all',
  };
}

export function hasActiveTodoFilters(
  filter: TodoFilterState,
  showHiddenTasks: boolean = false
): boolean {
  const expectedHidden = showHiddenTasks ? 'include' : 'exclude';
  return (
    filter.query.trim().length > 0 ||
    filter.status !== 'all' ||
    filter.priorityMode !== 'all' ||
    filter.projects.length > 0 ||
    filter.projectMode === 'none' ||
    filter.contexts.length > 0 ||
    filter.contextMode === 'none' ||
    filter.dueFilter !== 'all' ||
    filter.thresholdFilter !== 'all' ||
    filter.recurrenceFilter !== 'all' ||
    filter.hiddenFilter !== expectedHidden ||
    filter.creationFilter !== 'all'
  );
}

export function countActiveTodoFilters(
  filter: TodoFilterState,
  showHiddenTasks: boolean = false
): number {
  let count = 0;
  if (filter.query.trim()) count++;
  if (filter.status !== 'all') count++;
  if (filter.priorityMode !== 'all') count++;
  if (filter.projectMode === 'none' || filter.projects.length > 0) count++;
  if (filter.contextMode === 'none' || filter.contexts.length > 0) count++;
  if (filter.dueFilter !== 'all') count++;
  if (filter.thresholdFilter !== 'all') count++;
  if (filter.recurrenceFilter !== 'all') count++;
  if (filter.hiddenFilter !== (showHiddenTasks ? 'include' : 'exclude')) count++;
  if (filter.creationFilter !== 'all') count++;
  return count;
}

export interface QuickViewPreset {
  id: string;
  label: string;
  title: string;
  build: (showHidden: boolean) => TodoFilterState;
  matches: (f: TodoFilterState) => boolean;
}

const hasNoExtraScopeFilters = (f: TodoFilterState) =>
  !f.query.trim() &&
  f.projects.length === 0 &&
  f.projectMode === 'any' &&
  f.contexts.length === 0 &&
  f.contextMode === 'any' &&
  f.dueFilter === 'all' &&
  f.recurrenceFilter === 'all' &&
  f.creationFilter === 'all';

export const QUICK_VIEW_PRESETS: QuickViewPreset[] = [
  {
    id: 'engage',
    label: 'Engage',
    title: 'Active (A)-(C) tasks with actionable threshold (t:)',
    build: (showHidden) => ({
      ...createDefaultTodoFilter(showHidden),
      status: 'active',
      priorityMode: 'specific',
      priorities: ['A', 'B', 'C'],
      thresholdFilter: 'actionable',
    }),
    matches: (f) =>
      f.status === 'active' &&
      f.priorityMode === 'specific' &&
      [...f.priorities].sort().join(',') === 'A,B,C' &&
      f.thresholdFilter === 'actionable' &&
      hasNoExtraScopeFilters(f),
  },
  {
    id: 'followup',
    label: 'Follow-Up',
    title: 'Active Delegated (D) and Waiting (W) tasks',
    build: (showHidden) => ({
      ...createDefaultTodoFilter(showHidden),
      status: 'active',
      priorityMode: 'specific',
      priorities: ['D', 'W'],
    }),
    matches: (f) =>
      f.status === 'active' &&
      f.priorityMode === 'specific' &&
      [...f.priorities].sort().join(',') === 'D,W' &&
      f.thresholdFilter === 'all' &&
      hasNoExtraScopeFilters(f),
  },
  {
    id: 'inbox',
    label: 'Inbox',
    title: 'Unprioritized active tasks — assign a priority to clarify',
    build: (showHidden) => ({
      ...createDefaultTodoFilter(showHidden),
      status: 'active',
      priorityMode: 'none',
    }),
    matches: (f) =>
      f.status === 'active' &&
      f.priorityMode === 'none' &&
      f.thresholdFilter === 'all' &&
      hasNoExtraScopeFilters(f),
  },
  {
    id: 'someday',
    label: 'Someday (Z)',
    title: 'Active Someday/Maybe (Z) tasks',
    build: (showHidden) => ({
      ...createDefaultTodoFilter(showHidden),
      status: 'active',
      priorityMode: 'specific',
      priorities: ['Z'],
    }),
    matches: (f) =>
      f.status === 'active' &&
      f.priorityMode === 'specific' &&
      f.priorities.length === 1 &&
      f.priorities[0] === 'Z' &&
      f.thresholdFilter === 'all' &&
      hasNoExtraScopeFilters(f),
  },
];

export function doesSavedFilterMatch(a: TodoFilterState, b: TodoFilterState): boolean {
  const normList = (arr: string[]) =>
    [...arr]
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .sort()
      .join('\u0000');

  return (
    a.query.trim() === b.query.trim() &&
    a.status === b.status &&
    a.priorityMode === b.priorityMode &&
    normList(a.priorities) === normList(b.priorities) &&
    a.projectMode === b.projectMode &&
    normList(a.projects) === normList(b.projects) &&
    a.contextMode === b.contextMode &&
    normList(a.contexts) === normList(b.contexts) &&
    a.dueFilter === b.dueFilter &&
    a.thresholdFilter === b.thresholdFilter &&
    a.recurrenceFilter === b.recurrenceFilter &&
    a.hiddenFilter === b.hiddenFilter &&
    a.creationFilter === b.creationFilter
  );
}

export function toggleTagInTodoFilter(
  filter: TodoFilterState,
  kind: 'project' | 'context',
  rawName: string
): { nextFilter: TodoFilterState; added: boolean } {
  const name = rawName.trim().replace(/^[+@]+/, '');
  if (!name) return { nextFilter: filter, added: false };
  const lower = name.toLowerCase();

  if (kind === 'project') {
    if (filter.projectMode === 'none') {
      return {
        nextFilter: { ...filter, projectMode: 'any', projects: [name] },
        added: true,
      };
    }
    const exists = filter.projects.some((p) => p.toLowerCase() === lower);
    return {
      nextFilter: {
        ...filter,
        projects: exists
          ? filter.projects.filter((p) => p.toLowerCase() !== lower)
          : [...filter.projects, name],
      },
      added: !exists,
    };
  }

  if (filter.contextMode === 'none') {
    return {
      nextFilter: { ...filter, contextMode: 'any', contexts: [name] },
      added: true,
    };
  }
  const exists = filter.contexts.some((c) => c.toLowerCase() === lower);
  return {
    nextFilter: {
      ...filter,
      contexts: exists
        ? filter.contexts.filter((c) => c.toLowerCase() !== lower)
        : [...filter.contexts, name],
    },
    added: !exists,
  };
}

const MAX_PARSED_TODO_CACHE = 6000;
const parsedTodoLineCache = new Map<string, ParsedTodoLine>();

const MAX_VIEW_SUMMARY_CACHE = 24;
const todoViewSummaryCache = new Map<string, TodoViewSummary>();

export function clearTodoFilterCaches(): void {
  parsedTodoLineCache.clear();
  todoViewSummaryCache.clear();
}

export function parseTodoLineMetadata(line: string): ParsedTodoLine {
  const cached = parsedTodoLineCache.get(line);
  if (cached) {
    parsedTodoLineCache.delete(line);
    parsedTodoLineCache.set(line, cached);
    return cached;
  }

  const trimmed = line.trim();
  if (!trimmed) {
    const emptyParsed: ParsedTodoLine = {
      raw: line,
      isEmpty: true,
      isDone: false,
      isCancelled: false,
      priority: null,
      creationDate: null,
      dueDate: null,
      thresholdDate: null,
      projects: [],
      contexts: [],
      hasRecurrence: false,
      isHidden: false,
    };
    return emptyParsed;
  }

  const lifecycle = getTodoLineStatus(trimmed);
  const isCancelled = lifecycle === 'cancelled';
  const hasDonePrefix = trimmed.startsWith('x ') || trimmed === 'x';
  const isDone = lifecycle === 'completed';
  let priority: string | null = null;
  let creationDate: string | null = null;

  if (hasDonePrefix) {
    const priTag = trimmed.match(/(?:^|\s)pri:([A-Za-z])(?=\s|$)/);
    if (priTag) priority = priTag[1].toUpperCase();
    // Optional x [completion-date] [creation-date]
    const doneDates = trimmed.match(/^x\s+\d{4}-\d{2}-\d{2}\s+(\d{4}-\d{2}-\d{2})\b/);
    if (doneDates) {
      creationDate = doneDates[1];
    }
  } else {
    const priMatch = trimmed.match(/^\(([A-Za-z])\)(?=\s|$)/);
    let rest = trimmed;
    if (priMatch) {
      priority = priMatch[1].toUpperCase();
      rest = trimmed.slice(priMatch[0].length).trim();
    }
    const dateMatch = rest.match(/^(\d{4}-\d{2}-\d{2})\b/);
    if (dateMatch) {
      creationDate = dateMatch[1];
    }
  }

  const dueMatch = trimmed.match(/(?:^|\s)due:(\d{4}-\d{2}-\d{2})(?=\s|$)/);
  const tMatch = trimmed.match(/(?:^|\s)t:(\d{4}-\d{2}-\d{2})(?=\s|$)/);
  const recMatch = /(?:^|\s)rec:\+?\d+[dbwmyDBWMY](?=\s|$)/.test(trimmed);

  const projectMatches = trimmed.match(/(?:^|\s)\+([\w-]+)/g) || [];
  const projects = Array.from(new Set(projectMatches.map((m) => m.trim().slice(1))));

  const contextMatches = trimmed.match(/(?:^|\s)@([\w-]+)/g) || [];
  const contexts = Array.from(new Set(contextMatches.map((m) => m.trim().slice(1))));

  const parsed: ParsedTodoLine = {
    raw: line,
    isEmpty: false,
    isDone,
    isCancelled,
    priority,
    creationDate,
    dueDate: dueMatch ? dueMatch[1] : null,
    thresholdDate: tMatch ? tMatch[1] : null,
    projects,
    contexts,
    hasRecurrence: recMatch,
    isHidden: isHiddenTodoLine(trimmed),
  };

  if (parsedTodoLineCache.size >= MAX_PARSED_TODO_CACHE) {
    const oldestKey = parsedTodoLineCache.keys().next().value;
    if (oldestKey !== undefined) {
      parsedTodoLineCache.delete(oldestKey);
    }
  }
  parsedTodoLineCache.set(line, parsed);
  return parsed;
}

export function extractTodoFacets(
  content: string,
  customProjects: string[] = [],
  customContexts: string[] = []
): TodoFacets {
  const todayStr = getLocalTodayString();
  const weekAheadStr = getLocalDateOffsetString(7);

  const priMap = new Map<string, number>();
  const projMap = new Map<string, number>();
  const ctxMap = new Map<string, number>();

  for (const p of customProjects) {
    if (p.trim()) projMap.set(p.trim(), 0);
  }
  for (const c of customContexts) {
    if (c.trim()) ctxMap.set(c.trim(), 0);
  }

  let totalTasks = 0;
  let activeCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let hiddenCount = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;
  let dueWeekCount = 0;
  let futureThresholdCount = 0;
  let recurringCount = 0;

  if (content) {
    let lineStart = 0;
    const len = content.length;
    while (lineStart <= len) {
      const nlIdx = content.indexOf('\n', lineStart);
      const lineEnd = nlIdx === -1 ? len : nlIdx;
      const line = content.slice(lineStart, lineEnd);
      const meta = parseTodoLineMetadata(line);

      if (!meta.isEmpty) {
        totalTasks++;
        if (meta.isCancelled) cancelledCount++;
        else if (meta.isDone) completedCount++;
        else activeCount++;
        if (meta.isHidden) hiddenCount++;
        if (meta.hasRecurrence) recurringCount++;

        if (!meta.isDone && !meta.isCancelled && meta.dueDate) {
          if (meta.dueDate < todayStr) overdueCount++;
          else if (meta.dueDate === todayStr) dueTodayCount++;
          if (meta.dueDate >= todayStr && meta.dueDate <= weekAheadStr) dueWeekCount++;
        }

        if (meta.thresholdDate && meta.thresholdDate > todayStr) {
          futureThresholdCount++;
        }

        if (meta.priority) {
          priMap.set(meta.priority, (priMap.get(meta.priority) || 0) + 1);
        }
        for (const p of meta.projects) {
          projMap.set(p, (projMap.get(p) || 0) + 1);
        }
        for (const c of meta.contexts) {
          ctxMap.set(c, (ctxMap.get(c) || 0) + 1);
        }
      }

      if (nlIdx === -1) break;
      lineStart = nlIdx + 1;
    }
  }

  const priorities = Array.from(priMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([letter, count]) => ({ letter, count }));

  const projects = Array.from(projMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));

  const contexts = Array.from(ctxMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));

  return {
    totalTasks,
    activeCount,
    completedCount,
    cancelledCount,
    hiddenCount,
    overdueCount,
    dueTodayCount,
    dueWeekCount,
    futureThresholdCount,
    recurringCount,
    priorities,
    projects,
    contexts,
  };
}

export interface TodoFilterMatchOptions {
  todayStr?: string;
  weekAheadStr?: string;
  weekAgoStr?: string;
  hideFutureThresholdTasks?: boolean;
  hideSomedayZTasks?: boolean;
  hasExplicitQueryFilters?: boolean;
}

export interface TodoViewSummary {
  hiddenCount: number;
  visibleCount: number;
  matchedCount: number;
  totalCount: number;
  visibleLineNumbers: number[];
}

function doesParsedTodoLineMatchFilter(
  meta: ParsedTodoLine,
  filter: TodoFilterState,
  options: TodoFilterMatchOptions
): boolean {
  if (meta.isEmpty) {
    // Keep blank spacing lines when no explicit query filter is narrowing the task list
    return !options.hasExplicitQueryFilters;
  }

  const todayStr = options.todayStr || getLocalTodayString();

  // 1. Hidden (h:1) filter
  if (filter.hiddenFilter === 'exclude' && meta.isHidden) return false;
  if (filter.hiddenFilter === 'only' && !meta.isHidden) return false;

  // 2. Threshold (t:) filter & global hide-future-threshold setting
  if (filter.thresholdFilter === 'actionable') {
    if (meta.thresholdDate && meta.thresholdDate > todayStr) return false;
  } else if (filter.thresholdFilter === 'future') {
    if (!meta.thresholdDate || meta.thresholdDate <= todayStr) return false;
  } else if (options.hideFutureThresholdTasks) {
    if (meta.thresholdDate && meta.thresholdDate > todayStr) return false;
  }

  // 2b. Optional Someday/Maybe (Z) hiding unless explicitly filtering for (Z) or done/cancelled
  if (options.hideSomedayZTasks && meta.priority === 'Z') {
    const explicitlyRequestedZ =
      (filter.priorityMode === 'specific' &&
        filter.priorities.some((p) => p.toUpperCase() === 'Z')) ||
      filter.status === 'completed' ||
      filter.status === 'cancelled';
    if (!explicitlyRequestedZ) return false;
  }

  // 3. Completion / cancellation status
  if (filter.status === 'active' && (meta.isDone || meta.isCancelled)) return false;
  if (filter.status === 'completed' && !meta.isDone) return false;
  if (filter.status === 'cancelled' && !meta.isCancelled) return false;

  // 4. Priority
  if (filter.priorityMode === 'has' && !meta.priority) return false;
  if (filter.priorityMode === 'none' && meta.priority) return false;
  if (filter.priorityMode === 'specific' && filter.priorities.length > 0) {
    if (!meta.priority || !filter.priorities.includes(meta.priority)) return false;
  }

  // 5. Projects (+project)
  if (filter.projectMode === 'none') {
    if (meta.projects.length > 0) return false;
  } else if (filter.projects.length > 0) {
    const lowerLineProjects = new Set(meta.projects.map((p) => p.toLowerCase()));
    if (filter.projectMode === 'all') {
      if (!filter.projects.every((p) => lowerLineProjects.has(p.toLowerCase()))) return false;
    } else {
      if (!filter.projects.some((p) => lowerLineProjects.has(p.toLowerCase()))) return false;
    }
  }

  // 6. Contexts (@context)
  if (filter.contextMode === 'none') {
    if (meta.contexts.length > 0) return false;
  } else if (filter.contexts.length > 0) {
    const lowerLineContexts = new Set(meta.contexts.map((c) => c.toLowerCase()));
    if (filter.contextMode === 'all') {
      if (!filter.contexts.every((c) => lowerLineContexts.has(c.toLowerCase()))) return false;
    } else {
      if (!filter.contexts.some((c) => lowerLineContexts.has(c.toLowerCase()))) return false;
    }
  }

  // 7. Due date (due:)
  if (filter.dueFilter !== 'all') {
    if (filter.dueFilter === 'has' && !meta.dueDate) return false;
    if (filter.dueFilter === 'none' && meta.dueDate) return false;
    if (filter.dueFilter === 'overdue' && (!meta.dueDate || meta.dueDate >= todayStr)) return false;
    if (filter.dueFilter === 'today' && meta.dueDate !== todayStr) return false;
    if (filter.dueFilter === 'week') {
      const weekAheadStr = options.weekAheadStr || getLocalDateOffsetString(7);
      if (!meta.dueDate || meta.dueDate < todayStr || meta.dueDate > weekAheadStr) {
        return false;
      }
    }
    if (filter.dueFilter === 'future' && (!meta.dueDate || meta.dueDate <= todayStr)) return false;
  }

  // 8. Recurrence (rec:)
  if (filter.recurrenceFilter === 'recurring' && !meta.hasRecurrence) return false;
  if (filter.recurrenceFilter === 'non-recurring' && meta.hasRecurrence) return false;

  // 9. Creation date
  if (filter.creationFilter !== 'all') {
    if (filter.creationFilter === 'today' && meta.creationDate !== todayStr) return false;
    if (filter.creationFilter === 'week') {
      const weekAgoStr = options.weekAgoStr || getLocalDateOffsetString(-6);
      if (!meta.creationDate || meta.creationDate < weekAgoStr || meta.creationDate > todayStr) {
        return false;
      }
    }
    if (filter.creationFilter === 'undated' && meta.creationDate) return false;
  }

  // 10. Free-text query (supports multiple space-separated terms and `-exclude` negation)
  const q = filter.query.trim();
  if (q) {
    const lowerRaw = meta.raw.toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    for (const term of terms) {
      if (term.startsWith('-') && term.length > 1) {
        const excluded = term.slice(1).toLowerCase();
        if (lowerRaw.includes(excluded)) return false;
      } else {
        if (!lowerRaw.includes(term.toLowerCase())) return false;
      }
    }
  }

  return true;
}

export function doesTodoLineMatchFilter(
  line: string,
  filter: TodoFilterState,
  options: TodoFilterMatchOptions = {}
): boolean {
  return doesParsedTodoLineMatchFilter(parseTodoLineMetadata(line), filter, options);
}

export function countMatchingTodoLines(
  content: string,
  filter: TodoFilterState,
  hideFutureThresholdTasks: boolean = false,
  hideSomedayZTasks: boolean = false
): { matchedCount: number; totalCount: number } {
  if (!content) return { matchedCount: 0, totalCount: 0 };
  const todayStr = getLocalTodayString();
  const weekAheadStr = filter.dueFilter === 'week' ? getLocalDateOffsetString(7) : undefined;
  const weekAgoStr = filter.creationFilter === 'week' ? getLocalDateOffsetString(-6) : undefined;
  const matchOpts: TodoFilterMatchOptions = {
    todayStr,
    weekAheadStr,
    weekAgoStr,
    hideFutureThresholdTasks,
    hideSomedayZTasks,
    hasExplicitQueryFilters: true,
  };

  let totalCount = 0;
  let matchedCount = 0;
  let lineStart = 0;
  const len = content.length;

  while (lineStart <= len) {
    const nlIdx = content.indexOf('\n', lineStart);
    const lineEnd = nlIdx === -1 ? len : nlIdx;
    const line = content.slice(lineStart, lineEnd);
    if (line.trim()) {
      totalCount++;
      if (doesTodoLineMatchFilter(line, filter, matchOpts)) {
        matchedCount++;
      }
    }
    if (nlIdx === -1) break;
    lineStart = nlIdx + 1;
  }

  return { matchedCount, totalCount };
}

function serializeTodoFilterKey(filter: TodoFilterState): string {
  return [
    filter.query.trim(),
    filter.status,
    filter.priorityMode,
    filter.priorities.join(','),
    filter.projectMode,
    filter.projects.join(','),
    filter.contextMode,
    filter.contexts.join(','),
    filter.dueFilter,
    filter.thresholdFilter,
    filter.recurrenceFilter,
    filter.hiddenFilter,
    filter.creationFilter,
  ].join('\u0001');
}

/**
 * Computes hidden/visible counts, active filter match counts, and visible 1-based line numbers
 * in a single allocation-light scan of `todo.txt` content.
 */
export function computeTodoViewSummary(
  content: string,
  filter: TodoFilterState,
  options: {
    hideFutureThresholdTasks?: boolean;
    hideSomedayZTasks?: boolean;
    hasActiveFiltering?: boolean;
  } = {}
): TodoViewSummary {
  if (!content) {
    return {
      hiddenCount: 0,
      visibleCount: 0,
      matchedCount: 0,
      totalCount: 0,
      visibleLineNumbers: [],
    };
  }

  const applyFilter = Boolean(options.hasActiveFiltering);
  const todayStr = getLocalTodayString();
  const summaryKey = `${getContentCacheKey(content)}|${todayStr}|${applyFilter ? 1 : 0}|${
    options.hideFutureThresholdTasks ? 1 : 0
  }|${options.hideSomedayZTasks ? 1 : 0}|${applyFilter ? serializeTodoFilterKey(filter) : ''}`;
  const cachedSummary = todoViewSummaryCache.get(summaryKey);
  if (cachedSummary) {
    todoViewSummaryCache.delete(summaryKey);
    todoViewSummaryCache.set(summaryKey, cachedSummary);
    return {
      ...cachedSummary,
      visibleLineNumbers: cachedSummary.visibleLineNumbers.slice(),
    };
  }

  const matchOpts: TodoFilterMatchOptions | null = applyFilter
    ? {
        todayStr,
        weekAheadStr: filter.dueFilter === 'week' ? getLocalDateOffsetString(7) : undefined,
        weekAgoStr: filter.creationFilter === 'week' ? getLocalDateOffsetString(-6) : undefined,
        hideFutureThresholdTasks: Boolean(options.hideFutureThresholdTasks),
        hideSomedayZTasks: Boolean(options.hideSomedayZTasks),
        hasExplicitQueryFilters: true,
      }
    : null;

  let hiddenCount = 0;
  let visibleCount = 0;
  let matchedCount = 0;
  let totalCount = 0;
  const visibleLineNumbers: number[] = [];

  let lineStart = 0;
  let lineNumber = 1;
  const len = content.length;

  while (lineStart <= len) {
    const nlIdx = content.indexOf('\n', lineStart);
    const lineEnd = nlIdx === -1 ? len : nlIdx;
    const line = content.slice(lineStart, lineEnd);

    if (line.trim()) {
      totalCount++;
      if (!applyFilter) {
        if (isHiddenTodoLine(line)) {
          hiddenCount++;
        } else {
          visibleCount++;
        }
        matchedCount++;
        visibleLineNumbers.push(lineNumber);
      } else {
        const meta = parseTodoLineMetadata(line);
        if (meta.isHidden) {
          hiddenCount++;
        } else {
          visibleCount++;
        }
        if (doesParsedTodoLineMatchFilter(meta, filter, matchOpts!)) {
          matchedCount++;
          visibleLineNumbers.push(lineNumber);
        }
      }
    }

    if (nlIdx === -1) break;
    lineStart = nlIdx + 1;
    lineNumber++;
  }

  const summary: TodoViewSummary = {
    hiddenCount,
    visibleCount,
    matchedCount,
    totalCount,
    visibleLineNumbers,
  };
  if (todoViewSummaryCache.size >= MAX_VIEW_SUMMARY_CACHE) {
    const oldestKey = todoViewSummaryCache.keys().next().value;
    if (oldestKey !== undefined) {
      todoViewSummaryCache.delete(oldestKey);
    }
  }
  todoViewSummaryCache.set(summaryKey, summary);
  return {
    ...summary,
    visibleLineNumbers: visibleLineNumbers.slice(),
  };
}

export interface QuickViewCounts {
  engage: number;
  followup: number;
  inbox: number;
  someday: number;
  completedInTodo: number;
}

/**
 * Computes live GTD Quick View preset counts and archivable completed tasks
 * in a single pass so Tasks chips and Weekly Review always match.
 */
export function computeQuickViewCounts(
  content: string,
  options: {
    showHiddenTasks?: boolean;
    hideFutureThresholdTasks?: boolean;
    hideSomedayZTasks?: boolean;
    todayStr?: string;
  } = {}
): QuickViewCounts {
  const counts: QuickViewCounts = {
    engage: 0,
    followup: 0,
    inbox: 0,
    someday: 0,
    completedInTodo: 0,
  };
  if (!content) return counts;

  const todayStr = options.todayStr || getLocalTodayString();
  const showHidden = Boolean(options.showHiddenTasks);
  const presetConfigs = QUICK_VIEW_PRESETS.map((preset) => ({
    id: preset.id as 'engage' | 'followup' | 'inbox' | 'someday',
    filter: preset.build(showHidden),
  }));
  const matchOpts: TodoFilterMatchOptions = {
    todayStr,
    hideFutureThresholdTasks: Boolean(options.hideFutureThresholdTasks),
    hideSomedayZTasks: Boolean(options.hideSomedayZTasks),
    hasExplicitQueryFilters: true,
  };

  let lineStart = 0;
  const len = content.length;
  while (lineStart <= len) {
    const nlIdx = content.indexOf('\n', lineStart);
    const lineEnd = nlIdx === -1 ? len : nlIdx;
    const line = content.slice(lineStart, lineEnd);

    if (line.trim()) {
      const meta = parseTodoLineMetadata(line);
      if (meta.isDone || meta.isCancelled) {
        counts.completedInTodo++;
      } else {
        for (const p of presetConfigs) {
          if (doesParsedTodoLineMatchFilter(meta, p.filter, matchOpts)) {
            counts[p.id]++;
          }
        }
      }
    }

    if (nlIdx === -1) break;
    lineStart = nlIdx + 1;
  }

  return counts;
}
