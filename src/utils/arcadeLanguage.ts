import { StreamLanguage, StreamParser } from '@codemirror/language';

interface ArcadeTokenContext {
  inTemplateLiteral: boolean;
  interpolationDepth: number;
}

interface ArcadeState {
  inBlockComment: boolean;
  contextStack: ArcadeTokenContext[];
}

const ARCADE_KEYWORDS = new Set([
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'in',
  'break',
  'continue',
  'try',
  'catch',
  'throw',
]);

const ARCADE_BOOLEANS = new Set(['true', 'false']);
const ARCADE_ATOMS = new Set(['null', 'undefined', 'nan', 'infinity']);

const ARCADE_PROFILE_GLOBALS = new Set([
  '$feature',
  '$layer',
  '$map',
  '$datastore',
  '$view',
  '$editcontext',
  '$originalfeature',
  '$record',
  '$datapoint',
  '$reference',
  '$aggregatedfeatures',
  '$track',
  '$sourcefeature',
  '$targetfeature',
  '$sourcelayer',
  '$targetlayer',
  '$userinput',
  '$value',
  '$measure',
]);

const ARCADE_NAMESPACES = new Set([
  'textformatting',
  'geometry',
  'featureset',
  'dictionary',
  'date',
  'array',
  'portal',
  'expects',
  'domain',
  'track',
  'attachments',
  'constants',
]);

const ARCADE_BUILTIN_FUNCTIONS = new Set([
  'featuresetbyname',
  'featuresetbyportalitem',
  'featuresetbyrelationshipname',
  'featuresetbyrelationshipclass',
  'featuresetbyid',
  'featuresetbyassociation',
  'intersects',
  'contains',
  'within',
  'touches',
  'crosses',
  'overlaps',
  'disjoint',
  'equals',
  'relate',
  'buffer',
  'buffergeodetic',
  'area',
  'areageodetic',
  'length',
  'lengthgeodetic',
  'distance',
  'distancegeodetic',
  'centroid',
  'extent',
  'envelope',
  'union',
  'intersection',
  'difference',
  'symmetricdifference',
  'convexhull',
  'simplify',
  'densify',
  'densifygeodetic',
  'clip',
  'cut',
  'nearestcoordinate',
  'project',
  'point',
  'polyline',
  'polygon',
  'multipoint',
  'ringisclockwise',
  'iif',
  'when',
  'decode',
  'defaultvalue',
  'isempty',
  'isnan',
  'typeof',
  'count',
  'first',
  'filter',
  'orderby',
  'top',
  'groupby',
  'distinct',
  'sum',
  'average',
  'mean',
  'min',
  'max',
  'stdev',
  'variance',
  'text',
  'number',
  'boolean',
  'dateonly',
  'timestamp',
  'time',
  'round',
  'abs',
  'floor',
  'ceil',
  'sqrt',
  'pow',
  'dateadd',
  'datediff',
  'now',
  'today',
  'year',
  'month',
  'day',
  'hour',
  'minute',
  'second',
  'weekday',
  'upper',
  'lower',
  'proper',
  'trim',
  'split',
  'concatenate',
  'find',
  'replace',
  'left',
  'right',
  'mid',
  'haskey',
  'hasvalue',
  'console',
  'push',
  'pop',
  'indexof',
  'insert',
  'erase',
  'slice',
  'sort',
  'reverse',
  'includes',
  'map',
  'domainname',
  'domaincode',
  'subtypename',
  'subtypecode',
  'schema',
  'attachments',
  'expects',
  'portal',
  'getfeature',
  'getfeatureset',
  'getenvironment',
  'userinfo',
  'guid',
]);

