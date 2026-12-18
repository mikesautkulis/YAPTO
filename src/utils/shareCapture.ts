import { generateFormattedFilename } from './filenameFormatter';
import { getLocalTodayString } from './dateFormatter';
import { sanitizeSingleLineCapture } from './notificationQuickAddCore';

export interface IncomingSharePayload {
  title?: string;
  text?: string;
  url?: string;
}

export type ShareCaptureDestination = 'daily' | 'todo' | 'note';

export interface NormalizedShareDraft {
  rawTitle: string;
  rawText: string;
  rawUrl: string;
  detectedUrl: string | null;
  markdownBody: string;
  dailyEntryText: string;
  todoSingleLine: string;
  suggestedTitle: string;
  suggestedFilename: string;
  suggestedNoteBody: string;
}

const STANDALONE_URL_RE = /^https?:\/\/[^\s<>()]+$/i;
const INLINE_URL_RE = /https?:\/\/[^\s<>()]+/i;

function normalizeMultiline(value?: string): string {
  if (!value) return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeMarkdownLinkLabel(label: string): string {
  return label
    .replace(/[\[\]]/g, (ch) => `\\${ch}`)
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function extractUrlFromText(text: string): { url: string | null; remainder: string } {
  const trimmed = text.trim();
  if (!trimmed) return { url: null, remainder: '' };

  if (STANDALONE_URL_RE.test(trimmed)) {
    return { url: trimmed, remainder: '' };
  }

  const match = trimmed.match(INLINE_URL_RE);
  if (!match) {
    return { url: null, remainder: trimmed };
  }

  const url = match[0];
  const remainder = trimmed
    .replace(url, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^[\s—–-]+|[\s—–-]+$/g, '')
    .trim();
  return { url, remainder };
}

function sanitizeShareSlug(rawTitle: string): string {
  return rawTitle
    .replace(/[<>:"/\\|?*[\]\x00-\x1f]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Formats an incoming share payload (`title`, `text`, `url`) for:
 * - Markdown notes / Daily Notes (preserving multiline snippets & formatting title + URL links)
 * - `todo.txt` (flattened cleanly to a single line)
 * - New plain-text note defaults (filename + `# Title` Markdown body)
 */
export function normalizeIncomingSharePayload(
  payload: IncomingSharePayload,
  options: {
    newNoteFilenameFormat?: string;
    newNoteFileExtension?: string;
    referenceDate?: Date;
  } = {}
): NormalizedShareDraft {
  const rawTitle = sanitizeSingleLineCapture(payload.title || '');
  const rawText = normalizeMultiline(payload.text);
  const explicitUrl = sanitizeSingleLineCapture(payload.url || '');

  let detectedUrl: string | null = STANDALONE_URL_RE.test(explicitUrl) ? explicitUrl : null;
  let bodyText = rawText;

  if (!detectedUrl && bodyText) {
    const extracted = extractUrlFromText(bodyText);
    if (extracted.url) {
      detectedUrl = extracted.url;
      // When text was only the URL (or duplicate URL alongside title), strip duplicate raw URL
      if (!extracted.remainder) {
        bodyText = '';
      }
    }
  } else if (detectedUrl && bodyText) {
    // Strip duplicate URL-only text often mirrored by Chrome/Android browsers
    if (bodyText.trim() === detectedUrl) {
      bodyText = '';
    }
  }

  const effectiveTitle = rawTitle && (!detectedUrl || rawTitle !== detectedUrl) ? rawTitle : '';

  let markdownBody = '';
  if (detectedUrl) {
    const linkMarkdown = effectiveTitle
      ? `[${escapeMarkdownLinkLabel(effectiveTitle)}](${detectedUrl})`
      : detectedUrl;

    if (bodyText) {
      if (bodyText.includes(detectedUrl)) {
        markdownBody =
          effectiveTitle && !bodyText.toLowerCase().includes(effectiveTitle.toLowerCase())
            ? `${linkMarkdown}\n\n${bodyText}`
            : bodyText;
      } else {
        markdownBody = `${linkMarkdown}\n\n${bodyText}`;
      }
    } else {
      markdownBody = linkMarkdown;
    }
  } else if (bodyText) {
    if (effectiveTitle && !bodyText.toLowerCase().includes(effectiveTitle.toLowerCase())) {
      markdownBody = `${effectiveTitle}\n\n${bodyText}`;
    } else {
      markdownBody = bodyText;
    }
  } else {
    markdownBody = effectiveTitle;
  }

  // Daily Note preserves multi-line structure; single-line shares stay compact without prefix duplication
  const dailyEntryText = markdownBody;

  // todo.txt entry must always be a clean single line
  const singleLineLink =
    detectedUrl && effectiveTitle
      ? `[${escapeMarkdownLinkLabel(effectiveTitle)}](${detectedUrl})`
      : detectedUrl || effectiveTitle;
  const flattenedBody = sanitizeSingleLineCapture(bodyText);
  const todoSingleLine =
    singleLineLink && flattenedBody
      ? flattenedBody.includes(detectedUrl || '')
        ? sanitizeSingleLineCapture(
            effectiveTitle && !flattenedBody.toLowerCase().includes(effectiveTitle.toLowerCase())
              ? `${effectiveTitle} — ${flattenedBody}`
              : flattenedBody
          )
        : sanitizeSingleLineCapture(`${singleLineLink} — ${flattenedBody}`)
      : sanitizeSingleLineCapture(markdownBody);

  // Suggest new note filename & initial document content
  const ext = options.newNoteFileExtension || '.md';
  const normalizedExt: '.md' | '.txt' = ext === '.txt' || ext === 'txt' ? '.txt' : '.md';
  const slug = effectiveTitle ? sanitizeShareSlug(effectiveTitle) : '';
  const suggestedFilename = slug
    ? `${slug}${normalizedExt}`
    : generateFormattedFilename(
        options.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
        normalizedExt,
        options.referenceDate || new Date()
      );

  const suggestedTitle = effectiveTitle || (detectedUrl ? 'Shared Link' : 'Shared Note');
  const noteInnerContent =
    effectiveTitle && detectedUrl
      ? bodyText
        ? `${detectedUrl}\n\n${bodyText}`
        : detectedUrl
      : bodyText || markdownBody;

  const suggestedNoteBody =
    normalizedExt === '.txt'
      ? noteInnerContent
        ? effectiveTitle && !noteInnerContent.toLowerCase().includes(effectiveTitle.toLowerCase())
          ? `${effectiveTitle}\n\n${noteInnerContent}\n`
          : `${noteInnerContent}\n`
        : effectiveTitle
          ? `${effectiveTitle}\n`
          : ''
      : noteInnerContent
        ? `# ${suggestedTitle}\n\n${noteInnerContent}\n`
        : `# ${suggestedTitle}\n`;

  return {
    rawTitle,
    rawText,
    rawUrl: explicitUrl,
    detectedUrl,
    markdownBody,
    dailyEntryText,
    todoSingleLine,
    suggestedTitle,
    suggestedFilename,
    suggestedNoteBody,
  };
}

/**
 * Formats a shared single-line draft into canonical todo.txt text with optional priority & due date.
 */
export function formatShareTodoLine(
  rawSingleLine: string,
  options: {
    priority?: string;
    includeDueToday?: boolean;
    todayIso?: string;
  } = {}
): string {
  let clean = sanitizeSingleLineCapture(rawSingleLine);
  if (!clean) return '';

  const pri = options.priority?.trim().toUpperCase();
  if (pri && /^[A-Z]$/.test(pri)) {
    const existingPri = clean.match(/^\([A-Za-z]\)\s+/);
    clean = existingPri ? `(${pri}) ${clean.slice(existingPri[0].length)}` : `(${pri}) ${clean}`;
  }

  if (options.includeDueToday) {
    const today = options.todayIso || getLocalTodayString();
    if (!/\bdue:\d{4}-\d{2}-\d{2}\b/.test(clean)) {
      clean = `${clean} due:${today}`;
    }
  }

  return clean;
}

/**
 * Reads Web Share Target GET query params (`?title=&text=&url=`) if present.
 */
export function parseShareTargetSearchParams(search: string): IncomingSharePayload | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const title = (params.get('title') || '').trim();
  const text = (params.get('text') || '').trim();
  const url = (params.get('url') || '').trim();
  if (!title && !text && !url) return null;
  return {
    ...(title ? { title } : {}),
    ...(text ? { text } : {}),
    ...(url ? { url } : {}),
  };
}

/**
 * Removes Web Share Target query params without disturbing other query params or hash.
 */
export function stripShareTargetSearchParams(search: string): string {
  if (!search) return '';
  const params = new URLSearchParams(search);
  params.delete('title');
  params.delete('text');
  params.delete('url');
  const next = params.toString();
  return next ? `?${next}` : '';
}
