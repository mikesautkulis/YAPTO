export type CsvDelimiter = ',' | ';' | '\t';
export type CsvDelimiterSetting = 'auto' | CsvDelimiter;

export interface ParsedCsvDocument {
  delimiter: CsvDelimiter;
  lineEnding: '\n' | '\r\n';
  hasBom: boolean;
  rows: string[][];
}

export interface CsvSortState {
  columnIndex: number;
  direction: 'asc' | 'desc';
}

export interface CsvViewRow {
  sourceRowIndex: number;
  cells: string[];
}

const CANDIDATE_DELIMITERS: readonly CsvDelimiter[] = [',', ';', '\t'];
const NUMERIC_CELL_REGEX = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const CURRENCY_OR_PERCENT_REGEX = /^([+-]?\$?[+-]?)(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/;
const textCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function getDelimiterLabel(delimiter: CsvDelimiter): string {
  if (delimiter === '\t') return 'Tab';
  if (delimiter === ';') return 'Semicolon';
  return 'Comma';
}

/**
 * Detects the most likely delimiter by counting unquoted separators across sample lines.
 */
export function detectCsvDelimiter(raw: string, fileName?: string): CsvDelimiter {
  if (fileName && /\.tsv$/i.test(fileName.trim())) {
    return '\t';
  }
  const source = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  if (!source.trim()) return ',';

  const sampleLines: string[] = [];
  let inQuotes = false;
  let current = '';

  for (let i = 0; i < source.length && sampleLines.length < 12; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (inQuotes && source[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
      continue;
    }
    if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      if (current.trim().length > 0) sampleLines.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim().length > 0 && sampleLines.length < 12) {
    sampleLines.push(current);
  }

  let bestDelimiter: CsvDelimiter = ',';
  let bestScore = -1;

  for (const delim of CANDIDATE_DELIMITERS) {
    const counts = sampleLines.map((line) => {
      let count = 0;
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (quoted && line[i + 1] === '"') {
            i++;
          } else {
            quoted = !quoted;
          }
        } else if (!quoted && ch === delim) {
          count++;
        }
      }
      return count;
    });

    const total = counts.reduce((sum, c) => sum + c, 0);
    if (total === 0) continue;

    const nonZeroLines = counts.filter((c) => c > 0).length;
    const firstNonZero = counts.find((c) => c > 0) ?? 0;
    const consistentLines = counts.filter((c) => c === firstNonZero).length;
    const score = total * 2 + nonZeroLines * 5 + consistentLines * 8;

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

/**
 * Computes the widest column count across parsed rows.
 */
export function getCsvColumnCount(rows: string[][]): number {
  let max = 0;
  for (const row of rows) {
    if (row.length > max) max = row.length;
  }
  return max;
}

/**
 * Pads ragged rows with empty strings so every row shares the same column count.
 */
export function normalizeCsvRows(rows: string[][], minCols = 0): string[][] {
  const width = Math.max(minCols, getCsvColumnCount(rows));
  if (width === 0) return rows.map(() => []);
  return rows.map((row) => {
    if (row.length >= width) return row.slice();
    return [...row, ...new Array<string>(width - row.length).fill('')];
  });
}

/**
 * Parses CSV or TSV text following RFC 4180 rules with BOM stripping and CRLF detection.
 */
export function parseCsv(
  raw: string,
  options: { delimiter?: CsvDelimiterSetting; fileName?: string } = {}
): ParsedCsvDocument {
  const hasBom = raw.length > 0 && raw.charCodeAt(0) === 0xfeff;
  const source = hasBom ? raw.slice(1) : raw;
  const lineEnding: '\n' | '\r\n' = source.includes('\r\n') ? '\r\n' : '\n';
  const delimiter: CsvDelimiter =
    options.delimiter && options.delimiter !== 'auto'
      ? options.delimiter
      : detectCsvDelimiter(source, options.fileName);

  if (source.length === 0) {
    return {
      delimiter,
      lineEnding,
      hasBom,
      rows: [],
    };
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];

    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStarted = false;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && source[i + 1] === '\n') {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      fieldStarted = false;
      continue;
    }

    field += ch;
    fieldStarted = true;
  }

  if (fieldStarted || row.length > 0 || field.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return {
    delimiter,
    lineEnding,
    hasBom,
    rows: normalizeCsvRows(rows),
  };
}

function escapeCsvCell(value: string, delimiter: CsvDelimiter): string {
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r');
  if (!needsQuotes) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Serializes table rows back into valid RFC 4180 CSV or TSV text.
 */
export function serializeCsv(
  rows: string[][],
  options: { delimiter?: CsvDelimiter; lineEnding?: '\n' | '\r\n'; hasBom?: boolean } = {}
): string {
  const delimiter = options.delimiter ?? ',';
  const lineEnding = options.lineEnding ?? '\n';
  const body = rows
    .map((row) => row.map((cell) => escapeCsvCell(cell ?? '', delimiter)).join(delimiter))
    .join(lineEnding);
  const trailing = rows.length > 0 ? lineEnding : '';
  return `${options.hasBom ? '\ufeff' : ''}${body}${trailing}`;
}

export function buildStarterCsvContent(delimiter: CsvDelimiter = ','): string {
  return serializeCsv([['Column 1', 'Column 2', 'Column 3']], { delimiter, lineEnding: '\n' });
}

function parseSortableNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (NUMERIC_CELL_REGEX.test(trimmed)) {
    const n = Number(trimmed.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  if (CURRENCY_OR_PERCENT_REGEX.test(trimmed)) {
    const cleaned = trimmed.replace(/[$,%]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Returns true when non-empty values in a column are mostly numeric (for right alignment).
 */
export function isNumericColumn(
  rows: string[][],
  columnIndex: number,
  hasHeaderRow: boolean
): boolean {
  const start = hasHeaderRow ? 1 : 0;
  let nonEmpty = 0;
  let numeric = 0;
  for (let i = start; i < rows.length; i++) {
    const val = (rows[i]?.[columnIndex] ?? '').trim();
    if (!val) continue;
    nonEmpty++;
    if (parseSortableNumber(val) !== null) {
      numeric++;
    }
  }
  return nonEmpty > 0 && numeric / nonEmpty >= 0.8;
}

/**
 * Filters and sorts CSV data rows non-destructively while keeping each row's true source index.
 */
export function filterAndSortCsvRows(
  rows: string[][],
  options: {
    hasHeaderRow: boolean;
    searchQuery: string;
    sortState: CsvSortState | null;
  }
): CsvViewRow[] {
  const start = options.hasHeaderRow ? 1 : 0;
  const query = options.searchQuery.trim().toLowerCase();
  const result: CsvViewRow[] = [];

  for (let i = start; i < rows.length; i++) {
    const cells = rows[i] || [];
    if (query) {
      const matched = cells.some((cell) => (cell ?? '').toLowerCase().includes(query));
      if (!matched) continue;
    }
    result.push({ sourceRowIndex: i, cells });
  }

  const sort = options.sortState;
  if (sort) {
    const colIdx = sort.columnIndex;
    const dir = sort.direction === 'asc' ? 1 : -1;
    const numericCol = isNumericColumn(rows, colIdx, options.hasHeaderRow);

    result.sort((a, b) => {
      const rawA = (a.cells[colIdx] ?? '').trim();
      const rawB = (b.cells[colIdx] ?? '').trim();
      if (!rawA && !rawB) return a.sourceRowIndex - b.sourceRowIndex;
      if (!rawA) return 1;
      if (!rawB) return -1;

      if (numericCol) {
        const numA = parseSortableNumber(rawA);
        const numB = parseSortableNumber(rawB);
        if (numA !== null && numB !== null) {
          if (numA !== numB) return (numA - numB) * dir;
          return a.sourceRowIndex - b.sourceRowIndex;
        }
      }

      const cmp = textCollator.compare(rawA, rawB);
      if (cmp !== 0) return cmp * dir;
      return a.sourceRowIndex - b.sourceRowIndex;
    });
  }

  return result;
}

function escapeMarkdownTableCell(value: string): string {
  return (value ?? '').replace(/\r\n|\r|\n/g, '<br>').replace(/\|/g, '\\|');
}

/**
 * Converts CSV rows into a GitHub-flavored Markdown table string with numeric right alignment.
 */
export function csvToMarkdownTable(
  rows: string[][],
  options: { hasHeaderRow?: boolean } = {}
): string {
  if (rows.length === 0) return '';
  const hasHeader = options.hasHeaderRow !== false;
  const width = getCsvColumnCount(rows);
  if (width === 0) return '';

  const normalized = normalizeCsvRows(rows, width);
  const headers = hasHeader
    ? normalized[0]
    : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  const bodyRows = hasHeader ? normalized.slice(1) : normalized;

  const alignments = Array.from({ length: width }, (_, colIdx) =>
    isNumericColumn(normalized, colIdx, hasHeader) ? '---:' : '---'
  );

  const headerLine = `| ${headers.map(escapeMarkdownTableCell).join(' | ')} |`;
  const sepLine = `| ${alignments.join(' | ')} |`;
  const dataLines = bodyRows.map((row) => `| ${row.map(escapeMarkdownTableCell).join(' | ')} |`);

  return [headerLine, sepLine, ...dataLines].join('\n');
}
