/**
 * Formats Markdown prose paragraphs with semantic line breaks (one sentence per line),
 * while preserving code blocks, blockquotes, lists, headings, and tables.
 */
export function formatSemanticLineBreaks(content: string): string {
  if (!content) return content;

  const lines = content.split('\n');
  const outLines: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const trimmedStart = line.trimStart();

    // Handle code fences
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

    // Skip blank lines, headings, blockquotes, list items, tables, horizontal rules
    if (
      !trimmedStart ||
      trimmedStart.startsWith('#') ||
      trimmedStart.startsWith('>') ||
      trimmedStart.startsWith('|') ||
      /^([-*+]|\d+[.)])\s+/.test(trimmedStart) ||
      /^([-*_]){3,}\s*$/.test(trimmedStart)
    ) {
      outLines.push(line);
      continue;
    }

    // Process normal prose paragraph line: split sentences on [.?!] followed by space or end of line
    const splitSentences = splitIntoSemanticSentences(line);
    for (const sentence of splitSentences) {
      outLines.push(sentence);
    }
  }

  return outLines.join('\n');
}

function splitIntoSemanticSentences(text: string): string[] {
  if (!text.trim()) return [text];
  const re = /([.?!]+(?:\s+|$))/g;
  const parts: string[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(text)) !== null) {
    const sentenceEnd = match.index + match[0].length;
    const sentence = text.slice(lastIdx, sentenceEnd).trim();
    if (sentence) {
      parts.push(sentence);
    }
    lastIdx = sentenceEnd;
  }

  if (lastIdx < text.length) {
    const remainder = text.slice(lastIdx).trim();
    if (remainder) {
      parts.push(remainder);
    }
  }

  return parts.length > 0 ? parts : [text];
}
