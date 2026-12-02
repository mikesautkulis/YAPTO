import { NoteFile, WikiLinkMatch, BacklinkItem } from '../types';
import { formatNoteRelativePath, normalizeFolderPath, parsePathAndName } from './filePaths';

const SUPPORTED_NOTE_EXT_REGEX = /\.(md|markdown|mdown|mkd|txt)$/i;
const SUPPORTED_ASSET_EXT_REGEX =
  /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|pdf|mp3|wav|ogg|m4a|mp4|webm|csv|json)$/i;
const EXTERNAL_HREF_REGEX = /^(?:https?:|mailto:|tel:|sms:|data:|blob:|javascript:|\/\/)/i;

export interface CandidateDocumentLink {
  kind: 'wiki' | 'md' | 'asset-img' | 'asset-link';
  targetOrHref: string;
  raw: string;
  alias?: string;
  snippet: string;
  lineIndex: number;
}

interface CachedCandidateLink {
  kind: 'wiki' | 'md';
  targetOrHref: string;
  raw: string;
  alias?: string;
  snippet: string;
  lineIndex: number;
}

const MAX_OUTGOING_LINK_CACHE = 300;
const outgoingCandidateLinkCache = new Map<string, CachedCandidateLink[]>();

export function extractCandidateLinksForContent(content: string): CachedCandidateLink[] {
  if (!content || (!content.includes('[[') && !content.includes(']('))) {
    return [];
  }
  const cached = outgoingCandidateLinkCache.get(content);
  if (cached) return cached;

  const results: CachedCandidateLink[] = [];
  const lines = content.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!inFence && fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      continue;
    }
    if (inFence) {
      const closeMatch = line.match(new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`));
      if (closeMatch) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }

    if (!line.includes('[[') && !line.includes('](')) {
      continue;
    }

    const proseOnly = line.includes('`')
      ? line.replace(/`+[^`]*?`+/g, (m) => ' '.repeat(m.length))
      : line;

    const makeSnippet = (rawToken: string) => {
      let snippet = line.trim();
      if (snippet.length > 140) {
        const matchPos = snippet.indexOf(rawToken);
        if (matchPos > 40) {
          snippet = '...' + snippet.slice(matchPos - 30, matchPos + 90) + '...';
        } else {
          snippet = snippet.slice(0, 140) + '...';
        }
      }
      return snippet;
    };

    const seenRawOnLine = new Set<string>();

    if (proseOnly.includes('[[')) {
      const wikiLinks = parseWikiLinks(proseOnly);
      for (const link of wikiLinks) {
        seenRawOnLine.add(link.raw);
        results.push({
          kind: 'wiki',
          targetOrHref: link.target,
          raw: link.raw,
          alias: link.alias,
          snippet: makeSnippet(link.raw),
          lineIndex,
        });
      }
    }

    if (proseOnly.includes('](')) {
      const regex = new RegExp(MARKDOWN_LINK_REGEX.source, 'g');
      let match: RegExpExecArray | null;
      while ((match = regex.exec(proseOnly)) !== null) {
        const raw = match[0];
        if (seenRawOnLine.has(raw)) continue;
        const label = match[1]?.trim() || '';
        const href = (match[2] ?? match[3] ?? '').trim();
        if (!href || isExternalHref(href)) continue;
        seenRawOnLine.add(raw);
        results.push({
          kind: 'md',
          targetOrHref: href,
          raw,
          alias: label,
          snippet: makeSnippet(raw),
          lineIndex,
        });
      }
    }
  }

  if (outgoingCandidateLinkCache.size >= MAX_OUTGOING_LINK_CACHE) {
    const oldest = outgoingCandidateLinkCache.keys().next().value;
    if (oldest !== undefined) outgoingCandidateLinkCache.delete(oldest);
  }
  outgoingCandidateLinkCache.set(content, results);
  return results;
}

/**
 * Normalizes a note name or path for fuzzy wiki-link matching.
 * Strips extensions (.md, .txt) and lowercases for case-insensitive matching.
 */
export function normalizeNoteName(name: string): string {
  if (!name) return '';
  return name
    .trim()
    .replace(/\\/g, '/')
    .replace(/^.*[\\/]/, '') // filename without directory
    .replace(/\.(md|txt|markdown|mdown|mkd)$/i, '')
    .toLowerCase();
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isExternalHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('#')) return true;
  return EXTERNAL_HREF_REGEX.test(trimmed);
}

/**
 * Splits a href into path part and optional #fragment.
 */
function splitHrefFragment(rawHref: string): { pathPart: string; fragment: string } {
  const trimmed = rawHref.trim();
  const hashIdx = trimmed.indexOf('#');
  if (hashIdx === -1) {
    return { pathPart: trimmed, fragment: '' };
  }
  return {
    pathPart: trimmed.slice(0, hashIdx),
    fragment: trimmed.slice(hashIdx),
  };
}

/**
 * Resolves a relative href (e.g. "./Plan.md", "../Specs/API.md", "/Welcome.md")
 * against `baseFolder` into a canonical relative path without leading slash.
 */
export function resolveRelativePathSegments(
  baseFolder: string | undefined,
  rawPath: string
): string {
  const clean = safeDecodeUri(rawPath.trim()).replace(/\\/g, '/').split('?')[0].split('#')[0];

  if (!clean) return '';

  const isRootAbsolute = clean.startsWith('/');
  const baseSegments = isRootAbsolute
    ? []
    : normalizeFolderPath(baseFolder).split('/').filter(Boolean);

  const combined = [...baseSegments];
  for (const segment of clean.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (combined.length > 0) combined.pop();
    } else {
      combined.push(segment);
    }
  }
  return combined.join('/');
}

/**
 * Computes a clean relative Markdown link href from `fromFolder` to `targetNote`.
 * E.g. ('/Projects', { path: '/Specs', name: 'API.md' }) -> '../Specs/API.md'
 *      ('/Projects', { path: '/Projects', name: 'Plan.md' }) -> 'Plan.md'
 */
export function computeRelativeMarkdownHref(
  fromFolder: string | undefined,
  targetNote: Pick<NoteFile, 'path' | 'name'>
): string {
  const fromNorm = normalizeFolderPath(fromFolder);
  const targetNorm = normalizeFolderPath(targetNote.path);
  const fromSegs = fromNorm === '/' ? [] : fromNorm.slice(1).split('/').filter(Boolean);
  const targetSegs = targetNorm === '/' ? [] : targetNorm.slice(1).split('/').filter(Boolean);

  let commonLen = 0;
  while (
    commonLen < fromSegs.length &&
    commonLen < targetSegs.length &&
    fromSegs[commonLen].toLowerCase() === targetSegs[commonLen].toLowerCase()
  ) {
    commonLen++;
  }

  const upCount = fromSegs.length - commonLen;
  const relSegments = [
    ...Array(upCount).fill('..'),
    ...targetSegs.slice(commonLen),
    targetNote.name,
  ];
  const raw = relSegments.join('/');
  // Encode spaces so CommonMark/marked parses links cleanly while staying readable
  return raw.includes(' ') ? raw.replace(/ /g, '%20') : raw;
}

/**
 * Regular expression matching standard wiki-link syntax:
 * [[Target Note]] or [[Target Note|Custom Display Label]]
 */
export const WIKI_LINK_REGEX = /\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;

/**
 * Regular expression matching non-image inline Markdown links:
 * [Label](target.md) or [Label](<target with spaces.md> "Title")
 */
const MARKDOWN_LINK_REGEX =
  /(?<!!)\[([^\]\r\n]+)\]\((?:<([^>\r\n]+)>|([^)\s\r\n]+))(?:\s+("[^"]*"|'[^']*'))?\)/g;

const MARKDOWN_IMAGE_REGEX =
  /!\[([^\]\r\n]*)\]\((?:<([^>\r\n]+)>|([^)\s\r\n]+))(?:\s+("[^"]*"|'[^']*'))?\)/g;

/**
 * Rebuilds content by running `transformProse` ONLY on non-code line prose,
 * cleanly tracking fenced code blocks and inline backticks without losing line separators.
 */
function mapProseOutsideCode(
  content: string,
  transformProse: (proseLineSegment: string) => string
): string {
  if (!content) return content;
  const lines = content.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  const updatedLines = lines.map((line) => {
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!inFence && fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      return line;
    }
    if (inFence) {
      const closeMatch = line.match(new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`));
      if (closeMatch) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      return line;
    }

    // Split inline code spans on this line
    const parts = line.split(/(`+[^`]*?`+)/g);
    return parts
      .map((part) => {
        if (!part) return part;
        if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
          return part;
        }
        return transformProse(part);
      })
      .join('');
  });

  return updatedLines.join('\n');
}

/**
 * Parses all wiki links within a markdown string.
 */
export function parseWikiLinks(content: string): WikiLinkMatch[] {
  if (!content) return [];
  const matches: WikiLinkMatch[] = [];
  const regex = new RegExp(WIKI_LINK_REGEX.source, 'g');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    const raw = match[0];
    const baseTarget = match[1]?.trim() || '';
    const fragment = match[2]?.trim();
    const alias = match[3]?.trim();
    const target = fragment ? `${baseTarget}#${fragment}` : baseTarget;
    if (baseTarget) {
      matches.push({
        raw,
        target,
        alias: alias && alias.length > 0 ? alias : undefined,
        index: match.index,
      });
    }
  }

  return matches;
}

