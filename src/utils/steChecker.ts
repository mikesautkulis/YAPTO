export interface SteGlossary {
  technicalNames: Set<string>;
  technicalVerbs: Set<string>;
  disallowedWords: Map<string, string>;
}

export type SteRuleId =
  | 'sentence-length'
  | 'paragraph-length'
  | 'disallowed-word'
  | 'dangling-ing'
  | 'passive-voice'
  | 'noun-cluster';

export interface SteViolation {
  filePath: string;
  line: number;
  rule: SteRuleId;
  message: string;
  excerpt: string;
}

export interface SteCheckOptions {
  filePath?: string;
  isGlossary?: boolean;
}

const PROCEDURAL_HEADING_RE =
  /\b(setup|steps|how to|getting started|workflows|daily gtd loop|key controls|troubleshooting)\b/i;

const IMPERATIVE_START_RE =
  /^(tap|open|select|enter|set|press|add|use|link|run|check|switch|copy|move|remove|install|download|compare|store|uninstall|configure|enable|disable|place|start|expand|drag|review|share|pin|restore|recover|capture|clarify|keep|format|insert|jump|create|edit|delete)\b/i;

const PASSIVE_AUX_PARTICIPLE_RE =
  /\b(?:is|are|was|were|be|been|being)\s+([a-z]+ed|written|built|sent|kept|set|shown|hidden|split|taken|given|made|done|found|known)\b/gi;

// Adjectives ending in -ed or participle forms only flagged if clearly passive
const NON_PASSIVE_ADJECTIVES = new Set([
  'unrelated',
  'unexpected',
  'advanced',
  'detailed',
  'limited',
  'fixed',
]);

const DANGLING_ING_RE = /,\s+([a-z]{3,}ing)\b/g;

const NON_DANGLING_ING = new Set([
  'anything',
  'everything',
  'nothing',
  'something',
  'during',
  'using',
  'morning',
  'evening',
  'warning',
  'setting',
  'heading',
  'subheading',
  'formatting',
  'highlighting',
  'editing',
  'folding',
  'sorting',
  'filtering',
  'scrolling',
  'tracking',
  'syncing',
  'tagging',
  'naming',
  'scaling',
  'linting',
  'scripting',
]);

