import { StreamLanguage, type StringStream } from '@codemirror/language';

const ARCADE_KEYWORDS = new Set([
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'in',
  'while',
  'break',
  'continue',
  'try',
  'catch',
  'throw',
  'new',
  'typeof',
]);

const ARCADE_ATOMS = new Set(['true', 'false', 'null', 'undefined', 'infinity', 'nan']);

const ARCADE_TYPES = new Set([
  'array',
  'attachments',
  'boolean',
  'date',
  'dateonly',
  'dictionary',
  'domain',
  'extent',
  'feature',
  'featureset',
  'geometry',
  'guid',
  'multipoint',
  'number',
  'pi',
  'point',
  'polygon',
  'polyline',
  'portal',
  'schema',
  'text',
  'time',
]);

const ARCADE_BUILTINS = new Set([
  'abs',
  'acos',
  'angle',
  'area',
  'areageodetic',
  'asin',
  'atan',
  'atan2',
  'average',
  'back',
  'bearing',
  'buffer',
  'buffergeodetic',
  'ceil',
  'centroid',
  'changetimezone',
  'clip',
  'coalesce',
  'concatenate',
  'console',
  'constrain',
  'contains',
  'convexhull',
  'cos',
  'count',
  'crosses',
  'cut',
  'dateadd',
  'datediff',
  'day',
  'decode',
  'defaultvalue',
  'densify',
  'densifygeodetic',
  'difference',
  'disjoint',
  'distance',
  'distancegeodetic',
  'distinct',
  'domaincode',
  'domainname',
  'epoch',
  'equals',
  'erase',
  'exp',
  'expects',
  'featuresetbyassociation',
  'featuresetbyid',
  'featuresetbyname',
  'featuresetbyportalitem',
  'featuresetbyrelationshipclass',
  'featuresetbyrelationshipname',
  'filter',
  'find',
  'first',
  'floor',
  'fromcharcode',
  'fromcodepoint',
  'fromjson',
  'front',
  'generalize',
  'getenvironment',
  'getfeatureset',
  'getuser',
  'groupby',
  'hash',
  'haskey',
  'hasvalue',
  'hour',
  'iif',
  'includes',
  'indexof',
  'insert',
  'intersection',
  'intersects',
  'isempty',
  'isnan',
  'issimple',
  'left',
  'length',
  'length3d',
  'lengthgeodetic',
  'log',
  'lower',
  'max',
  'mean',
  'mid',
  'millisecond',
  'min',
  'minute',
  'month',
  'nearestcoordinate',
  'nearestvertex',
  'now',
  'offset',
  'orderby',
  'overlaps',
  'pop',
  'pow',
  'project',
  'proper',
  'push',
  'random',
  'relate',
  'replace',
  'resize',
  'reverse',
  'right',
  'rings',
  'rotate',
  'round',
  'second',
  'simplify',
  'sin',
  'slice',
  'sort',
  'splice',
  'split',
  'sqrt',
  'standardizeguid',
  'stdev',
  'subtypecode',
  'subtypename',
  'sum',
  'symmetricdifference',
  'tan',
  'timestamp',
  'today',
  'tojson',
  'tolocal',
  'top',
  'touches',
  'toutc',
  'trackcount',
  'trackduration',
  'trackfieldwindow',
  'trackgeometrywindow',
  'trackindex',
  'trackstarttime',
  'trim',
  'typeof',
  'union',
  'upper',
  'urlencode',
  'variance',
  'weekday',
  'when',
  'within',
  'year',
]);

interface TemplateBraceFrame {
  braceDepth: number;
}

interface ArcadeStreamState {
  inBlockComment: boolean;
  quoteChar: '"' | "'" | null;
  inTemplateString: boolean;
  templateStack: TemplateBraceFrame[];
  expectProperty: boolean;
  expectDefinition: boolean;
}

function readQuotedString(stream: StringStream, quote: '"' | "'"): boolean {
  let escaped = false;
  while (!stream.eol()) {
    const ch = stream.next();
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === quote) {
      return true;
    }
  }
  return false;
}

function readTemplateLiteralSegment(stream: StringStream, state: ArcadeStreamState): string {
  let escaped = false;
  while (!stream.eol()) {
    const ch = stream.next();
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '`') {
      state.inTemplateString = false;
      return 'string';
    }
    if (ch === '$' && stream.peek() === '{') {
      // Rewind the '$' so punctuation '${' can be tokenized cleanly next
      stream.backUp(1);
      if (stream.pos > stream.start) {
        return 'string';
      }
      stream.next();
      stream.next();
      state.inTemplateString = false;
      state.templateStack.push({ braceDepth: 0 });
      return 'punctuation';
    }
  }
  return 'string';
}