/**
 * Resolves a wiki-link target string to an existing NoteFile if available.
 * Checks exact name match, path match, extension-stripped match, and case-insensitive match.
 */
export function resolveWikiLink(targetName: string, allNotes: NoteFile[]): NoteFile | undefined {
  if (!targetName || !allNotes || allNotes.length === 0) return undefined;

  const { pathPart } = splitHrefFragment(targetName);
  const cleanTarget = safeDecodeUri(pathPart).trim().replace(/\\/g, '/');
  if (!cleanTarget) return undefined;

  const cleanNoLeadingSlash = cleanTarget.replace(/^\/+/, '');
  const normalizedTarget = normalizeNoteName(cleanTarget);

  // 1. Exact relative path match if target contains a folder separator (e.g. "Projects/Roadmap" or "Projects/Roadmap.md")
  if (cleanNoLeadingSlash.includes('/')) {
    const lowerClean = cleanNoLeadingSlash.toLowerCase();
    const byRelPath = allNotes.find((n) => {
      const rel = formatNoteRelativePath(n.path, n.name).toLowerCase();
      return (
        rel === lowerClean ||
        rel === `${lowerClean}.md` ||
        rel === `${lowerClean}.txt` ||
        rel.replace(/\.(md|txt|markdown|mdown|mkd)$/i, '') ===
          lowerClean.replace(/\.(md|txt|markdown|mdown|mkd)$/i, '')
      );
    });
    if (byRelPath) return byRelPath;
  }

  // 2. Direct name match (e.g., "Roadmap.md" === "Roadmap.md" or "Roadmap")
  const exact = allNotes.find(
    (n) =>
      n.name.toLowerCase() === cleanTarget.toLowerCase() ||
      n.name.toLowerCase() === `${cleanTarget.toLowerCase()}.md` ||
      n.name.toLowerCase() === `${cleanTarget.toLowerCase()}.txt`
  );
  if (exact) return exact;

  // 3. Normalized match (stripped extension and basename)
  const normalized = allNotes.find((n) => normalizeNoteName(n.name) === normalizedTarget);
  if (normalized) return normalized;

  // 4. Match against note ID or full path
  return allNotes.find(
    (n) => n.id === cleanTarget || normalizeNoteName(n.path + '/' + n.name) === normalizedTarget
  );
}