// Function words, verbs, adjectives, and modifiers that break noun clusters
const NON_NOUN_WORDS = new Set([
  'a',
  'an',
  'the',
  'this',
  'that',
  'these',
  'those',
  'my',
  'your',
  'its',
  'our',
  'their',
  'each',
  'every',
  'all',
  'any',
  'some',
  'no',
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'first',
  'second',
  'third',
  'last',
  'next',
  'past',
  'other',
  'another',
  'more',
  'most',
  'many',
  'both',
  'same',
  'only',
  'new',
  'old',
  'older',
  'recent',
  'active',
  'open',
  'empty',
  'full',
  'short',
  'long',
  'fast',
  'slow',
  'safe',
  'quiet',
  'clean',
  'clear',
  'crisp',
  'plain',
  'raw',
  'live',
  'real',
  'true',
  'valid',
  'stale',
  'local',
  'native',
  'offline',
  'direct',
  'single',
  'nested',
  'exact',
  'custom',
  'built',
  'bold',
  'muted',
  'dark',
  'light',
  'wide',
  'high',
  'low',
  'main',
  'major',
  'primary',
  'core',
  'shared',
  'static',
  'lazy',
  'simple',
  'common',
  'general',
  'standard',
  'strict',
  'optional',
  'complete',
  'portable',
  'ordinary',
  'existing',
  'previous',
  'current',
  'following',
  'remaining',
  'grouped',
  'focused',
  'selected',
  'scheduled',
  'completed',
  'unfinished',
  'unfocused',
  'unprioritized',
  'installed',
  'connected',
  'enabled',
  'disabled',
  'checked',
  'hidden',
  'visible',
  'readable',
  'searchable',
  'reusable',
  'incremental',
  'chronological',
  'automatic',
  'manual',
  'external',
  'internal',
  'visual',
  'vertical',
  'horizontal',
  'mobile',
  'desktop',
  'web',
  'and',
  'or',
  'but',
  'nor',
  'for',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'from',
  'with',
  'into',
  'onto',
  'under',
  'over',
  'above',
  'below',
  'after',
  'before',
  'inside',
  'outside',
  'without',
  'through',
  'across',
  'between',
  'around',
  'against',
  'near',
  'until',
  'while',
  'when',
  'where',
  'if',
  'unless',
  'because',
  'so',
  'than',
  'as',
  'plus',
  'not',
  'never',
  'always',
  'also',
  'still',
  'here',
  'there',
  'now',
  'then',
  'only',
  'just',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'has',
  'have',
  'had',
  'do',
  'does',
  'did',
  'can',
  'will',
  'may',
  'must',
  'should',
  'would',
  'could',
  'let',
  'lets',
  'keep',
  'keeps',
  'kept',
  'show',
  'shows',
  'shown',
  'hide',
  'hides',
  'stay',
  'stays',
  'run',
  'runs',
  'open',
  'opens',
  'close',
  'closes',
  'tap',
  'taps',
  'use',
  'uses',
  'used',
  'make',
  'makes',
  'made',
  'save',
  'saves',
  'saved',
  'move',
  'moves',
  'moved',
  'add',
  'adds',
  'added',
  'remove',
  'removes',
  'removed',
  'set',
  'sets',
  'get',
  'gets',
  'got',
  'put',
  'puts',
  'give',
  'gives',
  'take',
  'takes',
  'work',
  'works',
  'need',
  'needs',
  'want',
  'wants',
  'check',
  'checks',
  'find',
  'finds',
  'read',
  'reads',
  'write',
  'writes',
  'send',
  'sends',
  'sent',
  'load',
  'loads',
  'loaded',
  'store',
  'stores',
  'stored',
  'hold',
  'holds',
  'include',
  'includes',
  'build',
  'builds',
  'built',
  'see',
  'look',
  'match',
  'matches',
  'sort',
  'sorts',
  'filter',
  'filters',
  'group',
  'groups',
  'grouped',
  'split',
  'splits',
  'skip',
  'skips',
  'clear',
  'clears',
  'drop',
  'drops',
  'dropped',
  'follow',
  'follows',
  'create',
  'creates',
  'update',
  'updates',
  'updated',
  'rewrite',
  'rewrote',
  'condense',
  'condensed',
  'trimmed',
  'replaced',
  'fixed',
  'added',
  'unified',
  'mirrored',
  'rebuilt',
  'excluded',
  'kept',
  'started',
  'switched',
  'toggled',
  'marked',
  'copied',
  'pasted',
  'printed',
  'linked',
  'named',
  'listed',
  'tagged',
  'ordered',
  'scoped',
  'backed',
  'guarded',
  'parsed',
  'rendered',
  'tracked',
  'fired',
  'canceled',
  'cancelled',
  'deferred',
  'expanded',
  'folded',
  'unfolded',
  'restored',
  'exported',
  'imported',
  'synced',
  'archived',
  'formatted',
  'linted',
  'verified',
  'tested',
  'passed',
  'failed',
  'how',
  'what',
  'which',
  'who',
  'why',
  'you',
  'your',
  'we',
  'they',
  'it',
  'them',
  'he',
  'she',
]);

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:|-]+\|?$/.test(trimmed) && trimmed.includes('-');
}

export function parseSteGlossary(markdown: string): SteGlossary {
  const technicalNames = new Set<string>();
  const technicalVerbs = new Set<string>();
  const disallowedWords = new Map<string, string>();

  let activeSection: 'names' | 'verbs' | 'disallowed' | null = null;
  const lines = markdown.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      const h = headingMatch[1].toLowerCase();
      if (h.includes('technical names')) activeSection = 'names';
      else if (h.includes('technical verbs')) activeSection = 'verbs';
      else if (h.includes('disallowed')) activeSection = 'disallowed';
      else activeSection = null;
      continue;
    }

    if (!activeSection || !line.startsWith('|') || isTableSeparator(line)) {
      continue;
    }

    const cells = splitTableCells(line);
    if (cells.length < 2) continue;
    const first = cells[0].replace(/[`*_]/g, '').trim();
    if (
      !first ||
      first.toLowerCase() === 'technical name' ||
      first.toLowerCase() === 'technical verb' ||
      first.toLowerCase() === 'disallowed'
    ) {
      continue;
    }

    if (activeSection === 'names') {
      technicalNames.add(first.toLowerCase());
      for (const part of first.split(/\s+/)) {
        if (part) technicalNames.add(part.toLowerCase());
      }
    } else if (activeSection === 'verbs') {
      technicalVerbs.add(first.toLowerCase());
    } else if (activeSection === 'disallowed') {
      const second = cells[1].replace(/[`*_]/g, '').trim();
      disallowedWords.set(first.toLowerCase(), second || '(omit)');
    }
  }

  return { technicalNames, technicalVerbs, disallowedWords };
}

function stripMarkdownForCounting(text: string): string {
  return text
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*]+)\*/g, '$1$2')
    .replace(/(^|[\s(])_([^_]+)_/g, '$1$2')
    .trim();
}

/**
 * Masks inline code spans, Markdown links/URLs, and bolded UI labels so word-level
 * style and grammar checks only inspect ordinary prose.
 */
