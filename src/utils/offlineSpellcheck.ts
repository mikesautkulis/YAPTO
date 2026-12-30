import type { EditorState } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import type { NSpellInstance } from 'nspell';
import { findAllTagLocations } from './markdownTags';

export interface SpellWordToken {
  word: string;
  from: number;
  to: number;
}

export interface TextSpanRange {
  from: number;
  to: number;
}

export interface OfflineSpellCheckOptions {
  customWords?: ReadonlySet<string>;
  ignoredWords?: ReadonlySet<string>;
}

export interface OfflineSpellEngine {
  isWordCorrect: (word: string, options?: OfflineSpellCheckOptions) => boolean;
  getSuggestions: (word: string, maxSuggestions?: number) => string[];
}

const MAX_WORD_VERDICT_CACHE = 6000;
const MAX_SUGGESTIONS_CACHE = 500;
const MAX_CUSTOM_DICTIONARY_WORDS = 2000;

/**
 * Common plain-text, Markdown, and task organizer vocabulary that standard
 * English Hunspell dictionaries frequently omit.
 */
const BUILTIN_SPELL_ALLOWLIST = new Set([
  'yapto',
  'markdown',
  'markdownlint',
  'prettier',
  'todo',
  'txt',
  'md',
  'ics',
  'apk',
  'pwa',
  'pwas',
  'oauth',
  'github',
  'syncthing',
  'codemirror',
  'webview',
  'capacitor',
  'localhost',
  'checkbox',
  'checkboxes',
  'subheading',
  'subheadings',
  'wikilink',
  'wikilinks',
  'backlink',
  'backlinks',
  'frontmatter',
  'ctrl',
  'cmd',
  'tab',
  'esc',
  'wifi',
  'http',
  'https',
  'url',
  'urls',
  'json',
  'jsonc',
  'yaml',
  'html',
  'css',
  'scss',
  'svg',
  'xml',
  'sql',
  'tsx',
  'jsx',
  'cli',
  'api',
  'apis',
  'sdk',
  'app',
  'apps',
  'todoist',
  'gtd',
  'arcade',
  'catppuccin',
  'mocha',
  'latte',
  'gruvbox',
  'tokyo',
  'nord',
  'amoled',
  'obtainium',
]);

const URL_RE = /\b(?:https?:\/\/|mailto:|www\.)[^\s<>()[\]"']+/gi;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const WIKI_LINK_RE = /\[\[[^\]\r\n]+\]\]/g;
const MARKDOWN_LINK_RE = /!?\[[^\]\r\n]*\]\([^)\r\n]+\)/g;
const INLINE_CODE_RE = /`[^`\r\n]+`/g;
const HTML_ENTITY_RE = /&(?:[a-zA-Z][a-zA-Z0-9]+|#\d+|#x[0-9a-fA-F]+);/g;
const HTML_TAG_RE = /<\/?[A-Za-z][^>\r\n]*>/g;
const DAILY_REMINDER_PREFIX_RE =
  /^@(?:(?:\d{8}\s+)?\d{1,4}(?::\d{2})?(?:\s*(?:am|pm))?(?:-\d{1,4}(?::\d{2})?(?:\s*(?:am|pm))?)?)(?:\s+[+-](?:0m|(?:\d+d)?(?:\d+h)?(?:\d+m)?))*(?=\s|$)/i;

const TODO_DONE_PREFIX_RE = /^x(?:\s+\d{4}-\d{2}-\d{2})?(?=\s|$)/;
const TODO_PRIORITY_PREFIX_RE = /^\([A-Za-z]\)(?=\s|$)/;
const TODO_DATE_TOKEN_RE = /\b\d{4}-\d{2}-\d{2}\b/g;
const TODO_PROJECT_RE = /(?:^|\s)(\+[\w-]+)(?=\s|$)/g;
const TODO_CONTEXT_RE = /(?:^|\s)(@[\w-]+)(?=\s|$)/g;
const TODO_KV_TAG_RE = /(?:^|\s)([A-Za-z0-9_-]+:[^\s]+)(?=\s|$)/g;

const WORD_CANDIDATE_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

export function normalizeSpellApostrophes(word: string): string {
  return word.replace(/[’‘`]/g, "'");
}

export function normalizeSpellDictionaryWord(raw: string): string {
  const cleaned = normalizeSpellApostrophes(raw)
    .trim()
    .replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, '')
    .replace(/'+$/g, '');
  if (!cleaned || !/[A-Za-z]/.test(cleaned)) return '';
  return cleaned;
}

