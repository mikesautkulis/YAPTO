import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { marked } from 'marked';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileCode2,
  FileText,
  Github,
  RefreshCw,
  X,
} from 'lucide-react';
import { ThemeDefinition } from '../types';
import { GitHubSyncService } from '../services/githubSyncService';
import { BrandMark } from './BrandMark';

interface GitHubReadmePreviewModalProps {
  isOpen: boolean;
  repo: string;
  branch: string;
  theme: ThemeDefinition;
  onClose: () => void;
  onCommitted: (details: { repo: string; branch: string; replaced: boolean }) => void;
}

type PreviewTab = 'markdown' | 'preview' | 'remote';

function sanitizeRenderedHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

export const GitHubReadmePreviewModal: React.FC<GitHubReadmePreviewModalProps> = ({
  isOpen,
  repo,
  branch,
  theme,
  onClose,
  onCommitted,
}) => {
  const [activeTab, setActiveTab] = useState<PreviewTab>('markdown');
  const [isLoading, setIsLoading] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draftContent, setDraftContent] = useState('');
  const [remoteExists, setRemoteExists] = useState(false);
  const [remoteSha, setRemoteSha] = useState<string | undefined>(undefined);
  const [remoteContent, setRemoteContent] = useState('');
  const [iconAssetPath, setIconAssetPath] = useState<string | undefined>(undefined);
  const [iconAssetContent, setIconAssetContent] = useState<string | undefined>(undefined);
  const [iconRemoteExists, setIconRemoteExists] = useState(false);
  const [iconRemoteSha, setIconRemoteSha] = useState<string | undefined>(undefined);
  const [commitMessage, setCommitMessage] = useState('Populate README.md with YAPTO AI Summary');

  const loadPreview = useCallback(async () => {
    if (!repo) return;
    setIsLoading(true);
    setError(null);
    setActiveTab('markdown');
    try {
      const res = await GitHubSyncService.getReadmePreview(repo, branch || 'main');
      setDraftContent(res.summaryContent);
      setRemoteExists(res.remoteExists);
      setRemoteSha(res.remoteSha);
      setRemoteContent(res.remoteContent || '');
      setIconAssetPath(res.iconAssetPath);
      setIconAssetContent(res.iconAssetContent);
      setIconRemoteExists(Boolean(res.iconRemoteExists));
      setIconRemoteSha(res.iconRemoteSha);
      setCommitMessage(
        res.remoteExists
          ? 'Update README.md with YAPTO AI Summary'
          : 'Populate README.md with YAPTO AI Summary'
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to inspect GitHub README.md.');
    } finally {
      setIsLoading(false);
    }
  }, [repo, branch]);

  useEffect(() => {
    if (!isOpen) return;
    loadPreview();
  }, [isOpen, loadPreview]);

  const renderedPreviewHtml = useMemo(() => {
    if (!draftContent.trim()) return '<p><em>Empty README.md draft</em></p>';
    const raw = marked.parse(draftContent, { async: false, gfm: true, breaks: false }) as string;
    const withResolvedIcon = raw.replace(
      /(src=["'])(?:\.\/)?public\/yapto-icon\.svg(["'])/gi,
      '$1/yapto-icon.svg$2'
    );
    return sanitizeRenderedHtml(withResolvedIcon);
  }, [draftContent]);

  const draftStats = useMemo(() => {
    const lines = draftContent ? draftContent.split(/\r?\n/).length : 0;
    return { lines, chars: draftContent.length };
  }, [draftContent]);

  const remoteStats = useMemo(() => {
    const lines = remoteContent ? remoteContent.split(/\r?\n/).length : 0;
    return { lines, chars: remoteContent.length };
  }, [remoteContent]);

  if (!isOpen) return null;

  const handleConfirmPush = async () => {
    if (!draftContent.trim() || isPushing || isLoading) return;
    setIsPushing(true);
    setError(null);
    try {
      if (iconAssetPath && iconAssetContent) {
        const iconRes = await GitHubSyncService.writeFile({
          repo,
          branch: branch || 'main',
          filePath: iconAssetPath,
          content: iconAssetContent,
          ...(iconRemoteExists && iconRemoteSha ? { sha: iconRemoteSha } : {}),
          message: iconRemoteExists
            ? 'Update YAPTO icon asset for README.md'
            : 'Add YAPTO icon asset for README.md',
        });
        if (iconRes.sha) {
          setIconRemoteExists(true);
          setIconRemoteSha(iconRes.sha);
        }
      }

      await GitHubSyncService.writeFile({
        repo,
        branch: branch || 'main',
        filePath: 'README.md',
        content: draftContent.endsWith('\n') ? draftContent : `${draftContent}\n`,
        ...(remoteExists && remoteSha ? { sha: remoteSha } : {}),
        message: commitMessage.trim() || 'Populate README.md with YAPTO AI Summary',
      });
      onCommitted({ repo, branch: branch || 'main', replaced: remoteExists });
    } catch (err: any) {
      setError(err?.message || 'Failed to commit README.md to GitHub.');
    } finally {
      setIsPushing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs select-none"
      onClick={() => {
        if (!isPushing) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] rounded-3xl p-4 sm:p-5 border shadow-2xl flex flex-col gap-3.5 animate-in fade-in zoom-in-95 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <BrandMark size={22} accentColor={theme.accent} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm sm:text-base font-bold truncate">
                  Populate GitHub README.md
                </h3>
                <Github size={14} style={{ color: theme.textSecondary }} aria-hidden="true" />
              </div>
              <p className="text-xs truncate" style={{ color: theme.textSecondary }}>
                {repo} · {branch || 'main'} ·{' '}
                {isLoading
                  ? 'Checking repository status...'
                  : remoteExists
                    ? 'Existing README.md will be overwritten'
                    : 'Will create new README.md'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isPushing}
            aria-label="Close README preview"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Status Banner */}
        {!isLoading &&
          !error &&
          (remoteExists ? (
            <div className="p-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex items-start gap-2.5 text-xs">
              <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-semibold block text-amber-300">
                  Existing README.md detected
                </span>
                <span style={{ color: theme.textSecondary }}>
                  Confirming will overwrite <code className="font-mono">README.md</code> and sync{' '}
                  <code className="font-mono">{iconAssetPath || 'public/yapto-icon.svg'}</code> on{' '}
                  <code className="font-mono">{repo}</code> ({branch || 'main'}). Compare tabs below
                  before pushing.
                </span>
              </div>
            </div>
          ) : (
            <div
              className="p-3 rounded-2xl border flex items-start gap-2.5 text-xs"
              style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
            >
              <CheckCircle2 size={15} className="text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-semibold block">Ready to create AI Summary README.md</span>
                <span style={{ color: theme.textSecondary }}>
                  No <code className="font-mono">README.md</code> was found on{' '}
                  <code className="font-mono">{branch || 'main'}</code>. Confirming creates{' '}
                  <code className="font-mono">README.md</code> and uploads{' '}
                  <code className="font-mono">{iconAssetPath || 'public/yapto-icon.svg'}</code> so
                  the YAPTO icon renders on GitHub.
                </span>
              </div>
            </div>
          ))}

        {error && (
          <div className="p-3 rounded-2xl border border-red-500/40 bg-red-500/10 flex items-center justify-between gap-3 text-xs text-red-400">
            <span className="min-w-0 break-words">{error}</span>
            <button
              type="button"
              onClick={loadPreview}
              disabled={isLoading || isPushing}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-red-400/40 font-semibold whitespace-nowrap shrink-0 hover:bg-red-500/10 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* View Tabs & Stats */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex items-center gap-1 p-1 rounded-xl border"
            style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('markdown')}
              className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={
                activeTab === 'markdown'
                  ? {
                      backgroundColor: theme.accent,
                      color: theme.type === 'dark' ? '#000000' : '#ffffff',
                    }
                  : { color: theme.textSecondary }
              }
            >
              <FileCode2 size={13} />
              <span>Proposed Markdown</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={
                activeTab === 'preview'
                  ? {
                      backgroundColor: theme.accent,
                      color: theme.type === 'dark' ? '#000000' : '#ffffff',
                    }
                  : { color: theme.textSecondary }
              }
            >
              <Eye size={13} />
              <span>Rendered Preview</span>
            </button>
            {remoteExists && (
              <button
                type="button"
                onClick={() => setActiveTab('remote')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                style={
                  activeTab === 'remote'
                    ? {
                        backgroundColor: theme.accent,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }
                    : { color: theme.textSecondary }
                }
              >
                <FileText size={13} />
                <span>Current Remote</span>
              </button>
            )}
          </div>

          <span
            className="text-[11px] font-mono tabular-nums"
            style={{ color: theme.textSecondary }}
          >
            {activeTab === 'remote'
              ? `${remoteStats.lines} lines · ${remoteStats.chars} chars`
              : `${draftStats.lines} lines · ${draftStats.chars} chars`}
          </span>
        </div>

        {/* Content Viewport */}
        <div
          className="flex-1 min-h-[220px] max-h-[360px] rounded-2xl border overflow-hidden flex flex-col"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          {isLoading ? (
            <div
              className="flex-1 flex items-center justify-center gap-2 text-xs"
              style={{ color: theme.textSecondary }}
            >
              <RefreshCw size={15} className="animate-spin" />
              <span>Fetching README.md preview...</span>
            </div>
          ) : activeTab === 'markdown' ? (
            <textarea
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              spellCheck={false}
              aria-label="Proposed README.md Markdown"
              className="flex-1 w-full p-3.5 bg-transparent font-editor-mono text-xs leading-relaxed outline-none resize-none select-text"
              style={{ color: theme.textPrimary }}
            />
          ) : activeTab === 'preview' ? (
            <div className="flex-1 overflow-y-auto p-4 select-text">
              <div
                className="markdown-body text-xs"
                style={{ color: theme.textPrimary }}
                dangerouslySetInnerHTML={{ __html: renderedPreviewHtml }}
              />
            </div>
          ) : (
            <pre
              className="flex-1 overflow-auto p-3.5 font-editor-mono text-xs leading-relaxed whitespace-pre-wrap break-words select-text"
              style={{ color: theme.textSecondary }}
            >
              {remoteContent || '(Existing remote README.md is empty)'}
            </pre>
          )}
        </div>

        {/* Commit Message */}
        <div className="space-y-1">
          <label className="text-[11px] font-semibold block" style={{ color: theme.textSecondary }}>
            Commit message
          </label>
          <input
            type="text"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            disabled={isPushing}
            placeholder="Populate README.md with YAPTO AI Summary"
            className="w-full min-h-[42px] px-3 py-2 rounded-xl border text-xs outline-none select-text"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          />
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isPushing}
            className="min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            style={{ borderColor: theme.border }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmPush}
            disabled={isLoading || isPushing || !draftContent.trim()}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all active:scale-95 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            {isPushing ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                <span>Pushing...</span>
              </>
            ) : (
              <span>{remoteExists ? 'Overwrite README.md' : 'Create README.md'}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
