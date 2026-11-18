const HIDDEN_TAG_TEST_REGEX = /(?:^|\s)h:1(?=\s|$)/i;
const HIDDEN_TAG_GLOBAL_REGEX = /(?:^|\s)h:1(?=\s|$)/gi;

/**
 * Returns true when a todo.txt line contains the explicit `h:1` hidden tag.
 */
export function isHiddenTodoLine(line: string): boolean {
  if (!line || !line.trim()) return false;
  return HIDDEN_TAG_TEST_REGEX.test(line);
}

/**
 * Toggles the `h:1` hidden tag on a single todo.txt task line or quick-add draft.
 */
export function toggleHiddenTagOnLine(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return 'h:1';

  if (HIDDEN_TAG_TEST_REGEX.test(trimmed)) {
    return trimmed
      .replace(HIDDEN_TAG_GLOBAL_REGEX, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return `${trimmed} h:1`;
}

/**
 * Counts hidden (`h:1`) and visible non-empty lines in todo.txt content.
 */
export function countHiddenTodoLines(content: string): {
  hiddenCount: number;
  visibleCount: number;
} {
  if (!content) return { hiddenCount: 0, visibleCount: 0 };
  const lines = content.split('\n');
  let hiddenCount = 0;
  let visibleCount = 0;

  for (const line of lines) {
    if (!line.trim()) continue;
    if (isHiddenTodoLine(line)) {
      hiddenCount++;
    } else {
      visibleCount++;
    }
  }

  return { hiddenCount, visibleCount };
}
