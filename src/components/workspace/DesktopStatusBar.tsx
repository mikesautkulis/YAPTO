import React from 'react';
import { AlertTriangle, Clock, Smartphone } from 'lucide-react';
import { ThemeDefinition } from '../../types';
import {
  getMarkdownViewMode,
  getMarkdownViewModeLabel,
  getNextMarkdownViewMode,
} from '../../utils/flowHelpers';

interface DesktopStatusBarProps {
  theme: ThemeDefinition;
  statusLabel: string;
  statusSummary: string;
  showCursorPos: boolean;
  cursorPos: { line: number; col: number };
  currentDocumentNoteId: string;
  showLintButton: boolean;
  lintCount: number;
  showViewModeToggle: boolean;
  previewMode: boolean;
  splitPreview: boolean;
  autoSaveStatus: 'saving' | 'unsaved' | 'saved' | string;
  onOpenVersionHistory?: (noteId: string) => void;
  onToggleLintIssues: () => void;
  onCycleMarkdownViewMode: () => void;
  onSwitchToAndroidMode: () => void;
}

export const DesktopStatusBar: React.FC<DesktopStatusBarProps> = ({
  theme,
  statusLabel,
  statusSummary,
  showCursorPos,
  cursorPos,
  currentDocumentNoteId,
  showLintButton,
  lintCount,
  showViewModeToggle,
  previewMode,
  splitPreview,
  autoSaveStatus,
  onOpenVersionHistory,
  onToggleLintIssues,
  onCycleMarkdownViewMode,
  onSwitchToAndroidMode,
}) => {
  const viewMode = getMarkdownViewMode(previewMode, splitPreview);
  const currentViewLabel = getMarkdownViewModeLabel(viewMode);
  const nextViewLabel = getMarkdownViewModeLabel(getNextMarkdownViewMode(viewMode));

  return (
    <footer
      className="h-6 px-3 border-t flex items-center justify-between text-[11px] shrink-0 select-none"
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textSecondary,
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="font-semibold" style={{ color: theme.textPrimary }}>
          {statusLabel}
        </span>
        {showCursorPos && (
          <span className="font-mono tabular-nums">
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
        )}
        <span className="hidden sm:inline tabular-nums">{statusSummary}</span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {onOpenVersionHistory && (
          <button
            type="button"
            onClick={() => onOpenVersionHistory(currentDocumentNoteId)}
            className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
            style={{ color: theme.textSecondary }}
            title="Open Local Version Snapshots"
          >
            <Clock size={11} />
            <span className="hidden sm:inline">Snapshots</span>
          </button>
        )}

        {showLintButton && (
          <button
            type="button"
            onClick={onToggleLintIssues}
            className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
            style={{ color: '#f59e0b' }}
            title="Toggle markdownlint issues drawer"
          >
            <AlertTriangle size={11} />
            <span>Lint: {lintCount}</span>
          </button>
        )}

        {showViewModeToggle && (
          <button
            type="button"
            onClick={onCycleMarkdownViewMode}
            className="hover:opacity-100 cursor-pointer whitespace-nowrap"
            style={{ color: viewMode !== 'source' ? theme.accent : theme.textSecondary }}
            title={`View: ${currentViewLabel} — click to switch to ${nextViewLabel}`}
            aria-label={`Markdown view mode: ${currentViewLabel}. Switch to ${nextViewLabel}`}
          >
            {currentViewLabel}
          </button>
        )}

        <span>
          {autoSaveStatus === 'saving'
            ? 'Saving...'
            : autoSaveStatus === 'unsaved'
              ? 'Unsaved'
              : 'Saved'}
        </span>

        <button
          type="button"
          onClick={onSwitchToAndroidMode}
          className="flex items-center gap-1 hover:opacity-100 cursor-pointer"
          style={{ color: theme.textSecondary }}
          title="Switch to Android mobile view"
        >
          <Smartphone size={11} />
          <span className="hidden md:inline">Mobile</span>
        </button>
      </div>
    </footer>
  );
};
