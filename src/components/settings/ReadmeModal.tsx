import React, { useEffect, useMemo } from 'react';
import { marked } from 'marked';
import { BookOpen, Compass, ExternalLink, Github, History, X } from 'lucide-react';
import readmeMarkdownRaw from '../../../README.md?raw';
import quickStartMarkdownRaw from '../../../Quick-Start.md?raw';
import changelogMarkdownRaw from '../../../CHANGELOG.md?raw';
import { ThemeDefinition } from '../../types';
import { ResolvedGithubProjectInfo } from '../../utils/githubRepoUrl';
import { isNativeAndroidApp, openExternalBrowserUrl } from '../../utils/nativeRuntime';

export type DocReaderTarget = 'readme' | 'quickstart' | 'changelog';

interface ReadmeModalProps {
  isOpen: boolean;
  doc?: DocReaderTarget;
  onSelectDoc?: (doc: DocReaderTarget) => void;
  onClose: () => void;
  theme: ThemeDefinition;
  githubProject: ResolvedGithubProjectInfo;
}

const DOC_META: Record<
  DocReaderTarget,
  {
    title: string;
    closeAriaLabel: string;
    repoSubpath: string;
  }
> = {
  quickstart: {
    title: 'YAPTO Quick Start Guide',
    closeAriaLabel: 'Close Quick Start reader',
    repoSubpath: '/blob/HEAD/Quick-Start.md',
  },
  readme: {
    title: 'YAPTO User Guide (README)',
    closeAriaLabel: 'Close README reader',
    repoSubpath: '',
  },
  changelog: {
    title: "YAPTO Changelog & What's New",
    closeAriaLabel: 'Close Changelog reader',
    repoSubpath: '/blob/HEAD/CHANGELOG.md',
  },
};

export const ReadmeModal: React.FC<ReadmeModalProps> = ({
  isOpen,
  doc = 'readme',
  onSelectDoc,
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
    const sourceMarkdown =
      doc === 'quickstart'
        ? quickStartMarkdownRaw
        : doc === 'changelog'
          ? changelogMarkdownRaw
          : readmeMarkdownRaw;
    const repoRoot = /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/i.test(githubProject.url)
      ? githubProject.url.replace(/\/$/, '')
      : '';
    let normalizedMarkdown =
      doc === 'readme'
        ? sourceMarkdown
            .replace(/src="public\/yapto-icon\.svg"/g, `src="${normalizedBase}yapto-icon.svg"`)
            .replace(/\(LICENSE\)/g, `(${githubProject.url})`)
        : sourceMarkdown;

    if (repoRoot) {
      normalizedMarkdown = normalizedMarkdown.replace(
        /\((?:\.\/)?(Projects\/[^)\s]+)\)/g,
        `(${repoRoot}/blob/HEAD/$1)`
      );
    }

    const rawHtml = marked.parse(normalizedMarkdown, { gfm: true, breaks: false }) as string;

    // Open external links in new tab safely and style links/tables nicely
    return rawHtml.replace(/<a\s+href="(https?:\/\/[^"]+)"([^>]*)>/gi, (_m, href, rest) => {
      return `<a href="${href}" target="_blank" rel="noopener noreferrer"${rest}>`;
    });
  }, [isOpen, doc, githubProject.url]);

  if (!isOpen) return null;

  const meta = DOC_META[doc];
  const githubDocUrl =
    meta.repoSubpath && /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/i.test(githubProject.url)
      ? `${githubProject.url.replace(/\/$/, '')}${meta.repoSubpath}`
      : githubProject.url;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-5 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/65"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="yapto-readme-modal-title"
    >
      <div
        className="w-full max-w-3xl max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] rounded-[2px] border flex flex-col overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {doc === 'changelog' ? (
              <History size={16} style={{ color: theme.accent }} className="shrink-0" />
            ) : doc === 'quickstart' ? (
              <Compass size={16} style={{ color: theme.accent }} className="shrink-0" />
            ) : (
              <BookOpen size={16} style={{ color: theme.accent }} className="shrink-0" />
            )}
            <h3 id="yapto-readme-modal-title" className="text-sm font-bold truncate">
              {meta.title}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={githubDocUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (isNativeAndroidApp()) {
                  e.preventDefault();
                  void openExternalBrowserUrl(githubDocUrl).catch(() => {});
                }
              }}
              className="min-h-[34px] px-3 py-1 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all whitespace-nowrap shrink-0"
              style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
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
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label={meta.closeAriaLabel}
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
            onClick={(e) => {
              const target = e.target instanceof Element ? e.target.closest('a[href]') : null;
              const href = target?.getAttribute('href')?.trim() || '';
              if (!href) return;

              const normalizedHref = href.replace(/^\.\//, '');
              if (onSelectDoc) {
                if (/^changelog\.md(?:#.*)?$/i.test(normalizedHref)) {
                  e.preventDefault();
                  onSelectDoc('changelog');
                  return;
                }
                if (/^quick-start\.md(?:#.*)?$/i.test(normalizedHref)) {
                  e.preventDefault();
                  onSelectDoc('quickstart');
                  return;
                }
                if (/^readme\.md(?:#.*)?$/i.test(normalizedHref)) {
                  e.preventDefault();
                  onSelectDoc('readme');
                  return;
                }
              }

              if (isNativeAndroidApp() && /^https?:\/\//i.test(href)) {
                e.preventDefault();
                void openExternalBrowserUrl(href).catch(() => {});
              }
            }}
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        </div>
      </div>
    </div>
  );
};
