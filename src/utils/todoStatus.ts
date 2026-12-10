import { buildNextRecurringTaskLine } from './recurrence';

export const CANCELLED_STATUS_TOKEN = 'status:cancelled';

const CANCELLED_STATUS_TEST_REGEX = /(?:^|\s)status:(?:cancelled|canceled|wontdo)(?=\s|$)/i;
const CANCELLED_STATUS_GLOBAL_REGEX = /(?:^|\s)status:(?:cancelled|canceled|wontdo)(?=\s|$)/gi;

export type TodoTaskLifecycleStatus = 'active' | 'completed' | 'cancelled';

/**
 * Returns true when a todo.txt line carries a cancelled/won't-do status token:
 * `status:cancelled`, `status:canceled`, or `status:wontdo` (case-insensitive).
 */
export function isCancelledTodoLine(line: string): boolean {
  if (!line || !line.trim()) return false;
  return CANCELLED_STATUS_TEST_REGEX.test(line);
}

/**
 * Returns true when a todo.txt line is closed (`x ` completed/cancelled or carries a cancelled tag).
 */
export function isClosedTodoLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return trimmed.startsWith('x ') || trimmed === 'x' || isCancelledTodoLine(trimmed);
}

/**
 * Classifies a non-empty todo.txt task line into `'active' | 'completed' | 'cancelled'`.
 */
export function getTodoLineStatus(line: string): TodoTaskLifecycleStatus {
  if (isCancelledTodoLine(line)) return 'cancelled';
  const trimmed = line.trim();
  if (trimmed.startsWith('x ') || trimmed === 'x') return 'completed';
  return 'active';
}

/**
 * Removes any `status:cancelled` / `status:canceled` / `status:wontdo` tokens from a line.
 */
export function stripCancelledStatusTag(line: string): string {
  return line
    .replace(CANCELLED_STATUS_GLOBAL_REGEX, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Formats an active or completed todo.txt line as a canonical cancelled line:
 * `x YYYY-MM-DD [creation-date] <body...> status:cancelled [pri:X]`.
 * Never spawns recurring instances.
 */
export function buildCancelledTodoLine(line: string, todayStr: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';

  const withoutStatus = stripCancelledStatusTag(trimmed);

  // If already prefixed with `x `, preserve existing completion date & `pri:X`
  if (withoutStatus.startsWith('x ') || withoutStatus === 'x') {
    const priTagMatch = withoutStatus.match(/(?:^|\s)(pri:[A-Za-z])(?=\s|$)/);
    if (priTagMatch) {
      const bodyWithoutPri = withoutStatus
        .replace(/(?:^|\s)pri:[A-Za-z](?=\s|$)/, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      return `${bodyWithoutPri} ${CANCELLED_STATUS_TOKEN} ${priTagMatch[1]}`;
    }
    return withoutStatus === 'x'
      ? `x ${todayStr} ${CANCELLED_STATUS_TOKEN}`
      : `${withoutStatus} ${CANCELLED_STATUS_TOKEN}`;
  }

  // Active line: convert leading `(A) ` into trailing `pri:A` and prepend `x YYYY-MM-DD `
  let working = withoutStatus;
  let preservedPri = '';
  const priMatch = working.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    preservedPri = priMatch[1].toUpperCase();
    working = working.substring(priMatch[0].length).trim();
  }

  let result = working
    ? `x ${todayStr} ${working} ${CANCELLED_STATUS_TOKEN}`
    : `x ${todayStr} ${CANCELLED_STATUS_TOKEN}`;
  if (preservedPri) {
    result = `${result} pri:${preservedPri}`;
  }
  return result;
}

/**
 * Restores a completed or cancelled todo.txt line back into an active task line,
 * stripping `x [completion-date]`, stripping `status:cancelled|canceled|wontdo`,
 * and promoting trailing `pri:A` back to leading `(A) `.
 */
export function restoreTodoLineToActive(rawLine: string): string {
  const trimmed = rawLine.trim();
  if (!trimmed) return '';

  let restored = trimmed.replace(/^x(?:\s+\d{4}-\d{2}-\d{2})?\s*/i, '').trim();
  restored = stripCancelledStatusTag(restored);

  const priMatch = restored.match(/(?:^|\s)pri:([A-Za-z])(?=\s|$)/);
  if (priMatch) {
    const letter = priMatch[1].toUpperCase();
    restored = restored
      .replace(/(?:^|\s)pri:[A-Za-z](?=\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return restored ? `(${letter}) ${restored}` : `(${letter})`;
  }

  return restored;
}

export interface TodoInPlaceToggleResult {
  insertText: string;
  spawnedRecurring: boolean;
  nextStatus: TodoTaskLifecycleStatus;
}

/**
 * Computes the in-place replacement text for toggling a todo.txt task line via checkbox.
 * Keeps the toggled row at its current line position and, when completing a `rec:` task,
 * inserts the next scheduled recurring occurrence directly above the completed line.
 */
export function buildInPlaceTodoToggleInsert(
  rawLine: string,
  todayStr: string
): TodoInPlaceToggleResult | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  if (isClosedTodoLine(trimmed) || isCancelledTodoLine(trimmed)) {
    return {
      insertText: restoreTodoLineToActive(trimmed),
      spawnedRecurring: false,
      nextStatus: 'active',
    };
  }

  const nextRecurringLine = buildNextRecurringTaskLine(trimmed, todayStr);
  let working = trimmed;
  let preservedPri = '';
  const priMatch = working.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    preservedPri = priMatch[1].toUpperCase();
    working = working.substring(priMatch[0].length);
  }

  let completedLine = `x ${todayStr} ${working}`;
  if (preservedPri) {
    completedLine = `${completedLine} pri:${preservedPri}`;
  }

  if (nextRecurringLine) {
    return {
      insertText: `${nextRecurringLine}\n${completedLine}`,
      spawnedRecurring: true,
      nextStatus: 'completed',
    };
  }

  return {
    insertText: completedLine,
    spawnedRecurring: false,
    nextStatus: 'completed',
  };
}

