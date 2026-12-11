import { AppSettings, NoteFile } from '../types';
import { getContentCacheKey } from './contentDigest';
import { isTodoOrDoneNote } from './filePaths';

interface MarkdownFrontmatter {
  hasFrontmatter: boolean;
  rawBlock: string;
  rawYaml: string;
  bodyStartOffset: number;
  body: string;
  tags: string[];
  tagSpans: MarkdownTagOccurrence[];
}

interface MarkdownTagOccurrence {
  tag: string; // Display case without leading '#', e.g. 'work/q4'
  normalized: string; // Lowercase canonical form without leading '#', e.g. 'work/q4'
  from: number; // Character offset in full note content (includes '#' for inline, or token start in YAML)
  to: number; // End character offset in full note content
  source: 'inline' | 'frontmatter';
}

export interface WorkspaceTagSummary {
  tag: string; // Preferred display casing (without '#')
  normalized: string; // Lowercase canonical tag (without '#')
  directCount: number; // Notes directly carrying this exact tag
  count: number; // Notes carrying this tag OR any nested child sub-tag
  depth: number; // Nesting depth (0 for top-level, 1 for a/b, etc.)
  parent: string | null; // Normalized parent tag if nested
}

const VALID_TAG_BODY_RE = /^[A-Za-z_][A-Za-z0-9_-]*(?:\/[A-Za-z0-9_-]+)*$/;
const INLINE_TAG_SCAN_RE =
  /(^|[\s(\[{])#([A-Za-z_][A-Za-z0-9_-]*(?:\/[A-Za-z0-9_-]+)*)(?=$|[^A-Za-z0-9_/-])/gm;

type CachedFrontmatterMeta = Omit<MarkdownFrontmatter, 'body'>;

interface CachedWorkspaceTagEntry {
  todoPath: string;
  donePath: string;
  snapshots: Array<{
    note: NoteFile;
    content: string;
    name: string;
    path: string;
    isTodo: boolean | undefined;
  }>;
  summary: WorkspaceTagSummary[];
}

const MAX_TAG_CACHE_SIZE = 300;
const frontmatterCache = new Map<string, CachedFrontmatterMeta>();
const allLocationsCache = new Map<string, MarkdownTagOccurrence[]>();
const extractedTagsCache = new Map<string, string[]>();
let workspaceTagIndexCache = new WeakMap<NoteFile[], CachedWorkspaceTagEntry[]>();

export function clearMarkdownTagCaches(): void {
  frontmatterCache.clear();
  allLocationsCache.clear();
  extractedTagsCache.clear();
  workspaceTagIndexCache = new WeakMap<NoteFile[], CachedWorkspaceTagEntry[]>();
}

function getBoundedCache<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const value = cache.get(key);
  if (value !== undefined) {
    cache.delete(key);
    cache.set(key, value);
  }
  return value;
}

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_TAG_CACHE_SIZE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

export function cleanTagName(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

export function normalizeTag(raw: string): string {
  return cleanTagName(raw).toLowerCase();
}

function isHexColorLiteral(rawTag: string): boolean {
  const cleaned = cleanTagName(rawTag);
  if (!/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(cleaned)) {
    return false;
  }
  if (/\d/.test(cleaned)) return true;
  return /^(?:fff|ffffff|ccc|cccccc|eee|eeeeee|aaa|aaaaaa|bbb|bbbbbb|ddd|dddddd|fff0|000)$/i.test(
    cleaned
  );
}

export function isValidTagName(raw: string): boolean {
  const cleaned = cleanTagName(raw);
  if (!cleaned) return false;
  if (!VALID_TAG_BODY_RE.test(cleaned)) return false;
  if (isHexColorLiteral(cleaned)) return false;
  return true;
}

function isMarkdownTaggableNote(note: NoteFile, settings?: AppSettings): boolean {
  return !isTodoOrDoneNote(note, settings);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripOuterYamlQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseYamlTagItemsWithOffsets(
  lineText: string,
  contentStartOffset: number,
  allowWhitespaceSplit: boolean
): MarkdownTagOccurrence[] {
  const results: MarkdownTagOccurrence[] = [];
  const trimmed = lineText.trim();
  if (!trimmed) return results;

  // Strip trailing inline YAML comment separated by whitespace and followed by whitespace/EOL (so #tags like [#release] stay intact)
  let effectiveText = lineText;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < effectiveText.length; i++) {
    const ch = effectiveText[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (
      ch === '#' &&
      !inSingle &&
      !inDouble &&
      (i === 0 || /\s/.test(effectiveText[i - 1])) &&
      (i + 1 === effectiveText.length || /\s/.test(effectiveText[i + 1]))
    ) {
      effectiveText = effectiveText.slice(0, i);
      break;
    }
  }

  const sepPattern = allowWhitespaceSplit && !effectiveText.includes(',') ? /[^\s]+/g : /[^,]+/g;
  let match: RegExpExecArray | null;
  while ((match = sepPattern.exec(effectiveText)) !== null) {
    const rawSegment = match[0];
    const leadWs = rawSegment.length - rawSegment.trimStart().length;
    const strippedQuotes = stripOuterYamlQuotes(rawSegment.trim());
    const cleaned = cleanTagName(strippedQuotes);
    if (!isValidTagName(cleaned)) continue;

    const itemOffsetInSegment = rawSegment.indexOf(cleaned, leadWs);
    const from =
      contentStartOffset + match.index + (itemOffsetInSegment >= 0 ? itemOffsetInSegment : leadWs);
    const to = from + cleaned.length;
    results.push({
      tag: cleaned,
      normalized: cleaned.toLowerCase(),
      from,
      to,
      source: 'frontmatter',
    });
  }

  return results;
}

/**
 * Parses leading YAML frontmatter block (`--- ... ---`) and extracts `tags:` / `tag:` entries
 * along with their exact character offsets in the document.
 */
export function parseMarkdownFrontmatter(content: string): MarkdownFrontmatter {
  const source = content || '';
  const cacheKey = getContentCacheKey(source);
  const cached = frontmatterCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      body: cached.hasFrontmatter ? source.slice(cached.bodyStartOffset) : source,
    };
  }

  if (!source.startsWith('---')) {
    const emptyMeta: CachedFrontmatterMeta = {
      hasFrontmatter: false,
      rawBlock: '',
      rawYaml: '',
      bodyStartOffset: 0,
      tags: [],
      tagSpans: [],
    };
    setBoundedCache(frontmatterCache, cacheKey, emptyMeta);
    return { ...emptyMeta, body: source };
  }

  const fmMatch =
    source.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---(?:[ \t]*(?:\r?\n|$))/) ||
    source.match(/^---[ \t]*\r?\n---(?:[ \t]*(?:\r?\n|$))/);

  if (!fmMatch) {
    const emptyMeta: CachedFrontmatterMeta = {
      hasFrontmatter: false,
      rawBlock: '',
      rawYaml: '',
      bodyStartOffset: 0,
      tags: [],
      tagSpans: [],
    };
    setBoundedCache(frontmatterCache, cacheKey, emptyMeta);
    return { ...emptyMeta, body: source };
  }

  const rawBlock = fmMatch[0];
  const rawYaml =
    fmMatch.length > 1 && typeof fmMatch[1] === 'string' && rawBlock.includes('\n---')
      ? fmMatch[1]
      : '';
  const bodyStartOffset = rawBlock.length;
  const body = source.slice(bodyStartOffset);
  const yamlOffset = source.indexOf(rawYaml);

  const tagSpans: MarkdownTagOccurrence[] = [];
  if (rawYaml && yamlOffset >= 0) {
    const lines = rawYaml.split(/\r?\n/);
    let cursor = yamlOffset;
    let inTagsBlock = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineWithEolLen =
        line.length +
        (source.slice(cursor + line.length, cursor + line.length + 2).startsWith('\r\n') ? 2 : 1);

      const keyMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
      if (keyMatch) {
        const keyName = keyMatch[1].toLowerCase();
        const rest = keyMatch[2];
        if (keyName === 'tags' || keyName === 'tag') {
          inTagsBlock = true;
          const restOffset = cursor + line.indexOf(rest, keyMatch[1].length + 1);
          const trimmedRest = rest.trim();
          if (trimmedRest.startsWith('[') && trimmedRest.includes(']')) {
            const openIdx = rest.indexOf('[');
            const closeIdx = rest.lastIndexOf(']');
            const inside = rest.slice(openIdx + 1, closeIdx);
            tagSpans.push(...parseYamlTagItemsWithOffsets(inside, restOffset + openIdx + 1, false));
            inTagsBlock = false;
          } else if (trimmedRest.length > 0 && !trimmedRest.startsWith('#')) {
            tagSpans.push(...parseYamlTagItemsWithOffsets(rest, restOffset, true));
            inTagsBlock = false;
          }
        } else {
          inTagsBlock = false;
        }
      } else if (inTagsBlock) {
        const listMatch = line.match(/^\s*-\s+(.+)$/);
        if (listMatch) {
          const itemStr = listMatch[1];
          const itemOffset = cursor + line.indexOf(itemStr);
          tagSpans.push(...parseYamlTagItemsWithOffsets(itemStr, itemOffset, false));
        } else if (line.trim().length > 0 && !line.trim().startsWith('#')) {
          inTagsBlock = false;
        }
      }

      cursor += lineWithEolLen;
    }
  }

  const seen = new Set<string>();
  const tags: string[] = [];
  for (const span of tagSpans) {
    if (!seen.has(span.normalized)) {
      seen.add(span.normalized);
      tags.push(span.tag);
    }
  }

  const meta: CachedFrontmatterMeta = {
    hasFrontmatter: true,
    rawBlock,
    rawYaml,
    bodyStartOffset,
    tags,
    tagSpans,
  };
  setBoundedCache(frontmatterCache, cacheKey, meta);
  return { ...meta, body };
}

