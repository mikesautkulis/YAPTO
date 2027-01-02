import type { Language } from '@codemirror/language';
import { tagHighlighter, highlightTree, tags } from '@lezer/highlight';
import { arcadeLanguage } from './arcadeLanguage';
import {
  csvHeaderTag,
  csvLanguage,
  csvRainbowTags,
  getCsvLanguageForMode,
  tsvLanguage,
  type CsvColorPalette,
  type CsvHighlightMode,
} from './csvLanguage';
import { getContentCacheKey, registerCacheClearer } from './contentDigest';
import { logLanguage } from './logLanguage';

interface SupportedLanguageSpec {
  id: string;
  label: string;
  aliases: readonly string[];
  aliasDisplayLabels?: Record<string, string>;
  syncLanguage?: Language;
  load: () => Promise<Language>;
}

const LANGUAGE_SPECS: readonly SupportedLanguageSpec[] = [
  {
    id: 'arcade',
    label: 'ArcGIS Arcade',
    aliases: ['arcade', 'arcgis-arcade', 'esri-arcade'],
    syncLanguage: arcadeLanguage,
    load: async () => arcadeLanguage,
  },
  {
    id: 'csv',
    label: 'CSV',
    aliases: ['csv'],
    syncLanguage: csvLanguage,
    load: async () => csvLanguage,
  },
  {
    id: 'tsv',
    label: 'TSV',
    aliases: ['tsv', 'tab'],
    aliasDisplayLabels: {
      tab: 'TSV',
    },
    syncLanguage: tsvLanguage,
    load: async () => tsvLanguage,
  },
  {
    id: 'python',
    label: 'Python',
    aliases: ['python', 'py', 'py3'],
    load: () => import('@codemirror/lang-python').then((m) => m.pythonLanguage),
  },
  {
    id: 'sql',
    label: 'SQL',
    aliases: ['sql', 'postgres', 'postgresql', 'pgsql'],
    aliasDisplayLabels: {
      postgres: 'PostgreSQL',
      postgresql: 'PostgreSQL',
      pgsql: 'PostgreSQL',
    },
    load: () => import('@codemirror/lang-sql').then((m) => m.PostgreSQL.language),
  },
  {
    id: 'json',
    label: 'JSON',
    aliases: ['json', 'json5', 'jsonc'],
    aliasDisplayLabels: {
      json5: 'JSON5',
      jsonc: 'JSONC',
    },
    load: () => import('@codemirror/lang-json').then((m) => m.jsonLanguage),
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    aliases: ['javascript', 'js', 'mjs', 'cjs'],
    load: () => import('@codemirror/lang-javascript').then((m) => m.javascriptLanguage),
  },
  {
    id: 'jsx',
    label: 'JSX',
    aliases: ['jsx'],
    load: () => import('@codemirror/lang-javascript').then((m) => m.jsxLanguage),
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    aliases: ['typescript', 'ts'],
    load: () => import('@codemirror/lang-javascript').then((m) => m.typescriptLanguage),
  },
  {
    id: 'tsx',
    label: 'TSX',
    aliases: ['tsx'],
    load: () => import('@codemirror/lang-javascript').then((m) => m.tsxLanguage),
  },
  {
    id: 'html',
    label: 'HTML',
    aliases: ['html', 'htm'],
    load: () => import('@codemirror/lang-html').then((m) => m.htmlLanguage),
  },
  {
    id: 'xml',
    label: 'XML',
    aliases: ['xml', 'svg'],
    aliasDisplayLabels: {
      svg: 'SVG',
    },
    load: () => import('@codemirror/lang-xml').then((m) => m.xmlLanguage),
  },
  {
    id: 'css',
    label: 'CSS',
    aliases: ['css', 'scss', 'less'],
    aliasDisplayLabels: { scss: 'SCSS', less: 'Less' },
    load: () => import('@codemirror/lang-css').then((m) => m.cssLanguage),
  },
  {
    id: 'yaml',
    label: 'YAML',
    aliases: ['yaml', 'yml'],
    load: () => import('@codemirror/lang-yaml').then((m) => m.yamlLanguage),
  },
  {
    id: 'bash',
    label: 'Bash',
    aliases: ['bash', 'sh', 'shell', 'zsh', 'console'],
    aliasDisplayLabels: { shell: 'Shell', sh: 'Shell', zsh: 'Zsh', console: 'Console' },
    load: async () => {
      const [{ StreamLanguage }, { shell }] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/shell'),
      ]);
      return StreamLanguage.define(shell);
    },
  },
  {
    id: 'toml',
    label: 'TOML',
    aliases: ['toml'],
    load: async () => {
      const [{ StreamLanguage }, { toml }] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/toml'),
      ]);
      return StreamLanguage.define(toml);
    },
  },
  {
    id: 'ini',
    label: 'INI',
    aliases: ['ini', 'cfg', 'conf', 'properties', 'env', 'dotenv'],
    aliasDisplayLabels: {
      cfg: 'Config',
      conf: 'Config',
      properties: 'Properties',
      env: 'Env',
      dotenv: 'Env',
    },
    load: async () => {
      const [{ StreamLanguage }, { properties }] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/properties'),
      ]);
      return StreamLanguage.define(properties);
    },
  },
  {
    id: 'log',
    label: 'Log',
    aliases: ['log', 'logs'],
    syncLanguage: logLanguage,
    load: async () => logLanguage,
  },
];

