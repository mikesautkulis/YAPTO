import { AppSettings, ThemeDefinition, TodayWidgetFilterMode } from '../types';
import { getLocalTodayString } from './dateFormatter';
import { matchMarkdownCheckboxLine } from './markdownCheckboxes';
import { buildTodayAgenda, toggleDailyChecklistMarkerAtLine } from './todayAgenda';
import { applyTodoCheckboxToggleToDocument, isClosedTodoLine } from './todoStatus';

export interface TodayWidgetThemePayload {
  bgCanvas: string;
  bgSurface: string;
  bgSurfaceContainer: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentForeground: string;
  border: string;
  isLight: boolean;
}

export interface TodayWidgetItem {
  id: string;
  source: 'todo' | 'daily';
  lineNumber: number; // 1-indexed for todo, or 1-indexed (lineIndex + 1) display fallback
  lineIndex: number; // 0-indexed line within source file
  rawLine: string;
  title: string;
  meta: string;
  priority: string | null;
  priorityColor: string;
  isOverdue: boolean;
}

export interface TodayWidgetSnapshot {
  version: number;
  todayIso: string;
  headerTitle: string;
  headerSubtitle: string;
  openCount: number;
  displayedCount: number;
  filterMode: TodayWidgetFilterMode;
  maxItems: number;
  emptyTitle: string;
  emptySubtitle: string;
  theme: TodayWidgetThemePayload;
  items: TodayWidgetItem[];
}

export interface PendingWidgetAction {
  id: string;
  action: 'toggle';
  source: 'todo' | 'daily';
  lineNumber: number;
  lineIndex: number;
  rawLine: string;
  title: string;
  createdAt: number;
}

export interface ApplyPendingWidgetActionsResult {
  todoContent: string;
  doneContent: string;
  dailyContent: string;
  todoChanged: boolean;
  doneChanged: boolean;
  dailyChanged: boolean;
  appliedTodoCount: number;
  appliedDailyCount: number;
  spawnedRecurringCount: number;
  archivedLines: string[];
}

const VALID_MAX_ITEMS = new Set([5, 10, 15]);

export function sanitizeTodayWidgetFilter(
  mode?: TodayWidgetFilterMode | string
): TodayWidgetFilterMode {
  if (mode === 'todo' || mode === 'daily' || mode === 'both') {
    return mode;
  }
  return 'both';
}

export function sanitizeTodayWidgetMaxItems(value?: number): number {
  if (typeof value === 'number' && VALID_MAX_ITEMS.has(value)) {
    return value;
  }
  return 10;
}

function resolvePriorityColor(
  priority: string | null,
  isOverdue: boolean,
  theme: Pick<ThemeDefinition, 'accent' | 'textSecondary'>
): string {
  if (priority === 'A') return '#f43f5e';
  if (priority === 'B') return '#f59e0b';
  if (priority === 'C') return '#38bdf8';
  if (isOverdue) return '#fb7185';
  if (priority) return theme.accent;
  return theme.textSecondary;
}

function buildTodoWidgetMeta(item: {
  priority: string | null;
  isOverdue: boolean;
  overdueDays: number;
  isDueToday: boolean;
  isThresholdToday: boolean;
  recurrence: string | null;
  projects: string[];
  contexts: string[];
}): string {
  const parts: string[] = [];
  if (item.priority) {
    parts.push(`(${item.priority})`);
  }
  if (item.isOverdue) {
    parts.push(item.overdueDays > 0 ? `Overdue ${item.overdueDays}d` : 'Overdue');
  } else if (item.isDueToday) {
    parts.push('Due today');
  } else if (item.isThresholdToday) {
    parts.push('Starts today');
  }
  if (item.recurrence) {
    parts.push(`rec:${item.recurrence}`);
  }
  for (const proj of item.projects.slice(0, 2)) {
    parts.push(`+${proj}`);
  }
  for (const ctx of item.contexts.slice(0, 2)) {
    parts.push(`@${ctx}`);
  }
  return parts.join(' · ') || 'todo.txt';
}

