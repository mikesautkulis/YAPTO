import { marked } from 'marked';
import { AppSettings, NoteFile, ThemeDefinition } from '../types';
import { transformAllNoteLinksHtml } from './wikiLinks';
import {
  buildFrontmatterTagsHtml,
  prepareMarkdownForRender,
  transformMarkdownHashtagsHtml,
} from './markdownTags';
import { getDateProximityTier } from './dateFormatter';
import { isHiddenTodoLine } from './todoHidden';
import { isCancelledTodoLine } from './todoStatus';
import { isDoneArchiveNote, isTodoOrDoneNote } from './filePaths';
import {
  preprocessMarkdownCheckboxesForMarked,
  transformRenderedTaskListHtml,
} from './markdownCheckboxes';
import {
  ensureCodeLanguagesLoadedForMarkdown,
  transformRenderedCodeBlocksHtml,
} from './codeHighlighting';
import { getCsvRainbowPalette } from './csvLanguage';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Builds a clean, fully standalone, self-contained HTML document with embedded CSS.
 */
export function buildStandaloneHtml(
  note: NoteFile,
  theme: ThemeDefinition,
  allNotes: NoteFile[] = [],
  settings?: AppSettings
): string {
  const isDoneArchive = isDoneArchiveNote(note, settings);
  const isTodo = isTodoOrDoneNote(note, settings);
  let bodyContent = '';

  if (isTodo) {
    const lines = (note.content || '')
      .split('\n')
      .filter((l) => l.trim().length > 0 && !isHiddenTodoLine(l));
    const renderedLines = lines
      .map((line) => {
        const isCancelled = isCancelledTodoLine(line);
        const isDone = line.startsWith('x ') && !isCancelled;
        const priMatch = line.match(/^\(([A-Za-z])\)\s+/);
        const pri = priMatch ? priMatch[1] : null;
        let text = line;
        if (line.startsWith('x ')) text = text.substring(2);
        if (priMatch) text = text.replace(/^\([A-Za-z]\)\s+/, '');

        // Escape raw text before injecting badge spans
        text = escapeHtml(text);

        // Highlight leading completion/creation YYYY-MM-DD dates in archive/task lines cleanly
        text = text.replace(
          /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{4}-\d{2}-\d{2}))?/,
          (_, firstDate: string, secondDate?: string) =>
            secondDate
              ? `<span class="tag-meta-date">${firstDate}</span> <span class="tag-meta-date">${secondDate}</span>`
              : `<span class="tag-meta-date">${firstDate}</span>`
        );

        // Format +project, @context, due:, t:, rec:, pri:, and status:cancelled
        text = text
          .replace(/(^|\s)(\+[\w-]+)/g, '$1<span class="tag-proj">$2</span>')
          .replace(/(^|\s)(@[\w-]+)/g, '$1<span class="tag-ctx">$2</span>')
          .replace(/(pri:[A-Za-z])/g, '<span class="tag-pri-meta">$1</span>')
          .replace(/(due:(\d{4}-\d{2}-\d{2}))/g, (_, full, dateStr) => {
            const prox = getDateProximityTier(dateStr);
            const overdueCls = prox.isOverdue ? ' tag-date-overdue' : '';
            return `<span class="tag-due tag-date-tier-${prox.tier}${overdueCls}">${full}</span>`;
          })
          .replace(/(t:(\d{4}-\d{2}-\d{2}))/g, (_, full, dateStr) => {
            const prox = getDateProximityTier(dateStr);
            const overdueCls = prox.isOverdue ? ' tag-date-overdue' : '';
            return `<span class="tag-thresh tag-date-tier-${prox.tier}${overdueCls}">${full}</span>`;
          })
          .replace(/(rec:\+?\d+[dbwmyDBWMY])/g, '<span class="tag-rec">$1</span>')
          .replace(
            /(status:(?:cancelled|canceled|wontdo))/gi,
            '<span class="tag-cancelled">$1</span>'
          );

        const stateClass = isCancelled ? 'is-cancelled' : isDone ? 'is-done' : '';
        const checkboxMarkup = isCancelled
          ? '<span class="cancel-mark" aria-label="Cancelled">&#x2715;</span>'
          : `<input type="checkbox" ${isDone ? 'checked' : ''} disabled />`;

        return `
          <li class="task-item ${stateClass}">
            ${checkboxMarkup}
            ${pri ? `<span class="priority-badge pri-${pri}">(${pri})</span>` : ''}
            <span class="task-text">${text}</span>
          </li>`;
      })
      .join('\n');

    const emptyNotice =
      lines.length === 0
        ? `<p style="color: var(--text-muted); font-style: italic;">No tasks in ${escapeHtml(note.name)}.</p>`
        : '';

    bodyContent =
      emptyNotice ||
      `<ul class="todo-list${isDoneArchive ? ' is-done-archive' : ''}">\n${renderedLines}\n</ul>`;
  } else {
    try {
      marked.setOptions({ gfm: true, breaks: true });
      const { body, frontmatterTags } = prepareMarkdownForRender(note.content || '');
      const rawBodyInput =
        body.trim().length === 0 && frontmatterTags.length > 0 ? '' : body || '*Empty document*';
      const bodyInput = rawBodyInput ? preprocessMarkdownCheckboxesForMarked(rawBodyInput) : '';
      const rawHtml = bodyInput ? (marked.parse(bodyInput) as string) : '';
      const withWikiLinks = transformAllNoteLinksHtml(rawHtml, allNotes, note, { forExport: true });
      const withHashtags = transformMarkdownHashtagsHtml(withWikiLinks, { forExport: true });
      const frontmatterBar = buildFrontmatterTagsHtml(frontmatterTags, { forExport: true });
      const withTasks = transformRenderedTaskListHtml(`${frontmatterBar}${withHashtags}`, {
        interactive: false,
      });
      bodyContent = transformRenderedCodeBlocksHtml(withTasks, {
        interactive: false,
        csvHighlightMode: settings?.csvHighlightMode || 'columns-and-header',
        csvColorPalette: settings?.csvColorPalette === 'theme' ? 'theme' : 'rainbow',
      });
    } catch {
      bodyContent = `<pre>${escapeHtml(note.content)}</pre>`;
    }
  }

  const title = escapeHtml(note.name.replace(/\.(md|txt)$/i, ''));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    :root {
      --bg: ${theme.bgCanvas};
      --surface: ${theme.bgSurface};
      --text: ${theme.textPrimary};
      --text-muted: ${theme.textSecondary};
      --border: ${theme.border};
      --accent: ${theme.accent};
      --accent-tonal: ${theme.accentTonal};
      --heading: ${theme.textPrimary};
      --bold: ${theme.textPrimary};
      --italic: ${theme.textPrimary};
      --link: ${theme.syntax.link};
      --inline-code: ${theme.textPrimary};
      --inline-code-bg: ${theme.syntax.inlineCodeBg};
      --pre-bg: ${theme.codeBg};
      --quote: ${theme.textSecondary};
      --list-marker: ${theme.textSecondary};
      --syntax-keyword: ${theme.syntax.keyword};
      --syntax-string: ${theme.syntax.string};
      --syntax-number: ${theme.syntax.number};
      --syntax-comment: ${theme.syntax.comment};
      --syntax-heading: ${theme.syntax.heading};
      --syntax-bold: ${theme.syntax.bold};
      --syntax-link: ${theme.syntax.link};
      --syntax-inline-code: ${theme.syntax.inlineCode};
      --syntax-quote: ${theme.syntax.quote};
      ${getCsvRainbowPalette(theme.type)
        .map((hex, i) => `--csv-col-${i}: ${hex};`)
        .join('\n      ')}
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
      padding: 2.5rem 1.5rem;
    }
    .container {
      max-width: 800px;
      margin: 0 auto;
    }
    header {
      margin-bottom: 2rem;
      padding-bottom: 1rem;
      border-bottom: 1px solid var(--border);
    }
    .export-header-row {
      display: flex;
      align-items: center;
      gap: 0.875rem;
    }
    .export-brand-badge {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--text);
    }
    .export-header-text h1 {
      margin-top: 0;
      margin-bottom: 0.15rem;
    }
    .export-subtitle {
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    h1, h2, h3, h4, h5, h6 {
      color: var(--heading);
      margin-top: 1.5rem;
      margin-bottom: 0.75rem;
      font-weight: 700;
      line-height: 1.3;
    }
    main h1 > img,
    main h1 > svg {
      display: inline-block;
      vertical-align: middle;
      margin-right: 0.35em;
      margin-top: -0.14em;
    }
    p, ul, ol, table, pre, blockquote {
      margin-bottom: 1.25rem;
    }
    ul, ol {
      padding-left: 1.25rem;
    }
    li > ul,
    li > ol {
      padding-left: 2rem;
      margin-top: 0.25rem;
      margin-bottom: 0.35rem;
    }
    strong {
      color: var(--bold);
    }
    em {
      color: var(--italic);
    }
    a:not(.wiki-link) {
      color: var(--link);
      text-decoration: underline;
    }
    a.wiki-link {
      color: var(--link);
    }
    ul > li:not(.task-list-item)::marker,
    ol > li:not(.task-list-item)::marker {
      color: var(--list-marker);
      font-weight: 600;
    }
    code:not(pre code) {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.9em;
      color: var(--inline-code);
      background: var(--inline-code-bg);
      padding: 0.15em 0.35em;
      border-radius: 4px;
    }
    pre {
      background: var(--pre-bg);
      color: var(--text);
      padding: 1rem;
      border-radius: 8px;
      border: 1px solid var(--border);
      overflow-x: auto;
    }
    pre code {
      color: inherit;
      background: none;
      padding: 0;
      border: none;
    }
    .md-code-block {
      margin-bottom: 1.25rem;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--pre-bg);
      overflow: hidden;
    }
    .md-code-block-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.35rem 0.85rem;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .md-code-block-lang {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--text-muted);
    }
    .md-code-block pre {
      margin-bottom: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      padding: 0.85rem 1rem;
    }
    .md-highlighted-code .tok-keyword { color: var(--syntax-keyword); font-weight: 600; }
    .md-highlighted-code .tok-string { color: var(--syntax-string); }
    .md-highlighted-code .tok-number { color: var(--syntax-number); }
    .md-highlighted-code .tok-comment { color: var(--syntax-comment); font-style: italic; }
    .md-highlighted-code .tok-function,
    .md-highlighted-code .tok-tag { color: var(--syntax-heading); }
    .md-highlighted-code .tok-special { color: var(--syntax-link); font-weight: 600; }
    .md-highlighted-code .tok-type,
    .md-highlighted-code .tok-attr { color: var(--syntax-bold); }
    .md-highlighted-code .tok-property { color: var(--syntax-link); }
    .md-highlighted-code .tok-escape { color: var(--syntax-inline-code); }
    .md-highlighted-code .tok-operator { color: var(--syntax-quote); }
    .md-highlighted-code .tok-punctuation,
    .md-highlighted-code .tok-meta { color: var(--text-muted); }
    .md-highlighted-code .tok-csv-header { font-weight: 700; }
    ${[0, 1, 2, 3, 4, 5, 6, 7]
      .map((i) => `.md-highlighted-code .tok-csv-col-${i} { color: var(--csv-col-${i}); }`)
      .join('\n    ')}
    blockquote {
      border-left: 4px solid var(--border);
      padding-left: 1rem;
      color: var(--quote);
      font-style: italic;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 1.5rem;
    }
    th, td {
      border: 1px solid var(--border);
      padding: 0.6rem 0.8rem;
      text-align: left;
    }
    th {
      background: var(--surface);
      color: var(--heading);
      font-weight: 600;
    }
    .md-frontmatter-tags {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      padding-bottom: 0.75rem;
      margin-bottom: 1.25rem;
      border-bottom: 1px solid var(--border);
    }
    .md-frontmatter-label {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      margin-right: 0.25rem;
    }
    .md-hashtag {
      color: var(--link);
      background: var(--accent-tonal);
      border-radius: 3px;
      padding: 0 4px;
      font-weight: 600;
    }
    li.task-list-item {
      list-style: none;
      margin-left: -1rem;
    }
    li > ul > li.task-list-item,
    li > ol > li.task-list-item {
      margin-left: 0;
    }
    li.task-list-item input.task-checkbox {
      margin-right: 0.4rem;
      vertical-align: -2px;
      width: 1.15rem;
      height: 1.15rem;
      accent-color: var(--accent);
    }
    .task-state-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      width: 1.15rem;
      height: 1.15rem;
      border-radius: 4px;
      border: 1px solid var(--border);
      vertical-align: -2px;
      margin-right: 0.4rem;
    }
    .task-state-btn-in-progress { color: ${theme.type === 'dark' ? '#818cf8' : '#4f46e5'}; background: rgba(99, 102, 241, ${theme.type === 'dark' ? '0.22' : '0.14'}); border-color: rgba(99, 102, 241, 0.42); }
    .task-state-btn-deferred { color: ${theme.type === 'dark' ? '#fbbf24' : '#b45309'}; background: rgba(245, 158, 11, ${theme.type === 'dark' ? '0.22' : '0.15'}); border-color: rgba(245, 158, 11, 0.42); }
    .task-state-btn-scheduled { color: ${theme.type === 'dark' ? '#38bdf8' : '#0369a1'}; background: rgba(14, 165, 233, ${theme.type === 'dark' ? '0.22' : '0.14'}); border-color: rgba(14, 165, 233, 0.42); }
    .task-state-btn-cancelled { color: ${theme.type === 'dark' ? '#fb7185' : '#e11d48'}; background: rgba(244, 63, 94, ${theme.type === 'dark' ? '0.20' : '0.12'}); border-color: rgba(244, 63, 94, 0.4); }
    li.task-state-cancelled {
      opacity: 0.72;
      text-decoration: line-through;
    }
    li.task-state-checked {
      opacity: 1;
    }
    .task-admonition {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 1.2rem;
      padding: 0 0.35rem;
      margin-right: 0.25rem;
      border-radius: 5px;
      font-family: ui-monospace, monospace;
      font-weight: 700;
      font-size: 0.85em;
    }
    .task-admonition-important { color: ${theme.type === 'dark' ? '#f87171' : '#dc2626'}; background: rgba(239, 68, 68, ${theme.type === 'dark' ? '0.20' : '0.12'}); }
    .task-admonition-priority { color: ${theme.type === 'dark' ? '#facc15' : '#a16207'}; background: rgba(234, 179, 8, ${theme.type === 'dark' ? '0.20' : '0.14'}); }
    .task-admonition-question { color: ${theme.type === 'dark' ? '#c084fc' : '#9333ea'}; background: rgba(168, 85, 247, ${theme.type === 'dark' ? '0.20' : '0.12'}); }
    .task-admonition-quote { color: ${theme.type === 'dark' ? '#94a3b8' : '#475569'}; background: rgba(148, 163, 184, ${theme.type === 'dark' ? '0.18' : '0.12'}); }
    .todo-list {
      list-style: none;
    }
    .task-item {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.5rem 0;
      border-bottom: 1px solid var(--border);
      font-family: ui-monospace, monospace;
      font-size: 0.95rem;
    }
    .todo-list:not(.is-done-archive) .task-item.is-done,
    .todo-list:not(.is-done-archive) .task-item.is-cancelled {
      opacity: 0.55;
      text-decoration: line-through;
    }
    .todo-list.is-done-archive .task-item.is-done,
    .todo-list.is-done-archive .task-item.is-cancelled {
      opacity: 1;
      text-decoration: none;
    }
    .cancel-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      font-size: 11px;
      font-weight: 800;
      color: #e11d48;
      text-decoration: none;
    }
    .priority-badge {
      font-weight: bold;
      color: #ef4444;
    }
    .tag-meta-date { color: #94a3b8; font-weight: 500; }
    .tag-proj { color: #10b981; font-weight: 600; }
    .tag-ctx { color: #0284c7; font-weight: 600; }
    .tag-pri-meta { color: #f59e0b; font-weight: 600; }
    .tag-due, .tag-thresh { font-weight: 600; padding: 1px 4px; border-radius: 4px; }
    .tag-date-tier-a { color: #ef4444; background: rgba(239, 68, 68, 0.14); }
    .tag-date-tier-a.tag-date-overdue { color: #dc2626; font-weight: 800; border: 1px solid rgba(239, 68, 68, 0.4); }
    .tag-date-tier-b { color: #f59e0b; background: rgba(245, 158, 11, 0.14); }
    .tag-date-tier-c { color: #10b981; background: rgba(16, 185, 129, 0.14); }
    .tag-date-tier-d { color: #0284c7; background: rgba(2, 132, 199, 0.14); }
    .tag-date-tier-e { color: #9333ea; background: rgba(147, 51, 234, 0.14); }
    .tag-rec { color: #4f46e5; background: rgba(79, 70, 229, 0.12); font-weight: 600; padding: 1px 4px; border-radius: 4px; }
    .tag-cancelled { color: #e11d48; background: rgba(225, 29, 72, 0.12); font-weight: 700; padding: 1px 4px; border-radius: 4px; }
    .meta-footer {
      margin-top: 3rem;
      padding-top: 1rem;
      border-top: 1px solid var(--border);
      font-size: 0.8rem;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body {
        background: #ffffff !important;
        color: #000000 !important;
        padding: 0 !important;
      }
      .export-brand-badge {
        background: #ffffff !important;
        border-color: #cccccc !important;
        color: #000000 !important;
      }
      .export-brand-cursor {
        stroke: #0284c7 !important;
      }
      .meta-footer {
        display: none !important;
      }
      a {
        text-decoration: none !important;
        color: #000000 !important;
      }
      pre, code {
        border-color: #cccccc !important;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="export-header-row">
        <div class="export-brand-badge" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="24" height="24" rx="6" fill="#121316" />
            <rect x="0.5" y="0.5" width="23" height="23" rx="5.5" stroke="#ffffff" stroke-opacity="0.14" stroke-width="0.9" />
            <path d="M9.25 6.75H6.75V17.25H9.25" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M14.75 6.75H17.25V17.25H14.75" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
            <line x1="12" y1="7" x2="12" y2="17" stroke="#38bdf8" stroke-width="2.35" stroke-linecap="round" />
          </svg>
        </div>
        <div class="export-header-text">
          <h1>${title}</h1>
          <div class="export-subtitle">
            Yet Another PlainText Organizer &middot; ${new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
          </div>
        </div>
      </div>
    </header>
    <main>
      ${bodyContent}
    </main>
    <div class="meta-footer">
      <span>File: ${note.name}</span>
      <span>${new Date().toLocaleTimeString()}</span>
    </div>
  </div>
</body>
</html>`;
}

export async function buildStandaloneHtmlAsync(
  note: NoteFile,
  theme: ThemeDefinition,
  allNotes: NoteFile[] = [],
  settings?: AppSettings
): Promise<string> {
  if (!isTodoOrDoneNote(note, settings) && note.content) {
    await ensureCodeLanguagesLoadedForMarkdown(note.content);
  }
  return buildStandaloneHtml(note, theme, allNotes, settings);
}

/**
 * Downloads note as a standalone HTML file.
 */
export async function downloadStandaloneHtml(
  note: NoteFile,
  theme: ThemeDefinition,
  allNotes: NoteFile[] = [],
  settings?: AppSettings
): Promise<void> {
  const html = await buildStandaloneHtmlAsync(note, theme, allNotes, settings);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const cleanTitle = note.name.replace(/\.(md|txt)$/i, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanTitle}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Opens print view for the note (compatible with Save to PDF).
 */
export async function printNoteDocument(
  note: NoteFile,
  theme: ThemeDefinition,
  allNotes: NoteFile[] = [],
  settings?: AppSettings
): Promise<void> {
  const html = await buildStandaloneHtmlAsync(note, theme, allNotes, settings);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 2000);
  }, 250);
}

/**
 * Bundles all notes into a .zip archive, preserving original filenames (.txt and .md)
 * and relative directory structures.
 */
export async function exportAllNotesZip(notes: NoteFile[]): Promise<void> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  notes.forEach((note) => {
    let relativePath = note.name;
    if (note.path) {
      const cleanPath = note.path.replace(/^\/+|\/+$/g, '');
      if (cleanPath) {
        relativePath = `${cleanPath}/${note.name}`;
      }
    }
    zip.file(relativePath, note.content || '');
  });

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().split('T')[0];
  const a = document.createElement('a');
  a.href = url;
  a.download = `yapto-backup-${dateStr}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
