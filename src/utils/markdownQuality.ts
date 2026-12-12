import type { Plugin } from 'prettier';
import type { Configuration, FixInfo, LintError } from 'markdownlint';
import type { IndentSpacesOption } from '../types';
import { matchMarkdownCheckboxLine } from './markdownCheckboxes';
import { formatSemanticLineBreaks } from './semanticBreaks';

export interface MarkdownLintIssue {
  id: string;
  ruleCode: string;
  ruleNames: string[];
  description: string;
  detail: string | null;
  lineNumber: number;
  from: number;
  to: number;
  severity: 'warning' | 'error';
  fixable: boolean;
  fixInfo: FixInfo | null;
}

const WIKI_LINK_TOKEN_RE = /\[\[[^\]\r\n]+\]\]/g;
const LEADING_HASHTAG_RE =
  /^(\s*)#([A-Za-z_][A-Za-z0-9_-]*(?:\/[A-Za-z0-9_-]+)*)(?=$|[^A-Za-z0-9_/-])/;

/**
 * Splits a document into alternating code/non-code segments (fenced code blocks & inline backticks)
 * so Wiki-Link masking only touches prose and leaves code blocks/spans untouched.
 */
function transformMarkdownOutsideCode(
  content: string,
  transformProse: (segment: string) => string
): string {
  if (!content) return content;

  const lines = content.split('\n');
  const outLines: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const trimmedStart = line.trimStart();
    if (!inFence) {
      const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          outLines.push(line);
          continue;
        }
      }
    } else {
      const closeRe = fenceChar === '`' ? /^\s{0,3}(`{3,})\s*$/ : /^\s{0,3}(~{3,})\s*$/;
      const closeMatch = line.match(closeRe);
      if (closeMatch && closeMatch[1].length >= fenceLen) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      outLines.push(line);
      continue;
    }

    if (!line.includes('[[') && !trimmedStart.startsWith('#')) {
      outLines.push(line);
      continue;
    }

    // Split line outside inline backtick spans
    if (!line.includes('`')) {
      outLines.push(transformProse(line));
      continue;
    }

    let i = 0;
    let rebuilt = '';
    let proseStart = 0;
    while (i < line.length) {
      if (line[i] === '`') {
        let tickLen = 1;
        while (i + tickLen < line.length && line[i + tickLen] === '`') {
          tickLen++;
        }
        const closeNeedle = '`'.repeat(tickLen);
        let searchFrom = i + tickLen;
        let closeIdx = -1;
        while (searchFrom < line.length) {
          const found = line.indexOf(closeNeedle, searchFrom);
          if (found === -1) break;
          const prevTick = found > 0 && line[found - 1] === '`';
          const nextTick = found + tickLen < line.length && line[found + tickLen] === '`';
          if (!prevTick && !nextTick) {
            closeIdx = found + tickLen;
            break;
          }
          searchFrom = found + tickLen;
        }
        if (closeIdx !== -1) {
          if (i > proseStart) {
            rebuilt += transformProse(line.slice(proseStart, i));
          }
          rebuilt += line.slice(i, closeIdx);
          i = closeIdx;
          proseStart = i;
          continue;
        }
        i += tickLen;
      } else {
        i++;
      }
    }
    if (proseStart < line.length) {
      rebuilt += transformProse(line.slice(proseStart));
    }
    outLines.push(rebuilt);
  }

  return outLines.join('\n');
}

