export const MAX_NAVIGATION_HISTORY = 50;

export interface NavigationHistoryEntry {
  noteId: string;
  lineIndex?: number;
  headingSlug?: string;
}

export interface NavigationHistoryState {
  entries: NavigationHistoryEntry[];
  index: number;
}

export function createEmptyNavigationHistory(): NavigationHistoryState {
  return {
    entries: [],
    index: -1,
  };
}

function isSameNavigationEntry(
  a: NavigationHistoryEntry | undefined,
  b: NavigationHistoryEntry | undefined
): boolean {
  if (!a || !b) return false;
  return (
    a.noteId === b.noteId &&
    a.lineIndex === b.lineIndex &&
    (a.headingSlug || '') === (b.headingSlug || '')
  );
}

export function pushNavigationEntry(
  state: NavigationHistoryState,
  entry: NavigationHistoryEntry,
  maxEntries: number = MAX_NAVIGATION_HISTORY
): NavigationHistoryState {
  if (!entry.noteId) return state;

  const current = state.index >= 0 ? state.entries[state.index] : undefined;
  if (isSameNavigationEntry(current, entry)) {
    return state;
  }

  // Navigating to the same note without a specific line while already on that note
  // (at any line) should not stack duplicate note-level entries back-to-back.
  if (
    current &&
    current.noteId === entry.noteId &&
    entry.lineIndex === undefined &&
    !entry.headingSlug &&
    current.lineIndex === undefined &&
    !current.headingSlug
  ) {
    return state;
  }

  const head = state.index >= 0 ? state.entries.slice(0, state.index + 1) : [];
  const nextEntries = [...head, entry];
  const overflow = Math.max(0, nextEntries.length - maxEntries);
  const trimmed = overflow > 0 ? nextEntries.slice(overflow) : nextEntries;

  return {
    entries: trimmed,
    index: trimmed.length - 1,
  };
}

export function findSteppedHistoryIndex(
  state: NavigationHistoryState,
  direction: 'back' | 'forward',
  validNoteIds: ReadonlySet<string>
): number {
  if (state.index < 0 || state.entries.length === 0) return -1;
  const delta = direction === 'back' ? -1 : 1;
  let cursor = state.index + delta;
  while (cursor >= 0 && cursor < state.entries.length) {
    if (validNoteIds.has(state.entries[cursor].noteId)) {
      return cursor;
    }
    cursor += delta;
  }
  return -1;
}

export function canStepNavigationHistory(
  state: NavigationHistoryState,
  direction: 'back' | 'forward',
  validNoteIds: ReadonlySet<string>
): boolean {
  return findSteppedHistoryIndex(state, direction, validNoteIds) !== -1;
}

export function stepNavigationHistory(
  state: NavigationHistoryState,
  direction: 'back' | 'forward',
  validNoteIds: ReadonlySet<string>
): { state: NavigationHistoryState; entry: NavigationHistoryEntry } | null {
  const nextIdx = findSteppedHistoryIndex(state, direction, validNoteIds);
  if (nextIdx === -1) return null;
  const entry = state.entries[nextIdx];
  return {
    state: {
      entries: state.entries,
      index: nextIdx,
    },
    entry,
  };
}