/**
 * Resolves either a [[Wiki-Link]] target OR a relative Markdown link href (e.g. "../Specs/API.md")
 * against `sourceNote`'s folder first, then falling back to workspace-wide resolution.
 */
export function resolveInternalLink(
  targetOrHref: string,
  allNotes: NoteFile[],
  sourceNote?: Pick<NoteFile, 'path' | 'name'>
): NoteFile | undefined {
  if (!targetOrHref || !allNotes || allNotes.length === 0) return undefined;
  const { pathPart } = splitHrefFragment(targetOrHref);
  const decoded = safeDecodeUri(pathPart).split('?')[0].trim().replace(/\\/g, '/');
  if (!decoded || isExternalHref(decoded)) return undefined;

  const looksPathRelative =
    decoded.startsWith('./') ||
    decoded.startsWith('../') ||
    decoded.startsWith('/') ||
    decoded.includes('/') ||
    SUPPORTED_NOTE_EXT_REGEX.test(decoded);

  if (sourceNote && looksPathRelative) {
    const resolvedRel = resolveRelativePathSegments(sourceNote.path, decoded);
    if (resolvedRel) {
      const resolvedLower = resolvedRel.toLowerCase();
      const exactRel = allNotes.find((n) => {
        const noteRel = formatNoteRelativePath(n.path, n.name).toLowerCase();
        return (
          noteRel === resolvedLower ||
          noteRel === `${resolvedLower}.md` ||
          noteRel === `${resolvedLower}.txt`
        );
      });
      if (exactRel) return exactRel;
    }
  }

  return resolveWikiLink(decoded, allNotes);
}

