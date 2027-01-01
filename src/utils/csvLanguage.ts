import { StreamLanguage, type StringStream } from '@codemirror/language';
import { Tag } from '@lezer/highlight';
import type { CsvDelimiter } from './csv';

export type CsvHighlightMode = 'columns-and-header' | 'columns' | 'header';
export type CsvTokenizerHighlightMode = CsvHighlightMode | 'none';
export type CsvColorPalette = 'rainbow' | 'theme';

/**
 * Custom Lezer tag applied to Row 1 header fields so bold weight composes cleanly
 * with each column's color without overriding the column color itself.
 */
export const csvHeaderTag = Tag.define();

/**
 * Eight dedicated Lezer tags for Rainbow CSV mode so columns 1..8 stay distinct
 * without altering syntax colors for any other language.
 */
export const csvRainbowTags = [
  Tag.define(),
  Tag.define(),
  Tag.define(),
  Tag.define(),
  Tag.define(),
  Tag.define(),
  Tag.define(),
  Tag.define(),
] as const;

const CSV_RAINBOW_TOKEN_NAMES = [
  'csvRainbow0',
  'csvRainbow1',
  'csvRainbow2',
  'csvRainbow3',
  'csvRainbow4',
  'csvRainbow5',
  'csvRainbow6',
  'csvRainbow7',
] as const;

/**
 * Adaptive 8-color rainbow palettes tuned for WCAG AA readability on dark and light themes.
 */
export const CSV_RAINBOW_DARK: readonly string[] = [
  '#ff8585', // Coral Red
  '#ffb36b', // Warm Orange
  '#f7e06b', // Sun Gold
  '#7de391', // Leaf Green
  '#69e2e2', // Aqua Cyan
  '#7db8ff', // Sky Blue
  '#b79cff', // Soft Violet
  '#ff8fd1', // Rose Pink
];

export const CSV_RAINBOW_LIGHT: readonly string[] = [
  '#b91c1c', // Crimson Red
  '#b45309', // Deep Amber
  '#7a6200', // Olive Gold
  '#15803d', // Forest Green
  '#0f766e', // Deep Teal
  '#1d4ed8', // Cobalt Blue
  '#6d28d9', // Royal Violet
  '#be185d', // Berry Pink
];

export function getCsvRainbowPalette(themeType: 'dark' | 'light'): readonly string[] {
  return themeType === 'light' ? CSV_RAINBOW_LIGHT : CSV_RAINBOW_DARK;
}

/**
 * Six distinct built-in StreamLanguage token names mapped to 6 distinct theme syntax
 * colors across CodeMirror Markdown, raw CSV editing, preview HTML, and exports.
 */
const CSV_THEME_COLUMN_TOKENS = [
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
  palette: CsvColorPalette,
  columnIndex: number,
  isHeader: boolean
): string | null {
  if (mode === 'none') return null;
  if (mode === 'header') {
    return isHeader ? 'tagName csvHeader' : null;
  }
  const colToken =
    palette === 'rainbow'
      ? CSV_RAINBOW_TOKEN_NAMES[columnIndex % CSV_RAINBOW_TOKEN_NAMES.length]
      : CSV_THEME_COLUMN_TOKENS[columnIndex % CSV_THEME_COLUMN_TOKENS.length];
  if (mode === 'columns') {
    return colToken;
  }
  return isHeader ? `${colToken} csvHeader` : colToken;
}

function escapeRegexChar(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const csvTokenTable: Record<string, Tag> = {
  csvHeader: csvHeaderTag,
  csvRainbow0: csvRainbowTags[0],
  csvRainbow1: csvRainbowTags[1],
  csvRainbow2: csvRainbowTags[2],
  csvRainbow3: csvRainbowTags[3],
  csvRainbow4: csvRainbowTags[4],
  csvRainbow5: csvRainbowTags[5],
  csvRainbow6: csvRainbowTags[6],
  csvRainbow7: csvRainbowTags[7],
};

/**
 * Builds a synchronous CodeMirror StreamLanguage tokenizer for CSV/TSV text that
 * colors fields by column index using either the 8-color Rainbow or 6-color Theme palette.
 */
export function createCsvStreamLanguage(
  delimiter: CsvDelimiter,
  options: {
    highlightHeaderRow?: boolean;
    mode?: CsvTokenizerHighlightMode;
    palette?: CsvColorPalette;
  } = {}
) {
  const mode: CsvTokenizerHighlightMode =
    options.mode ?? (options.highlightHeaderRow === false ? 'columns' : 'columns-and-header');
  const palette: CsvColorPalette = options.palette === 'theme' ? 'theme' : 'rainbow';
  const trackHeader = mode === 'columns-and-header' || mode === 'header';
  const escapedDelim = escapeRegexChar(delimiter);
  const plainFieldRegex = new RegExp(`^[^${escapedDelim}"]+`);

  return StreamLanguage.define<CsvHighlightState>({
    name: delimiter === '\t' ? 'tsv' : 'csv',
    tokenTable: csvTokenTable,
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
        const token = resolveFieldToken(mode, palette, state.columnIndex, state.isHeader);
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
        const token = resolveFieldToken(mode, palette, state.columnIndex, state.isHeader);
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

      const token = resolveFieldToken(mode, palette, state.columnIndex, state.isHeader);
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
  mode: CsvTokenizerHighlightMode = 'columns-and-header',
  palette: CsvColorPalette = 'rainbow'
) {
  const key = `${delimiter === '\t' ? 'tab' : delimiter}:${mode}:${palette}`;
  let cached = csvLanguageCache.get(key);
  if (!cached) {
    cached = createCsvStreamLanguage(delimiter, { mode, palette });
    csvLanguageCache.set(key, cached);
  }
  return cached;
}

export const csvLanguage = getCsvLanguageForMode(',', 'columns-and-header', 'rainbow');
export const semicolonCsvLanguage = getCsvLanguageForMode(';', 'columns-and-header', 'rainbow');
export const tsvLanguage = getCsvLanguageForMode('\t', 'columns-and-header', 'rainbow');
