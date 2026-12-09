import { MarkdownHelperActionId, TodoHelperActionId } from '../types';

export type HelperActionScope = 'file' | 'quickAddOrEditor' | 'editorOnly';

export interface HelperBarAvailabilityContext {
  isEditorFocused: boolean;
  isQuickAddActive: boolean;
}

const TODO_HELPER_ACTION_SCOPE: Record<TodoHelperActionId, HelperActionScope> = {
  // File-wide operations remain enabled before placing a cursor
  sort: 'file',
  archive: 'file',

  // Line/token operations that also target Quick Add when Quick Add is open
  priority: 'quickAddOrEditor',
  creationDate: 'quickAddOrEditor',
  dueDate: 'quickAddOrEditor',
  thresholdDate: 'quickAddOrEditor',
  recurrence: 'quickAddOrEditor',
  toggleHidden: 'quickAddOrEditor',
  project: 'quickAddOrEditor',
  context: 'quickAddOrEditor',
  delete: 'quickAddOrEditor',

  // Operations that strictly mutate or reorder the cursor line inside the editor
  toggleDone: 'editorOnly',
  cancel: 'editorOnly',
  moveUp: 'editorOnly',
  moveDown: 'editorOnly',
};

const MARKDOWN_HELPER_ACTION_SCOPE: Record<MarkdownHelperActionId, HelperActionScope> = {
  // Document-wide operations remain enabled before placing a cursor
  format: 'file',
  fix: 'file',

  // Formatting, prefix, and insertion tools that also target Quick Add when open
  bold: 'quickAddOrEditor',
  italic: 'quickAddOrEditor',
  strikethrough: 'quickAddOrEditor',
  h1: 'quickAddOrEditor',
  h2: 'quickAddOrEditor',
  h3: 'quickAddOrEditor',
  h4: 'quickAddOrEditor',
  h5: 'quickAddOrEditor',
  h6: 'quickAddOrEditor',
  checklist: 'quickAddOrEditor',
  bulletList: 'quickAddOrEditor',
  numberedList: 'quickAddOrEditor',
  quote: 'quickAddOrEditor',
  code: 'quickAddOrEditor',
  codeBlock: 'quickAddOrEditor',
  link: 'quickAddOrEditor',
  wikiLink: 'quickAddOrEditor',
  hashtag: 'quickAddOrEditor',
  dailyHeader: 'quickAddOrEditor',
  timestamp: 'quickAddOrEditor',
  template: 'quickAddOrEditor',
  asset: 'quickAddOrEditor',

  // Operations that strictly target the cursor/selection inside the Markdown editor
  table: 'editorOnly',
  horizontalRule: 'editorOnly',
  indent: 'editorOnly',
  outdent: 'editorOnly',
  moveUp: 'editorOnly',
  moveDown: 'editorOnly',
  sendToCalendar: 'editorOnly',
  sendToTodo: 'editorOnly',
};

function evaluateScope(scope: HelperActionScope, ctx: HelperBarAvailabilityContext): boolean {
  if (scope === 'file') return true;
  if (ctx.isEditorFocused) return true;
  if (scope === 'quickAddOrEditor' && ctx.isQuickAddActive) return true;
  return false;
}

export function getTodoHelperActionScope(actionId: TodoHelperActionId): HelperActionScope {
  return TODO_HELPER_ACTION_SCOPE[actionId];
}

export function isTodoHelperActionEnabled(
  actionId: TodoHelperActionId,
  ctx: HelperBarAvailabilityContext
): boolean {
  return evaluateScope(TODO_HELPER_ACTION_SCOPE[actionId], ctx);
}

export function getMarkdownHelperActionScope(actionId: MarkdownHelperActionId): HelperActionScope {
  return MARKDOWN_HELPER_ACTION_SCOPE[actionId];
}

export function isMarkdownHelperActionEnabled(
  actionId: MarkdownHelperActionId,
  ctx: HelperBarAvailabilityContext
): boolean {
  return evaluateScope(MARKDOWN_HELPER_ACTION_SCOPE[actionId], ctx);
}

export function formatHelperActionTitle(baseTitle: string, enabled: boolean): string {
  return enabled ? baseTitle : `${baseTitle} — Place cursor in editor to use`;
}