/**
 * Determines whether a Markdown href points to an internal local note (existing or new .md/.txt target).
 */
export function isInternalMarkdownNoteHref(
  rawHref: string,
  allNotes: NoteFile[],
  sourceNote?: Pick<NoteFile, 'path' | 'name'>
): boolean {
  if (!rawHref || isExternalHref(rawHref)) return false;
  const { pathPart } = splitHrefFragment(rawHref);
  const clean = safeDecodeUri(pathPart).split('?')[0].trim();
  if (!clean) return false;
  if (SUPPORTED_NOTE_EXT_REGEX.test(clean)) return true;
  // If extensionless relative link, only hijack if it matches a known note in the vault
  return Boolean(resolveInternalLink(clean, allNotes, sourceNote));
}

export function isLocalAssetHref(
  rawHref: string,
  allNotes: NoteFile[] = [],
  sourceNote?: Pick<NoteFile, 'path' | 'name'>
): boolean {
  if (!rawHref || isExternalHref(rawHref)) return false;
  const { pathPart } = splitHrefFragment(rawHref);
  const clean = safeDecodeUri(pathPart).split('?')[0].trim();
  if (!clean) return false;
  if (SUPPORTED_NOTE_EXT_REGEX.test(clean)) return false;
  if (resolveInternalLink(clean, allNotes, sourceNote)) return false;
  return SUPPORTED_ASSET_EXT_REGEX.test(clean) || clean.includes('/');
}