function maskTechnicalSpans(text: string): string {
  return text
    .replace(/<img\b[^>]*>/gi, ' TECHIMG ')
    .replace(/`[^`]+`/g, ' TECHCODE ')
    .replace(/\*\*[^*]+\*\*/g, ' TECHUI ')
    .replace(/\[\[[^\]]+\]\]/g, ' TECHLINK ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

function splitIntoSentences(rawText: string): string[] {
  const cleaned = rawText
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];

  // Protect dots in filenames, numbers, ellipsis, and common abbreviations
  const SENTINEL = '\u0000';
  const protectedText = cleaned
    .replace(/\b(e\.g|i\.e|etc)\./gi, (m) => m.replace(/\./g, SENTINEL))
    .replace(/(\d)\.(\d)/g, `$1${SENTINEL}$2`)
    .replace(/\b(v\d+\.\d+(?:\.\d+)?(?:-pre\.N)?)/gi, (m) => m.replace(/\./g, SENTINEL))
    .replace(
      /(^|[\s(`])(\.?[A-Za-z0-9_-]+\.(?:md|txt|json|jsonc|mjs|ts|tsx|css|html|pdf|zip|ics|svg|png|apk))\b/gi,
      (m) => m.replace(/\./g, SENTINEL)
    )
    .replace(/\.{3}/g, `${SENTINEL}${SENTINEL}${SENTINEL}`);

  return protectedText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(new RegExp(SENTINEL, 'g'), '.').trim())
    .filter(Boolean);
}