function maskCustomCheckboxesOutsideFence(
  content: string,
  tokens: Array<{ token: string; raw: string }>
): string {
  if (!content) return content;
  const lines = content.split('\n');
  const out: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let counter = 0;

  for (const line of lines) {
    const trimmedStart = line.trimStart();
    if (!inFence) {
      const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          out.push(line);
          continue;
        }
      }
    } else {
      const closeRe = fenceChar === '`' ? /^\s{0,3}(`{3,})\s*$/ : /^\s{0,3}(~{3,})\s*$/;
      const closeMatch = line.match(closeRe);
      if (closeMatch && closeMatch[1].length >= fenceLen) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      out.push(line);
      continue;
    }

    const parsed = matchMarkdownCheckboxLine(line);
    if (parsed && parsed.marker !== ' ' && parsed.marker !== 'x') {
      let token = `YAPTOCHK${counter}TOKEN`;
      while (content.includes(token)) {
        counter++;
        token = `YAPTOCHK${counter}TOKEN`;
      }
      counter++;
      tokens.push({ token, raw: parsed.bracketToken });
      const sep = parsed.separator || (parsed.body ? ' ' : '');
      out.push(`${parsed.indent}${parsed.listPrefix}${token}${sep}${parsed.body}`);
      continue;
    }

    out.push(line);
  }

  return out.join('\n');
}

/**
 * Replaces `[[Wiki-Links]]` and extended `[marker]` task tokens outside code blocks with
 * unique tokens before running Prettier, preventing Remark from escaping literal brackets.
 */
function maskWikiLinksForPrettier(content: string): {
  masked: string;
  tokens: Array<{ token: string; raw: string }>;
} {
  const tokens: Array<{ token: string; raw: string }> = [];
  if (!content) {
    return { masked: content, tokens };
  }

  const withCheckboxesMasked = maskCustomCheckboxesOutsideFence(content, tokens);
  if (!withCheckboxesMasked.includes('[[')) {
    return { masked: withCheckboxesMasked, tokens };
  }

  let counter = 0;
  const masked = transformMarkdownOutsideCode(withCheckboxesMasked, (segment) =>
    segment.replace(WIKI_LINK_TOKEN_RE, (raw) => {
      let token = `YAPTOWIKILINK${counter}TOKEN`;
      while (content.includes(token)) {
        counter++;
        token = `YAPTOWIKILINK${counter}TOKEN`;
      }
      counter++;
      tokens.push({ token, raw });
      return token;
    })
  );

  return { masked, tokens };
}

/**
 * Masks `[[Wiki-Links]]` and line-leading `#tags` with equal-length alphanumeric characters
 * so markdownlint sees valid inline text without shifting line numbers or character columns.
 */
function maskWikiLinksSameLength(content: string): {
  masked: string;
  wikiRanges: Array<{ lineNumber: number; startCol: number; endCol: number }>;
} {
  const wikiRanges: Array<{ lineNumber: number; startCol: number; endCol: number }> = [];
  if (!content || (!content.includes('[[') && !content.includes('#'))) {
    return { masked: content, wikiRanges };
  }

  const lines = content.split('\n');
  const maskedLines = transformMarkdownOutsideCode(content, (segment) => {
    let updated = segment.includes('[[')
      ? segment.replace(WIKI_LINK_TOKEN_RE, (raw) => 'W'.repeat(raw.length))
      : segment;
    if (updated.trimStart().startsWith('#')) {
      updated = updated.replace(
        LEADING_HASHTAG_RE,
        (_full, lead: string, tagBody: string) => `${lead}${'T'.repeat(1 + tagBody.length)}`
      );
    }
    return updated;
  }).split('\n');

  for (let idx = 0; idx < lines.length; idx++) {
    if (lines[idx] !== maskedLines[idx] && lines[idx].includes('[[')) {
      let m: RegExpExecArray | null;
      const re = new RegExp(WIKI_LINK_TOKEN_RE.source, 'g');
      while ((m = re.exec(lines[idx])) !== null) {
        wikiRanges.push({
          lineNumber: idx + 1,
          startCol: m.index + 1,
          endCol: m.index + m[0].length + 1,
        });
      }
    }
  }

  return { masked: maskedLines.join('\n'), wikiRanges };
}

let prettierBundlePromise: Promise<{
  format: (typeof import('prettier/standalone'))['format'];
  plugins: Plugin[];
}> | null = null;

function loadPrettierEngine() {
  prettierBundlePromise ??= Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/markdown'),
    import('prettier/plugins/yaml'),
  ]).then(([standalone, markdownPlugin, yamlPlugin]) => ({
    format: standalone.format,
    plugins: [
      (markdownPlugin.default ?? markdownPlugin) as unknown as Plugin,
      (yamlPlugin.default ?? yamlPlugin) as unknown as Plugin,
    ],
  }));
  return prettierBundlePromise;
}

/**
 * Formats Markdown note content using Prettier standalone (Markdown + YAML frontmatter)
 * while preserving `[[Wiki-Links]]` and `#tags` intact.
 */
