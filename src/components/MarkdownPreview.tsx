import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import { marked } from 'marked';
import { AppSettings, NoteFile, ThemeDefinition, getEffectiveFontSize } from '../types';
import {
  slugifyMarkdownHeading,
  transformAllNoteLinksHtml,
  UnlinkedMentionItem,
} from '../utils/wikiLinks';
import {
  buildFrontmatterTagsHtml,
  doesNoteMatchTag,
  normalizeTag,
  prepareMarkdownForRender,
  transformMarkdownHashtagsHtml,
} from '../utils/markdownTags';
import { BacklinksPanel } from './BacklinksPanel';
import { TagNavigatorBar } from './TagNavigatorBar';
import { BrandMark } from './BrandMark';
import { findTodayDailyHeading } from '../utils/dailyNotes';
import { transformDailyReminderHtml } from '../utils/dailyReminders';
import {
  CheckboxAdmonitionSymbol,
  MarkdownCheckboxMarker,
  getCheckboxAdmonitionMeta,
  getCheckboxStateByKey,
  preprocessMarkdownCheckboxesForMarked,
  resolveInteractiveTaskCheckboxTarget,
  transformRenderedTaskListHtml,
  updateNthCheckboxStateInContent,
  updateNthTaskAdmonitionInContent,
} from '../utils/markdownCheckboxes';
import {
  ensureCodeLanguagesLoadedForHtml,
  transformRenderedCodeBlocksHtml,
} from '../utils/codeHighlighting';
import { getCsvRainbowPalette } from '../utils/csvLanguage';
import { CheckboxStatusMenu } from './CheckboxStatusMenu';
import { LocalAssetPreviewModal } from './LocalAssetPreviewModal';
import { directoryStorageService } from '../services/directoryStorageService';

marked.setOptions({
  gfm: true,
  breaks: true,
});

interface PreviewDocumentBodyProps {
  htmlContent: string;
  previewBodyRef: React.RefObject<HTMLDivElement | null>;
  textPrimary: string;
  effectiveFontSize: number;
  fontFamilyCss: string;
}

const PreviewDocumentBody = React.memo<PreviewDocumentBodyProps>(
  ({ htmlContent, previewBodyRef, textPrimary, effectiveFontSize, fontFamilyCss }) => (
    <div
      ref={previewBodyRef}
      className="markdown-body w-full"
      dangerouslySetInnerHTML={{ __html: htmlContent }}
      style={
        {
          color: textPrimary,
          fontSize: `${effectiveFontSize}px`,
          '--app-document-font-size': `${effectiveFontSize}px`,
          '--app-editor-font-size': `${effectiveFontSize}px`,
          fontFamily: fontFamilyCss,
        } as React.CSSProperties
      }
    />
  )
);

PreviewDocumentBody.displayName = 'PreviewDocumentBody';