export function extractCandidateAssetLinks(
  content: string,
  allNotes: NoteFile[],
  sourceNote?: Pick<NoteFile, 'path' | 'name'>
): CandidateDocumentLink[] {
  if (!content || (!content.includes('![') && !content.includes(']('))) return [];
  const results: CandidateDocumentLink[] = [];
  const lines = content.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (!inFence && fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      continue;
    }
    if (inFence) {
      const closeMatch = line.match(new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`));
      if (closeMatch) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }

    if (!line.includes('](')) continue;
    const proseOnly = line.includes('`')
      ? line.replace(/`+[^`]*?`+/g, (m) => ' '.repeat(m.length))
      : line;

    const imgRegex = new RegExp(MARKDOWN_IMAGE_REGEX.source, 'g');
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = imgRegex.exec(proseOnly)) !== null) {
      const href = (imgMatch[2] ?? imgMatch[3] ?? '').trim();
      if (!href || isExternalHref(href)) continue;
      results.push({
        kind: 'asset-img',
        targetOrHref: href,
        raw: imgMatch[0],
        alias: imgMatch[1]?.trim() || '',
        snippet: line.trim().slice(0, 140),
        lineIndex,
      });
    }

    const linkRegex = new RegExp(MARKDOWN_LINK_REGEX.source, 'g');
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkRegex.exec(proseOnly)) !== null) {
      const href = (linkMatch[2] ?? linkMatch[3] ?? '').trim();
      if (!href || isExternalHref(href)) continue;
      if (!isLocalAssetHref(href, allNotes, sourceNote)) continue;
      results.push({
        kind: 'asset-link',
        targetOrHref: href,
        raw: linkMatch[0],
        alias: linkMatch[1]?.trim() || '',
        snippet: line.trim().slice(0, 140),
        lineIndex,
      });
    }
  }

  return results;
}

/**
 * Resolves folder path and filename when the user confirms creating a missing linked note.
 */
export function getMissingNoteCreationTarget(
  targetOrHref: string,
  sourceNote?: Pick<NoteFile, 'path' | 'name'>
): { path: string; name: string } {
  const { pathPart } = splitHrefFragment(targetOrHref);
  const decoded = safeDecodeUri(pathPart).split('?')[0].trim().replace(/\\/g, '/');

  const resolvedRel =
    decoded.includes('/') || decoded.startsWith('.')
      ? resolveRelativePathSegments(sourceNote?.path || '/', decoded)
      : decoded;

  const { path, name } = parsePathAndName(resolvedRel || decoded);
  let finalName = name || 'Untitled.md';
  if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(finalName)) {
    finalName += '.md';
  }
  return {
    path: normalizeFolderPath(path),
    name: finalName,
  };
}

/**
 * Finds all incoming backlinks pointing to targetNote across all other notes in the vault,
 * indexing both [[Wiki-Links]] and internal relative [Label](path.md) Markdown links
 * (ignoring fenced code blocks and inline code spans).
 */
export function findBacklinks(targetNote: NoteFile, allNotes: NoteFile[]): BacklinkItem[] {
  if (!targetNote || !allNotes || allNotes.length === 0) return [];

  const backlinks: BacklinkItem[] = [];

  for (const sourceNote of allNotes) {
    // Avoid self-references in backlinks list
    if (sourceNote.id === targetNote.id) continue;
    if (!sourceNote.content) continue;

    const candidates = extractCandidateLinksForContent(sourceNote.content);
    if (candidates.length === 0) continue;

    for (const candidate of candidates) {
      if (
        candidate.kind === 'md' &&
        !isInternalMarkdownNoteHref(candidate.targetOrHref, allNotes, sourceNote)
      ) {
        continue;
      }
      const resolved = resolveInternalLink(candidate.targetOrHref, allNotes, sourceNote);
      if (resolved && resolved.id === targetNote.id) {
        backlinks.push({
          sourceNoteId: sourceNote.id,
          sourceNoteName: sourceNote.name,
          sourceNotePath: sourceNote.path,
          targetRaw: candidate.raw,
          alias: candidate.alias,
          snippet: candidate.snippet,
          lineIndex: candidate.lineIndex,
        });
      }
    }
  }

  return backlinks;
}

/**
 * Transforms [[Wiki-Link]] markup inside rendered HTML to interactive, accessible links.
 * Preserves code blocks (<pre><code>...</code></pre> and inline <code>...</code>).
 */
export function transformWikiLinksHtml(
  rawHtml: string,
  allNotes: NoteFile[],
  sourceNote?: NoteFile
): string {
  if (!rawHtml || !rawHtml.includes('[[')) return rawHtml || '';

  const parts = rawHtml.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/gi);

  return parts
    .map((part) => {
      if (
        part.startsWith('<pre') ||
        part.startsWith('<code') ||
        part.startsWith('<PRE') ||
        part.startsWith('<CODE')
      ) {
        return part;
      }

      return part.replace(
        /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
        (_match, targetRaw: string, aliasRaw?: string) => {
          const target = targetRaw.trim();
          const alias = aliasRaw?.trim();
          const display = alias || target;
          const resolved = resolveInternalLink(target, allNotes, sourceNote);
          const isMissing = !resolved;

          const titleAttr = escapeHtmlAttr(
            isMissing
              ? `Note does not exist yet. Click to create "${target}"`
              : `Open note: ${formatNoteRelativePath(resolved.path, resolved.name)}`
          );

          const classes = isMissing
            ? 'wiki-link wiki-link-missing underline decoration-dashed opacity-80 hover:opacity-100 cursor-pointer font-medium'
            : 'wiki-link wiki-link-resolved font-medium underline hover:opacity-90 cursor-pointer';

          return `<a href="javascript:void(0)" class="${classes}" data-wiki-target="${encodeURIComponent(
            target
          )}" data-wiki-alias="${encodeURIComponent(alias || '')}" title="${titleAttr}">[[${display}]]</a>`;
        }
      );
    })
    .join('');
}

/**
 * Transforms internal relative Markdown <a href="note.md"> anchors inside rendered HTML
 * so clicking them navigates inside YAPTO cleanly (external http/https/mailto links untouched).
 */
