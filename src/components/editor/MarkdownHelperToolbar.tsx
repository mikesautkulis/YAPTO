import React from 'react';
import {
  Bold,
  Italic,
  Strikethrough,
  CheckSquare,
  List,
  ListOrdered,
  ListTodo,
  Code,
  FileCode2,
  Quote,
  Link as LinkIcon,
  Table as TableIcon,
  Indent,
  Outdent,
  ArrowUp,
  ArrowDown,
  Calendar,
  CalendarPlus,
  Clock,
  Minus,
  Check,
  Hash,
  WrapText,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  LayoutTemplate,
  Paperclip,
} from 'lucide-react';
import { AppSettings, MarkdownHelperActionId, ThemeDefinition } from '../../types';
import { DEFAULT_MARKDOWN_HELPER_BAR } from '../../services/storageService';
import { formatHelperActionTitle, isMarkdownHelperActionEnabled } from '../../utils/helperBarState';
import { getShortcutTooltip } from '../../utils/keyboardShortcuts';
import { CheckboxAdmonitionSymbol, MarkdownCheckboxMarker } from '../../utils/markdownCheckboxes';
import { CodeMirrorEditorHandle } from './CodeMirrorMarkdown';

export interface CheckboxMenuAnchorState {
  top: number;
  bottom: number;
  left: number;
  right: number;
  triggerEl: HTMLElement | null;
  currentMarker?: MarkdownCheckboxMarker | null;
  currentAdmonition?: CheckboxAdmonitionSymbol | null;
}

export interface HeadingMenuAnchorState {
  top: number;
  bottom: number;
  left: number;
  right: number;
  triggerEl: HTMLElement | null;
}

interface MarkdownHelperToolbarProps {
  theme: ThemeDefinition;
  settings: AppSettings;
  isPlainText: boolean;
  isCursorActive: boolean;
  activeQuickAdd: boolean;
  isFormatting: boolean;
  markdownLintEnabled: boolean;
  lintIssueCount: number;
  isIssuesPanelOpen: boolean;
  hasCommitSelectionToTodo: boolean;
  checkboxMenuAnchor: CheckboxMenuAnchorState | null;
  headingMenuAnchor: HeadingMenuAnchorState | null;
  cmRef: React.RefObject<CodeMirrorEditorHandle | null>;
  assetInputRef: React.RefObject<HTMLInputElement | null>;
  onSetCheckboxMenuAnchor: (next: CheckboxMenuAnchorState | null) => void;
  onSetHeadingMenuAnchor: (next: HeadingMenuAnchorState | null) => void;
  onFormattingAction: (prefix: string, suffix?: string, defaultText?: string) => void;
  onChecklistAction: () => void;
  onPrefixAction: (prefix: string) => void;
  onCodeBlockAction: () => void;
  onHyperlinkAction: () => void;
  onOpenWikiPicker: () => void;
  onOpenTagPicker: () => void;
  onOpenDatePicker: () => void;
  onOpenTimePicker: () => void;
  onOpenSendToCalendar: () => void;
  onOpenSendToTodo: () => void;
  onOpenTemplatePicker: () => void;
  onFormatDocument: () => void;
  onToggleIssuesPanel: () => void;
  onExitFocus: () => void;
}

const PLAIN_TEXT_SAFE_ACTIONS = new Set<MarkdownHelperActionId>([
  'indent',
  'outdent',
  'moveUp',
  'moveDown',
  'timestamp',
  'template',
  'sendToTodo',
  'sendToCalendar',
]);