interface MarkdownPreviewProps {
  note: NoteFile;
  theme: ThemeDefinition;
  settings?: AppSettings;
  fontSize?: number;
  fontFamily?: 'monospace' | 'sans' | 'serif';
  onContentChange?: (newContent: string) => void;
  allNotes?: NoteFile[];
  onNavigateNote?: (noteId: string) => void;
  onNavigateNoteAtLine?: (noteId: string, lineIndex: number) => void;
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  onConvertUnlinkedMention?: (targetNote: NoteFile, mention: UnlinkedMentionItem) => void;
  onViewTagInFiles?: (tag: string) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  openDailyAtToday?: boolean;
  onScheduledLineApplied?: (lineIndex: number, updatedContent: string) => void;
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = React.memo(
  ({
    note,
    theme,
    settings,
    fontSize,
    fontFamily = 'sans',
    onContentChange,
    allNotes,
    onNavigateNote,
    onNavigateNoteAtLine,
    onWikiLinkClick,
    onConvertUnlinkedMention,
    onViewTagInFiles,
    scrollContainerRef,
    onScroll,
    openDailyAtToday = false,
    onScheduledLineApplied,
  }) => {
    const effectiveFontSize = getEffectiveFontSize(fontSize);
    const previewBodyRef = useRef<HTMLDivElement>(null);
    const fallbackScrollRef = useRef<HTMLDivElement>(null);
    const activeScrollRef = scrollContainerRef || fallbackScrollRef;
    const allNotesRef = useRef(allNotes);
    allNotesRef.current = allNotes;

    const tagElementIndexRef = useRef<Map<string, HTMLElement[]> | null>(null);
    const prevActiveTagElRef = useRef<HTMLElement | null>(null);
    const shouldScrollTagIntoViewRef = useRef(false);

    const [activeTagNav, setActiveTagNav] = useState<{
      tag: string;
      normalized: string;
      activeIndex: number;
      totalCount: number;
    } | null>(null);

    const [checkboxMenu, setCheckboxMenu] = useState<{
      taskIndex: number;
      currentMarker: MarkdownCheckboxMarker;
      currentAdmonition: CheckboxAdmonitionSymbol | null;
      anchorRect: { top: number; bottom: number; left: number; right: number };
    } | null>(null);
    const [previewAssetRelPath, setPreviewAssetRelPath] = useState<string | null>(null);
    const [codeLanguageVersion, setCodeLanguageVersion] = useState(0);

    useEffect(() => {
      setActiveTagNav(null);
      setCheckboxMenu(null);
      setPreviewAssetRelPath(null);
    }, [note.id]);

    // Lightweight manifest key so unrelated edits to other notes' body text do not re-parse this preview
    const vaultManifestKey = useMemo(() => {
      if (!allNotes || allNotes.length === 0) return '';
      return allNotes.map((n) => `${n.id}\0${n.path}\0${n.name}`).join('\n');
    }, [allNotes]);

    const isDailyNote = Boolean(
      openDailyAtToday ||
      note.isQuickNote ||
      note.name.toLowerCase().includes('daily-notes') ||
      (settings?.dailyNotesFileName && note.name === settings.dailyNotesFileName)
    );

    const isDocumentEmpty = !(note.content || '').trim();

    const htmlContent = useMemo(() => {
      try {
        const { body, frontmatterTags } = prepareMarkdownForRender(note.content || '');
        const rawBodyInput = body.trim().length === 0 && frontmatterTags.length > 0 ? '' : body;
        const bodyInput = rawBodyInput ? preprocessMarkdownCheckboxesForMarked(rawBodyInput) : '';
        const parsed = bodyInput ? (marked.parse(bodyInput) as string) : '';
        const linkTargets = allNotesRef.current || [];
        const currentMeta: NoteFile = {
          ...note,
        };
        const withWikiLinks = transformAllNoteLinksHtml(parsed, linkTargets, currentMeta);
        const withHashtags = transformMarkdownHashtagsHtml(withWikiLinks, { forExport: false });
        const frontmatterBar = buildFrontmatterTagsHtml(frontmatterTags, { forExport: false });
        const combined = `${frontmatterBar}${withHashtags}`;
        const withTasks = transformRenderedTaskListHtml(combined, { interactive: true });

        const withReminders = isDailyNote
          ? transformDailyReminderHtml(withTasks, note.content || '', settings)
          : withTasks;

        return transformRenderedCodeBlocksHtml(withReminders, {
          interactive: true,
          csvHighlightMode: settings?.csvHighlightMode || 'columns-and-header',
          csvColorPalette: settings?.csvColorPalette === 'theme' ? 'theme' : 'rainbow',
        });
      } catch (e) {
        console.error('Failed to parse markdown:', e);
        return '<p>Error rendering markdown preview</p>';
      }
    }, [
      note.id,
      note.name,
      note.path,
      note.content,
      vaultManifestKey,
      isDailyNote,
      settings?.dailyNotesDateFormat,
      settings?.csvHighlightMode,
      settings?.csvColorPalette,
      codeLanguageVersion,
    ]);

    useEffect(() => {
      let cancelled = false;
      void ensureCodeLanguagesLoadedForHtml(htmlContent).then((loadedNew) => {
        if (!cancelled && loadedNew) {
          setCodeLanguageVersion((v) => v + 1);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [htmlContent]);

    // Reset cached hashtag DOM map & hydrate local workspace image object URLs whenever HTML updates
    useEffect(() => {
      tagElementIndexRef.current = null;
      prevActiveTagElRef.current = null;

      const root = previewBodyRef.current;
      if (!root) return;
      const localImgs = Array.from(
        root.querySelectorAll('img[data-local-asset-path]')
      ) as HTMLImageElement[];
      if (localImgs.length === 0) return;

      let cancelled = false;
      localImgs.forEach((img) => {
        const relPath = img.getAttribute('data-local-asset-path');
        if (!relPath) return;
        void directoryStorageService.resolveAssetObjectUrl(relPath).then((res) => {
          if (cancelled) return;
          if (res?.url) {
            img.src = res.url;
            img.removeAttribute('data-missing-asset');
          } else {
            img.setAttribute('data-missing-asset', 'true');
            const orig = img.getAttribute('data-original-src') || relPath;
            img.alt = img.alt
              ? `${img.alt} (Missing offline asset: ${orig})`
              : `Missing offline asset: ${orig}`;
          }
        });
      });

      return () => {
        cancelled = true;
      };
    }, [htmlContent]);

    // Always scroll preview to today's heading when opening the Daily Notes tab
    useEffect(() => {
      if (!openDailyAtToday || !settings) return;
      const todayHeading = findTodayDailyHeading(note.content, settings);
      if (!todayHeading) return;
      const targetTitleNorm = todayHeading.titleText.replace(/\s+/g, ' ').trim().toLowerCase();
      const rafId = requestAnimationFrame(() => {
        const container = activeScrollRef.current;
        const body = previewBodyRef.current;
        if (!container || !body) return;
        const headings = Array.from(body.querySelectorAll('h1, h2, h3, h4, h5, h6'));
        const match = headings.find((el) => {
          const textNorm = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
          return (
            textNorm === targetTitleNorm ||
            (todayHeading.isoDate ? textNorm.includes(todayHeading.isoDate) : false)
          );
        });
        if (match) {
          const containerRect = container.getBoundingClientRect();
          const matchRect = match.getBoundingClientRect();
          container.scrollTop += matchRect.top - containerRect.top - 8;
        }
      });
      return () => cancelAnimationFrame(rafId);
    }, [openDailyAtToday, note.id]);

    const getTagElementsMap = useCallback((): Map<string, HTMLElement[]> => {
      if (tagElementIndexRef.current) return tagElementIndexRef.current;
      const map = new Map<string, HTMLElement[]>();
      if (!previewBodyRef.current) return map;

      const allEls = previewBodyRef.current.querySelectorAll('.md-hashtag');
      for (let i = 0; i < allEls.length; i++) {
        const el = allEls[i] as HTMLElement;
        const raw = el.getAttribute('data-md-tag') || '';
        let decoded = raw;
        try {
          decoded = decodeURIComponent(raw);
        } catch {
          // Keep raw value if decoding fails
        }
        const norm = normalizeTag(decoded);
        if (!norm) continue;
        let list = map.get(norm);
        if (!list) {
          list = [];
          map.set(norm, list);
        }
        list.push(el);
      }
      tagElementIndexRef.current = map;
      return map;
    }, []);

    useEffect(() => {
      if (prevActiveTagElRef.current) {
        prevActiveTagElRef.current.removeAttribute('data-active-match');
        prevActiveTagElRef.current = null;
      }
      if (!activeTagNav) return;

      const matching = getTagElementsMap().get(activeTagNav.normalized) || [];
      if (matching.length === 0) return;

      const clampedIdx = Math.min(activeTagNav.activeIndex, matching.length - 1);
      const targetEl = matching[clampedIdx];
      if (targetEl) {
        targetEl.setAttribute('data-active-match', 'true');
        prevActiveTagElRef.current = targetEl;
        if (shouldScrollTagIntoViewRef.current) {
          shouldScrollTagIntoViewRef.current = false;
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }, [activeTagNav, htmlContent, getTagElementsMap]);

    const otherFilesTagCount = useMemo(() => {
      if (!activeTagNav || !allNotes) return 0;
      return allNotes.filter(
        (n) => n.id !== note.id && doesNoteMatchTag(n, activeTagNav.tag, settings)
      ).length;
    }, [activeTagNav, allNotes, note.id, settings?.todoFilePath, settings?.doneFilePath]);

    const handleStepTagNav = useCallback(
      (delta: 1 | -1) => {
        if (!activeTagNav) return;
        const matching = getTagElementsMap().get(activeTagNav.normalized) || [];
        const total = matching.length;
        if (total === 0) return;
        const nextIdx = (activeTagNav.activeIndex + delta + total) % total;
        shouldScrollTagIntoViewRef.current = true;
        setActiveTagNav({
          ...activeTagNav,
          activeIndex: nextIdx,
          totalCount: total,
        });
      },
      [activeTagNav, getTagElementsMap]
    );

    // Handle clicking interactive #tags, checkboxes, and wiki/relative markdown links in preview
    const handlePreviewClick = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;

        // 0. Fenced code block Copy button
        const copyCodeBtn = target.closest('.md-code-copy-btn') as HTMLButtonElement | null;
        if (copyCodeBtn) {
          e.preventDefault();
          e.stopPropagation();
          const codeEl = copyCodeBtn.closest('.md-code-block')?.querySelector('pre code');
          const codeText = codeEl?.textContent || '';
          const markCopied = () => {
            copyCodeBtn.setAttribute('data-copied', 'true');
            const labelEl = copyCodeBtn.querySelector('.md-code-copy-label');
            if (labelEl) labelEl.textContent = 'Copied';
            const prevTimer = Number(copyCodeBtn.dataset.copyTimerId || 0);
            if (prevTimer) window.clearTimeout(prevTimer);
            const timerId = window.setTimeout(() => {
              copyCodeBtn.removeAttribute('data-copied');
              if (labelEl) labelEl.textContent = 'Copy';
              delete copyCodeBtn.dataset.copyTimerId;
            }, 1800);
            copyCodeBtn.dataset.copyTimerId = String(timerId);
          };

          if (navigator.clipboard?.writeText) {
            void navigator.clipboard
              .writeText(codeText)
              .then(markCopied)
              .catch(() => {
                try {
                  const ta = document.createElement('textarea');
                  ta.value = codeText;
                  ta.style.position = 'fixed';
                  ta.style.opacity = '0';
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand('copy');
                  document.body.removeChild(ta);
                  markCopied();
                } catch {
                  // Ignore clipboard failure
                }
              });
          } else {
            try {
              const ta = document.createElement('textarea');
              ta.value = codeText;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.select();
              document.execCommand('copy');
              document.body.removeChild(ta);
              markCopied();
            } catch {
              // Ignore clipboard failure
            }
          }
          return;
        }

        // 1. In-document #tag navigation first (with Other files button in TagNavigatorBar)
        const tagEl = target.closest('.md-hashtag') as HTMLElement | null;
        if (tagEl) {
          e.preventDefault();
          e.stopPropagation();
          const rawTag = tagEl.getAttribute('data-md-tag') || '';
          let decoded = rawTag;
          try {
            decoded = decodeURIComponent(rawTag);
          } catch {
            // Fallback to raw
          }
          const norm = normalizeTag(decoded);
          if (norm) {
            const matching = getTagElementsMap().get(norm) || [];
            const idx = Math.max(0, matching.indexOf(tagEl));
            shouldScrollTagIntoViewRef.current = false;
            setActiveTagNav({
              tag: decoded,
              normalized: norm,
              activeIndex: idx,
              totalCount: Math.max(1, matching.length),
            });
          }
          return;
        }

        // 2. Check if clicked element or parent is a local workspace asset link
        const assetLinkEl = target.closest('.local-asset-link') as HTMLElement | null;
        if (assetLinkEl) {
          e.preventDefault();
          e.stopPropagation();
          const relPath = assetLinkEl.getAttribute('data-local-asset-path');
          if (relPath) {
            setPreviewAssetRelPath(relPath);
            return;
          }
        }

        // 3. Check if clicked element or parent is an internal wiki-link or relative markdown note link
        const wikiLinkEl = target.closest('.wiki-link') as HTMLElement | null;
        if (wikiLinkEl) {
          e.preventDefault();
          const rawTarget = wikiLinkEl.getAttribute('data-wiki-target');
          if (rawTarget && onWikiLinkClick) {
            try {
              onWikiLinkClick(decodeURIComponent(rawTarget), note);
            } catch {
              onWikiLinkClick(rawTarget, note);
            }
            return;
          }
        }

        // 3. Checkbox status picker menu trigger (for both standard '...' trigger and extended state badge button)
        const stateMenuTrigger = target.closest(
          '.task-state-menu-trigger, .task-state-btn'
        ) as HTMLElement | null;
        if (stateMenuTrigger && onContentChange) {
          e.preventDefault();
          e.stopPropagation();
          const rawIdx =
            stateMenuTrigger.getAttribute('data-task-menu-index') ??
            stateMenuTrigger.getAttribute('data-task-index');
          const taskIndex = rawIdx !== null ? Number.parseInt(rawIdx, 10) : NaN;
          if (!Number.isNaN(taskIndex)) {
            const stateKey = stateMenuTrigger.getAttribute('data-task-state') || 'unchecked';
            const currentMarker = getCheckboxStateByKey(stateKey)?.marker ?? ' ';
            const parentLi = stateMenuTrigger.closest('li.task-list-item');
            const admEl = parentLi?.querySelector(
              ':scope > .task-admonition, :scope > p > .task-admonition'
            );
            const admMeta = admEl
              ? getCheckboxAdmonitionMeta(admEl.textContent?.trim() || '')
              : null;
            const rect = stateMenuTrigger.getBoundingClientRect();
            setCheckboxMenu({
              taskIndex,
              currentMarker,
              currentAdmonition: admMeta?.symbol ?? null,
              anchorRect: {
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right,
              },
            });
          }
          return;
        }

        // Same-note Markdown heading links (<a href="#heading">)
        const hashAnchorEl = target.closest(
          'a[href^="#"]:not(.wiki-link)'
        ) as HTMLAnchorElement | null;
        if (hashAnchorEl) {
          const href = (hashAnchorEl.getAttribute('href') || '').trim();
          const fragment = href.slice(1);
          if (fragment) {
            e.preventDefault();
            let decodedFragment = fragment;
            try {
              decodedFragment = decodeURIComponent(fragment);
            } catch {
              // Keep raw fragment
            }
            const targetSlug =
              slugifyMarkdownHeading(decodedFragment) || decodedFragment.toLowerCase();
            const container = activeScrollRef.current;
            const body = previewBodyRef.current;
            if (container && body) {
              const headings = Array.from(body.querySelectorAll('h1, h2, h3, h4, h5, h6'));
              const match = headings.find((el) => {
                const elId = (el.getAttribute('id') || '').toLowerCase();
                if (elId && (elId === decodedFragment.toLowerCase() || elId === targetSlug)) {
                  return true;
                }
                const headingSlug = slugifyMarkdownHeading(el.textContent || '');
                return Boolean(targetSlug && headingSlug === targetSlug);
              });
              if (match) {
                const containerRect = container.getBoundingClientRect();
                const matchRect = match.getBoundingClientRect();
                container.scrollTop += matchRect.top - containerRect.top - 8;
                return;
              }
            }
            if (onWikiLinkClick) {
              onWikiLinkClick(href, note);
            }
            return;
          }
        }

        // Ignore clicks on standard hyperlinks or other buttons so normal navigation isn't treated as a task click
        if (target.closest('a:not(.wiki-link), button')) {
          return;
        }

        // 4. Quick toggle for standard [ ] / [x] checkboxes ONLY when clicking the checkbox or its subtle hit area
        const checkboxEl = resolveInteractiveTaskCheckboxTarget(target) as HTMLInputElement | null;
        if (checkboxEl && onContentChange) {
          if (target !== checkboxEl) {
            e.preventDefault();
          }
          const rawIdx = checkboxEl.getAttribute('data-task-index');
          const taskIndex = rawIdx !== null ? Number.parseInt(rawIdx, 10) : NaN;
          if (!Number.isNaN(taskIndex)) {
            const stateKey = checkboxEl.getAttribute('data-task-state') || 'unchecked';
            const nextMarker: MarkdownCheckboxMarker = stateKey === 'checked' ? ' ' : 'x';
            const { updatedContent, changed } = updateNthCheckboxStateInContent(
              note.content,
              taskIndex,
              nextMarker
            );
            if (changed) {
              onContentChange(updatedContent);
              return;
            }
          }
        }
      },
      [getTagElementsMap, note, onContentChange, onWikiLinkClick]
    );

    const fontFamilyCss =
      fontFamily === 'monospace'
        ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'
        : fontFamily === 'serif'
          ? 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif'
          : 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    return (
      <div
        className="markdown-preview-root flex flex-col h-full w-full select-text relative overflow-hidden"
        style={
          {
            backgroundColor: theme.bgCanvas,
            color: theme.textPrimary,
            '--app-document-font-size': `${effectiveFontSize}px`,
            '--preview-accent': theme.accent,
            '--preview-accent-tonal': theme.accentTonal,
            '--preview-border': theme.border,
            '--preview-surface': theme.bgSurface,
            '--preview-text-primary': theme.textPrimary,
            '--preview-text-secondary': theme.textSecondary,
            '--preview-heading-color': theme.textPrimary,
            '--preview-bold-color': theme.textPrimary,
            '--preview-italic-color': theme.textPrimary,
            '--preview-link-color': theme.syntax.link,
            '--preview-code-color': theme.textPrimary,
            '--preview-code-bg': theme.syntax.inlineCodeBg,
            '--preview-pre-bg': theme.codeBg,
            '--preview-quote-color': theme.textSecondary,
            '--preview-list-marker': theme.textSecondary,
            '--preview-syntax-keyword': theme.syntax.keyword,
            '--preview-syntax-string': theme.syntax.string,
            '--preview-syntax-number': theme.syntax.number,
            '--preview-syntax-comment': theme.syntax.comment,
            '--preview-syntax-heading': theme.syntax.heading,
            '--preview-syntax-bold': theme.syntax.bold,
            '--preview-syntax-link': theme.syntax.link,
            '--preview-syntax-inline-code': theme.syntax.inlineCode,
            '--preview-syntax-quote': theme.syntax.quote,
            ...Object.fromEntries(
              getCsvRainbowPalette(theme.type).map((hex, i) => [`--preview-csv-col-${i}`, hex])
            ),
          } as React.CSSProperties
        }
      >
        {activeTagNav && (
          <TagNavigatorBar
            tag={activeTagNav.tag}
            currentIndex={activeTagNav.activeIndex}
            totalCount={activeTagNav.totalCount}
            otherFilesCount={otherFilesTagCount}
            theme={theme}
            onPrev={() => handleStepTagNav(-1)}
            onNext={() => handleStepTagNav(1)}
            onViewOtherFiles={(tag) => onViewTagInFiles?.(tag)}
            onClose={() => setActiveTagNav(null)}
          />
        )}
        {/* Scrollable rendered markdown document */}
        <div
          ref={activeScrollRef}
          onScroll={onScroll}
          className="flex-1 overflow-y-auto p-1.5 sm:p-2 flex flex-col"
          onClick={handlePreviewClick}
          style={{ fontSize: `${effectiveFontSize}px` }}
        >
          {isDocumentEmpty ? (
            <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center select-none">
              <div
                className="w-12 h-12 rounded-[2px] border flex items-center justify-center mb-3.5"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                <BrandMark size={26} accentColor={theme.accent} />
              </div>
              <p className="text-sm font-semibold mb-1" style={{ color: theme.textPrimary }}>
                Empty note
              </p>
              <p className="text-xs max-w-xs" style={{ color: theme.textSecondary }}>
                Switch to Edit mode to add Markdown headings, lists, or plain-text notes.
              </p>
            </div>
          ) : (
            <PreviewDocumentBody
              htmlContent={htmlContent}
              previewBodyRef={previewBodyRef}
              textPrimary={theme.textPrimary}
              effectiveFontSize={effectiveFontSize}
              fontFamilyCss={fontFamilyCss}
            />
          )}
        </div>

        {/* Backlinks panel docked at the bottom, matching editor view */}
        {allNotes && onNavigateNote && (
          <BacklinksPanel
            currentNote={note}
            allNotes={allNotes}
            theme={theme}
            onNavigateNote={onNavigateNote}
            onNavigateNoteAtLine={onNavigateNoteAtLine}
            onWikiLinkClick={onWikiLinkClick}
            onConvertUnlinkedMention={onConvertUnlinkedMention}
            showUnlinkedMentions={Boolean(settings?.showUnlinkedMentions)}
          />
        )}

        <CheckboxStatusMenu
          isOpen={Boolean(checkboxMenu)}
          anchorRect={checkboxMenu?.anchorRect ?? null}
          currentMarker={checkboxMenu?.currentMarker ?? null}
          currentAdmonition={checkboxMenu?.currentAdmonition ?? null}
          theme={theme}
          onSelect={(marker) => {
            if (!checkboxMenu || !onContentChange) return;
            const prevContent = note.content;
            const { updatedContent, changed } = updateNthCheckboxStateInContent(
              prevContent,
              checkboxMenu.taskIndex,
              marker
            );
            if (changed) {
              onContentChange(updatedContent);
              if (marker === '<' && onScheduledLineApplied) {
                const oldLines = prevContent.split(/\r?\n/);
                const newLines = updatedContent.split(/\r?\n/);
                const changedIdx = newLines.findIndex((ln, idx) => ln !== oldLines[idx]);
                if (changedIdx !== -1) {
                  onScheduledLineApplied(changedIdx, updatedContent);
                }
              }
            }
          }}
          onSelectAdmonition={(symbol) => {
            if (!checkboxMenu || !onContentChange) return;
            const { updatedContent, changed } = updateNthTaskAdmonitionInContent(
              note.content,
              checkboxMenu.taskIndex,
              symbol
            );
            if (changed) {
              onContentChange(updatedContent);
            }
          }}
          onClose={() => setCheckboxMenu(null)}
        />

        <LocalAssetPreviewModal
          assetRelPath={previewAssetRelPath}
          theme={theme}
          onClose={() => setPreviewAssetRelPath(null)}
        />
      </div>
    );
  }
);

MarkdownPreview.displayName = 'MarkdownPreview';
