export type MarkdownTableAlignment = 'none' | 'left' | 'center' | 'right';

export interface MarkdownTableBlock {
  startLine: number;
  separatorLine: number;
  endLine: number;
  columnCount: number;
}

export interface TableCursorTarget {
  lineIndex: number;
  ch: number;
  appendRow?: string;
  insertAtLine?: number;
}

const SEPARATOR_CELL_RE = /^:?-{3,}:?$/;

function splitTableCells(line: string): string[] {
  let working = line.trim();
  if (working.startsWith('|')) working = working.slice(1);
  if (working.endsWith('|') && !working.endsWith('\\|')) working = working.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < working.length; i++) {
    const ch = working[i];
    if (ch === '\\' && i + 1 < working.length && working[i + 1] === '|') {
      current += '\\|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current);
  return cells;
}

export function isMarkdownTableRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes('|')) return false;
  if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) return false;
  return splitTableCells(trimmed).length >= 2;
}

export function isMarkdownTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes('|')) return false;
  const cells = splitTableCells(trimmed).map((cell) => cell.trim());
  if (cells.length < 2) return false;
  return cells.every((cell) => SEPARATOR_CELL_RE.test(cell));
}

export interface TableLineReader {
  lineCount: number;
  getLineText: (lineIndex: number) => string;
}

export function findMarkdownTableAtLineFromReader(
  reader: TableLineReader,
  lineIndex: number
): MarkdownTableBlock | null {
  if (lineIndex < 0 || lineIndex >= reader.lineCount) return null;
  const activeLine = reader.getLineText(lineIndex);
  if (!isMarkdownTableRow(activeLine)) return null;

  let startLine = lineIndex;
  while (startLine > 0 && isMarkdownTableRow(reader.getLineText(startLine - 1))) {
    startLine--;
  }

  let endLine = lineIndex;
  while (endLine + 1 < reader.lineCount && isMarkdownTableRow(reader.getLineText(endLine + 1))) {
    endLine++;
  }

  if (endLine - startLine < 1) return null;
  const separatorLine = startLine + 1;
  const separatorText = reader.getLineText(separatorLine);
  if (!isMarkdownTableSeparatorLine(separatorText)) return null;

  const columnCount = Math.max(
    splitTableCells(reader.getLineText(startLine)).length,
    splitTableCells(separatorText).length
  );

  return {
    startLine,
    separatorLine,
    endLine,
    columnCount,
  };
}

export function findMarkdownTableAtLine(
  lines: string[],
  lineIndex: number
): MarkdownTableBlock | null {
  return findMarkdownTableAtLineFromReader(
    { lineCount: lines.length, getLineText: (idx) => lines[idx] },
    lineIndex
  );
}

export function getTableCellRanges(line: string): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = [];
  let leadingTrim = 0;
  while (leadingTrim < line.length && /\s/.test(line[leadingTrim])) leadingTrim++;

  let trailingEnd = line.length;
  while (trailingEnd > leadingTrim && /\s/.test(line[trailingEnd - 1])) trailingEnd--;

  let pos = leadingTrim;
  if (line[pos] === '|') pos++;

  let effectiveEnd = trailingEnd;
  if (
    effectiveEnd > pos &&
    line[effectiveEnd - 1] === '|' &&
    (effectiveEnd < 2 || line[effectiveEnd - 2] !== '\\')
  ) {
    effectiveEnd--;
  }

  let cellStart = pos;
  for (let i = pos; i < effectiveEnd; i++) {
    if (line[i] === '\\' && i + 1 < effectiveEnd && line[i + 1] === '|') {
      i++;
      continue;
    }
    if (line[i] === '|') {
      ranges.push(trimCellRange(line, cellStart, i));
      cellStart = i + 1;
    }
  }
  ranges.push(trimCellRange(line, cellStart, effectiveEnd));
  return ranges;
}

function trimCellRange(
  line: string,
  rawStart: number,
  rawEnd: number
): { from: number; to: number } {
  let from = rawStart;
  let to = rawEnd;
  while (from < to && line[from] === ' ') from++;
  while (to > from && line[to - 1] === ' ') to--;
  if (from === to && rawStart < rawEnd && line[rawStart] === ' ') {
    return { from: rawStart + 1, to: rawStart + 1 };
  }
  return { from, to };
}

export function findColumnIndexAtCursor(line: string, ch: number): number {
  const ranges = getTableCellRanges(line);
  if (ranges.length === 0) return 0;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (ch <= r.to) return i;
  }
  return ranges.length - 1;
}

export function buildEmptyTableRow(columnCount: number): string {
  const safeCols = Math.max(2, columnCount);
  return `| ${Array.from({ length: safeCols }, () => '   ').join(' | ')} |`;
}

