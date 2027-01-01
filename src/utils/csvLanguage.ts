import { StreamLanguage, type StringStream } from '@codemirror/language';
import type { CsvDelimiter } from './csv';

interface CsvHighlightState {
  inQuote: boolean;
  isHeader: boolean;
}

const NUMERIC_TOKEN_REGEX = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/;
const CURRENCY_TOKEN_REGEX = /^[+-]?\$[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const ATOM_VALUES = new Set(['true', 'false', 'null', 'na', 'n/a']);

function isNumericOrAtom(raw: string): 'number' | 'bool' | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (NUMERIC_TOKEN_REGEX.test(trimmed) || CURRENCY_TOKEN_REGEX.test(trimmed)) {
    return 'number';
  }
  if (ATOM_VALUES.has(trimmed.toLowerCase())) {
    return 'bool';
  }
  return null;
}

function escapeRegexChar(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a synchronous CodeMirror StreamLanguage tokenizer for CSV/TSV text.
 */
export function createCsvStreamLanguage(
  delimiter: CsvDelimiter,
  options: { highlightHeaderRow?: boolean } = {}
) {
  const highlightHeader = options.highlightHeaderRow !== false;
  const escapedDelim = escapeRegexChar(delimiter);
  const plainFieldRegex = new RegExp(`^[^${escapedDelim}"]+`);

  return StreamLanguage.define<CsvHighlightState>({
    name: delimiter === '\t' ? 'tsv' : 'csv',
    startState: () => ({
      inQuote: false,
      isHeader: highlightHeader,
    }),
    token(stream: StringStream, state: CsvHighlightState): string | null {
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
        return state.isHeader ? 'propertyName' : 'string';
      }

      const ch = stream.peek();
      if (ch === delimiter) {
        stream.next();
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
        if (stream.eol() && !state.inQuote && state.isHeader) {
          state.isHeader = false;
        }
        return state.isHeader ? 'propertyName' : 'string';
      }

      const matched = stream.match(plainFieldRegex);
      const tokenText = matched && typeof matched !== 'boolean' ? matched[0] : '';
      if (tokenText.length === 0) {
        stream.next();
      }

      const wasHeader = state.isHeader;
      if (stream.eol() && state.isHeader) {
        state.isHeader = false;
      }

      if (wasHeader) {
        return 'propertyName';
      }

      const kind = isNumericOrAtom(tokenText);
      if (kind === 'number') return 'number';
      if (kind === 'bool') return 'atom';
      return null;
    },
  });
}

export const csvLanguage = createCsvStreamLanguage(',');
export const semicolonCsvLanguage = createCsvStreamLanguage(';');
export const tsvLanguage = createCsvStreamLanguage('\t');
