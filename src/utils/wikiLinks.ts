import { NoteFile, WikiLinkMatch, BacklinkItem } from '../types';
import { getContentCacheKey } from './contentDigest';
import { formatNoteRelativePath, normalizeFolderPath, parsePathAndName } from './filePaths';

const SUPPORTED_NOTE_EXT_REGEX = /\.(md|markdown|mdown|mkd|txt)$/i;
const SUPPORTED_ASSET_EXT_REGEX =
  /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|pdf|mp3|wav|ogg|m4a|mp4|webm|csv|json)$/i;
const EXTERNAL_HREF_REGEX = /^(?:https?:|mailto:|tel:|sms:|data:|blob:|javascript:|\/\/)/i;

export interface MarkdownHeadingInfo {
  level: number;
  text: string;
  slug: string;
  lineIndex: number;
}

export interface UnlinkedMentionItem {
  sourceNoteId: string;
  sourceNoteName: string;
  sourceNotePath: string;
  matchedText: string;
  snippet: string;
  lineIndex: number;
  startCol: number;
  endCol: number;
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

export function clearWikiLinkCaches(): void {
  outgoingCandidateLinkCache.clear();
}

function setBoundedLinkCache<V>(cache: Map<string, V>, key: string, value: V): void {
  if (cache.size >= MAX_OUTGOING_LINK_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

interface NoteLookupIndex {
  length: number;
  byRelPathLower: Map<string, NoteFile>;
  byRelStemLower: Map<string, NoteFile>;
  byNameLower: Map<string, NoteFile>;
  byNormalizedName: Map<string, NoteFile>;
  byId: Map<string, NoteFile>;
  byFullNormalizedPath: Map<string, NoteFile>;
}

const noteLookupIndexCache = new WeakMap<NoteFile[], NoteLookupIndex>();

function getNoteLookupIndex(allNotes: NoteFile[]): NoteLookupIndex {
  const existing = noteLookupIndexCache.get(allNotes);
  if (existing && existing.length === allNotes.length) {
    return existing;
  }

  const byRelPathLower = new Map<string, NoteFile>();
  const byRelStemLower = new Map<string, NoteFile>();
  const byNameLower = new Map<string, NoteFile>();
  const byNormalizedName = new Map<string, NoteFile>();
  const byId = new Map<string, NoteFile>();
  const byFullNormalizedPath = new Map<string, NoteFile>();

  for (const note of allNotes) {
    const relLower = formatNoteRelativePath(note.path, note.name).toLowerCase();
    if (!byRelPathLower.has(relLower)) {
      byRelPathLower.set(relLower, note);
    }
    const relStem = relLower.replace(/\.(md|txt|markdown|mdown|mkd)$/i, '');
    if (!byRelStemLower.has(relStem)) {
      byRelStemLower.set(relStem, note);
    }
    const nameLower = note.name.toLowerCase();
    if (!byNameLower.has(nameLower)) {
      byNameLower.set(nameLower, note);
    }
    const normName = normalizeNoteName(note.name);
    if (normName && !byNormalizedName.has(normName)) {
      byNormalizedName.set(normName, note);
    }
    if (note.id && !byId.has(note.id)) {
      byId.set(note.id, note);
    }
    const fullNorm = normalizeNoteName(`${note.path}/${note.name}`);
    if (fullNorm && !byFullNormalizedPath.has(fullNorm)) {
      byFullNormalizedPath.set(fullNorm, note);
    }
  }

  const created: NoteLookupIndex = {
    length: allNotes.length,
    byRelPathLower,
    byRelStemLower,
    byNameLower,
    byNormalizedName,
    byId,
    byFullNormalizedPath,
  };
  noteLookupIndexCache.set(allNotes, created);
  return created;
}

function extractCandidateLinksForContent(content: string): CachedCandidateLink[] {
  if (!content || (!content.includes('[[') && !content.includes(']('))) {
    return [];
  }
  const cacheKey = getContentCacheKey(content);
  const cached = outgoingCandidateLinkCache.get(cacheKey);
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

  setBoundedLinkCache(outgoingCandidateLinkCache, cacheKey, results);
  return results;
}

/**
 * Normalizes a note name or path for fuzzy wiki-link matching.
 * Strips extensions (.md, .txt) and lowercases for case-insensitive matching.
 */
function normalizeNoteName(name: string): string {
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

export function splitInternalLinkTarget(rawTarget: string): {
  noteTarget: string;
  headingFragment: string;
} {
  const { pathPart, fragment } = splitHrefFragment(rawTarget);
  return {
    noteTarget: pathPart.trim(),
    headingFragment: safeDecodeUri(fragment.replace(/^#+/, '')).trim(),
  };
}

export function slugifyMarkdownHeading(rawText: string): string {
  const plain = (rawText || '')
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, (_m, t: string, a?: string) =>
      (a || t || '').trim()
    )
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`+/g, '')
    .trim()
    .toLowerCase();

  return plain
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function extractMarkdownHeadings(content: string): MarkdownHeadingInfo[] {
  if (!content || !content.includes('#')) return [];
  const lines = content.split('\n');
  const results: MarkdownHeadingInfo[] = [];
  const slugCounts = new Map<string, number>();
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

    const match = line.match(/^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/);
    if (!match) continue;
    const text = match[2].trim();
    if (!text) continue;
    const baseSlug = slugifyMarkdownHeading(text) || `heading-${lineIndex + 1}`;
    const prevCount = slugCounts.get(baseSlug) || 0;
    slugCounts.set(baseSlug, prevCount + 1);
    const slug = prevCount === 0 ? baseSlug : `${baseSlug}-${prevCount}`;

    results.push({
      level: match[1].length,
      text,
      slug,
      lineIndex,
    });
  }

  return results;
}

export function resolveNoteHeadingLineIndex(content: string, rawFragment: string): number | null {
  const cleanFragment = safeDecodeUri((rawFragment || '').replace(/^#+/, '')).trim();
  if (!cleanFragment || !content) return null;

  const headings = extractMarkdownHeadings(content);
  if (headings.length === 0) return null;

  const fragmentLower = cleanFragment.replace(/\s+/g, ' ').toLowerCase();
  const fragmentSlug = slugifyMarkdownHeading(cleanFragment);
  const directLowerSlug = cleanFragment.toLowerCase();

  // 1. Exact deduplicated slug match (supports e.g. #heading-1)
  const exactSlugHit = headings.find(
    (h) => h.slug === directLowerSlug || (fragmentSlug && h.slug === fragmentSlug)
  );
  if (exactSlugHit) return exactSlugHit.lineIndex;

  // 2. Exact normalized text match (supports e.g. [[Note#Q1 Goals]])
  const exactTextHit = headings.find(
    (h) => h.text.replace(/\s+/g, ' ').trim().toLowerCase() === fragmentLower
  );
  if (exactTextHit) return exactTextHit.lineIndex;

  // 3. Slug match against heading base slug
  if (fragmentSlug) {
    const baseSlugHit = headings.find((h) => slugifyMarkdownHeading(h.text) === fragmentSlug);
    if (baseSlugHit) return baseSlugHit.lineIndex;
  }

  return null;
}

/**
 * Resolves a relative href (e.g. "./Plan.md", "../Specs/API.md", "/Welcome.md")
 * against `baseFolder` into a canonical relative path without leading slash.
 */
function resolveRelativePathSegments(baseFolder: string | undefined, rawPath: string): string {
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
 * [[Target Note]], [[Target Note#Heading]], [[#Heading]], or [[Target Note|Custom Display Label]]
 */
const WIKI_LINK_REGEX = /\[\[([^\]|#]*)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;

/**
 * Regular expression matching non-image inline Markdown links:
 * [Label](target.md) or [Label](<target with spaces.md> "Title")
 */
const MARKDOWN_LINK_REGEX =
  /(?<!!)\[([^\]\r\n]+)\]\((?:<([^>\r\n]+)>|([^)\s\r\n]+))(?:\s+("[^"]*"|'[^']*'))?\)/g;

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
    const target = baseTarget
      ? fragment
        ? `${baseTarget}#${fragment}`
        : baseTarget
      : fragment
        ? `#${fragment}`
        : '';
    if (target) {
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

  const index = getNoteLookupIndex(allNotes);
  const cleanNoLeadingSlash = cleanTarget.replace(/^\/+/, '');
  const normalizedTarget = normalizeNoteName(cleanTarget);

  // 1. Exact relative path match if target contains a folder separator (e.g. "Projects/Roadmap" or "Projects/Roadmap.md")
  if (cleanNoLeadingSlash.includes('/')) {
    const lowerClean = cleanNoLeadingSlash.toLowerCase();
    const byExactRel =
      index.byRelPathLower.get(lowerClean) ||
      index.byRelPathLower.get(`${lowerClean}.md`) ||
      index.byRelPathLower.get(`${lowerClean}.txt`) ||
      index.byRelStemLower.get(lowerClean.replace(/\.(md|txt|markdown|mdown|mkd)$/i, ''));
    if (byExactRel) return byExactRel;
  }

  // 2. Direct name match (e.g., "Roadmap.md" === "Roadmap.md" or "Roadmap")
  const lowerTarget = cleanTarget.toLowerCase();
  const exact =
    index.byNameLower.get(lowerTarget) ||
    index.byNameLower.get(`${lowerTarget}.md`) ||
    index.byNameLower.get(`${lowerTarget}.txt`);
  if (exact) return exact;

  // 3. Normalized match (stripped extension and basename)
  const normalized = normalizedTarget ? index.byNormalizedName.get(normalizedTarget) : undefined;
  if (normalized) return normalized;

  // 4. Match against note ID or full path
  return (
    index.byId.get(cleanTarget) ||
    (normalizedTarget ? index.byFullNormalizedPath.get(normalizedTarget) : undefined)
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
      const index = getNoteLookupIndex(allNotes);
      const exactRel =
        index.byRelPathLower.get(resolvedLower) ||
        index.byRelPathLower.get(`${resolvedLower}.md`) ||
        index.byRelPathLower.get(`${resolvedLower}.txt`);
      if (exactRel) return exactRel;
    }
  }

  return resolveWikiLink(decoded, allNotes);
}

/**
 * Determines whether a Markdown href points to an internal local note (existing or new .md/.txt target).
 */
function isInternalMarkdownNoteHref(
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

function isLocalAssetHref(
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

const MAX_UNLINKED_PER_NOTE = 3;
const MAX_TOTAL_UNLINKED = 30;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function maskNonLinkableLineSpans(line: string): string {
  return line
    .replace(/`+[^`]*?`+/g, (m) => ' '.repeat(m.length))
    .replace(/\[\[[^\]]+\]\]/g, (m) => ' '.repeat(m.length))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, (m) => ' '.repeat(m.length))
    .replace(/\[[^\]]+\]\([^)]*\)/g, (m) => ' '.repeat(m.length))
    .replace(/https?:\/\/[^\s)>]+/gi, (m) => ' '.repeat(m.length))
    .replace(/(^|\s)(#[A-Za-z_][A-Za-z0-9_/-]*)/g, (_m, lead: string, tag: string) => {
      return `${lead}${' '.repeat(tag.length)}`;
    });
}

export function findUnlinkedMentions(
  targetNote: NoteFile,
  allNotes: NoteFile[]
): UnlinkedMentionItem[] {
  if (!targetNote || !allNotes || allNotes.length === 0) return [];
  if (/\.(txt)$/i.test(targetNote.name)) return [];

  const stem = targetNote.name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '').trim();
  if (stem.length < 3) return [];

  const stemLower = stem.toLowerCase();
  const boundaryPattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(${escapeRegExp(stem)})(?![\\p{L}\\p{N}_])`,
    'giu'
  );

  const results: UnlinkedMentionItem[] = [];

  for (const sourceNote of allNotes) {
    if (results.length >= MAX_TOTAL_UNLINKED) break;
    if (sourceNote.id === targetNote.id) continue;
    if (/\.(txt|csv)$/i.test(sourceNote.name)) continue;
    if (!sourceNote.content || !sourceNote.content.toLowerCase().includes(stemLower)) continue;

    const lines = sourceNote.content.split('\n');
    let lineIdx = 0;
    if (lines[0]?.trim() === '---') {
      const endFm = lines.findIndex((ln, idx) => idx > 0 && ln.trim() === '---');
      if (endFm > 0) {
        lineIdx = endFm + 1;
      }
    }

    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    let matchesInNote = 0;

    for (; lineIdx < lines.length; lineIdx++) {
      if (results.length >= MAX_TOTAL_UNLINKED || matchesInNote >= MAX_UNLINKED_PER_NOTE) break;
      const line = lines[lineIdx];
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

      if (!line.toLowerCase().includes(stemLower)) continue;
      const masked = maskNonLinkableLineSpans(line);
      boundaryPattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = boundaryPattern.exec(masked)) !== null) {
        const startCol = match.index;
        const endCol = startCol + match[0].length;
        const matchedText = line.slice(startCol, endCol);
        let snippet = line.trim();
        if (snippet.length > 140) {
          const offset = Math.max(0, startCol - 35);
          snippet = `${offset > 0 ? '...' : ''}${line.slice(offset, offset + 120).trim()}${
            offset + 120 < line.length ? '...' : ''
          }`;
        }

        results.push({
          sourceNoteId: sourceNote.id,
          sourceNoteName: sourceNote.name,
          sourceNotePath: sourceNote.path,
          matchedText,
          snippet,
          lineIndex: lineIdx,
          startCol,
          endCol,
        });
        matchesInNote++;
        if (results.length >= MAX_TOTAL_UNLINKED || matchesInNote >= MAX_UNLINKED_PER_NOTE) {
          break;
        }
      }
    }
  }

  return results;
}

export function linkUnlinkedMentionInContent(
  content: string,
  targetNote: Pick<NoteFile, 'name'>,
  mention: Pick<UnlinkedMentionItem, 'lineIndex' | 'startCol' | 'endCol' | 'matchedText'>
): string | null {
  const lines = content.split('\n');
  const line = lines[mention.lineIndex];
  if (typeof line !== 'string') return null;
  if (line.slice(mention.startCol, mention.endCol) !== mention.matchedText) {
    return null;
  }

  const targetStem = targetNote.name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '').trim();
  const wikiMarkup =
    mention.matchedText === targetStem
      ? `[[${targetStem}]]`
      : `[[${targetStem}|${mention.matchedText}]]`;

  lines[mention.lineIndex] =
    line.slice(0, mention.startCol) + wikiMarkup + line.slice(mention.endCol);
  return lines.join('\n');
}

/**
 * Transforms [[Wiki-Link]] markup inside rendered HTML to interactive, accessible links.
 * Preserves code blocks (<pre><code>...</code></pre> and inline <code>...</code>).
 */
function transformWikiLinksHtml(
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
          const isSameNoteHeading = target.startsWith('#');
          const resolved = isSameNoteHeading
            ? sourceNote
            : resolveInternalLink(target, allNotes, sourceNote);
          const headingExists =
            !isSameNoteHeading ||
            !sourceNote ||
            resolveNoteHeadingLineIndex(sourceNote.content || '', target) !== null;
          const isMissing = !resolved || !headingExists;

          const titleAttr = escapeHtmlAttr(
            isMissing
              ? isSameNoteHeading
                ? `Heading not found: "${target}"`
                : `Note does not exist yet. Click to create "${target}"`
              : isSameNoteHeading
                ? `Jump to heading ${target}`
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
function transformMarkdownInternalLinksHtml(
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
function transformLocalAssetLinksHtml(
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
      if (prevPath !== nextPath && note.content && !/\.(txt|csv)$/i.test(note.name)) {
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
    if (!note.content || /\.(txt|csv)$/i.test(note.name)) return note;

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