export function transformMarkdownInternalLinksHtml(
  rawHtml: string,
  allNotes: NoteFile[],
  sourceNote?: NoteFile,
  options?: { forExport?: boolean }
): string {
  if (!rawHtml || (!rawHtml.includes('<a') && !rawHtml.includes('<A'))) return rawHtml || '';

  const parts = rawHtml.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/gi);

  return parts
    .map((part) => {
      if (
        part.startsWith('<pre') ||
        part.startsWith('<code') ||
        part.startsWith('<PRE') ||
        part.startsWith('<CODE')
      ) {
        return part;
      }

      return part.replace(
        /<a\b([^>]*?)href=(["'])([^"']*)\2([^>]*)>([\s\S]*?)<\/a>/gi,
        (
          fullMatch,
          beforeAttrs: string,
          _quote: string,
          href: string,
          afterAttrs: string,
          innerHtml: string
        ) => {
          const combinedAttrs = `${beforeAttrs} ${afterAttrs}`;
          if (combinedAttrs.includes('wiki-link')) {
            return fullMatch;
          }

          if (!isInternalMarkdownNoteHref(href, allNotes, sourceNote)) {
            return fullMatch;
          }

          const resolved = resolveInternalLink(href, allNotes, sourceNote);
          const isMissing = !resolved;
          const cleanLabel = safeDecodeUri(splitHrefFragment(href).pathPart);
          const titleText = isMissing
            ? `Note does not exist yet. Click to create "${cleanLabel}"`
            : `Open note: ${formatNoteRelativePath(resolved.path, resolved.name)}`;

          const classes = isMissing
            ? 'wiki-link markdown-note-link wiki-link-missing underline decoration-dashed opacity-85 hover:opacity-100 cursor-pointer font-medium'
            : 'wiki-link markdown-note-link wiki-link-resolved font-medium underline hover:opacity-90 cursor-pointer';

          if (options?.forExport) {
            return `<a href="${escapeHtmlAttr(href)}" class="${classes}" title="${escapeHtmlAttr(
              titleText
            )}">${innerHtml}</a>`;
          }

          return `<a href="${escapeHtmlAttr(href)}" class="${classes}" data-wiki-target="${encodeURIComponent(
            href
          )}" title="${escapeHtmlAttr(titleText)}">${innerHtml}</a>`;
        }
      );
    })
    .join('');
}

/**
 * Tags relative local images (`<img src="...">`) and non-note local asset anchors (`<a href="...">`)
 * with `data-local-asset-path="<resolved-workspace-relpath>"` for offline preview resolution.
 */
export function transformLocalAssetLinksHtml(
  rawHtml: string,
  allNotes: NoteFile[],
  sourceNote?: NoteFile,
  options?: { forExport?: boolean }
): string {
  if (!rawHtml || options?.forExport) return rawHtml || '';
  if (
    !rawHtml.includes('<img') &&
    !rawHtml.includes('<a') &&
    !rawHtml.includes('<IMG') &&
    !rawHtml.includes('<A')
  ) {
    return rawHtml;
  }

  const parts = rawHtml.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/gi);
  return parts
    .map((part) => {
      if (
        part.startsWith('<pre') ||
        part.startsWith('<code') ||
        part.startsWith('<PRE') ||
        part.startsWith('<CODE')
      ) {
        return part;
      }

      let updated = part.replace(
        /<img\b([^>]*?)src=(["'])([^"']*)\2([^>]*)>/gi,
        (fullMatch, beforeAttrs: string, _quote: string, src: string, afterAttrs: string) => {
          if (!src || isExternalHref(src)) return fullMatch;
          const resolvedRel = resolveRelativePathSegments(sourceNote?.path || '/', src);
          if (!resolvedRel) return fullMatch;
          return `<img${beforeAttrs}src="" data-local-asset-path="${escapeHtmlAttr(
            resolvedRel
          )}" data-original-src="${escapeHtmlAttr(src)}"${afterAttrs}>`;
        }
      );

      updated = updated.replace(
        /<a\b([^>]*?)href=(["'])([^"']*)\2([^>]*)>([\s\S]*?)<\/a>/gi,
        (
          fullMatch,
          beforeAttrs: string,
          _quote: string,
          href: string,
          afterAttrs: string,
          innerHtml: string
        ) => {
          const combinedAttrs = `${beforeAttrs} ${afterAttrs}`;
          if (
            combinedAttrs.includes('wiki-link') ||
            combinedAttrs.includes('data-local-asset-path')
          ) {
            return fullMatch;
          }
          if (!isLocalAssetHref(href, allNotes, sourceNote)) {
            return fullMatch;
          }
          const resolvedRel = resolveRelativePathSegments(sourceNote?.path || '/', href);
          if (!resolvedRel) return fullMatch;
          return `<a href="${escapeHtmlAttr(href)}" class="local-asset-link underline decoration-dotted font-medium cursor-pointer" data-local-asset-path="${escapeHtmlAttr(
            resolvedRel
          )}" title="Open offline workspace asset: ${escapeHtmlAttr(resolvedRel)}">${innerHtml}</a>`;
        }
      );

      return updated;
    })
    .join('');
}

/**
 * Convenience helper applying [[Wiki-Link]], internal relative Markdown link,
 * and local workspace asset link transformations.
 */
export function transformAllNoteLinksHtml(
  rawHtml: string,
  allNotes: NoteFile[],
  sourceNote?: NoteFile,
  options?: { forExport?: boolean }
): string {
  const afterWiki = transformWikiLinksHtml(rawHtml, allNotes, sourceNote);
  const afterMdLinks = transformMarkdownInternalLinksHtml(afterWiki, allNotes, sourceNote, options);
  return transformLocalAssetLinksHtml(afterMdLinks, allNotes, sourceNote, options);
}

/**
 * Rewrites [[Wiki-Links]] and relative [Label](path.md) Markdown links across the workspace
 * whenever a note is renamed or moved to a different folder.
 * Also re-bases outgoing relative Markdown links inside the moved note itself when its folder changed.
 */
export function rewriteLinksForNoteMoveOrRename(
  notes: NoteFile[],
  targetNoteId: string,
  rawNewPath: string,
  rawNewName: string
): {
  updatedNotes: NoteFile[];
  updatedNoteCount: number;
  updatedLinkCount: number;
} {
  const targetNote = notes.find((n) => n.id === targetNoteId);
  if (!targetNote) {
    return { updatedNotes: notes, updatedNoteCount: 0, updatedLinkCount: 0 };
  }

  const nextPath = normalizeFolderPath(rawNewPath);
  const nextName = rawNewName.trim();
  const prevPath = normalizeFolderPath(targetNote.path);
  const prevName = targetNote.name;

  if (nextPath === prevPath && nextName === prevName) {
    return { updatedNotes: notes, updatedNoteCount: 0, updatedLinkCount: 0 };
  }

  // Simulate post-move basename uniqueness to decide if [[Wiki-Links]] need folder prefixes
  const nextBaseLower = normalizeNoteName(nextName);
  const hasBasenameCollision = notes.some(
    (n) => n.id !== targetNoteId && normalizeNoteName(n.name) === nextBaseLower
  );

  const nextNameWithoutMd = nextName.replace(/\.md$/i, '');
  const nextRelWithoutMd = formatNoteRelativePath(nextPath, nextNameWithoutMd);
  const nextRelFull = formatNoteRelativePath(nextPath, nextName);

  const now = Date.now();
  let updatedNoteCount = 0;
  let updatedLinkCount = 0;

  const updatedNotes = notes.map((note) => {
    // 1. If this IS the moved/renamed note itself, rebase its own outgoing relative Markdown links if folder changed
    if (note.id === targetNoteId) {
      let nextSelfContent = note.content;
      if (prevPath !== nextPath && note.content) {
        nextSelfContent = mapProseOutsideCode(note.content, (prose) =>
          prose.replace(
            new RegExp(MARKDOWN_LINK_REGEX.source, 'g'),
            (
              fullMatch,
              label: string,
              angledHref?: string,
              plainHref?: string,
              titleSuffix?: string
            ) => {
              const rawHref = (angledHref ?? plainHref ?? '').trim();
              if (!rawHref || isExternalHref(rawHref)) return fullMatch;
              const { pathPart, fragment } = splitHrefFragment(rawHref);
              if (!isInternalMarkdownNoteHref(pathPart, notes, targetNote)) return fullMatch;

              const referenced = resolveInternalLink(pathPart, notes, targetNote);
              if (!referenced || referenced.id === targetNoteId) return fullMatch;

              const rebased = computeRelativeMarkdownHref(nextPath, referenced);
              const rebuiltHref = `${rebased}${fragment}`;
              if (rebuiltHref === rawHref) return fullMatch;
              updatedLinkCount++;
              const titlePart = titleSuffix ? ` ${titleSuffix}` : '';
              return angledHref
                ? `[${label}](<${rebuiltHref}>${titlePart})`
                : `[${label}](${rebuiltHref}${titlePart})`;
            }
          )
        );
      }

      return {
        ...note,
        name: nextName,
        path: nextPath,
        content: nextSelfContent,
        modifiedAt: now,
        syncStatus: 'modified' as const,
      };
    }

    // 2. For all other notes, rewrite incoming [[Wiki-Links]] and relative [Label](href) links
    if (!note.content) return note;

    let noteLinkChanges = 0;
    const rewrittenContent = mapProseOutsideCode(note.content, (prose) => {
      // Rewrite [[Wiki-Links]]
      let result = prose.replace(
        /\[\[([^\]|#]+)(#[^\]|]+)?(\|[^\]]+)?\]\]/g,
        (fullMatch, rawTarget: string, fragment: string = '', aliasPart: string = '') => {
          const cleanTarget = rawTarget.trim();
          const resolved = resolveInternalLink(cleanTarget, notes, note);
          if (!resolved || resolved.id !== targetNoteId) {
            return fullMatch;
          }

          const usedFolderPrefix = cleanTarget.includes('/') || cleanTarget.includes('\\');
          const keptExplicitMdExt = /\.md$/i.test(cleanTarget);
          let replacementTarget: string;

          if (usedFolderPrefix || hasBasenameCollision) {
            replacementTarget = keptExplicitMdExt ? nextRelFull : nextRelWithoutMd;
          } else {
            replacementTarget = keptExplicitMdExt ? nextName : nextNameWithoutMd;
          }

          const rebuilt = `[[${replacementTarget}${fragment}${aliasPart}]]`;
          if (rebuilt !== fullMatch) {
            noteLinkChanges++;
          }
          return rebuilt;
        }
      );

      // Rewrite internal [Label](relative/path.md) Markdown links
      result = result.replace(
        new RegExp(MARKDOWN_LINK_REGEX.source, 'g'),
        (
          fullMatch,
          label: string,
          angledHref?: string,
          plainHref?: string,
          titleSuffix?: string
        ) => {
          const rawHref = (angledHref ?? plainHref ?? '').trim();
          if (!rawHref || isExternalHref(rawHref)) return fullMatch;

          const { pathPart, fragment } = splitHrefFragment(rawHref);
          if (!isInternalMarkdownNoteHref(pathPart, notes, note)) return fullMatch;

          const resolved = resolveInternalLink(pathPart, notes, note);
          if (!resolved || resolved.id !== targetNoteId) return fullMatch;

          let newRelHref = computeRelativeMarkdownHref(note.path, {
            path: nextPath,
            name: nextName,
          });
          if (pathPart.startsWith('./') && !newRelHref.includes('/')) {
            newRelHref = `./${newRelHref}`;
          }
          const rebuiltHref = `${newRelHref}${fragment}`;
          const titlePart = titleSuffix ? ` ${titleSuffix}` : '';
          const rebuilt = angledHref
            ? `[${label}](<${rebuiltHref}>${titlePart})`
            : `[${label}](${rebuiltHref}${titlePart})`;

          if (rebuilt !== fullMatch) {
            noteLinkChanges++;
          }
          return rebuilt;
        }
      );

      return result;
    });

    if (noteLinkChanges > 0 && rewrittenContent !== note.content) {
      updatedNoteCount++;
      updatedLinkCount += noteLinkChanges;
      return {
        ...note,
        content: rewrittenContent,
        modifiedAt: now,
        syncStatus: 'modified' as const,
      };
    }

    return note;
  });

  return {
    updatedNotes,
    updatedNoteCount,
    updatedLinkCount,
  };
}
