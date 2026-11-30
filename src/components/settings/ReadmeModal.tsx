import React, { useEffect, useMemo } from 'react';
import { marked } from 'marked';
import { BookOpen, ExternalLink, Github, X } from 'lucide-react';
import readmeMarkdownRaw from '../../../README.md?raw';
import { ThemeDefinition } from '../../types';
import { ResolvedGithubProjectInfo } from '../../utils/githubRepoUrl';

interface ReadmeModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeDefinition;
  githubProject: ResolvedGithubProjectInfo;
}

export const ReadmeModal: React.FC<ReadmeModalProps> = ({
  isOpen,
  onClose,
  theme,
  githubProject,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const renderedHtml = useMemo(() => {
    if (!isOpen) return '';
    const baseUrl = import.meta.env.BASE_URL || './';
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const normalizedMarkdown = readmeMarkdownRaw
      .replace(/src="public\/yapto-icon\.svg"/g, `src="${normalizedBase}yapto-icon.svg"`)
      .replace(/\(LICENSE\)/g, `(${githubProject.url})`);

    const rawHtml = marked.parse(normalizedMarkdown, { gfm: true, breaks: false }) as string;

    // Open external links in new tab safely and style links/tables nicely
    return rawHtml.replace(/<a\s+href="(https?:\/\/[^"]+)"([^>]*)>/gi, (_m, href, rest) => {
      return `<a href="${href}" target="_blank" rel="noopener noreferrer"${rest}>`;
    });
  }, [isOpen, githubProject.url]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="yapto-readme-modal-title"
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={17} style={{ color: theme.accent }} className="shrink-0" />
            <h3 id="yapto-readme-modal-title" className="text-sm font-bold truncate">
              YAPTO User Guide (README)
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={githubProject.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
              style={{ borderColor: theme.border, color: theme.textPrimary }}
            >
              <Github size={13} />
              <span className="hidden sm:inline">
                {githubProject.repoSlug ? githubProject.repoSlug : 'GitHub'}
              </span>
              <ExternalLink size={11} style={{ color: theme.textSecondary }} />
            </a>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close README reader"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Rendered Markdown Body */}
        <div
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 select-text"
          style={{ backgroundColor: theme.bgCanvas }}
        >
          <div
            className="markdown-body max-w-none overflow-x-auto [&_a]:underline [&_a]:underline-offset-2"
            style={
              {
                color: theme.textPrimary,
                '--app-document-font-size': '14px',
                fontFamily: 'inherit',
              } as React.CSSProperties
            }
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        </div>
      </div>
    </div>
  );
};