interface AliasEntry {
  spec: SupportedLanguageSpec;
  label: string;
}

const aliasLookupMap = new Map<string, AliasEntry>();
const loadedLanguageCache = new Map<string, Language>();
const pendingLanguageLoads = new Map<string, Promise<Language | null>>();

for (const spec of LANGUAGE_SPECS) {
  if (spec.syncLanguage) {
    loadedLanguageCache.set(spec.id, spec.syncLanguage);
  }
  for (const alias of spec.aliases) {
    const key = alias.toLowerCase();
    aliasLookupMap.set(key, {
      spec,
      label: spec.aliasDisplayLabels?.[key] || spec.label,
    });
  }
}

export interface ResolvedCodeLanguage {
  id: string;
  label: string;
  language: Language | null;
}

export function normalizeCodeInfoToken(rawInfo?: string): string {
  if (!rawInfo) return '';
  const trimmed = rawInfo.trim();
  if (!trimmed) return '';
  const firstToken = trimmed.split(/[\s{]+/)[0] || '';
  return firstToken
    .replace(/^language-/i, '')
    .replace(/^\./, '')
    .toLowerCase();
}

export function resolveCodeLanguage(
  rawInfo?: string,
  options?: { csvHighlightMode?: CsvHighlightMode; csvColorPalette?: CsvColorPalette }
): ResolvedCodeLanguage {
  const token = normalizeCodeInfoToken(rawInfo);
  if (!token) {
    return { id: 'text', label: 'text', language: null };
  }
  const hit = aliasLookupMap.get(token);
  if (hit) {
    const csvMode = options?.csvHighlightMode;
    const csvPalette = options?.csvColorPalette;
    let language: Language | null = loadedLanguageCache.get(hit.spec.id) ?? null;
    if ((csvMode || csvPalette) && (hit.spec.id === 'csv' || hit.spec.id === 'tsv')) {
      language = getCsvLanguageForMode(
        hit.spec.id === 'tsv' ? '\t' : ',',
        csvMode || 'columns-and-header',
        csvPalette || 'rainbow'
      );
    }
    return {
      id: hit.spec.id,
      label: hit.label,
      language,
    };
  }
  return { id: token, label: token, language: null };
}

export function resolveCodeMirrorCodeLanguage(
  info: string,
  options?: { csvHighlightMode?: CsvHighlightMode; csvColorPalette?: CsvColorPalette }
): Language | null {
  return resolveCodeLanguage(info, options).language;
}

/**
 * Dynamically imports and caches the Lezer/Stream grammar for a fenced code info tag.
 */
export async function loadCodeLanguage(rawInfo?: string): Promise<Language | null> {
  const token = normalizeCodeInfoToken(rawInfo);
  if (!token) return null;
  const hit = aliasLookupMap.get(token);
  if (!hit) return null;

  const existing = loadedLanguageCache.get(hit.spec.id);
  if (existing) return existing;

  let inflight = pendingLanguageLoads.get(hit.spec.id);
  if (!inflight) {
    inflight = hit.spec
      .load()
      .then((lang) => {
        loadedLanguageCache.set(hit.spec.id, lang);
        pendingLanguageLoads.delete(hit.spec.id);
        return lang;
      })
      .catch(() => {
        pendingLanguageLoads.delete(hit.spec.id);
        return null;
      });
    pendingLanguageLoads.set(hit.spec.id, inflight);
  }
  return inflight;
}

/**
 * Extracts normalized unique supported language IDs from fenced code blocks in Markdown.
 */
function extractUnloadedLanguageIdsFromMarkdown(markdownText: string): string[] {
  if (!markdownText || (!markdownText.includes('```') && !markdownText.includes('~~~'))) {
    return [];
  }
  const missingIds = new Set<string>();
  const lines = markdownText.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const m = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
      if (m) {
        const marker = m[1];
        const info = m[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          const token = normalizeCodeInfoToken(info);
          const hit = token ? aliasLookupMap.get(token) : undefined;
          if (hit && !loadedLanguageCache.has(hit.spec.id)) {
            missingIds.add(hit.spec.id);
          }
        }
      }
    } else {
      const closeRe = fenceChar === '`' ? /^\s{0,3}(`{3,})\s*$/ : /^\s{0,3}(~{3,})\s*$/;
      const closeMatch = line.match(closeRe);
      if (closeMatch && closeMatch[1].length >= fenceLen) {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
    }
  }

  return Array.from(missingIds);
}

/**
 * Loads only the language grammars detected inside Markdown fenced code blocks.
 * Returns true if at least one new grammar was loaded.
 */
export async function ensureCodeLanguagesLoadedForMarkdown(markdownText: string): Promise<boolean> {
  const missingIds = extractUnloadedLanguageIdsFromMarkdown(markdownText);
  if (missingIds.length === 0) return false;
  const results = await Promise.all(missingIds.map((id) => loadCodeLanguage(id)));
  return results.some(Boolean);
}

/**
 * Loads only the language grammars referenced in rendered `<pre><code class="language-...">` blocks.
 */
export async function ensureCodeLanguagesLoadedForHtml(html: string): Promise<boolean> {
  if (!html || !html.includes('<pre>')) return false;
  const missingIds = new Set<string>();
  const re = /class="[^"]*\blanguage-([a-z0-9_-]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const token = normalizeCodeInfoToken(match[1]);
    const hit = token ? aliasLookupMap.get(token) : undefined;
    if (hit && !loadedLanguageCache.has(hit.spec.id)) {
      missingIds.add(hit.spec.id);
    }
  }
  if (missingIds.size === 0) return false;
  const results = await Promise.all(Array.from(missingIds).map((id) => loadCodeLanguage(id)));
  return results.some(Boolean);
}

const codeHtmlHighlighter = tagHighlighter([
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
    ],
    class: 'tok-keyword',
  },
  { tag: [tags.string, tags.special(tags.string), tags.attributeValue], class: 'tok-string' },
  {
    tag: [tags.number, tags.integer, tags.float, tags.bool, tags.null, tags.atom],
    class: 'tok-number',
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    class: 'tok-comment',
  },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    class: 'tok-function',
  },
  {
    tag: [tags.special(tags.variableName), tags.standard(tags.variableName)],
    class: 'tok-special',
  },
  { tag: [tags.typeName, tags.className, tags.namespace], class: 'tok-type' },
  { tag: [tags.propertyName, tags.definition(tags.variableName)], class: 'tok-property' },
  { tag: [tags.tagName], class: 'tok-tag' },
  { tag: [tags.attributeName], class: 'tok-attr' },
  { tag: [tags.regexp, tags.escape], class: 'tok-escape' },
  { tag: [tags.operator], class: 'tok-operator' },
  { tag: [tags.punctuation, tags.bracket, tags.separator], class: 'tok-punctuation' },
  { tag: [tags.meta, tags.macroName, tags.processingInstruction], class: 'tok-meta' },
  { tag: [tags.invalid], class: 'tok-invalid' },
  { tag: [tags.link, tags.url], class: 'tok-link' },
  { tag: csvHeaderTag, class: 'tok-csv-header' },
  ...csvRainbowTags.map((tag, index) => ({ tag, class: `tok-csv-col-${index}` })),
]);

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isNaN(code) ? _ : String.fromCodePoint(code);
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isNaN(code) ? _ : String.fromCodePoint(code);
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

const MAX_HIGHLIGHTED_CODE_CHARS = 150_000;
const MAX_CODE_BLOCK_HTML_CACHE = 120;
const highlightedCodeInnerCache = new Map<string, string>();

export function clearCodeHighlightingHtmlCache(): void {
  highlightedCodeInnerCache.clear();
}

registerCacheClearer(clearCodeHighlightingHtmlCache);

registerCacheClearer(clearCodeHighlightingHtmlCache);

function setBoundedCodeCache(key: string, html: string): void {
  if (highlightedCodeInnerCache.size >= MAX_CODE_BLOCK_HTML_CACHE) {
    const oldest = highlightedCodeInnerCache.keys().next().value;
    if (oldest !== undefined) highlightedCodeInnerCache.delete(oldest);
  }
  highlightedCodeInnerCache.set(key, html);
}

/**
 * Renders syntax-highlighted inner HTML (`<span class="tok-...">`) synchronously
 * using already-loaded grammars (falling back safely to escaped text if not yet loaded).
 */
export function highlightCodeToHtml(
  rawCode: string,
  rawInfo?: string,
  options?: { csvHighlightMode?: CsvHighlightMode; csvColorPalette?: CsvColorPalette }
): string {
  const csvMode: CsvHighlightMode = options?.csvHighlightMode || 'columns-and-header';
  const csvPalette: CsvColorPalette = options?.csvColorPalette === 'theme' ? 'theme' : 'rainbow';
  const resolved = resolveCodeLanguage(rawInfo, {
    csvHighlightMode: csvMode,
    csvColorPalette: csvPalette,
  });
  if (!rawCode) return '';
  if (!resolved.language || rawCode.length > MAX_HIGHLIGHTED_CODE_CHARS) {
    return escapeHtmlText(rawCode);
  }

  const modeKey = resolved.id === 'csv' || resolved.id === 'tsv' ? `:${csvMode}:${csvPalette}` : '';
  const cacheKey = `${resolved.id}${modeKey}:${getContentCacheKey(rawCode)}`;
  const cached = highlightedCodeInnerCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const tree = resolved.language.parser.parse(rawCode);
  let out = '';
  let cursor = 0;

  highlightTree(tree, codeHtmlHighlighter, (from, to, classes) => {
    if (from > cursor) {
      out += escapeHtmlText(rawCode.slice(cursor, from));
    }
    if (to > from) {
      const slice = escapeHtmlText(rawCode.slice(from, to));
      out += classes ? `<span class="${classes}">${slice}</span>` : slice;
    }
    cursor = to;
  });

  if (cursor < rawCode.length) {
    out += escapeHtmlText(rawCode.slice(cursor));
  }

  setBoundedCodeCache(cacheKey, out);
  return out;
}

const COPY_BUTTON_SVG =
  '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';

/**
 * Transforms `<pre><code>` blocks produced by `marked.parse` into clean `.md-code-block`
 * containers featuring syntax-highlighted tokens (if grammar is loaded), an unboxed language header,
 * and (when interactive) a Copy button.
 */
export function transformRenderedCodeBlocksHtml(
  html: string,
  options: {
    interactive?: boolean;
    csvHighlightMode?: CsvHighlightMode;
    csvColorPalette?: CsvColorPalette;
  } = {}
): string {
  if (!html || !html.includes('<pre>')) {
    return html;
  }

  const interactive = Boolean(options.interactive);
  const csvHighlightMode = options.csvHighlightMode || 'columns-and-header';
  const csvColorPalette: CsvColorPalette =
    options.csvColorPalette === 'theme' ? 'theme' : 'rainbow';
  const preBlockRegex = /<pre><code(?:\s+class="([^"]*)")?>([\s\S]*?)<\/code><\/pre>/g;

  return html.replace(preBlockRegex, (_, rawClassAttr: string | undefined, innerHtml: string) => {
    const classTokens = (rawClassAttr || '').split(/\s+/).filter(Boolean);
    const langClass = classTokens.find((c) => c.startsWith('language-')) || '';
    const rawInfo = langClass ? langClass.slice('language-'.length) : '';
    const resolved = resolveCodeLanguage(rawInfo, { csvHighlightMode, csvColorPalette });

    const rawCode = decodeHtmlEntities(innerHtml);
    const highlightedInner = highlightCodeToHtml(rawCode, resolved.id, {
      csvHighlightMode,
      csvColorPalette,
    });
    const escapedLangLabel = escapeHtmlText(resolved.label);
    const escapedLangId = escapeHtmlText(resolved.id);
    const codeClassAttr = langClass
      ? `language-${escapedLangId} md-highlighted-code`
      : 'md-highlighted-code';

    const copyBtnHtml = interactive
      ? `<button type="button" class="md-code-copy-btn" data-copy-code="true" aria-label="Copy ${escapedLangLabel} code">${COPY_BUTTON_SVG}<span class="md-code-copy-label">Copy</span></button>`
      : '';

    return `<div class="md-code-block" data-code-lang="${escapedLangId}"><div class="md-code-block-header"><span class="md-code-block-lang">${escapedLangLabel}</span>${copyBtnHtml}</div><pre><code class="${codeClassAttr}">${highlightedInner}</code></pre></div>`;
  });
}