interface TextRange {
  from: number;
  to: number;
}

function getMaskedBodyRanges(content: string, bodyStartOffset: number): TextRange[] {
  const ranges: TextRange[] = [];
  const len = content.length;
  let pos = bodyStartOffset;

  // 1. Collect fenced code blocks (``` or ~~~) cleanly line-by-line
  let activeFenceChar: '`' | '~' | null = null;
  let activeFenceLen = 0;
  let fenceStartOffset = -1;

  while (pos < len) {
    const nlIdx = content.indexOf('\n', pos);
    const lineEnd = nlIdx === -1 ? len : nlIdx + 1;
    const rawLine = content.slice(pos, nlIdx === -1 ? len : nlIdx).replace(/\r$/, '');

    if (!activeFenceChar) {
      const openMatch = rawLine.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
      if (openMatch) {
        const fence = openMatch[1];
        const char = fence[0] as '`' | '~';
        const info = openMatch[2];
        // CommonMark: backtick info string cannot contain backticks
        if (!(char === '`' && info.includes('`'))) {
          activeFenceChar = char;
          activeFenceLen = fence.length;
          fenceStartOffset = pos;
        }
      }
    } else {
      const closeRe = activeFenceChar === '`' ? /^\s{0,3}(`{3,})\s*$/ : /^\s{0,3}(~{3,})\s*$/;
      const closeMatch = rawLine.match(closeRe);
      if (closeMatch && closeMatch[1].length >= activeFenceLen) {
        ranges.push({ from: fenceStartOffset, to: lineEnd });
        activeFenceChar = null;
        activeFenceLen = 0;
        fenceStartOffset = -1;
      }
    }
    pos = lineEnd;
  }

  if (activeFenceChar && fenceStartOffset >= 0) {
    ranges.push({ from: fenceStartOffset, to: len });
  }

  // 2. Collect inline backtick code spans (skipping fenced regions)
  let i = bodyStartOffset;
  while (i < len) {
    if (isOffsetInsideRanges(i, ranges)) {
      const hit = ranges.find((r) => i >= r.from && i < r.to);
      i = hit ? hit.to : i + 1;
      continue;
    }
    if (content[i] === '`') {
      let tickCount = 1;
      while (i + tickCount < len && content[i + tickCount] === '`') {
        tickCount++;
      }
      const closeNeedle = '`'.repeat(tickCount);
      let searchIdx = i + tickCount;
      let matchedEnd = -1;
      while (searchIdx < len) {
        const found = content.indexOf(closeNeedle, searchIdx);
        if (found === -1) break;
        // Stop inline code spans at double blank line boundary
        const between = content.slice(i, found);
        if (/\r?\n\s*\r?\n/.test(between)) break;
        const afterEnd = found + tickCount;
        const prevIsTick = found > 0 && content[found - 1] === '`';
        const nextIsTick = afterEnd < len && content[afterEnd] === '`';
        if (!prevIsTick && !nextIsTick) {
          matchedEnd = afterEnd;
          break;
        }
        searchIdx = afterEnd;
      }
      if (matchedEnd !== -1) {
        ranges.push({ from: i, to: matchedEnd });
        i = matchedEnd;
        continue;
      }
      i += tickCount;
      continue;
    }
    i++;
  }

  // 3. Collect Markdown link targets `](...)`, Wiki-links `[[...]]`, and bare URLs
  const linkAndUrlRe =
    /\[\[[^\]\r\n]+\]\]|(?<!!)\[[^\]\r\n]*\]\((?:<[^>\r\n]+>|[^)\r\n]+)\)|https?:\/\/[^\s<>()]+/g;
  linkAndUrlRe.lastIndex = bodyStartOffset;
  let m: RegExpExecArray | null;
  while ((m = linkAndUrlRe.exec(content)) !== null) {
    if (!isOffsetInsideRanges(m.index, ranges)) {
      ranges.push({ from: m.index, to: m.index + m[0].length });
    }
  }

  ranges.sort((a, b) => a.from - b.from);
  return ranges;
}