export async function formatMarkdownNote(
  content: string,
  indentSpaces: IndentSpacesOption = 2,
  semanticLineBreaks: boolean = false
): Promise<{ formatted: string; changed: boolean }> {
  const source = content ?? '';
  if (!source.trim()) {
    return { formatted: source, changed: false };
  }

  const useTabs = indentSpaces === 'tab';
  const tabWidth = typeof indentSpaces === 'number' ? indentSpaces : 2;
  const { masked, tokens } = maskWikiLinksForPrettier(source);
  const { format: prettierFormat, plugins } = await loadPrettierEngine();

  let formatted = await prettierFormat(masked, {
    parser: 'markdown',
    plugins,
    tabWidth,
    useTabs,
    proseWrap: 'preserve',
    printWidth: 100,
    singleQuote: true,
  });

  if (tokens.length > 0) {
    for (const { token, raw } of tokens) {
      formatted = formatted.replace(token, () => raw);
    }
  }

  if (semanticLineBreaks) {
    formatted = formatSemanticLineBreaks(formatted);
  }

  return {
    formatted,
    changed: formatted !== source,
  };
}

/**
 * Builds the note-taking markdownlint configuration aligned with Prettier and
 * user indentation preferences.
 */
function getNoteMarkdownLintConfig(indentSpaces: IndentSpacesOption = 2): Configuration {
  const tabWidth = typeof indentSpaces === 'number' ? indentSpaces : 2;
  return {
    default: true,
    // Relaxed rules for personal notes & daily journals:
    MD013: false, // line-length: prose paragraphs should not warn on length
    MD033: false, // no-inline-html: allow inline HTML when notes use it
    MD034: false, // no-bare-urls: allow quick pasted URLs in personal notes
    MD041: false, // first-line-heading: notes/daily-notes may start with ## Date or tags
    MD047: false, // single-trailing-newline: avoid nagging on last line while typing
    MD024: { siblings_only: true }, // allow repeated subheadings (e.g. ### Daily Log across days)
    MD004: { style: 'consistent' },
    MD007: indentSpaces === 'tab' ? false : { indent: tabWidth },
    MD010: indentSpaces === 'tab' ? false : true,
  };
}

