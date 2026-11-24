import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import { marked } from 'marked';
import { AppSettings, NoteFile, ThemeDefinition, getEffectiveFontSize } from '../types';
import { transformAllNoteLinksHtml } from '../utils/wikiLinks';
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
  onWikiLinkClick?: (target: string, sourceNote?: NoteFile) => void;
  onViewTagInFiles?: (tag: string) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  openDailyAtToday?: boolean;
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
    onWikiLinkClick,
    onViewTagInFiles,
    scrollContainerRef,
    onScroll,
    openDailyAtToday = false,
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

    useEffect(() => {
      setActiveTagNav(null);
    }, [note.id]);

    // Lightweight manifest key so unrelated edits to other notes' body text do not re-parse this preview
    const vaultManifestKey = useMemo(() => {
      if (!allNotes || allNotes.length === 0) return '';
      return allNotes.map((n) => `${n.id}\0${n.path}\0${n.name}`).join('\n');
    }, [allNotes]);

    const isDocumentEmpty = !(note.content || '').trim();

    const htmlContent = useMemo(() => {
      try {
        const { body, frontmatterTags } = prepareMarkdownForRender(note.content || '');
        const bodyInput = body.trim().length === 0 && frontmatterTags.length > 0 ? '' : body;
        const parsed = bodyInput ? (marked.parse(bodyInput) as string) : '';
        const linkTargets = allNotesRef.current || [];
        const currentMeta: NoteFile = {
          ...note,
        };
        const withWikiLinks = transformAllNoteLinksHtml(parsed, linkTargets, currentMeta);
        const withHashtags = transformMarkdownHashtagsHtml(withWikiLinks, { forExport: false });
        const frontmatterBar = buildFrontmatterTagsHtml(frontmatterTags, { forExport: false });
        const combined = `${frontmatterBar}${withHashtags}`;

        if (!combined.includes('<input') && !combined.includes('<INPUT')) {
          return combined;
        }

        // Strip disabled attributes from all checkboxes (both checked and unchecked) so they are fully interactive in both directions
        return combined.replace(/<input\b([^>]*?)>/gi, (match, attrs) => {
          if (/type=["']?checkbox["']?/i.test(attrs)) {
            const cleanedAttrs = attrs
              .replace(/\s*disabled(?:=(?:""|''|["']disabled["']|true))?/gi, '')
              .trim();
            const hasClass = /class=["']([^"']*)["']/i.test(cleanedAttrs);
            const withClass = hasClass
              ? cleanedAttrs.replace(
                  /class=["']([^"']*)["']/i,
                  'class="$1 task-checkbox cursor-pointer"'
                )
              : `${cleanedAttrs} class="task-checkbox cursor-pointer"`;
            return `<input ${withClass}>`;
          }
          return match;
        });
      } catch (e) {
        console.error('Failed to parse markdown:', e);
        return '<p>Error rendering markdown preview</p>';
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [note.id, note.name, note.path, note.content, vaultManifestKey]);

    // Reset cached hashtag DOM map whenever rendered HTML updates
    useEffect(() => {
      tagElementIndexRef.current = null;
      prevActiveTagElRef.current = null;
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
      // eslint-disable-next-line react-hooks/exhaustive-deps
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

        // 2. Check if clicked element or parent is an internal wiki-link or relative markdown note link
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

        // Ignore clicks on standard hyperlinks so normal navigation isn't treated as a task click
        if (target.closest('a:not(.wiki-link)')) {
          return;
        }

        // Check if clicked element is a checkbox or within a task-list-item
        const isCheckbox =
          target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox';
        const taskListItem = target.closest('li.task-list-item') as HTMLElement | null;

        if ((isCheckbox || taskListItem) && onContentChange) {
          const checkboxEl = isCheckbox
            ? (target as HTMLInputElement)
            : (taskListItem?.querySelector('input[type="checkbox"]') as HTMLInputElement | null);

          if (!checkboxEl) return;

          // Find the index of this checkbox among all checkboxes in the rendered preview
          const container = e.currentTarget;
          const allCheckboxes = Array.from(container.querySelectorAll('input[type="checkbox"]'));
          const checkboxIndex = allCheckboxes.indexOf(checkboxEl);

          if (checkboxIndex !== -1) {
            // Toggle the corresponding N-th task checkbox in the note source (supports both directions: [ ] <-> [x])
            const lines = note.content.split('\n');
            let currentTaskIdx = 0;
            let updated = false;

            for (let i = 0; i < lines.length; i++) {
              const line = lines[i];
              const taskMatch = line.match(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([\sxX]+)(\])(.*)$/);
              if (taskMatch) {
                if (currentTaskIdx === checkboxIndex) {
                  const isChecked = taskMatch[2].toLowerCase().includes('x');
                  const newCheck = isChecked ? ' ' : 'x';
                  lines[i] = `${taskMatch[1]}${newCheck}${taskMatch[3]}${taskMatch[4]}`;
                  updated = true;
                  break;
                }
                currentTaskIdx++;
              }
            }

            if (updated) {
              onContentChange(lines.join('\n'));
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
          : 'inherit';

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
            '--preview-text-secondary': theme.textSecondary,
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
                className="w-12 h-12 rounded-2xl border flex items-center justify-center mb-3.5"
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
            onWikiLinkClick={onWikiLinkClick}
          />
        )}
      </div>
    );
  }
);

MarkdownPreview.displayName = 'MarkdownPreview';