export function buildStarterMarkdownTable(columnCount: number = 3, bodyRows: number = 2): string {
  const safeCols = Math.max(2, columnCount);
  const safeRows = Math.max(1, bodyRows);
  const header = `| ${Array.from({ length: safeCols }, (_, i) => `Column ${i + 1}`).join(' | ')} |`;
  const sep = `| ${Array.from({ length: safeCols }, () => '---').join(' | ')} |`;
  const rows = Array.from({ length: safeRows }, () => buildEmptyTableRow(safeCols));
  return [header, sep, ...rows].join('\n');
}

export function computeNextTableCellCursorFromReader(
  reader: TableLineReader,
  lineIndex: number,
  ch: number,
  direction: 'next' | 'prev'
): TableCursorTarget | null {
  const table = findMarkdownTableAtLineFromReader(reader, lineIndex);
  if (!table) return null;

  const currentLine = reader.getLineText(lineIndex);
  const ranges = getTableCellRanges(currentLine);
  if (ranges.length === 0) return null;
  const colIdx = findColumnIndexAtCursor(currentLine, ch);

  if (direction === 'next') {
    if (colIdx + 1 < ranges.length) {
      return { lineIndex, ch: ranges[colIdx + 1].from };
    }
    let nextLine = lineIndex + 1;
    if (nextLine === table.separatorLine) {
      nextLine++;
    }
    if (nextLine <= table.endLine) {
      const nextRanges = getTableCellRanges(reader.getLineText(nextLine));
      return { lineIndex: nextLine, ch: nextRanges[0]?.from ?? 2 };
    }
    const emptyRow = buildEmptyTableRow(table.columnCount);
    return {
      lineIndex: table.endLine + 1,
      ch: 2,
      appendRow: emptyRow,
      insertAtLine: table.endLine + 1,
    };
  }

  if (colIdx > 0) {
    return { lineIndex, ch: ranges[colIdx - 1].from };
  }
  let prevLine = lineIndex - 1;
  if (prevLine === table.separatorLine) {
    prevLine--;
  }
  if (prevLine >= table.startLine) {
    const prevRanges = getTableCellRanges(reader.getLineText(prevLine));
    const lastCell = prevRanges[prevRanges.length - 1];
    return { lineIndex: prevLine, ch: lastCell?.from ?? 2 };
  }
  return null;
}

export function computeNextTableCellCursor(
  lines: string[],
  lineIndex: number,
  ch: number,
  direction: 'next' | 'prev'
): TableCursorTarget | null {
  return computeNextTableCellCursorFromReader(
    { lineCount: lines.length, getLineText: (idx) => lines[idx] },
    lineIndex,
    ch,
    direction
  );
}

export function getColumnAlignment(
  separatorLine: string,
  colIndex: number
): MarkdownTableAlignment {
  const cells = splitTableCells(separatorLine).map((cell) => cell.trim());
  const cell = cells[colIndex] || '---';
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  if (left) return 'left';
  return 'none';
}

export function nextTableAlignment(current: MarkdownTableAlignment): MarkdownTableAlignment {
  switch (current) {
    case 'none':
      return 'left';
    case 'left':
      return 'center';
    case 'center':
      return 'right';
    case 'right':
      return 'none';
  }
}

export function formatAlignmentSeparatorCell(alignment: MarkdownTableAlignment): string {
  switch (alignment) {
    case 'left':
      return ':---';
    case 'center':
      return ':---:';
    case 'right':
      return '---:';
    default:
      return '---';
  }
}

export function cycleMarkdownTableColumnAlignment(
  lines: string[],
  lineIndex: number,
  colIndex: number
): {
  nextSeparatorLine: string;
  separatorLineIndex: number;
  alignment: MarkdownTableAlignment;
} | null {
  const table = findMarkdownTableAtLine(lines, lineIndex);
  if (!table) return null;

  const cells = splitTableCells(lines[table.separatorLine]).map((c) => c.trim());
  if (colIndex < 0 || colIndex >= cells.length) return null;

  const nextAlign = nextTableAlignment(getColumnAlignment(lines[table.separatorLine], colIndex));
  cells[colIndex] = formatAlignmentSeparatorCell(nextAlign);

  return {
    nextSeparatorLine: `| ${cells.join(' | ')} |`,
    separatorLineIndex: table.separatorLine,
    alignment: nextAlign,
  };
}

export function insertMarkdownTableRowBelow(
  lines: string[],
  lineIndex: number
): { insertAtLine: number; rowText: string; cursorCh: number } | null {
  const table = findMarkdownTableAtLine(lines, lineIndex);
  if (!table) return null;
  const insertAtLine = Math.max(lineIndex + 1, table.separatorLine + 1);
  return {
    insertAtLine,
    rowText: buildEmptyTableRow(table.columnCount),
    cursorCh: 2,
  };
}
