import { StreamLanguage, type StringStream } from '@codemirror/language';

const ISO_TIMESTAMP_RE =
  /^\d{4}[-/]\d{2}[-/]\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:[.,]\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?/;
const TIME_ONLY_RE = /^\d{2}:\d{2}(?::\d{2}(?:[.,]\d{1,6})?)?/;
const ERROR_LEVEL_RE = /^(?:ERROR|ERR|FATAL|CRIT|CRITICAL|PANIC|SEVERE|ALERT|EMERG)\b/i;
const WARN_LEVEL_RE = /^(?:WARN|WARNING|CAUTION)\b/i;
const INFO_LEVEL_RE = /^(?:INFO|NOTICE|OK|SUCCESS|READY)\b/i;
const DEBUG_LEVEL_RE = /^(?:DEBUG|DBG|TRACE|VERB|VERBOSE)\b/i;
const KEY_EQ_RE = /^[A-Za-z_][A-Za-z0-9_.-]*(?==)/;
const BRACKET_TAG_RE = /^\[[^\]\r\n]{1,40}\]/;
const NUMBER_RE = /^-?\d+(?:\.\d+)?(?:ms|us|ns|s|m|h|d|kb|mb|gb|b|%)?\b/i;

function readQuotedString(stream: StringStream, quote: string): string {
  while (!stream.eol()) {
    const ch = stream.next();
    if (ch === '\\' && !stream.eol()) {
      stream.next();
      continue;
    }
    if (ch === quote) break;
  }
  return 'string';
}

export const logStreamParser = {
  name: 'log',
  startState: () => ({}),
  token(stream: StringStream): string | null {
    if (stream.eatSpace()) return null;

    if (stream.match(ISO_TIMESTAMP_RE) || stream.match(TIME_ONLY_RE)) {
      return 'number';
    }

    if (stream.match(ERROR_LEVEL_RE)) return 'invalid';
    if (stream.match(WARN_LEVEL_RE)) return 'attributeName';
    if (stream.match(INFO_LEVEL_RE)) return 'keyword';
    if (stream.match(DEBUG_LEVEL_RE)) return 'comment';

    if (stream.match(BRACKET_TAG_RE)) return 'tagName';

    const ch = stream.peek();
    if (ch === '"' || ch === "'") {
      stream.next();
      return readQuotedString(stream, ch);
    }

    if (stream.match(KEY_EQ_RE)) return 'propertyName';
    if (ch === '=') {
      stream.next();
      return 'punctuation';
    }

    if (stream.match(/^https?:\/\/[^\s"'<>]+/i)) return 'link';
    if (stream.match(NUMBER_RE)) return 'number';

    if (ch === ':' || ch === '|' || ch === ',' || ch === ';') {
      stream.next();
      return 'punctuation';
    }

    // Consume word/token up to next delimiter or whitespace
    stream.match(/^[^\s"'=:|,;\[\]]+/);
    if (!stream.current()) {
      stream.next();
    }
    return null;
  },
};

export const logLanguage = StreamLanguage.define(logStreamParser);
