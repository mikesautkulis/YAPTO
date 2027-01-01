import { StreamLanguage, type StringStream } from '@codemirror/language';
import { Tag } from '@lezer/highlight';
import type { CsvDelimiter } from './csv';

export type CsvHighlightMode = 'columns-and-header' | 'columns' | 'header';
export type CsvTokenizerHighlightMode = CsvHighlightMode | 'none';

/**
 * Custom Lezer tag applied to Row 1 header fields so bold weight composes cleanly
 * with each column's color without overriding the column color itself.
 */
export const csvHeaderTag = Tag.define();

/**
 * Six distinct built-in StreamLanguage token names mapped to 6 distinct theme syntax
 * colors across CodeMirror Markdown, raw CSV editing, preview HTML, and exports.
 */
const CSV_COLUMN_TOKENS = [
  'propertyName', // syntax.link
  'string', // syntax.string
  'number', // syntax.number
  'typeName', // syntax.bold
  'tagName', // syntax.heading
  'escape', // syntax.inlineCode
] as const;

interface CsvHighlightState {
  inQuote: boolean;
  isHeader: boolean;
  columnIndex: number;
}

function resolveFieldToken(
  mode: CsvTokenizerHighlightMode,
  columnIndex: number,
  isHeader: boolean
): string | null {
  if (mode === 'none') return null;
  if (mode === 'header') {
    return isHeader ? 'tagName csvHeader' : null;
  }
  const colToken = CSV_COLUMN_TOKENS[columnIndex % CSV_COLUMN_TOKENS.length];
  if (mode === 'columns') {
    return colToken;
  }
  return isHeader ? `${colToken} csvHeader` : colToken;
}

function escapeRegexChar(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a synchronous CodeMirror StreamLanguage tokenizer for CSV/TSV text that
 * colors fields by column index (modulo 6) and optionally bolds the header row.
 */
export function createCsvStreamLanguage(
  delimiter: CsvDelimiter,
  options: { highlightHeaderRow?: boolean; mode?: CsvTokenizerHighlightMode } = {}
) {
  const mode: CsvTokenizerHighlightMode =
    options.mode ?? (options.highlightHeaderRow === false ? 'columns' : 'columns-and-header');
  const trackHeader = mode === 'columns-and-header' || mode === 'header';
  const escapedDelim = escapeRegexChar(delimiter);
  const plainFieldRegex = new RegExp(`^[^${escapedDelim}"]+`);

  return StreamLanguage.define<CsvHighlightState>({
    name: delimiter === '\t' ? 'tsv' : 'csv',
    tokenTable: {
      csvHeader: csvHeaderTag,
    },
    startState: () => ({
      inQuote: false,
      isHeader: trackHeader,
      columnIndex: 0,
    }),
    blankLine(state: CsvHighlightState) {
      if (!state.inQuote) {
        state.columnIndex = 0;
        if (state.isHeader) {
          state.isHeader = false;
        }
      }
    },
    token(stream: StringStream, state: CsvHighlightState): string | null {
      if (stream.sol() && !state.inQuote) {
        state.columnIndex = 0;
      }

      if (state.inQuote) {
        while (!stream.eol()) {
          const ch = stream.next();
          if (ch === '"') {
            if (stream.peek() === '"') {
              stream.next();
            } else {
              state.inQuote = false;
              break;
            }
          }
        }
        const token = resolveFieldToken(mode, state.columnIndex, state.isHeader);
        if (stream.eol() && !state.inQuote && state.isHeader) {
          state.isHeader = false;
        }
        return token;
      }

      const ch = stream.peek();
      if (ch === delimiter) {
        stream.next();
        state.columnIndex += 1;
        if (stream.eol() && state.isHeader) {
          state.isHeader = false;
        }
        return 'punctuation';
      }

      if (ch === '"') {
        stream.next();
        state.inQuote = true;
        while (!stream.eol()) {
          const next = stream.next();
          if (next === '"') {
            if (stream.peek() === '"') {
              stream.next();
            } else {
              state.inQuote = false;
              break;
            }
          }
        }
        const token = resolveFieldToken(mode, state.columnIndex, state.isHeader);
        if (stream.eol() && !state.inQuote && state.isHeader) {
          state.isHeader = false;
        }
        return token;
      }

      const matched = stream.match(plainFieldRegex);
      const tokenText = matched && typeof matched !== 'boolean' ? matched[0] : '';
      if (tokenText.length === 0) {
        stream.next();
      }

      const token = resolveFieldToken(mode, state.columnIndex, state.isHeader);
      if (stream.eol() && state.isHeader) {
        state.isHeader = false;
      }
      return token;
    },
  });
}

const csvLanguageCache = new Map<string, ReturnType<typeof createCsvStreamLanguage>>();

export function getCsvLanguageForMode(
  delimiter: CsvDelimiter,
  mode: CsvTokenizerHighlightMode = 'columns-and-header'
) {
  const key = `${delimiter === '\t' ? 'tab' : delimiter}:${mode}`;
  let cached = csvLanguageCache.get(key);
  if (!cached) {
    cached = createCsvStreamLanguage(delimiter, { mode });
    csvLanguageCache.set(key, cached);
  }
  return cached;
}

export const csvLanguage = getCsvLanguageForMode(',', 'columns-and-header');
export const semicolonCsvLanguage = getCsvLanguageForMode(';', 'columns-and-header');
export const tsvLanguage = getCsvLanguageForMode('\t', 'columns-and-header');