function isOffsetInsideRanges(offset: number, ranges: TextRange[]): boolean {
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (offset < r.from) return false;
    if (offset >= r.from && offset < r.to) return true;
  }
  return false;
}

/**
 * Checks whether typing `#` at `hashOffset` should open inline #tag autocomplete.
 */
export function isPositionEligibleForTagAutocomplete(content: string, hashOffset: number): boolean {
  const fm = parseMarkdownFrontmatter(content);
  if (hashOffset < fm.bodyStartOffset) return false;
  if (hashOffset > 0) {
    const prev = content[hashOffset - 1];
    if (!/[\s(\[{]/.test(prev)) return false;
  }
  const masked = getMaskedBodyRanges(content, fm.bodyStartOffset);
  return !isOffsetInsideRanges(hashOffset, masked);
}

/**
 * Finds all inline `#tag` occurrences in the Markdown body (outside frontmatter, code blocks,
 * inline code, headings `# `, links/URLs, and hex color literals).
 */
function findInlineTagLocations(content: string): MarkdownTagOccurrence[] {
  const source = content || '';
  if (!source.includes('#')) return [];
  const fm = parseMarkdownFrontmatter(source);
  if (source.indexOf('#', fm.bodyStartOffset) === -1) return [];

  const masked = getMaskedBodyRanges(source, fm.bodyStartOffset);
  const occurrences: MarkdownTagOccurrence[] = [];

  INLINE_TAG_SCAN_RE.lastIndex = fm.bodyStartOffset;
  let match: RegExpExecArray | null;
  while ((match = INLINE_TAG_SCAN_RE.exec(source)) !== null) {
    const leading = match[1] || '';
    const rawTag = match[2];
    const hashOffset = match.index + leading.length;
    const endOffset = hashOffset + 1 + rawTag.length;

    if (isOffsetInsideRanges(hashOffset, masked)) {
      continue;
    }
    if (!isValidTagName(rawTag)) {
      continue;
    }

    occurrences.push({
      tag: rawTag,
      normalized: rawTag.toLowerCase(),
      from: hashOffset,
      to: endOffset,
      source: 'inline',
    });
  }

  return occurrences;
}

/**
 * Finds all tag occurrences (both YAML frontmatter `tags:` tokens and inline `#tags`) sorted by offset.
 */
export function findAllTagLocations(content: string): MarkdownTagOccurrence[] {
  const source = content || '';
  const cacheKey = getContentCacheKey(source);
  const cached = getBoundedCache(allLocationsCache, cacheKey);
  if (cached) return cached;

  const fm = parseMarkdownFrontmatter(source);
  const inline = findInlineTagLocations(source);
  const combined =
    fm.tagSpans.length === 0
      ? inline
      : inline.length === 0
        ? fm.tagSpans
        : [...fm.tagSpans, ...inline].sort((a, b) => a.from - b.from);

  setBoundedCache(allLocationsCache, cacheKey, combined);
  return combined;
}

/**
 * Returns deduplicated display tag strings extracted from a note's frontmatter + inline prose.
 */
function extractMarkdownTags(content: string): string[] {
  const source = content || '';
  const cacheKey = getContentCacheKey(source);
  const cached = getBoundedCache(extractedTagsCache, cacheKey);
  if (cached) return cached;

  const locations = findAllTagLocations(source);
  if (locations.length === 0) {
    const empty: string[] = [];
    setBoundedCache(extractedTagsCache, cacheKey, empty);
    return empty;
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const loc of locations) {
    if (!seen.has(loc.normalized)) {
      seen.add(loc.normalized);
      result.push(loc.tag);
    }
  }
  setBoundedCache(extractedTagsCache, cacheKey, result);
  return result;
}

export function getNoteTags(note: NoteFile, settings?: AppSettings): string[] {
  if (!isMarkdownTaggableNote(note, settings)) {
    return [];
  }
  return extractMarkdownTags(note.content || '');
}

/**
 * Hierarchical tag filter check: `#work` matches `#work` and nested sub-tags like `#work/q4`.
 */
export function doesNoteMatchTag(
  note: NoteFile,
  tagFilter: string,
  settings?: AppSettings
): boolean {
  const normFilter = normalizeTag(tagFilter);
  if (!normFilter) return true;
  if (!isMarkdownTaggableNote(note, settings)) return false;

  const noteTags = getNoteTags(note, settings);
  return noteTags.some((t) => {
    const norm = t.toLowerCase();
    return norm === normFilter || norm.startsWith(`${normFilter}/`);
  });
}

export function getTagAffectedNoteCount(
  notes: NoteFile[],
  targetTag: string,
  settings?: AppSettings
): number {
  const targetNorm = normalizeTag(targetTag);
  if (!targetNorm) return 0;

  let count = 0;
  for (const note of notes) {
    if (!isMarkdownTaggableNote(note, settings)) continue;
    const locs = findAllTagLocations(note.content || '');
    if (locs.some((loc) => loc.normalized === targetNorm)) {
      count++;
    }
  }
  return count;
}

/**
 * Builds the deduplicated workspace tag summary list sorted in hierarchical tree order
 * (parent tags directly followed by their nested children).
 */
export function buildWorkspaceTagIndex(
  notes: NoteFile[],
  settings?: AppSettings
): WorkspaceTagSummary[] {
  const todoPath = settings?.todoFilePath || '';
  const donePath = settings?.doneFilePath || '';
  const entries = workspaceTagIndexCache.get(notes);
  if (entries) {
    const match = entries.find(
      (entry) =>
        entry.todoPath === todoPath &&
        entry.donePath === donePath &&
        entry.snapshots.length === notes.length &&
        entry.snapshots.every(
          (snap, idx) =>
            snap.note === notes[idx] &&
            snap.content === notes[idx].content &&
            snap.name === notes[idx].name &&
            snap.path === notes[idx].path &&
            snap.isTodo === notes[idx].isTodo
        )
    );
    if (match) {
      return match.summary;
    }
  }

  const directNotesByNorm = new Map<string, Set<string>>();
  const casingCounts = new Map<string, Map<string, number>>();

  for (const note of notes) {
    if (!isMarkdownTaggableNote(note, settings)) continue;
    const noteTags = extractMarkdownTags(note.content || '');
    for (const tag of noteTags) {
      const norm = tag.toLowerCase();
      let noteSet = directNotesByNorm.get(norm);
      if (!noteSet) {
        noteSet = new Set<string>();
        directNotesByNorm.set(norm, noteSet);
      }
      noteSet.add(note.id);

      let counts = casingCounts.get(norm);
      if (!counts) {
        counts = new Map<string, number>();
        casingCounts.set(norm, counts);
      }
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }

  const allNormalized = Array.from(directNotesByNorm.keys()).sort((a, b) => a.localeCompare(b));

  const summary = allNormalized.map((norm) => {
    const cases = casingCounts.get(norm)!;
    let preferredTag = norm;
    let bestCount = -1;
    for (const [candidate, c] of cases.entries()) {
      if (c > bestCount) {
        bestCount = c;
        preferredTag = candidate;
      }
    }

    const matchingNoteIds = new Set<string>();
    for (const [otherNorm, idSet] of directNotesByNorm.entries()) {
      if (otherNorm === norm || otherNorm.startsWith(`${norm}/`)) {
        idSet.forEach((id) => matchingNoteIds.add(id));
      }
    }

    const segments = norm.split('/');
    const parent = segments.length > 1 ? segments.slice(0, -1).join('/') : null;

    return {
      tag: preferredTag,
      normalized: norm,
      directCount: directNotesByNorm.get(norm)?.size || 0,
      count: matchingNoteIds.size,
      depth: segments.length - 1,
      parent,
    };
  });

  const nextEntry: CachedWorkspaceTagEntry = {
    todoPath,
    donePath,
    snapshots: notes.map((note) => ({
      note,
      content: note.content,
      name: note.name,
      path: note.path,
      isTodo: note.isTodo,
    })),
    summary,
  };
  const updatedEntries = entries
    ? [...entries.filter((e) => e.todoPath !== todoPath || e.donePath !== donePath), nextEntry]
    : [nextEntry];
  workspaceTagIndexCache.set(notes, updatedEntries);

  return summary;
}

/**
 * Strips leading YAML frontmatter before sending Markdown body to `marked.parse`
 * and returns parsed frontmatter tags separately.
 */
export function prepareMarkdownForRender(content: string): {
  body: string;
  frontmatterTags: string[];
  hasFrontmatter: boolean;
} {
  const fm = parseMarkdownFrontmatter(content || '');
  return {
    body: fm.hasFrontmatter ? fm.body : content || '',
    frontmatterTags: fm.tags,
    hasFrontmatter: fm.hasFrontmatter,
  };
}

function buildHashtagHtml(tag: string, forExport: boolean, prefixChar: string = '#'): string {
  const safeTag = escapeHtml(tag);
  const encodedTag = encodeURIComponent(tag);
  const label = `${prefixChar}${safeTag}`;
  if (forExport) {
    return `<span class="md-hashtag" data-md-tag="${encodedTag}">${label}</span>`;
  }
  return `<span class="md-hashtag" data-md-tag="${encodedTag}" role="button" tabindex="0" title="Navigate #${safeTag} in note">${label}</span>`;
}

/**
 * Builds the top bar HTML for YAML frontmatter tags in rendered preview & export.
 */
export function buildFrontmatterTagsHtml(
  tags: string[],
  options: { forExport?: boolean } = {}
): string {
  if (!tags || tags.length === 0) return '';
  const forExport = Boolean(options.forExport);
  const items = tags.map((tag) => buildHashtagHtml(tag, forExport, '#')).join(' ');
  return `<div class="md-frontmatter-tags" data-frontmatter-tags="true"><span class="md-frontmatter-label">Tags</span>${items}</div>\n`;
}

/**
 * Replaces prose `#tags` inside rendered HTML cleanly without touching `<pre>`, `<code>`,
 * `<a>`, `<script>`, `<style>`, existing `.md-hashtag` tokens, HTML attributes, or entities (`&#x27;`).
 */
export function transformMarkdownHashtagsHtml(
  html: string,
  options: { forExport?: boolean } = {}
): string {
  if (!html || !html.includes('#')) return html;
  const forExport = Boolean(options.forExport);

  const voidTags = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ]);
  const skipTags = new Set(['pre', 'code', 'a', 'script', 'style']);

  const tokenRe = /(<[^>]+>)/g;
  const parts = html.split(tokenRe);
  const stack: Array<{ tag: string; skip: boolean }> = [];

  return parts
    .map((part) => {
      if (!part) return '';
      if (part.startsWith('<') && part.endsWith('>')) {
        const lower = part.toLowerCase();
        if (lower.startsWith('<!--') || lower.startsWith('<!')) {
          return part;
        }
        const isClosing = lower.startsWith('</');
        const tagMatch = lower.match(/^<\/?([a-z0-9]+)/);
        const tagName = tagMatch ? tagMatch[1] : '';

        if (isClosing) {
          for (let i = stack.length - 1; i >= 0; i--) {
            if (stack[i].tag === tagName) {
              stack.splice(i);
              break;
            }
          }
        } else if (tagName && !lower.endsWith('/>') && !voidTags.has(tagName)) {
          const shouldSkip =
            skipTags.has(tagName) ||
            lower.includes('md-hashtag') ||
            lower.includes('md-frontmatter-tags') ||
            lower.includes('wiki-link');
          stack.push({ tag: tagName, skip: shouldSkip });
        }
        return part;
      }

      if (stack.some((entry) => entry.skip)) {
        return part;
      }

      return part.replace(
        /(^|[\s(\[{>])#([A-Za-z_][A-Za-z0-9_-]*(?:\/[A-Za-z0-9_-]+)*)(?=$|[^A-Za-z0-9_/-])/g,
        (fullMatch, lead: string, rawTag: string) => {
          if (!isValidTagName(rawTag)) return fullMatch;
          return `${lead}${buildHashtagHtml(rawTag, forExport, '#')}`;
        }
      );
    })
    .join('');
}

function rewriteFrontmatterTagValue(
  rawYaml: string,
  oldNorm: string,
  newClean: string | null
): { yaml: string; changed: boolean } {
  const lines = rawYaml.split(/\r?\n/);
  let changed = false;
  let inTagsBlock = false;
  let tagsHeaderIdx = -1;
  const outLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const keyMatch = line.match(/^([A-Za-z0-9_-]+)(\s*:\s*)(.*)$/);
    if (keyMatch) {
      const key = keyMatch[1];
      const colonSpace = keyMatch[2];
      const rest = keyMatch[3];

      if (key.toLowerCase() === 'tags' || key.toLowerCase() === 'tag') {
        const trimmedRest = rest.trim();
        if (trimmedRest.startsWith('[') && trimmedRest.includes(']')) {
          inTagsBlock = false;
          const openIdx = rest.indexOf('[');
          const closeIdx = rest.lastIndexOf(']');
          const inside = rest.slice(openIdx + 1, closeIdx);
          const rawItems = inside
            .split(',')
            .map((item) => cleanTagName(stripOuterYamlQuotes(item)))
            .filter(Boolean);

          const nextItems: string[] = [];
          const seen = new Set<string>();
          for (const item of rawItems) {
            const norm = item.toLowerCase();
            if (norm === oldNorm) {
              changed = true;
              if (newClean && !seen.has(newClean.toLowerCase())) {
                seen.add(newClean.toLowerCase());
                nextItems.push(newClean);
              }
            } else if (!seen.has(norm)) {
              seen.add(norm);
              nextItems.push(item);
            }
          }

          if (changed) {
            const prefix = rest.slice(0, openIdx);
            const suffix = rest.slice(closeIdx + 1);
            if (nextItems.length === 0 && newClean === null) {
              // Keep valid empty array `tags: []` or remove empty tags key cleanly
              outLines.push(`${key}${colonSpace}[]${suffix}`);
            } else {
              outLines.push(`${key}${colonSpace}${prefix}[${nextItems.join(', ')}]${suffix}`);
            }
          } else {
            outLines.push(line);
          }
          continue;
        } else if (trimmedRest.length > 0 && !trimmedRest.startsWith('#')) {
          inTagsBlock = false;
          const hasComma = rest.includes(',');
          const rawItems = (hasComma ? rest.split(',') : rest.trim().split(/\s+/))
            .map((item) => cleanTagName(stripOuterYamlQuotes(item)))
            .filter(Boolean);

          const nextItems: string[] = [];
          const seen = new Set<string>();
          for (const item of rawItems) {
            const norm = item.toLowerCase();
            if (norm === oldNorm) {
              changed = true;
              if (newClean && !seen.has(newClean.toLowerCase())) {
                seen.add(newClean.toLowerCase());
                nextItems.push(newClean);
              }
            } else if (!seen.has(norm)) {
              seen.add(norm);
              nextItems.push(item);
            }
          }

          if (changed) {
            if (nextItems.length === 0 && newClean === null) {
              outLines.push(`${key}${colonSpace}[]`);
            } else {
              outLines.push(`${key}${colonSpace}${nextItems.join(hasComma ? ', ' : ' ')}`);
            }
          } else {
            outLines.push(line);
          }
          continue;
        } else {
          inTagsBlock = true;
          tagsHeaderIdx = outLines.length;
          outLines.push(line);
          continue;
        }
      } else {
        inTagsBlock = false;
        tagsHeaderIdx = -1;
        outLines.push(line);
        continue;
      }
    }

    if (inTagsBlock) {
      const listMatch = line.match(/^(\s*-\s+)(.+)$/);
      if (listMatch) {
        const prefix = listMatch[1];
        const rawVal = stripOuterYamlQuotes(listMatch[2]);
        const cleanedVal = cleanTagName(rawVal);
        if (cleanedVal.toLowerCase() === oldNorm) {
          changed = true;
          if (newClean) {
            // Check for duplicate in current tags block
            const alreadyInBlock = outLines.slice(tagsHeaderIdx + 1).some((l) => {
              const m = l.match(/^\s*-\s+(.+)$/);
              return (
                m &&
                cleanTagName(stripOuterYamlQuotes(m[1])).toLowerCase() === newClean.toLowerCase()
              );
            });
            if (!alreadyInBlock) {
              outLines.push(`${prefix}${newClean}`);
            }
          }
          continue;
        }
      } else if (line.trim().length > 0 && !line.trim().startsWith('#')) {
        inTagsBlock = false;
        tagsHeaderIdx = -1;
      }
    }

    outLines.push(line);
  }

  return { yaml: outLines.join('\n'), changed };
}

/**
 * Renames exact `oldTag` occurrences to `newTag` across inline prose (outside code/headings/URLs)
 * and YAML frontmatter `tags:`.
 */
function renameTagInContent(
  content: string,
  oldTag: string,
  newTag: string
): { content: string; changed: boolean } {
  const oldNorm = normalizeTag(oldTag);
  const nextClean = cleanTagName(newTag);
  if (!oldNorm || !isValidTagName(nextClean) || oldNorm === nextClean.toLowerCase()) {
    return { content, changed: false };
  }

  let updated = content || '';
  let changed = false;

  // 1. Rewrite inline occurrences in reverse offset order so offsets stay valid
  const inlineLocs = findInlineTagLocations(updated).filter((loc) => loc.normalized === oldNorm);
  if (inlineLocs.length > 0) {
    changed = true;
    for (let i = inlineLocs.length - 1; i >= 0; i--) {
      const loc = inlineLocs[i];
      updated = `${updated.slice(0, loc.from)}#${nextClean}${updated.slice(loc.to)}`;
    }
  }

  // 2. Rewrite YAML frontmatter occurrences
  const fm = parseMarkdownFrontmatter(updated);
  if (fm.hasFrontmatter && fm.rawYaml) {
    const fmRes = rewriteFrontmatterTagValue(fm.rawYaml, oldNorm, nextClean);
    if (fmRes.changed) {
      changed = true;
      const yamlStart = fm.rawBlock.indexOf(fm.rawYaml);
      const nextRawBlock =
        fm.rawBlock.slice(0, yamlStart) +
        fmRes.yaml +
        fm.rawBlock.slice(yamlStart + fm.rawYaml.length);
      updated = nextRawBlock + fm.body;
    }
  }

  return { content: updated, changed };
}

/**
 * Removes exact `targetTag` occurrences across inline prose (tidying single adjacent spacing)
 * and YAML frontmatter `tags:`.
 */
function removeTagFromContent(
  content: string,
  targetTag: string
): { content: string; changed: boolean } {
  const targetNorm = normalizeTag(targetTag);
  if (!targetNorm) return { content, changed: false };

  let updated = content || '';
  let changed = false;

  // 1. Remove inline occurrences in reverse order
  const inlineLocs = findInlineTagLocations(updated).filter((loc) => loc.normalized === targetNorm);
  if (inlineLocs.length > 0) {
    changed = true;
    for (let i = inlineLocs.length - 1; i >= 0; i--) {
      const loc = inlineLocs[i];
      let sliceFrom = loc.from;
      let sliceTo = loc.to;

      // Consume one adjacent space cleanly without collapsing indentation at line start
      const prevChar = sliceFrom > 0 ? updated[sliceFrom - 1] : '';
      const nextChar = sliceTo < updated.length ? updated[sliceTo] : '';
      if (prevChar === ' ' && sliceFrom >= 2 && updated[sliceFrom - 2] !== '\n') {
        sliceFrom -= 1;
      } else if (nextChar === ' ') {
        sliceTo += 1;
      }

      updated = `${updated.slice(0, sliceFrom)}${updated.slice(sliceTo)}`;
    }
  }

  // 2. Remove YAML frontmatter tag entry
  const fm = parseMarkdownFrontmatter(updated);
  if (fm.hasFrontmatter && fm.rawYaml) {
    const fmRes = rewriteFrontmatterTagValue(fm.rawYaml, targetNorm, null);
    if (fmRes.changed) {
      changed = true;
      const yamlStart = fm.rawBlock.indexOf(fm.rawYaml);
      const nextRawBlock =
        fm.rawBlock.slice(0, yamlStart) +
        fmRes.yaml +
        fm.rawBlock.slice(yamlStart + fm.rawYaml.length);
      updated = nextRawBlock + fm.body;
    }
  }

  return { content: updated, changed };
}

export function renameTagAcrossNotes(
  notes: NoteFile[],
  oldTag: string,
  newTag: string,
  settings?: AppSettings
): { updatedNotes: NoteFile[]; affectedCount: number } {
  const now = Date.now();
  let affectedCount = 0;

  const updatedNotes = notes.map((note) => {
    if (!isMarkdownTaggableNote(note, settings)) return note;
    const res = renameTagInContent(note.content || '', oldTag, newTag);
    if (!res.changed) return note;
    affectedCount++;
    return {
      ...note,
      content: res.content,
      modifiedAt: now,
      syncStatus: 'modified' as const,
    };
  });

  return { updatedNotes, affectedCount };
}

export function removeTagAcrossNotes(
  notes: NoteFile[],
  targetTag: string,
  settings?: AppSettings
): { updatedNotes: NoteFile[]; affectedCount: number } {
  const now = Date.now();
  let affectedCount = 0;

  const updatedNotes = notes.map((note) => {
    if (!isMarkdownTaggableNote(note, settings)) return note;
    const res = removeTagFromContent(note.content || '', targetTag);
    if (!res.changed) return note;
    affectedCount++;
    return {
      ...note,
      content: res.content,
      modifiedAt: now,
      syncStatus: 'modified' as const,
    };
  });

  return { updatedNotes, affectedCount };
}