export function normalizeCustomSpellDictionary(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seenLower = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const normalized = normalizeSpellDictionaryWord(entry);
    if (!normalized) continue;
    const lower = normalized.toLowerCase();
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);
    out.push(normalized);
    if (out.length >= MAX_CUSTOM_DICTIONARY_WORDS) break;
  }
  return out;
}

export function buildLowercaseWordSet(words?: readonly string[]): Set<string> {
  const set = new Set<string>();
  if (!words) return set;
  for (const w of words) {
    const normalized = normalizeSpellDictionaryWord(w);
    if (normalized) {
      set.add(normalized.toLowerCase());
    }
  }
  return set;
}

/**
 * Returns true if a token is a non-prose identifier, number, acronym, or single
 * character that should not be flagged as a prose spelling error.
 */
export function shouldSkipSpellToken(rawWord: string): boolean {
  const word = normalizeSpellApostrophes(rawWord).trim();
  if (word.length < 2) return true;
  if (/\d/.test(word)) return true;
  if (word.includes('_')) return true;

  // All-caps acronyms (API, SAF, TODO, JSON, etc.)
  if (/^[A-Z']+$/.test(word)) return true;

  // Internal uppercase characters indicate camelCase or PascalCase code identifiers
  const withoutPossessive = word.replace(/'s$/i, '');
  if (/[a-z][A-Z]/.test(withoutPossessive)) return true;

  if (BUILTIN_SPELL_ALLOWLIST.has(withoutPossessive.toLowerCase())) {
    return true;
  }

  return false;
}

function mergeExcludedSpans(spans: TextSpanRange[]): TextSpanRange[] {
  if (spans.length <= 1) return spans;
  const sorted = [...spans].sort((a, b) => a.from - b.from || a.to - b.to);
  const merged: TextSpanRange[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.from <= prev.to) {
      prev.to = Math.max(prev.to, curr.to);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function addRegexMatches(
  re: RegExp,
  text: string,
  baseOffset: number,
  target: TextSpanRange[],
  captureGroup?: number
): void {
  re.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (captureGroup !== undefined && match[captureGroup] !== undefined) {
      const captured = match[captureGroup];
      const relStart = match[0].indexOf(captured);
      if (relStart >= 0) {
        const from = baseOffset + match.index + relStart;
        target.push({ from, to: from + captured.length });
      }
    } else if (match[0].length > 0) {
      target.push({
        from: baseOffset + match.index,
        to: baseOffset + match.index + match[0].length,
      });
    }
  }
}

/**
 * Extracts prose word tokens from a slice of text while skipping `excludedSpans`.
 * Also skips tokens immediately adjacent to digits, underscores, slashes, `@`, `+`, or `.` inside domains.
 */
function extractWordTokensFromLineSlice(
  lineText: string,
  lineFrom: number,
  excludedSpans: TextSpanRange[]
): SpellWordToken[] {
  const tokens: SpellWordToken[] = [];
  const merged = mergeExcludedSpans(excludedSpans);
  let spanIdx = 0;

  WORD_CANDIDATE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WORD_CANDIDATE_RE.exec(lineText)) !== null) {
    const word = match[0];
    const relFrom = match.index;
    const relTo = relFrom + word.length;
    const absFrom = lineFrom + relFrom;
    const absTo = lineFrom + relTo;

    // Skip words attached to digits, underscores, hashtags, @contexts, +projects, or dot-identifiers
    const prevChar = relFrom > 0 ? lineText[relFrom - 1] : '';
    const nextChar = relTo < lineText.length ? lineText[relTo] : '';
    if (
      /[\d_@#+$]/.test(prevChar) ||
      /[\d_]/.test(nextChar) ||
      (prevChar === '.' && relFrom >= 2 && /[A-Za-z0-9]/.test(lineText[relFrom - 2])) ||
      (nextChar === '.' && relTo + 1 < lineText.length && /[A-Za-z0-9]/.test(lineText[relTo + 1]))
    ) {
      continue;
    }

    while (spanIdx < merged.length && merged[spanIdx].to <= absFrom) {
      spanIdx++;
    }
    if (spanIdx < merged.length && merged[spanIdx].from < absTo && merged[spanIdx].to > absFrom) {
      continue;
    }

    if (shouldSkipSpellToken(word)) {
      continue;
    }

    tokens.push({ word, from: absFrom, to: absTo });
  }

  return tokens;
}

export function extractPlainTextSpellTokensForLine(
  lineText: string,
  lineFrom: number
): SpellWordToken[] {
  if (!lineText) return [];
  const excluded: TextSpanRange[] = [];
  addRegexMatches(URL_RE, lineText, lineFrom, excluded);
  addRegexMatches(EMAIL_RE, lineText, lineFrom, excluded);
  return extractWordTokensFromLineSlice(lineText, lineFrom, excluded);
}

export function extractTodoProseTokensForLine(
  lineText: string,
  lineFrom: number
): SpellWordToken[] {
  if (!lineText || !lineText.trim()) return [];
  const excluded: TextSpanRange[] = [];

  let cursorOffset = 0;
  const doneMatch = lineText.match(TODO_DONE_PREFIX_RE);
  if (doneMatch) {
    excluded.push({ from: lineFrom, to: lineFrom + doneMatch[0].length });
    cursorOffset = doneMatch[0].length;
    while (cursorOffset < lineText.length && /\s/.test(lineText[cursorOffset])) {
      cursorOffset++;
    }
  }

  const afterDone = lineText.slice(cursorOffset);
  const priMatch = afterDone.match(TODO_PRIORITY_PREFIX_RE);
  if (priMatch) {
    excluded.push({
      from: lineFrom + cursorOffset,
      to: lineFrom + cursorOffset + priMatch[0].length,
    });
    cursorOffset += priMatch[0].length;
    while (cursorOffset < lineText.length && /\s/.test(lineText[cursorOffset])) {
      cursorOffset++;
    }
  }

  const afterPri = lineText.slice(cursorOffset);
  const createdMatch = afterPri.match(/^\d{4}-\d{2}-\d{2}(?=\s|$)/);
  if (createdMatch) {
    excluded.push({
      from: lineFrom + cursorOffset,
      to: lineFrom + cursorOffset + createdMatch[0].length,
    });
  }

  addRegexMatches(URL_RE, lineText, lineFrom, excluded);
  addRegexMatches(EMAIL_RE, lineText, lineFrom, excluded);
  addRegexMatches(TODO_DATE_TOKEN_RE, lineText, lineFrom, excluded);
  addRegexMatches(TODO_PROJECT_RE, lineText, lineFrom, excluded, 1);
  addRegexMatches(TODO_CONTEXT_RE, lineText, lineFrom, excluded, 1);
  addRegexMatches(TODO_KV_TAG_RE, lineText, lineFrom, excluded, 1);

  return extractWordTokensFromLineSlice(lineText, lineFrom, excluded);
}

const EXCLUDED_SYNTAX_NODES = new Set([
  'FencedCode',
  'CodeBlock',
  'InlineCode',
  'Link',
  'Image',
  'URL',
  'Autolink',
  'HTMLTag',
  'HTMLBlock',
  'ListMark',
  'TaskMarker',
]);

/**
 * Collects excluded character ranges from a Lezer Markdown syntax tree over `visibleRanges`
 * plus `#hashtags`, `[[wiki-links]]`, Markdown links, URLs, and `@time` reminder prefixes.
 */
export function extractMarkdownSpellTokensFromState(
  state: EditorState,
  visibleRanges: readonly { from: number; to: number }[]
): SpellWordToken[] {
  const doc = state.doc;
  if (doc.length === 0 || visibleRanges.length === 0) return [];

  const tree = syntaxTree(state);
  const syntaxExcluded: TextSpanRange[] = [];

  for (const { from, to } of visibleRanges) {
    tree.iterate({
      from,
      to,
      enter(node) {
        if (EXCLUDED_SYNTAX_NODES.has(node.name)) {
          if (node.from < node.to) {
            syntaxExcluded.push({ from: node.from, to: node.to });
          }
          return false;
        }
      },
    });
  }

  const docText = doc.toString();
  const tagLocs = findAllTagLocations(docText);
  const lastVisibleTo = visibleRanges[visibleRanges.length - 1].to;
  for (const tagLoc of tagLocs) {
    if (tagLoc.from > lastVisibleTo) break;
    syntaxExcluded.push({ from: tagLoc.from, to: tagLoc.to });
  }

  const mergedSyntaxExcluded = mergeExcludedSpans(syntaxExcluded);
  const tokens: SpellWordToken[] = [];
  let lastLineNo = 0;

  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (line.number <= lastLineNo) {
        pos = line.to + 1;
        continue;
      }
      lastLineNo = line.number;

      const lineExcluded: TextSpanRange[] = [];
      for (const span of mergedSyntaxExcluded) {
        if (span.to <= line.from) continue;
        if (span.from >= line.to) break;
        lineExcluded.push({
          from: Math.max(line.from, span.from),
          to: Math.min(line.to, span.to),
        });
      }

      const text = line.text;
      addRegexMatches(WIKI_LINK_RE, text, line.from, lineExcluded);
      addRegexMatches(MARKDOWN_LINK_RE, text, line.from, lineExcluded);
      addRegexMatches(INLINE_CODE_RE, text, line.from, lineExcluded);
      addRegexMatches(URL_RE, text, line.from, lineExcluded);
      addRegexMatches(EMAIL_RE, text, line.from, lineExcluded);
      addRegexMatches(HTML_ENTITY_RE, text, line.from, lineExcluded);
      addRegexMatches(HTML_TAG_RE, text, line.from, lineExcluded);

      const reminderMatch = text.match(DAILY_REMINDER_PREFIX_RE);
      if (reminderMatch) {
        lineExcluded.push({
          from: line.from,
          to: line.from + reminderMatch[0].length,
        });
      }

      tokens.push(...extractWordTokensFromLineSlice(text, line.from, lineExcluded));
      pos = line.to + 1;
    }
  }

  return tokens;
}

export function extractTodoOrPlainSpellTokensFromState(
  state: EditorState,
  visibleRanges: readonly { from: number; to: number }[],
  mode: 'plain' | 'todo'
): SpellWordToken[] {
  const doc = state.doc;
  if (doc.length === 0 || visibleRanges.length === 0) return [];

  const tokens: SpellWordToken[] = [];
  let lastLineNo = 0;

  for (const { from, to } of visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (line.number <= lastLineNo) {
        pos = line.to + 1;
        continue;
      }
      lastLineNo = line.number;
      if (mode === 'todo') {
        tokens.push(...extractTodoProseTokensForLine(line.text, line.from));
      } else {
        tokens.push(...extractPlainTextSpellTokensForLine(line.text, line.from));
      }
      pos = line.to + 1;
    }
  }

  return tokens;
}