export const arcadeLanguage = StreamLanguage.define<ArcadeStreamState>({
  name: 'arcade',
  startState: (): ArcadeStreamState => ({
    inBlockComment: false,
    quoteChar: null,
    inTemplateString: false,
    templateStack: [],
    expectProperty: false,
    expectDefinition: false,
  }),
  copyState: (state: ArcadeStreamState): ArcadeStreamState => ({
    inBlockComment: state.inBlockComment,
    quoteChar: state.quoteChar,
    inTemplateString: state.inTemplateString,
    templateStack: state.templateStack.map((frame) => ({ braceDepth: frame.braceDepth })),
    expectProperty: state.expectProperty,
    expectDefinition: state.expectDefinition,
  }),
  token(stream: StringStream, state: ArcadeStreamState): string | null {
    if (state.inBlockComment) {
      while (!stream.eol()) {
        if (stream.match('*/')) {
          state.inBlockComment = false;
          return 'comment';
        }
        stream.next();
      }
      return 'comment';
    }

    if (state.quoteChar) {
      const closed = readQuotedString(stream, state.quoteChar);
      if (closed) state.quoteChar = null;
      return 'string';
    }

    if (state.inTemplateString) {
      return readTemplateLiteralSegment(stream, state);
    }

    if (stream.eatSpace()) {
      return null;
    }

    // Comments
    if (stream.match('//')) {
      stream.skipToEnd();
      state.expectProperty = false;
      state.expectDefinition = false;
      return 'comment';
    }
    if (stream.match('/*')) {
      state.expectProperty = false;
      state.expectDefinition = false;
      while (!stream.eol()) {
        if (stream.match('*/')) {
          return 'comment';
        }
        stream.next();
      }
      state.inBlockComment = true;
      return 'comment';
    }

    // Strings & template literals
    const peek = stream.peek();
    if (peek === '"' || peek === "'") {
      const quote = stream.next() as '"' | "'";
      state.expectProperty = false;
      state.expectDefinition = false;
      const closed = readQuotedString(stream, quote);
      if (!closed) state.quoteChar = quote;
      return 'string';
    }
    if (peek === '`') {
      stream.next();
      state.expectProperty = false;
      state.expectDefinition = false;
      state.inTemplateString = true;
      return readTemplateLiteralSegment(stream, state);
    }

    // Handle braces inside template `${...}` interpolations
    if (state.templateStack.length > 0) {
      const top = state.templateStack[state.templateStack.length - 1];
      if (peek === '{') {
        stream.next();
        top.braceDepth += 1;
        state.expectProperty = false;
        state.expectDefinition = false;
        return 'bracket';
      }
      if (peek === '}') {
        stream.next();
        state.expectProperty = false;
        state.expectDefinition = false;
        if (top.braceDepth > 0) {
          top.braceDepth -= 1;
          return 'bracket';
        }
        state.templateStack.pop();
        state.inTemplateString = true;
        return 'punctuation';
      }
    }

    // Numeric literals (hex, binary, octal, floats, scientific)
    if (
      stream.match(/^0[xX][0-9a-fA-F_]+/) ||
      stream.match(/^0[bB][01_]+/) ||
      stream.match(/^0[oO][0-7_]+/) ||
      stream.match(/^(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/)
    ) {
      state.expectProperty = false;
      state.expectDefinition = false;
      return 'number';
    }

    // Profile variables (`$feature`, `$layer`, `$map`, `$datastore`, `$view`, etc.)
    if (stream.match(/^\$[A-Za-z_][A-Za-z0-9_]*/)) {
      state.expectProperty = false;
      state.expectDefinition = false;
      return 'variableName.special';
    }

    // Identifiers (case-insensitive in Esri ArcGIS Arcade)
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const ident = stream.current().toLowerCase();
      const wasExpectProperty = state.expectProperty;
      const wasExpectDefinition = state.expectDefinition;
      state.expectProperty = false;
      state.expectDefinition = false;

      if (wasExpectProperty) {
        return stream.match(/^\s*\(/, false) ? 'variableName.function' : 'propertyName';
      }

      if (ARCADE_KEYWORDS.has(ident)) {
        if (ident === 'var' || ident === 'function') {
          state.expectDefinition = true;
        }
        return 'keyword';
      }

      if (ARCADE_ATOMS.has(ident)) {
        if (ident === 'true' || ident === 'false') return 'bool';
        if (ident === 'null' || ident === 'undefined') return 'null';
        return 'number';
      }

      if (wasExpectDefinition) {
        return 'variableName.definition';
      }

      if (ARCADE_TYPES.has(ident)) {
        return 'typeName';
      }

      if (ARCADE_BUILTINS.has(ident) || stream.match(/^\s*\(/, false)) {
        return 'variableName.function';
      }

      return 'variableName';
    }

    // Property access operator
    if (peek === '.') {
      stream.next();
      state.expectProperty = true;
      state.expectDefinition = false;
      return 'punctuation';
    }

    // Multi-char and single-char operators
    if (
      stream.match(/^(?:===|!==|==|!=|<=|>=|&&|\|\||\?\?|\+\+|--|\+=|-=|\*=|\/=|%=)/) ||
      stream.match(/^[+\-*/%<>!?:=]/)
    ) {
      state.expectProperty = false;
      state.expectDefinition = false;
      return 'operator';
    }

    // Brackets & punctuation
    if (stream.match(/^[{}()[\]]/)) {
      state.expectProperty = false;
      state.expectDefinition = false;
      return 'bracket';
    }
    if (stream.match(/^[,;]/)) {
      state.expectProperty = false;
      state.expectDefinition = false;
      return 'punctuation';
    }

    // Fallback single character advance so stream always progresses
    stream.next();
    state.expectProperty = false;
    state.expectDefinition = false;
    return null;
  },
  languageData: {
    commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
  },
});
