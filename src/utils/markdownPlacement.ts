/**
 * Helpers for locally lint-clean and Prettier-aligned Markdown insertions and removals.
 * Cleans up blank-line boundaries around headings (MD022), lists (MD032), and
 * consecutive blank lines (MD012) without touching unrelated sections of a note.
 */

export function isMarkdownBlankLine(line: string | undefined): boolean {
  return !line || line.trim() === '';
}

export function isMarkdownHeadingLine(line: string | undefined): boolean {
  return Boolean(line && /^\s*#{1,6}\s+\S/.test(line));
}

export function isMarkdownListLine(line: string | undefined): boolean {
  if (!line) return false;
  return /^\s*(?:[-*+]|\d+[.)])(?:\s+.*)?$/.test(line);
}

/**
 * Returns true if a blank line is required between `prevLine` and `nextLine`
 * to satisfy MD022 (blanks around headings) and MD032 (blanks around lists).
 */
export function needsBlankLineBetween(
  prevLine: string | undefined,
  nextLine: string | undefined
): boolean {
  if (isMarkdownBlankLine(prevLine) || isMarkdownBlankLine(nextLine)) {
    return false;
  }
  if (isMarkdownHeadingLine(prevLine) || isMarkdownHeadingLine(nextLine)) {
    return true;
  }
  const prevIsList = isMarkdownListLine(prevLine);
  const nextIsList = isMarkdownListLine(nextLine);
  if (prevIsList && nextIsList) {
    return false;
  }
  if (prevIsList !== nextIsList) {
    return true;
  }
  return false;
}

/**
 * Normalizes internal blank-line boundaries of a multi-line generated template or entry block
 * (collapses consecutive blank lines and ensures blanks around headings and lists).
 */
export function normalizeMarkdownBlockLines(
  rawLines: string[],
  options: { preserveTrailingSpaceOnLastLine?: boolean } = {}
): string[] {
  const cleaned = rawLines.map((line, idx) => {
    const isLast = idx === rawLines.length - 1;
    if (isLast && options.preserveTrailingSpaceOnLastLine) {
      return line;
    }
    return line.replace(/[ \t]+$/, '');
  });

  // Trim leading and trailing blank lines
  while (cleaned.length > 0 && isMarkdownBlankLine(cleaned[0])) {
    cleaned.shift();
  }
  while (cleaned.length > 0 && isMarkdownBlankLine(cleaned[cleaned.length - 1])) {
    cleaned.pop();
  }

  const out: string[] = [];
  for (const line of cleaned) {
    if (isMarkdownBlankLine(line)) {
      if (out.length > 0 && !isMarkdownBlankLine(out[out.length - 1])) {
        out.push('');
      }
      continue;
    }
    if (out.length > 0 && needsBlankLineBetween(out[out.length - 1], line)) {
      out.push('');
    }
    out.push(line);
  }

  return out;
}

/**
 * Splices `insertLines` into `lines` at `rawIndex`, inserting a single blank line before
 * or after the inserted block only when needed for MD022/MD032 while preventing MD012.
 */
export function spliceMarkdownLinesCleanly(
  lines: string[],
  rawIndex: number,
  insertLines: string[]
): string[] {
  const normalizedInsert = normalizeMarkdownBlockLines(insertLines);
  if (normalizedInsert.length === 0) {
    return [...lines];
  }

  const index = Math.max(0, Math.min(lines.length, rawIndex));
  const before = lines.slice(0, index);
  const after = lines.slice(index);

  // Trim redundant blank lines right at the splice edges so we compute exact 0 or 1 blank line cleanly
  let hadBlankBefore = false;
  while (before.length > 0 && isMarkdownBlankLine(before[before.length - 1])) {
    before.pop();
    hadBlankBefore = true;
  }

  let hadBlankAfter = false;
  while (after.length > 0 && isMarkdownBlankLine(after[0])) {
    after.shift();
    hadBlankAfter = true;
  }

  const result: string[] = [...before];
  const prevLine = before.length > 0 ? before[before.length - 1] : undefined;
  const firstInserted = normalizedInsert[0];
  const lastInserted = normalizedInsert[normalizedInsert.length - 1];
  const nextLine = after.length > 0 ? after[0] : undefined;

  if (prevLine !== undefined) {
    const needBefore =
      needsBlankLineBetween(prevLine, firstInserted) ||
      (hadBlankBefore && !(isMarkdownListLine(prevLine) && isMarkdownListLine(firstInserted)));
    if (needBefore) {
      result.push('');
    }
  }

  result.push(...normalizedInsert);

  if (nextLine !== undefined) {
    const needAfter =
      needsBlankLineBetween(lastInserted, nextLine) ||
      (hadBlankAfter && !(isMarkdownListLine(lastInserted) && isMarkdownListLine(nextLine)));
    if (needAfter) {
      result.push('');
    }
  }

  result.push(...after);
  return result;
}

/**
 * Removes lines at `removeIndices` while collapsing duplicate blank lines only across
 * the removal boundary (preventing MD012 without altering unrelated sections).
 */
export function removeMarkdownLinesCleanly(lines: string[], removeIndices: Set<number>): string[] {
  if (removeIndices.size === 0) return [...lines];

  const out: string[] = [];
  let crossedRemovalGap = false;

  for (let i = 0; i < lines.length; i++) {
    if (removeIndices.has(i)) {
      crossedRemovalGap = true;
      continue;
    }

    const line = lines[i];
    const isBlank = isMarkdownBlankLine(line);

    if (crossedRemovalGap && isBlank) {
      if (out.length === 0 || isMarkdownBlankLine(out[out.length - 1])) {
        continue;
      }
    }

    out.push(line);
    if (!isBlank) {
      crossedRemovalGap = false;
    }
  }

  if (crossedRemovalGap) {
    while (out.length > 0 && isMarkdownBlankLine(out[out.length - 1])) {
      out.pop();
    }
  }

  return out;
}