function setBoundedMap<K, V>(cache: Map<K, V>, max: number, key: K, val: V): void {
  if (cache.size >= max) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, val);
}

/**
 * Wraps an initialized `nspell` Hunspell checker with bounded verdict & suggestion caches
 * plus personal custom-dictionary and session-ignore lookups.
 */
export function createOfflineSpellEngine(
  nspellFactory: (aff: string | Uint8Array, dic?: string | Uint8Array) => NSpellInstance,
  affContent: string,
  dicContent: string
): OfflineSpellEngine {
  const checker = nspellFactory(affContent, dicContent);
  const verdictCache = new Map<string, boolean>();
  const suggestionsCache = new Map<string, string[]>();

  const checkBaseWord = (rawWord: string): boolean => {
    const normalized = normalizeSpellApostrophes(rawWord);
    const cached = verdictCache.get(normalized);
    if (cached !== undefined) return cached;

    let ok = checker.correct(normalized);
    if (!ok && normalized.endsWith("'s") && normalized.length > 3) {
      ok = checker.correct(normalized.slice(0, -2));
    }
    if (!ok && normalized.endsWith("s'") && normalized.length > 3) {
      ok = checker.correct(normalized.slice(0, -1));
    }
    setBoundedMap(verdictCache, MAX_WORD_VERDICT_CACHE, normalized, ok);
    return ok;
  };

  const isWordCorrect = (word: string, options: OfflineSpellCheckOptions = {}): boolean => {
    if (shouldSkipSpellToken(word)) return true;

    const normalized = normalizeSpellApostrophes(word);
    const lower = normalized.toLowerCase();
    const stemLower = lower.endsWith("'s") ? lower.slice(0, -2) : lower;

    if (
      options.customWords &&
      (options.customWords.has(lower) || options.customWords.has(stemLower))
    ) {
      return true;
    }
    if (
      options.ignoredWords &&
      (options.ignoredWords.has(lower) || options.ignoredWords.has(stemLower))
    ) {
      return true;
    }

    return checkBaseWord(normalized);
  };

  const getSuggestions = (word: string, maxSuggestions = 5): string[] => {
    const normalized = normalizeSpellApostrophes(word);
    if (!normalized) return [];

    let cached = suggestionsCache.get(normalized);
    if (!cached) {
      const rawSuggestions = checker.suggest(normalized);
      const deduped: string[] = [];
      const seen = new Set<string>();
      for (const candidate of rawSuggestions) {
        const clean = candidate.trim();
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        deduped.push(clean);
        if (deduped.length >= 12) break;
      }
      cached = deduped;
      setBoundedMap(suggestionsCache, MAX_SUGGESTIONS_CACHE, normalized, cached);
    }

    return cached.slice(0, Math.max(0, maxSuggestions));
  };

  return {
    isWordCorrect,
    getSuggestions,
  };
}