function countWordsInSentence(sentence: string): number {
  const plain = stripMarkdownForCounting(sentence);
  const tokens = plain.match(/[A-Za-z0-9]+(?:['’./-][A-Za-z0-9]+)*/g);
  return tokens ? tokens.length : 0;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findDisallowedWords(
  maskedSentence: string,
  disallowedWords: Map<string, string>
): Array<{ word: string; preferred: string }> {
  const hits: Array<{ word: string; preferred: string }> = [];
  for (const [bad, preferred] of disallowedWords.entries()) {
    const escaped = escapeRegExp(bad);
    const pattern = bad.endsWith('.')
      ? new RegExp(`(?:^|\\s|\\()${escaped}(?=\\s|$|[),:;])`, 'i')
      : new RegExp(`\\b${escaped}\\b`, 'i');
    if (pattern.test(maskedSentence)) {
      hits.push({ word: bad, preferred });
    }
  }
  return hits;
}

function findNounClusters(maskedSentence: string, glossary: SteGlossary): string[] {
  const clusters: string[] = [];
  // Punctuation separates list items and clauses, so only contiguous words form noun clusters.
  const segments = maskedSentence.split(/[.,!?;:()"'[\]{}—–/&]+/);

  for (const seg of segments) {
    const words = seg.trim().split(/\s+/).filter(Boolean);
    let run: string[] = [];

    const flushRun = () => {
      if (run.length >= 4) {
        clusters.push(run.join(' '));
      }
      run = [];
    };

    for (const rawWord of words) {
      if (
        rawWord === 'TECHCODE' ||
        rawWord === 'TECHUI' ||
        rawWord === 'TECHLINK' ||
        rawWord === 'TECHIMG' ||
        rawWord.includes('-') ||
        /^\d/.test(rawWord)
      ) {
        flushRun();
        continue;
      }

      const lower = rawWord.toLowerCase();
      if (
        NON_NOUN_WORDS.has(lower) ||
        glossary.technicalVerbs.has(lower) ||
        glossary.technicalNames.has(lower) ||
        /(?:ly|ing|ed|able|ible|ful|less|ous|ive|ic|ical|al)$/i.test(lower)
      ) {
        flushRun();
        continue;
      }

      run.push(rawWord);
    }
    flushRun();
  }
  return clusters;
}

export function checkSteMarkdown(
  markdown: string,
  glossary: SteGlossary,
  options: SteCheckOptions = {}
): SteViolation[] {
  const filePath = options.filePath ?? '<memory>';
  const isGlossary = options.isGlossary ?? false;
  const isQuickStart = /(?:^|\/)Quick-Start\.md$/i.test(filePath);

  const violations: SteViolation[] = [];
  const lines = markdown.split(/\r?\n/);

  let inCodeBlock = false;
  let inProceduralSection = false;
  let inDisallowedGlossaryTable = false;

  let paragraphLines: string[] = [];
  let paragraphStartLine = 1;

  const inspectSentence = (
    rawSentence: string,
    lineNum: number,
    procedural: boolean,
    skipDisallowedAndGrammar = false
  ) => {
    const trimmed = rawSentence.trim();
    if (!trimmed) return;

    const plainForStart = stripMarkdownForCounting(trimmed);
    const isImperative = IMPERATIVE_START_RE.test(plainForStart);
    const maxWords = procedural || (isQuickStart && isImperative) ? 20 : 25;
    const wordCount = countWordsInSentence(trimmed);

    if (wordCount > maxWords) {
      violations.push({
        filePath,
        line: lineNum,
        rule: 'sentence-length',
        message: `Sentence has ${wordCount} words (limit ${maxWords}).`,
        excerpt: plainForStart.slice(0, 90),
      });
    }

    if (skipDisallowedAndGrammar) return;

    const masked = maskTechnicalSpans(trimmed);

    for (const hit of findDisallowedWords(masked, glossary.disallowedWords)) {
      violations.push({
        filePath,
        line: lineNum,
        rule: 'disallowed-word',
        message: `Disallowed word "${hit.word}" -> use "${hit.preferred}".`,
        excerpt: plainForStart.slice(0, 90),
      });
    }

    DANGLING_ING_RE.lastIndex = 0;
    let ingMatch: RegExpExecArray | null;
    while ((ingMatch = DANGLING_ING_RE.exec(masked)) !== null) {
      const token = ingMatch[1].toLowerCase();
      if (!NON_DANGLING_ING.has(token)) {
        violations.push({
          filePath,
          line: lineNum,
          rule: 'dangling-ing',
          message: `Avoid "-ing" clause ", ${ingMatch[1]}"; use an active finite verb or new sentence.`,
          excerpt: plainForStart.slice(0, 90),
        });
      }
    }

    PASSIVE_AUX_PARTICIPLE_RE.lastIndex = 0;
    let passiveMatch: RegExpExecArray | null;
    while ((passiveMatch = PASSIVE_AUX_PARTICIPLE_RE.exec(masked)) !== null) {
      const participle = passiveMatch[1].toLowerCase();
      if (!NON_PASSIVE_ADJECTIVES.has(participle)) {
        violations.push({
          filePath,
          line: lineNum,
          rule: 'passive-voice',
          message: `Avoid passive voice ("${passiveMatch[0]}"); use active voice.`,
          excerpt: plainForStart.slice(0, 90),
        });
      }
    }

    for (const cluster of findNounClusters(masked, glossary)) {
      violations.push({
        filePath,
        line: lineNum,
        rule: 'noun-cluster',
        message: `Noun cluster has 4+ words ("${cluster}"); keep at most 3 nouns.`,
        excerpt: plainForStart.slice(0, 90),
      });
    }
  };

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = paragraphLines.join(' ');
    const sentences = splitIntoSentences(joined);
    if (sentences.length > 6) {
      violations.push({
        filePath,
        line: paragraphStartLine,
        rule: 'paragraph-length',
        message: `Paragraph has ${sentences.length} sentences (limit 6).`,
        excerpt: stripMarkdownForCounting(sentences[0]).slice(0, 90),
      });
    }
    for (const sent of sentences) {
      inspectSentence(sent, paragraphStartLine, inProceduralSection);
    }
    paragraphLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      flushParagraph();
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    if (!trimmed || trimmed === '---' || trimmed === '***') {
      flushParagraph();
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      const headingText = headingMatch[1];
      inProceduralSection = PROCEDURAL_HEADING_RE.test(headingText);
      inDisallowedGlossaryTable = isGlossary && headingText.toLowerCase().includes('disallowed');
      continue;
    }

    // Table row
    if (trimmed.startsWith('|')) {
      flushParagraph();
      if (isTableSeparator(trimmed)) continue;
      const cells = splitTableCells(trimmed);
      for (let cIdx = 0; cIdx < cells.length; cIdx++) {
        const skipDisallowed = inDisallowedGlossaryTable && (cIdx === 0 || cIdx === 1);
        for (const sent of splitIntoSentences(cells[cIdx])) {
          inspectSentence(sent, lineNum, false, skipDisallowed);
        }
      }
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      flushParagraph();
      const quoteBody = trimmed.replace(/^>\s*/, '');
      for (const sent of splitIntoSentences(quoteBody)) {
        inspectSentence(sent, lineNum, inProceduralSection);
      }
      continue;
    }

    // Bullet or numbered list item
    const listMatch = trimmed.match(/^(?:[-*+]|\d+\.)\s+(?:\[[ x/><-]\]\s+)?(.+)$/i);
    if (listMatch) {
      flushParagraph();
      const isNumbered = /^\d+\.\s+/.test(trimmed);
      const itemBody = listMatch[1];
      for (const sent of splitIntoSentences(itemBody)) {
        inspectSentence(sent, lineNum, inProceduralSection || isNumbered);
      }
      continue;
    }

    // Continuous prose paragraph
    if (paragraphLines.length === 0) {
      paragraphStartLine = lineNum;
    }
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  return violations;
}
