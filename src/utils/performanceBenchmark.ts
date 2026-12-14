import { EditorState } from '@codemirror/state';
import {
  createTodoTaskCheckboxExtension,
  setTodoEditorFocusEffect,
  todoTxtHighlighter,
} from '../components/editor/todoPlugin';
import { TodoFilterState } from '../types';
import { computeDailyDateHeadingProgress, extractDailyDateHeadings } from './dailyNotes';
import { computeTodoViewSummary, extractTodoFacets, parseTodoLineMetadata } from './todoFilter';

export function generateMockTodoContent(count: number = 5000): string {
  const priorities = ['A', 'B', 'C', 'D', 'L', 'W', 'Z', ''];
  const projects = ['webapp', 'backend', 'mobile', 'docs', 'release', 'refactor', 'perf'];
  const contexts = ['office', 'home', 'phone', 'errands', 'meeting'];
  const dates = ['2026-10-01', '2026-12-15', '2027-01-10', '2026-11-20', ''];

  const lines: string[] = [];
  for (let i = 1; i <= count; i++) {
    const isDone = i % 7 === 0;
    const pri = priorities[i % priorities.length];
    const proj = projects[i % projects.length];
    const ctx = contexts[i % contexts.length];
    const due = dates[i % dates.length];
    const t = dates[(i + 2) % dates.length];
    const h = i % 50 === 0 ? ' h:1' : '';
    const rec = i % 15 === 0 ? ' rec:1w' : '';

    let line = '';
    if (isDone) {
      line = `x 2026-12-01 2026-11-15 Completed task item number ${i} +${proj} @${ctx}`;
    } else {
      const priPart = pri ? `(${pri}) ` : '';
      const datePart = due ? `${due} ` : '';
      const duePart = due ? `due:${due} ` : '';
      const tPart = t ? `t:${t} ` : '';
      line =
        `${priPart}${datePart}Task item description for benchmark item number ${i} +${proj} @${ctx} ${duePart}${tPart}${rec}${h}`.trim();
    }
    lines.push(line);
  }
  return lines.join('\n');
}

export function generateMockDailyNotesContent(sectionsCount: number = 365): string {
  const lines: string[] = [];
  const baseDate = new Date(2025, 0, 1);

  for (let i = 0; i < sectionsCount; i++) {
    const d = new Date(baseDate.getTime() + i * 24 * 60 * 60 * 1000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;

    lines.push(`## ${dateStr} Wed`);
    lines.push('');
    lines.push('### Top Priorities');
    lines.push(`- [ ] Priority task one for ${dateStr} +project1 @home`);
    lines.push(`- [x] Completed task two for ${dateStr} +project2`);
    lines.push('');
    lines.push('### Daily Notes');
    lines.push(`- Note entry line for ${dateStr} discussing performance and DOM virtualization.`);
    lines.push(`- [ ] Follow up item for ${dateStr} +project1 @office due:${dateStr}`);
    lines.push('');
  }

  return lines.join('\n');
}

export function benchmarkTodoParsingAndFiltering(
  content: string,
  filter: TodoFilterState
): {
  parseTimeMs: number;
  filterTimeMs: number;
  memoryDeltaBytes: number;
  matchedCount: number;
  totalCount: number;
} {
  const memBefore = process.memoryUsage().heapUsed;

  const lines = content.split('\n');
  const startParse = performance.now();
  for (const line of lines) {
    parseTodoLineMetadata(line);
  }
  const parseTimeMs = performance.now() - startParse;

  const startFilter = performance.now();
  const summary = computeTodoViewSummary(content, filter, {
    hideFutureThresholdTasks: false,
    hideSomedayZTasks: false,
    hasActiveFiltering: true,
  });
  extractTodoFacets(content);
  const filterTimeMs = performance.now() - startFilter;

  const memAfter = process.memoryUsage().heapUsed;

  return {
    parseTimeMs,
    filterTimeMs,
    memoryDeltaBytes: Math.max(0, memAfter - memBefore),
    matchedCount: summary.matchedCount,
    totalCount: summary.totalCount,
  };
}

export function benchmarkTodoIncrementalEditorTransactions(content: string): {
  focusToggleMs: number;
  singleCharEditMs: number;
} {
  let state = EditorState.create({
    doc: content,
    selection: { anchor: 10 },
    extensions: [todoTxtHighlighter, createTodoTaskCheckboxExtension({ onToggleTask: () => {} })],
  });

  const focusStart = performance.now();
  state = state.update({ effects: setTodoEditorFocusEffect.of(true) }).state;
  const focusToggleMs = performance.now() - focusStart;

  const editStart = performance.now();
  state = state.update({ changes: { from: 10, to: 10, insert: 'a' } }).state;
  const singleCharEditMs = performance.now() - editStart;

  return { focusToggleMs, singleCharEditMs };
}

export function benchmarkDailyNotesExtraction(
  content: string,
  settings: { dailyNotesDateFormat: string }
): {
  extractionTimeMs: number;
  cachedProgressTimeMs: number;
  memoryDeltaBytes: number;
  headingCount: number;
} {
  const memBefore = process.memoryUsage().heapUsed;
  const start = performance.now();

  const headings = extractDailyDateHeadings(content, settings);

  const extractionTimeMs = performance.now() - start;

  const progressStart = performance.now();
  computeDailyDateHeadingProgress(content, {
    dailyNotesDateFormat: settings.dailyNotesDateFormat,
  });
  const cachedProgressTimeMs = performance.now() - progressStart;

  const memAfter = process.memoryUsage().heapUsed;

  return {
    extractionTimeMs,
    cachedProgressTimeMs,
    memoryDeltaBytes: Math.max(0, memAfter - memBefore),
    headingCount: headings.length,
  };
}