export const MarkdownHelperToolbar: React.FC<MarkdownHelperToolbarProps> = ({
  theme,
  settings,
  isPlainText,
  isCursorActive,
  activeQuickAdd,
  isFormatting,
  markdownLintEnabled,
  lintIssueCount,
  isIssuesPanelOpen,
  hasCommitSelectionToTodo,
  checkboxMenuAnchor,
  headingMenuAnchor,
  cmRef,
  assetInputRef,
  onSetCheckboxMenuAnchor,
  onSetHeadingMenuAnchor,
  onFormattingAction,
  onChecklistAction,
  onPrefixAction,
  onCodeBlockAction,
  onHyperlinkAction,
  onOpenWikiPicker,
  onOpenTagPicker,
  onOpenDatePicker,
  onOpenTimePicker,
  onOpenSendToCalendar,
  onOpenSendToTodo,
  onOpenTemplatePicker,
  onFormatDocument,
  onToggleIssuesPanel,
  onExitFocus,
}) => {
  const baseIconBtnClass =
    'w-9 h-9 rounded-[2px] transition-colors text-sm shrink-0 flex items-center justify-center leading-none';
  const baseWikiBtnClass =
    'h-9 min-w-[36px] px-2 rounded-[2px] transition-colors text-xs font-bold shrink-0 flex items-center justify-center whitespace-nowrap leading-none';
  const baseLabeledBtnClass =
    'h-9 min-w-[36px] flex items-center justify-center gap-1 px-2 rounded-[2px] text-xs font-medium shrink-0 transition-colors whitespace-nowrap leading-none';

  const showLintButton = markdownLintEnabled && (lintIssueCount > 0 || isIssuesPanelOpen);

  return (
    <div
      className="flex items-center border-t shrink-0 select-none z-10"
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
      }}
    >
      <div className="flex-1 flex items-center gap-0.5 px-1.5 py-0.5 overflow-x-auto no-scrollbar">
        {(settings.markdownHelperBar || DEFAULT_MARKDOWN_HELPER_BAR)
          .filter((item) => item.visible && (!isPlainText || PLAIN_TEXT_SAFE_ACTIONS.has(item.id)))
          .map((item) => {
            const enabled = isMarkdownHelperActionEnabled(item.id as MarkdownHelperActionId, {
              isEditorFocused: isCursorActive,
              isQuickAddActive: activeQuickAdd,
            });
            const stateClass = enabled
              ? 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
              : 'opacity-40 cursor-not-allowed hover:bg-transparent dark:hover:bg-transparent';
            const iconBtnClass = `${baseIconBtnClass} ${stateClass}`;
            const wikiBtnClass = `${baseWikiBtnClass} ${stateClass}`;
            const labeledBtnClass = `${baseLabeledBtnClass} ${stateClass}`;

            switch (item.id) {
              case 'bold':
                return (
                  <button
                    key="bold"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onFormattingAction('**', '**', 'bold text');
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('bold', 'Bold (**text**)'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Bold size={16} />
                  </button>
                );
              case 'italic':
                return (
                  <button
                    key="italic"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onFormattingAction('_', '_', 'italic text');
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('italic', 'Italic (_text_)'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Italic size={16} />
                  </button>
                );
              case 'strikethrough':
                return (
                  <button
                    key="strikethrough"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onFormattingAction('~~', '~~', 'strikethrough');
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('strikethrough', 'Strikethrough (~~text~~)'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Strikethrough size={16} />
                  </button>
                );
              case 'heading':
                return (
                  <button
                    key="heading"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    aria-expanded={Boolean(headingMenuAnchor)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      if (!enabled) return;
                      if (headingMenuAnchor) {
                        onSetHeadingMenuAnchor(null);
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      onSetHeadingMenuAnchor({
                        top: rect.top,
                        bottom: rect.bottom,
                        left: rect.left,
                        right: rect.right,
                        triggerEl: e.currentTarget,
                      });
                    }}
                    title={formatHelperActionTitle(
                      'Choose Heading Level (H1–H6 or Clear)',
                      enabled
                    )}
                    aria-label="Heading level picker"
                    className={`h-9 min-w-[38px] px-2 rounded-[2px] transition-colors text-xs shrink-0 flex items-center justify-center gap-0.5 font-bold leading-none ${stateClass}`}
                    style={{
                      color: enabled && headingMenuAnchor ? theme.accent : theme.textPrimary,
                      backgroundColor:
                        enabled && headingMenuAnchor ? theme.accentTonal : 'transparent',
                    }}
                  >
                    <span>H#</span>
                    <ChevronDown size={11} />
                  </button>
                );
              case 'checklist':
                return (
                  <div key="checklist" className="flex items-center shrink-0">
                    <button
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (!enabled) return;
                        onChecklistAction();
                      }}
                      title={formatHelperActionTitle(
                        getShortcutTooltip('checklist', 'Quick Toggle Checklist (- [ ] / - [x])'),
                        enabled
                      )}
                      className={iconBtnClass}
                      style={{ color: theme.textPrimary }}
                    >
                      <CheckSquare size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={!enabled}
                      aria-disabled={!enabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        if (!enabled) return;
                        if (checkboxMenuAnchor) {
                          onSetCheckboxMenuAnchor(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const lineMeta = cmRef.current?.getActiveLineTaskMeta();
                        onSetCheckboxMenuAnchor({
                          top: rect.top,
                          bottom: rect.bottom,
                          left: rect.left,
                          right: rect.right,
                          triggerEl: e.currentTarget,
                          currentMarker: lineMeta?.marker ?? null,
                          currentAdmonition: lineMeta?.admonition ?? null,
                        });
                      }}
                      title={formatHelperActionTitle(
                        'Choose checkbox status or admonition (!, *, ?, ")',
                        enabled
                      )}
                      aria-label="Choose checkbox status or admonition"
                      aria-expanded={Boolean(checkboxMenuAnchor)}
                      className={`h-9 px-1 rounded-[2px] transition-colors shrink-0 flex items-center justify-center ${stateClass}`}
                      style={{
                        color: enabled && checkboxMenuAnchor ? theme.accent : theme.textSecondary,
                        backgroundColor:
                          enabled && checkboxMenuAnchor ? theme.accentTonal : 'transparent',
                      }}
                    >
                      <ChevronDown size={13} />
                    </button>
                  </div>
                );
              case 'bulletList':
                return (
                  <button
                    key="bulletList"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onPrefixAction('- ');
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('bulletList', 'Bullet List (- )'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <List size={16} />
                  </button>
                );
              case 'numberedList':
                return (
                  <button
                    key="numberedList"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onPrefixAction('1. ');
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('numberedList', 'Numbered List (1. )'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <ListOrdered size={16} />
                  </button>
                );
              case 'quote':
                return (
                  <button
                    key="quote"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onPrefixAction('> ');
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('quote', 'Blockquote (> )'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Quote size={16} />
                  </button>
                );
              case 'code':
                return (
                  <button
                    key="code"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onFormattingAction('`', '`', 'code');
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('code', 'Inline Code (`code`)'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Code size={16} />
                  </button>
                );
              case 'codeBlock':
                return (
                  <button
                    key="codeBlock"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onCodeBlockAction();
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('codeBlock', 'Fenced Code Block (```)'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <FileCode2 size={16} />
                  </button>
                );
              case 'link':
                return (
                  <button
                    key="link"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onHyperlinkAction();
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('link', 'Hyperlink [title](url)'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <LinkIcon size={16} />
                  </button>
                );
              case 'wikiLink':
                return (
                  <button
                    key="wikiLink"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onOpenWikiPicker();
                    }}
                    title={formatHelperActionTitle(
                      'Insert Note Link ([[Wiki-Link]] or Markdown)',
                      enabled
                    )}
                    className={wikiBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    [[&nbsp;]]
                  </button>
                );
              case 'hashtag':
                return (
                  <button
                    key="hashtag"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onOpenTagPicker();
                    }}
                    title={formatHelperActionTitle('Insert or manage #tags', enabled)}
                    aria-label="Insert or manage tags"
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Hash size={16} />
                  </button>
                );
              case 'table':
                return (
                  <button
                    key="table"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      cmRef.current?.insertFormatting(
                        '\n| Header 1 | Header 2 |\n|:---|:---|\n| Item 1 | Item 2 |\n',
                        '',
                        ''
                      );
                    }}
                    title={formatHelperActionTitle('Markdown Table', enabled)}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <TableIcon size={16} />
                  </button>
                );
              case 'horizontalRule':
                return (
                  <button
                    key="horizontalRule"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      cmRef.current?.insertFormatting('\n---\n', '', '');
                    }}
                    title={formatHelperActionTitle('Horizontal Rule (---)', enabled)}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Minus size={16} />
                  </button>
                );
              case 'indent':
                return (
                  <button
                    key="indent"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      cmRef.current?.handleIndent(false);
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip(
                        'indent',
                        `Indent (${settings.indentSpaces === 'tab' ? 'Tab' : `${settings.indentSpaces} spaces`})`
                      ),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Indent size={16} />
                  </button>
                );
              case 'outdent':
                return (
                  <button
                    key="outdent"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      cmRef.current?.handleIndent(true);
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('outdent', 'Outdent'),
                      enabled
                    )}
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Outdent size={16} />
                  </button>
                );
              case 'moveUp':
                return (
                  <button
                    key="moveUp"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      cmRef.current?.moveLineUp();
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('moveUp', 'Move Line Up'),
                      enabled
                    )}
                    aria-label="Move line up"
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <ArrowUp size={16} />
                  </button>
                );
              case 'moveDown':
                return (
                  <button
                    key="moveDown"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      cmRef.current?.moveLineDown();
                    }}
                    title={formatHelperActionTitle(
                      getShortcutTooltip('moveDown', 'Move Line Down'),
                      enabled
                    )}
                    aria-label="Move line down"
                    className={iconBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <ArrowDown size={16} />
                  </button>
                );
              case 'dailyHeader':
                return (
                  <button
                    key="dailyHeader"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onOpenDatePicker();
                    }}
                    title={formatHelperActionTitle('Insert Date (Calendar or Type)', enabled)}
                    className={labeledBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Calendar size={14} />
                    <span>Date</span>
                  </button>
                );
              case 'timestamp':
                return (
                  <button
                    key="timestamp"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onOpenTimePicker();
                    }}
                    title={formatHelperActionTitle('Insert Time (Clock or Type)', enabled)}
                    className={labeledBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Clock size={14} />
                    <span>Time</span>
                  </button>
                );
              case 'sendToCalendar':
                return (
                  <button
                    key="sendToCalendar"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onOpenSendToCalendar();
                    }}
                    title={formatHelperActionTitle(
                      'Send selected text or current line to Android Calendar',
                      enabled
                    )}
                    className={labeledBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <CalendarPlus size={14} />
                    <span>To Cal</span>
                  </button>
                );
              case 'sendToTodo':
                return (
                  <button
                    key="sendToTodo"
                    type="button"
                    disabled={!enabled || !hasCommitSelectionToTodo}
                    aria-disabled={!enabled || !hasCommitSelectionToTodo}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled || !hasCommitSelectionToTodo) return;
                      onOpenSendToTodo();
                    }}
                    title={formatHelperActionTitle(
                      'Review and copy selected text or current line to todo.txt',
                      enabled
                    )}
                    className={labeledBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <ListTodo size={14} />
                    <span>To Todo</span>
                  </button>
                );
              case 'template':
                return (
                  <button
                    key="template"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      onOpenTemplatePicker();
                    }}
                    title={formatHelperActionTitle(
                      'Insert Template or Snippet (/Templates)',
                      enabled
                    )}
                    className={labeledBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <LayoutTemplate size={14} />
                    <span>Templates</span>
                  </button>
                );
              case 'asset':
                return (
                  <button
                    key="asset"
                    type="button"
                    disabled={!enabled}
                    aria-disabled={!enabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!enabled) return;
                      assetInputRef.current?.click();
                    }}
                    title={formatHelperActionTitle(
                      'Attach Offline Workspace Asset (Image / PDF / Audio)',
                      enabled
                    )}
                    className={labeledBtnClass}
                    style={{ color: theme.textPrimary }}
                  >
                    <Paperclip size={14} />
                    <span>Asset</span>
                  </button>
                );
              case 'format':
                return (
                  <button
                    key="format"
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onFormatDocument}
                    disabled={isFormatting}
                    title={getShortcutTooltip('formatNote', 'Format & auto-fix Markdown')}
                    aria-label="Format Markdown"
                    className={`${baseLabeledBtnClass} hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer ${
                      isFormatting ? 'opacity-60' : ''
                    }`}
                    style={{ color: theme.textPrimary }}
                  >
                    <WrapText size={14} />
                    <span>Format</span>
                  </button>
                );
              default:
                return null;
            }
          })}
      </div>

      {(showLintButton || isCursorActive) && (
        <div
          className="px-1.5 py-1 border-l shrink-0 flex items-center gap-1"
          style={{ borderColor: theme.border }}
        >
          {showLintButton && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onToggleIssuesPanel}
              aria-label="Toggle markdownlint issues panel"
              aria-expanded={isIssuesPanelOpen}
              title={
                lintIssueCount === 0
                  ? 'No markdownlint issues'
                  : `${lintIssueCount} markdownlint ${lintIssueCount === 1 ? 'issue' : 'issues'} (click to inspect)`
              }
              className="h-9 px-2 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors text-[11px] tabular-nums font-semibold shrink-0 flex items-center gap-1 cursor-pointer whitespace-nowrap leading-none"
              style={{
                backgroundColor: isIssuesPanelOpen ? theme.accentTonal : 'transparent',
                color: isIssuesPanelOpen ? theme.accent : theme.textSecondary,
              }}
            >
              {lintIssueCount > 0 ? (
                <AlertTriangle size={13} className="text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
              )}
              <span>{lintIssueCount}</span>
            </button>
          )}

          {isCursorActive && (
            <button
              key="done-focus"
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onExitFocus();
              }}
              title="Done (Exit Focus)"
              className="h-9 flex items-center gap-1 px-2.5 rounded-[2px] text-xs font-semibold shrink-0 transition-colors cursor-pointer whitespace-nowrap leading-none"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentForeground,
              }}
            >
              <Check size={14} />
              <span>Done</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