function formatWidgetHeaderSubtitle(referenceDate: Date): string {
  return referenceDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function buildTodayWidgetSnapshot(
  todoContent: string,
  doneContent: string,
  dailyContent: string,
  settings: Pick<
    AppSettings,
    | 'dailyNotesDateFormat'
    | 'showHiddenTasks'
    | 'hideSomedayZTasks'
    | 'todayWidgetFilter'
    | 'todayWidgetMaxItems'
  >,
  theme: ThemeDefinition,
  referenceDate: Date = new Date()
): TodayWidgetSnapshot {
  const filterMode = sanitizeTodayWidgetFilter(settings.todayWidgetFilter);
  const maxItems = sanitizeTodayWidgetMaxItems(settings.todayWidgetMaxItems);
  const agenda = buildTodayAgenda(todoContent, doneContent, dailyContent, settings, {
    referenceDate,
  });

  const allItems: TodayWidgetItem[] = [];

  if (filterMode === 'both' || filterMode === 'todo') {
    for (const task of [...agenda.overdueTasks, ...agenda.todayTasks]) {
      allItems.push({
        id: `w-${task.id}`,
        source: 'todo',
        lineNumber: task.lineNumber,
        lineIndex: task.lineNumber - 1,
        rawLine: task.rawLine,
        title: task.title,
        meta: buildTodoWidgetMeta(task),
        priority: task.priority,
        priorityColor: resolvePriorityColor(task.priority, task.isOverdue, theme),
        isOverdue: task.isOverdue,
      });
    }
  }

  if (filterMode === 'both' || filterMode === 'daily') {
    for (const chk of agenda.dailyChecklist) {
      const metaParts: string[] = [];
      if (chk.subheading) metaParts.push(chk.subheading);
      metaParts.push('Daily Note');
      allItems.push({
        id: `w-${chk.id}`,
        source: 'daily',
        lineNumber: chk.lineIndex + 1,
        lineIndex: chk.lineIndex,
        rawLine: chk.rawLine,
        title: chk.body,
        meta: metaParts.join(' · '),
        priority: null,
        priorityColor: theme.accent,
        isOverdue: false,
      });
    }
  }

  const displayedItems = allItems.slice(0, maxItems);

  const emptySubtitle =
    filterMode === 'todo'
      ? 'No overdue or due-today tasks.'
      : filterMode === 'daily'
        ? 'No open checklist items in Today Daily Note.'
        : 'All overdue tasks, due tasks, and daily items are complete.';

  return {
    version: 1,
    todayIso: agenda.todayIso,
    headerTitle: 'Today',
    headerSubtitle: formatWidgetHeaderSubtitle(referenceDate),
    openCount: allItems.length,
    displayedCount: displayedItems.length,
    filterMode,
    maxItems,
    emptyTitle: 'Clear for Today',
    emptySubtitle,
    theme: {
      bgCanvas: theme.bgCanvas,
      bgSurface: theme.bgSurface,
      bgSurfaceContainer: theme.bgSurfaceContainer,
      textPrimary: theme.textPrimary,
      textSecondary: theme.textSecondary,
      accent: theme.accent,
      accentForeground: theme.accentForeground,
      border: theme.border,
      isLight: theme.type === 'light',
    },
    items: displayedItems,
  };
}

function appendArchivedLine(doneContent: string, archivedLine: string): string {
  const lineEnding = doneContent.includes('\r\n') ? '\r\n' : '\n';
  if (!doneContent.trim()) {
    return `${archivedLine}${lineEnding}`;
  }
  const hasTrailingNewline = doneContent.endsWith('\n');
  return hasTrailingNewline
    ? `${doneContent}${archivedLine}${lineEnding}`
    : `${doneContent}${lineEnding}${archivedLine}${lineEnding}`;
}

function findMatchingTodoLineNumber(
  todoContent: string,
  action: Pick<PendingWidgetAction, 'lineNumber' | 'rawLine'>
): number | null {
  const lines = todoContent.split(/\r?\n/);
  const targetTrimmed = action.rawLine.trim();
  const preferredIdx = action.lineNumber - 1;

  if (preferredIdx >= 0 && preferredIdx < lines.length) {
    const candidate = lines[preferredIdx];
    const trimmed = candidate.trim();
    if (
      trimmed &&
      !isClosedTodoLine(trimmed) &&
      (candidate === action.rawLine || trimmed === targetTrimmed)
    ) {
      return preferredIdx + 1;
    }
  }

  if (targetTrimmed) {
    for (let i = 0; i < lines.length; i++) {
      const candidate = lines[i];
      const trimmed = candidate.trim();
      if (
        trimmed &&
        !isClosedTodoLine(trimmed) &&
        (candidate === action.rawLine || trimmed === targetTrimmed)
      ) {
        return i + 1;
      }
    }
  }

  return null;
}

function findMatchingDailyLineIndex(
  dailyContent: string,
  action: Pick<PendingWidgetAction, 'lineIndex' | 'rawLine'>
): number | null {
  const lines = dailyContent.split(/\r?\n/);
  const targetTrimmed = action.rawLine.trim();

  if (action.lineIndex >= 0 && action.lineIndex < lines.length) {
    const candidate = lines[action.lineIndex];
    const cb = matchMarkdownCheckboxLine(candidate);
    if (
      cb &&
      cb.marker !== 'x' &&
      cb.marker !== '-' &&
      (candidate === action.rawLine || candidate.trim() === targetTrimmed)
    ) {
      return action.lineIndex;
    }
  }

  if (targetTrimmed) {
    for (let i = 0; i < lines.length; i++) {
      const candidate = lines[i];
      const cb = matchMarkdownCheckboxLine(candidate);
      if (
        cb &&
        cb.marker !== 'x' &&
        cb.marker !== '-' &&
        (candidate === action.rawLine || candidate.trim() === targetTrimmed)
      ) {
        return i;
      }
    }
  }

  return null;
}

export function applyPendingWidgetActionsToDocuments(params: {
  todoContent: string;
  doneContent: string;
  dailyContent: string;
  actions: PendingWidgetAction[];
  settings: Pick<AppSettings, 'todoCompletionBehavior' | 'dailyNotesDateFormat'>;
  now?: Date;
}): ApplyPendingWidgetActionsResult {
  let todoContent = params.todoContent;
  let doneContent = params.doneContent;
  let dailyContent = params.dailyContent;
  let todoChanged = false;
  let doneChanged = false;
  let dailyChanged = false;
  let appliedTodoCount = 0;
  let appliedDailyCount = 0;
  let spawnedRecurringCount = 0;
  const archivedLines: string[] = [];

  const now = params.now ?? new Date();
  const todayIso = getLocalTodayString(now);
  const behavior = params.settings.todoCompletionBehavior || 'in-place';

  const ordered = [...params.actions].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  for (const action of ordered) {
    if (action.source === 'todo') {
      const matchedLineNumber = findMatchingTodoLineNumber(todoContent, action);
      if (!matchedLineNumber) continue;
      const result = applyTodoCheckboxToggleToDocument(
        todoContent,
        matchedLineNumber,
        todayIso,
        behavior
      );
      if (!result) continue;
      todoContent = result.updatedDoc;
      todoChanged = true;
      appliedTodoCount += 1;
      if (result.spawnedRecurring) {
        spawnedRecurringCount += 1;
      }
      if (result.archivedLine) {
        doneContent = appendArchivedLine(doneContent, result.archivedLine);
        doneChanged = true;
        archivedLines.push(result.archivedLine);
      }
      continue;
    }

    if (action.source === 'daily') {
      const matchedLineIndex = findMatchingDailyLineIndex(dailyContent, action);
      if (matchedLineIndex === null) continue;
      const result = toggleDailyChecklistMarkerAtLine(
        dailyContent,
        matchedLineIndex,
        params.settings,
        now
      );
      if (!result.changed) continue;
      dailyContent = result.updatedContent;
      dailyChanged = true;
      appliedDailyCount += 1;
    }
  }

  return {
    todoContent,
    doneContent,
    dailyContent,
    todoChanged,
    doneChanged,
    dailyChanged,
    appliedTodoCount,
    appliedDailyCount,
    spawnedRecurringCount,
    archivedLines,
  };
}
