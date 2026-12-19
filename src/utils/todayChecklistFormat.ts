export type ChecklistInlineToken =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: ChecklistInlineToken[] }
  | { type: 'italic'; children: ChecklistInlineToken[] }
  | { type: 'strike'; children: ChecklistInlineToken[] }
  | { type: 'code'; text: string }
  | { type: 'link'; label: string; href: string; isExternal: boolean }
  | { type: 'wikilink'; target: string; label: string }
  | { type: 'url'; href: string; label: string }
  | { type: 'tag'; tag: string; label: string };

const SAFE_EXTERNAL_SCHEMES = new Set(['http:', 'https:', 'mailto:']);
const UNSAFE_SCHEME_RE = /^(?:javascript|data|vbscript|file):/i;

export function isSafeExternalUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return SAFE_EXTERNAL_SCHEMES.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

function isWhitespaceOrOpenBoundary(prevChar: string | undefined): boolean {
  if (!prevChar) return true;
  return /[\s([{"']/.test(prevChar);
}

function trimTrailingUrlPunctuation(rawUrl: string): { url: string; trailing: string } {
  let end = rawUrl.length;
  while (end > 0) {
    const ch = rawUrl[end - 1];
    if (ch === '.' || ch === ',' || ch === ';' || ch === ':' || ch === '!' || ch === '?') {
      end--;
      continue;
    }
    if (ch === ')') {
      const slice = rawUrl.slice(0, end);
      const openCount = (slice.match(/\(/g) || []).length;
      const closeCount = (slice.match(/\)/g) || []).length;
      if (closeCount > openCount) {
        end--;
        continue;
      }
    }
    break;
  }
  return {
    url: rawUrl.slice(0, end),
    trailing: rawUrl.slice(end),
  };
}

function findClosingDelimiter(input: string, start: number, delim: string): number {
  let i = start;
  while (i < input.length) {
    if (input[i] === '\\' && i + 1 < input.length) {
      i += 2;
      continue;
    }
    if (input[i] === '`') {
      const tickClose = input.indexOf('`', i + 1);
      if (tickClose !== -1) {
        i = tickClose + 1;
        continue;
      }
    }
    if (input.startsWith(delim, i)) {
      const prev = input[i - 1];
      if (prev && !/\s/.test(prev)) {
        return i;
      }
    }
    i++;
  }
  return -1;
}

function appendText(tokens: ChecklistInlineToken[], text: string): void {
  if (!text) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === 'text') {
    last.text += text;
  } else {
    tokens.push({ type: 'text', text });
  }
}

function tokenizeInternal(input: string, depth: number): ChecklistInlineToken[] {
  const tokens: ChecklistInlineToken[] = [];
  if (!input) return tokens;

  const maxDepth = 6;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // Escaped character
    if (ch === '\\' && i + 1 < input.length && /[\\`*_~[\]#]/.test(input[i + 1])) {
      appendText(tokens, input[i + 1]);
      i += 2;
      continue;
    }

    // Inline code span (`code`)
    if (ch === '`') {
      let tickCount = 0;
      while (input[i + tickCount] === '`') tickCount++;
      const fence = '`'.repeat(tickCount);
      const closeIdx = input.indexOf(fence, i + tickCount);
      if (closeIdx !== -1) {
        const codeContent = input.slice(i + tickCount, closeIdx);
        tokens.push({ type: 'code', text: codeContent });
        i = closeIdx + tickCount;
        continue;
      }
    }

    // Wiki-link [[target]] or [[target|label]]
    if (ch === '[' && input[i + 1] === '[') {
      const closeIdx = input.indexOf(']]', i + 2);
      if (closeIdx !== -1) {
        const inner = input.slice(i + 2, closeIdx).trim();
        if (inner && !inner.includes('\n')) {
          const pipeIdx = inner.indexOf('|');
          const target = (pipeIdx === -1 ? inner : inner.slice(0, pipeIdx)).trim();
          const label = (pipeIdx === -1 ? target : inner.slice(pipeIdx + 1)).trim() || target;
          if (target) {
            tokens.push({ type: 'wikilink', target, label });
            i = closeIdx + 2;
            continue;
          }
        }
      }
    }

    // Markdown link [label](url)
    if (ch === '[' && input[i + 1] !== '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        let depthParen = 1;
        let scan = closeBracket + 2;
        while (scan < input.length && depthParen > 0) {
          if (input[scan] === '\\' && scan + 1 < input.length) {
            scan += 2;
            continue;
          }
          if (input[scan] === '(') depthParen++;
          else if (input[scan] === ')') depthParen--;
          if (depthParen > 0) scan++;
        }
        const closeParen = depthParen === 0 ? scan : -1;
        if (closeParen !== -1) {
          const rawLabel = input.slice(i + 1, closeBracket);
          const rawHref = input.slice(closeBracket + 2, closeParen).trim();
          if (rawLabel && rawHref) {
            if (isSafeExternalUrl(rawHref)) {
              tokens.push({ type: 'link', label: rawLabel, href: rawHref, isExternal: true });
            } else if (UNSAFE_SCHEME_RE.test(rawHref)) {
              appendText(tokens, rawLabel);
            } else {
              tokens.push({ type: 'link', label: rawLabel, href: rawHref, isExternal: false });
            }
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // Bare URL (https:// or http://)
    if (
      (input.startsWith('https://', i) || input.startsWith('http://', i)) &&
      isWhitespaceOrOpenBoundary(input[i - 1])
    ) {
      const match = /^https?:\/\/[^\s<>]+/.exec(input.slice(i));
      if (match) {
        const { url, trailing } = trimTrailingUrlPunctuation(match[0]);
        if (isSafeExternalUrl(url)) {
          tokens.push({ type: 'url', href: url, label: url });
          if (trailing) appendText(tokens, trailing);
          i += match[0].length;
          continue;
        }
      }
    }

    // Inline formatting (bold, italic, strikethrough)
    if (depth < maxDepth) {
      // Bold **text** or __text__
      if (
        (input.startsWith('**', i) || input.startsWith('__', i)) &&
        input[i + 2] &&
        !/\s/.test(input[i + 2])
      ) {
        const delim = input.slice(i, i + 2);
        const closeIdx = findClosingDelimiter(input, i + 2, delim);
        if (closeIdx !== -1 && closeIdx > i + 2) {
          tokens.push({
            type: 'bold',
            children: tokenizeInternal(input.slice(i + 2, closeIdx), depth + 1),
          });
          i = closeIdx + 2;
          continue;
        }
      }

      // Strikethrough ~~text~~
      if (input.startsWith('~~', i) && input[i + 2] && !/\s/.test(input[i + 2])) {
        const closeIdx = findClosingDelimiter(input, i + 2, '~~');
        if (closeIdx !== -1 && closeIdx > i + 2) {
          tokens.push({
            type: 'strike',
            children: tokenizeInternal(input.slice(i + 2, closeIdx), depth + 1),
          });
          i = closeIdx + 2;
          continue;
        }
      }

      // Italic *text* or _text_
      if (
        (ch === '*' || ch === '_') &&
        input[i + 1] &&
        input[i + 1] !== ch &&
        !/\s/.test(input[i + 1]) &&
        (ch === '*' || isWhitespaceOrOpenBoundary(input[i - 1]))
      ) {
        const closeIdx = findClosingDelimiter(input, i + 1, ch);
        if (
          closeIdx !== -1 &&
          closeIdx > i + 1 &&
          (ch === '*' || !input[closeIdx + 1] || /[\s.,;:!?)\]}"']/.test(input[closeIdx + 1]))
        ) {
          tokens.push({
            type: 'italic',
            children: tokenizeInternal(input.slice(i + 1, closeIdx), depth + 1),
          });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // Inline tag #tag
    if (ch === '#' && isWhitespaceOrOpenBoundary(input[i - 1])) {
      const tagMatch = /^#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/u.exec(input.slice(i));
      if (tagMatch) {
        tokens.push({ type: 'tag', tag: tagMatch[1], label: tagMatch[0] });
        i += tagMatch[0].length;
        continue;
      }
    }

    appendText(tokens, ch);
    i++;
  }

  return tokens;
}

export function tokenizeChecklistInlineMarkdown(text: string): ChecklistInlineToken[] {
  return tokenizeInternal(text, 0);
}

function tokensToPlainText(tokens: ChecklistInlineToken[]): string {
  return tokens
    .map((tok) => {
      switch (tok.type) {
        case 'text':
        case 'code':
          return tok.text;
        case 'bold':
        case 'italic':
        case 'strike':
          return tokensToPlainText(tok.children);
        case 'link':
        case 'wikilink':
        case 'url':
        case 'tag':
          return tok.label;
      }
    })
    .join('');
}

export function stripInlineMarkdownForLabel(text: string): string {
  return tokensToPlainText(tokenizeChecklistInlineMarkdown(text)).replace(/\s+/g, ' ').trim();
}
