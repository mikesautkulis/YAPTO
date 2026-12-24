export type MarkdownViewMode = 'source' | 'preview' | 'split';

export function getMarkdownViewMode(previewMode: boolean, splitPreview: boolean): MarkdownViewMode {
  if (splitPreview) return 'split';
  if (previewMode) return 'preview';
  return 'source';
}

export function cycleMarkdownViewMode(current: MarkdownViewMode): {
  mode: MarkdownViewMode;
  previewMode: boolean;
  splitPreview: boolean;
} {
  if (current === 'source') {
    return { mode: 'preview', previewMode: true, splitPreview: false };
  }
  if (current === 'preview') {
    return { mode: 'split', previewMode: false, splitPreview: true };
  }
  return { mode: 'source', previewMode: false, splitPreview: false };
}

export function getMarkdownViewModeLabel(mode: MarkdownViewMode): string {
  if (mode === 'split') return 'Split';
  if (mode === 'preview') return 'Preview';
  return 'Source';
}

export function getNextMarkdownViewMode(mode: MarkdownViewMode): MarkdownViewMode {
  return cycleMarkdownViewMode(mode).mode;
}

export type InboxClarifyTargetMode = 'select' | 'quick-add' | 'focused' | 'top-item' | 'none';

export interface InboxClarifyTarget {
  mode: InboxClarifyTargetMode;
  lineNumber: number | null;
  label: string;
}

export function truncateTaskSnippet(rawLine: string, maxLength: number = 38): string {
  const collapsed = rawLine.trim().replace(/\s+/g, ' ');
  if (!collapsed) return '';
  if (collapsed.length <= maxLength) return collapsed;
  return `${collapsed.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

export function resolveInboxClarifyTarget(params: {
  isSelectMode: boolean;
  selectedCount: number;
  activeQuickAdd: boolean;
  isEditorFocused: boolean;
  content: string;
  visibleLineNumbers: number[];
}): InboxClarifyTarget {
  const {
    isSelectMode,
    selectedCount,
    activeQuickAdd,
    isEditorFocused,
    content,
    visibleLineNumbers,
  } = params;

  if (isSelectMode) {
    if (selectedCount <= 0) {
      return { mode: 'none', lineNumber: null, label: '' };
    }
    return {
      mode: 'select',
      lineNumber: null,
      label: `${selectedCount} selected`,
    };
  }

  if (activeQuickAdd) {
    return { mode: 'quick-add', lineNumber: null, label: 'Quick add' };
  }

  if (isEditorFocused) {
    return { mode: 'focused', lineNumber: null, label: 'Active line' };
  }

  const firstLineNumber = visibleLineNumbers[0];
  if (typeof firstLineNumber === 'number' && firstLineNumber >= 1) {
    const lines = content.split('\n');
    const rawLine = lines[firstLineNumber - 1] ?? '';
    return {
      mode: 'top-item',
      lineNumber: firstLineNumber,
      label: truncateTaskSnippet(rawLine) || `Line ${firstLineNumber}`,
    };
  }

  return { mode: 'none', lineNumber: null, label: '' };
}

export interface WeeklyReviewSessionState {
  activeMode: 'daily' | 'weekly';
  checkedIds: Set<string>;
  dismissedAutoIds: Set<string>;
}

export function createInitialWeeklyReviewState(): WeeklyReviewSessionState {
  return {
    activeMode: 'daily',
    checkedIds: new Set(),
    dismissedAutoIds: new Set(),
  };
}

export function reconcileWeeklyAutoChecks(
  state: WeeklyReviewSessionState,
  stepCounts: Record<string, number>
): WeeklyReviewSessionState {
  let nextChecked: Set<string> | null = null;
  for (const [stepId, count] of Object.entries(stepCounts)) {
    if (count === 0 && !state.checkedIds.has(stepId) && !state.dismissedAutoIds.has(stepId)) {
      if (!nextChecked) {
        nextChecked = new Set(state.checkedIds);
      }
      nextChecked.add(stepId);
    }
  }
  if (!nextChecked) return state;
  return {
    ...state,
    checkedIds: nextChecked,
  };
}

export function toggleWeeklyStepCheck(
  state: WeeklyReviewSessionState,
  stepId: string,
  isCurrentlyEmpty: boolean
): WeeklyReviewSessionState {
  const nextChecked = new Set(state.checkedIds);
  const nextDismissed = new Set(state.dismissedAutoIds);
  if (nextChecked.has(stepId)) {
    nextChecked.delete(stepId);
    if (isCurrentlyEmpty) {
      nextDismissed.add(stepId);
    }
  } else {
    nextChecked.add(stepId);
    nextDismissed.delete(stepId);
  }
  return {
    ...state,
    checkedIds: nextChecked,
    dismissedAutoIds: nextDismissed,
  };
}

export function resetWeeklyReviewChecks(
  state: WeeklyReviewSessionState,
  stepCounts: Record<string, number>
): WeeklyReviewSessionState {
  const dismissedAutoIds = new Set<string>();
  for (const [stepId, count] of Object.entries(stepCounts)) {
    if (count === 0) {
      dismissedAutoIds.add(stepId);
    }
  }
  return {
    ...state,
    checkedIds: new Set(),
    dismissedAutoIds,
  };
}
