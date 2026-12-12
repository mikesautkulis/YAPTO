import { TodoSortFactor, TodoSortDirection } from '../types';
import { isClosedTodoLine } from './todoStatus';

export function getTodoPriority(l: string): string | null {
  return l.match(/^\(([A-Za-z])\)\s+/)?.[1]?.toUpperCase() || null;
}

export function getTodoDueDate(l: string): string | null {
  return l.match(/\bdue:(\d{4}-\d{2}-\d{2})\b/)?.[1] || null;
}

function getTodoThresholdDate(l: string): string | null {
  return l.match(/\bt:(\d{4}-\d{2}-\d{2})\b/)?.[1] || null;
}

export function getTodoCreationDate(l: string): string | null {
  return l.match(/^(?:\([A-Za-z]\)\s+)?(\d{4}-\d{2}-\d{2})\b/)?.[1] || null;
}

export function getTodoCompletedDate(l: string): string | null {
  const matchLeading = l.match(/^\s*x\s+(\d{4}-\d{2}-\d{2})\b/);
  if (matchLeading) return matchLeading[1];
  const matchTag = l.match(/\b(?:completed|done):(\d{4}-\d{2}-\d{2})\b/);
  if (matchTag) return matchTag[1];
  return null;
}

function getTodoProject(l: string): string | null {
  return l.match(/(?:\s|^)\+([\w-]+)/)?.[1]?.toLowerCase() || null;
}

function getTodoContext(l: string): string | null {
  return l.match(/(?:\s|^)@([\w-]+)/)?.[1]?.toLowerCase() || null;
}

function getTodoDescription(l: string): string {
  return l
    .replace(/^\(([A-Za-z])\)\s+/, '')
    .replace(/^x(\s+\d{4}-\d{2}-\d{2})?\s+/, '')
    .replace(/^\d{4}-\d{2}-\d{2}\s+/, '')
    .trim()
    .toLowerCase();
}

function compareTodoLines(
  a: string,
  b: string,
  factor: TodoSortFactor,
  direction: TodoSortDirection = 'asc'
): number {
  if (factor === 'priority') {
    const pA = getTodoPriority(a);
    const pB = getTodoPriority(b);
    if (pA && pB) {
      const c = pA.localeCompare(pB);
      if (c !== 0) return direction === 'desc' ? -c : c;
    } else if (pA) {
      return -1;
    } else if (pB) {
      return 1;
    }
  } else if (factor === 'completed') {
    const compA = getTodoCompletedDate(a);
    const compB = getTodoCompletedDate(b);
    if (compA && compB) {
      const c = compA.localeCompare(compB);
      if (c !== 0) return direction === 'desc' ? -c : c;
    } else if (compA) {
      return -1;
    } else if (compB) {
      return 1;
    }
  } else if (factor === 'due') {
    const dA = getTodoDueDate(a);
    const dB = getTodoDueDate(b);
    if (dA && dB) {
      const c = dA.localeCompare(dB);
      if (c !== 0) return direction === 'desc' ? -c : c;
    } else if (dA) {
      return -1;
    } else if (dB) {
      return 1;
    }
  } else if (factor === 'threshold') {
    const tA = getTodoThresholdDate(a);
    const tB = getTodoThresholdDate(b);
    if (tA && tB) {
      const c = tA.localeCompare(tB);
      if (c !== 0) return direction === 'desc' ? -c : c;
    } else if (tA) {
      return -1;
    } else if (tB) {
      return 1;
    }
  } else if (factor === 'creation') {
    const cA = getTodoCreationDate(a);
    const cB = getTodoCreationDate(b);
    if (cA && cB) {
      const c = cA.localeCompare(cB);
      if (c !== 0) return direction === 'desc' ? -c : c;
    } else if (cA) {
      return -1;
    } else if (cB) {
      return 1;
    }
  } else if (factor === 'project') {
    const prjA = getTodoProject(a);
    const prjB = getTodoProject(b);
    if (prjA && prjB) {
      const c = prjA.localeCompare(prjB);
      if (c !== 0) return direction === 'desc' ? -c : c;
    } else if (prjA) {
      return -1;
    } else if (prjB) {
      return 1;
    }
  } else if (factor === 'context') {
    const ctxA = getTodoContext(a);
    const ctxB = getTodoContext(b);
    if (ctxA && ctxB) {
      const c = ctxA.localeCompare(ctxB);
      if (c !== 0) return direction === 'desc' ? -c : c;
    } else if (ctxA) {
      return -1;
    } else if (ctxB) {
      return 1;
    }
  } else {
    // alpha
    const c = getTodoDescription(a).localeCompare(getTodoDescription(b));
    if (c !== 0) return direction === 'desc' ? -c : c;
  }

  // Secondary tie-breaker: raw string
  const fallback = a.localeCompare(b);
  return direction === 'desc' ? -fallback : fallback;
}

export function sortTodoLines(
  lines: string[],
  factor: TodoSortFactor,
  direction: TodoSortDirection = 'asc',
  isDoneArchive: boolean = false
): string[] {
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (isDoneArchive) {
    return [...nonEmpty].sort((a, b) => compareTodoLines(a, b, factor, direction));
  }

  const activeTasks = nonEmpty.filter((l) => !isClosedTodoLine(l));
  const doneTasks = nonEmpty.filter((l) => isClosedTodoLine(l));

  activeTasks.sort((a, b) => compareTodoLines(a, b, factor, direction));
  doneTasks.sort((a, b) => compareTodoLines(a, b, factor, direction));

  return [...activeTasks, ...doneTasks];
}