function readQuotedString(
  stream: Parameters<StreamParser<ArcadeState>['token']>[0],
  quote: string
): string {
  let escaped = false;
  while (!stream.eol()) {
    const ch = stream.next();
    if (escaped) {
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (ch === quote) {
      break;
    }
  }
  return 'string';
}

const arcadeStreamParser: StreamParser<ArcadeState> = {
  name: 'arcade',
  startState(): ArcadeState {
    return {
      inBlockComment: false,
      contextStack: [],
    };
  },
  copyState(state: ArcadeState): ArcadeState {
    return {
      inBlockComment: state.inBlockComment,
      contextStack: state.contextStack.map((ctx) => ({ ...ctx })),
    };
  },
  token(stream, state): string | null {
    const topCtx = state.contextStack[state.contextStack.length - 1];

    // Inside template literal body (not inside `${ ... }`)
    if (topCtx && topCtx.inTemplateLiteral && topCtx.interpolationDepth === 0) {
      if (stream.match('${')) {
        topCtx.interpolationDepth = 1;
        return 'punctuation';
      }
      while (!stream.eol()) {
        if (stream.peek() === '\\') {
          stream.next();
          stream.next();
          continue;
        }
        if (stream.peek() === '`') {
          stream.next();
          state.contextStack.pop();
          return 'string';
        }
        if (stream.peek() === '$' && stream.match('${', false)) {
          break;
        }
        stream.next();
      }
      return 'string';
    }

    if (state.inBlockComment) {
      while (!stream.eol()) {
        if (stream.match('*/')) {
          state.inBlockComment = false;
          break;
        }
        stream.next();
      }
      return 'blockComment';
    }

    if (stream.eatSpace()) {
      return null;
    }

    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }

    if (stream.match('/*')) {
      state.inBlockComment = true;
      while (!stream.eol()) {
        if (stream.match('*/')) {
          state.inBlockComment = false;
          break;
        }
        stream.next();
      }
      return 'blockComment';
    }

    const ch = stream.peek();

    if (ch === '`') {
      stream.next();
      state.contextStack.push({ inTemplateLiteral: true, interpolationDepth: 0 });
      return 'string';
    }

    if (ch === '"' || ch === "'") {
      stream.next();
      return readQuotedString(stream, ch);
    }

    // Track braces when inside a template literal interpolation `${ ... }`
    if (ch === '{') {
      stream.next();
      if (topCtx && topCtx.inTemplateLiteral && topCtx.interpolationDepth > 0) {
        topCtx.interpolationDepth++;
      }
      return 'punctuation';
    }
    if (ch === '}') {
      stream.next();
      if (topCtx && topCtx.inTemplateLiteral && topCtx.interpolationDepth > 0) {
        topCtx.interpolationDepth--;
        if (topCtx.interpolationDepth === 0) {
          return 'punctuation';
        }
      }
      return 'punctuation';
    }

    // Property access after `.`
    if (ch === '.') {
      stream.next();
      if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/, false)) {
        return 'punctuation';
      }
      // Decimal fraction without leading zero (e.g. .5)
      if (stream.match(/^\d+(?:[eE][+-]?\d+)?/)) {
        return 'number';
      }
      return 'punctuation';
    }

    // Numbers: hex, floats, scientific notation
    if (/^\d/.test(ch || '')) {
      if (stream.match(/^0[xX][0-9a-fA-F]+/) || stream.match(/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/)) {
        return 'number';
      }
    }

    // Profile variables (`$feature`, `$map`, `$layer`, etc.) or `$`-prefixed globals
    if (ch === '$') {
      if (stream.match(/^\$[A-Za-z_][A-Za-z0-9_]*/)) {
        const lower = stream.current().toLowerCase();
        if (ARCADE_PROFILE_GLOBALS.has(lower) || lower.startsWith('$')) {
          return 'variableName.special';
        }
      }
    }

    // Identifiers, keywords, namespaces, built-in functions, and dot properties
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const word = stream.current();
      const lower = word.toLowerCase();

      if (ARCADE_KEYWORDS.has(lower)) {
        return 'keyword';
      }
      if (ARCADE_BOOLEANS.has(lower)) {
        return 'bool';
      }
      if (ARCADE_ATOMS.has(lower)) {
        return 'atom';
      }

      const prevIdx = stream.start - 1;
      const isDotProperty = prevIdx >= 0 && stream.string[prevIdx] === '.';
      const isFollowedByCall = /^\s*\(/.test(stream.string.slice(stream.pos));

      if (ARCADE_BUILTIN_FUNCTIONS.has(lower) || isFollowedByCall) {
        return 'variableName.function';
      }
      if (ARCADE_NAMESPACES.has(lower)) {
        return 'typeName';
      }
      if (isDotProperty) {
        return 'propertyName';
      }
      return 'variableName';
    }

    // Multi-character and single-character operators
    if (
      stream.match(/^(?:===|!==|==|!=|<=|>=|&&|\|\||\*\*|\+=|-=|\*=|\/=|%=|[+\-*/%<>=!&|^~?:])/)
    ) {
      return 'operator';
    }

    if (stream.match(/^[()[\],;]/)) {
      return 'punctuation';
    }

    stream.next();
    return null;
  },
};

export const arcadeLanguage = StreamLanguage.define(arcadeStreamParser);