function buildLineStarts(content: string): number[] {
  const starts = [0];
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function mapLintErrorToRange(
  content: string,
  lineStarts: number[],
  error: LintError
): { from: number; to: number } {
  const lineIdx = Math.max(0, Math.min(lineStarts.length - 1, error.lineNumber - 1));
  const lineStart = lineStarts[lineIdx] ?? 0;
  let lineEnd = lineIdx + 1 < lineStarts.length ? lineStarts[lineIdx + 1] - 1 : content.length;
  if (lineEnd > lineStart && content.charCodeAt(lineEnd - 1) === 13) {
    lineEnd--;
  }

  if (error.errorRange && error.errorRange.length >= 2) {
    const colStart = Math.max(0, error.errorRange[0] - 1);
    const len = Math.max(1, error.errorRange[1]);
    const from = Math.min(lineEnd, lineStart + colStart);
    const to = Math.min(Math.max(from + 1, lineEnd), from + len);
    return { from, to: Math.min(content.length, Math.max(from, to)) };
  }

  const lineText = content.slice(lineStart, lineEnd);
  const leadingWs = lineText.length - lineText.trimStart().length;
  const from = Math.min(lineEnd, lineStart + leadingWs);
  const to = Math.max(from + (lineEnd > from ? 1 : 0), lineEnd);
  return { from, to: Math.min(content.length, to) };
}

function doesErrorOverlapWikiLink(
  error: LintError,
  wikiRanges: Array<{ lineNumber: number; startCol: number; endCol: number }>
): boolean {
  if (wikiRanges.length === 0) return false;
  const lineWLinks = wikiRanges.filter((r) => r.lineNumber === error.lineNumber);
  if (lineWLinks.length === 0) return false;
  if (!error.errorRange) return false;
  const errStart = error.errorRange[0];
  const errEnd = errStart + Math.max(1, error.errorRange[1]);
  return lineWLinks.some((w) => errStart < w.endCol && errEnd > w.startCol);
}

let markdownLintBundlePromise: Promise<{
  lintSync: (typeof import('markdownlint/sync'))['lint'];
  applyFix: (typeof import('markdownlint'))['applyFix'];
  applyFixes: (typeof import('markdownlint'))['applyFixes'];
}> | null = null;

function loadMarkdownLintEngine() {
  markdownLintBundlePromise ??= Promise.all([
    import('markdownlint/sync'),
    import('markdownlint'),
  ]).then(([syncMod, coreMod]) => ({
    lintSync: syncMod.lint,
    applyFix: coreMod.applyFix,
    applyFixes: coreMod.applyFixes,
  }));
  return markdownLintBundlePromise;
}

/**
 * Lints a Markdown note string using dynamically loaded `markdownlint/sync`,
 * returning diagnostic issues mapped to document offsets.
 */
export async function lintMarkdownNote(
  content: string,
  indentSpaces: IndentSpacesOption = 2
): Promise<MarkdownLintIssue[]> {
  const source = content ?? '';
  if (!source) return [];

  const { lintSync } = await loadMarkdownLintEngine();
  const { masked, wikiRanges } = maskWikiLinksSameLength(source);
  const results = lintSync({
    strings: { note: masked },
    config: getNoteMarkdownLintConfig(indentSpaces),
  });

  const rawErrors = (results.note || []).filter(
    (err) => !doesErrorOverlapWikiLink(err, wikiRanges)
  );
  if (rawErrors.length === 0) return [];

  const lineStarts = buildLineStarts(source);
  return rawErrors.map((err, idx) => {
    const { from, to } = mapLintErrorToRange(source, lineStarts, err);
    const ruleCode = err.ruleNames[0] || 'MD';
    return {
      id: `${err.lineNumber}:${ruleCode}:${err.errorRange?.[0] ?? 0}:${idx}`,
      ruleCode,
      ruleNames: err.ruleNames,
      description: err.ruleDescription,
      detail: err.errorDetail,
      lineNumber: err.lineNumber,
      from,
      to,
      severity: err.severity === 'error' ? 'warning' : err.severity,
      fixable: Boolean(err.fixInfo),
      fixInfo: err.fixInfo ?? null,
    };
  });
}

/**
 * Applies a single fixable `MarkdownLintIssue` fix to `content`.
 */
export async function applySingleMarkdownLintFix(
  content: string,
  issue: MarkdownLintIssue
): Promise<string | null> {
  if (!issue.fixInfo) return null;
  const { applyFix } = await loadMarkdownLintEngine();
  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const targetLineNumber = issue.fixInfo.lineNumber ?? issue.lineNumber;
  const lineIdx = targetLineNumber - 1;
  if (lineIdx < 0 || lineIdx >= lines.length) return null;

  const fixedLine = applyFix(lines[lineIdx], issue.fixInfo, lineEnding);
  if (fixedLine === null) {
    lines.splice(lineIdx, 1);
  } else {
    lines[lineIdx] = fixedLine;
  }

  return lines.join(lineEnding);
}

/**
 * Applies all safe auto-fixes reported by `markdownlint` to `content`.
 */
export async function fixAllMarkdownLintIssues(
  content: string,
  indentSpaces: IndentSpacesOption = 2
): Promise<{ updatedContent: string; fixedCount: number }> {
  const source = content ?? '';
  if (!source) return { updatedContent: source, fixedCount: 0 };

  const { lintSync, applyFixes } = await loadMarkdownLintEngine();
  const { masked, wikiRanges } = maskWikiLinksSameLength(source);
  const results = lintSync({
    strings: { note: masked },
    config: getNoteMarkdownLintConfig(indentSpaces),
  });

  const fixableErrors = (results.note || []).filter(
    (err) => Boolean(err.fixInfo) && !doesErrorOverlapWikiLink(err, wikiRanges)
  );
  if (fixableErrors.length === 0) {
    return { updatedContent: source, fixedCount: 0 };
  }

  const updatedContent = applyFixes(source, fixableErrors);
  if (updatedContent === source) {
    return { updatedContent: source, fixedCount: 0 };
  }

  return {
    updatedContent,
    fixedCount: fixableErrors.length,
  };
}
