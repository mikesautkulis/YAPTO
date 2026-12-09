import { cssLanguage } from '@codemirror/lang-css';
import { htmlLanguage } from '@codemirror/lang-html';
import {
  javascriptLanguage,
  jsxLanguage,
  tsxLanguage,
  typescriptLanguage,
} from '@codemirror/lang-javascript';
import { jsonLanguage } from '@codemirror/lang-json';
import { pythonLanguage } from '@codemirror/lang-python';
import { MSSQL, MySQL, PLSQL, PostgreSQL, SQLite } from '@codemirror/lang-sql';
import { xmlLanguage } from '@codemirror/lang-xml';
import { yamlLanguage } from '@codemirror/lang-yaml';
import { Language, StreamLanguage } from '@codemirror/language';
import { csharp } from '@codemirror/legacy-modes/mode/clike';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { tagHighlighter, highlightTree, tags } from '@lezer/highlight';
import { arcadeLanguage } from './arcadeLanguage';
import { getContentCacheKey } from './contentDigest';

const bashLanguage = StreamLanguage.define(shell);
const powerShellLanguage = StreamLanguage.define(powerShell);
const csharpLanguage = StreamLanguage.define(csharp);

export interface SupportedLanguageEntry {
  id: string;
  label: string;
  aliases: readonly string[];
  language: Language;
  aliasDisplayLabels?: Record<string, string>;
}

const LANGUAGE_ENTRIES: readonly SupportedLanguageEntry[] = [
  {
    id: 'arcade',
    label: 'Arcade',
    aliases: ['arcade', 'arcgis-arcade'],
    language: arcadeLanguage,
  },
  {
    id: 'python',
    label: 'Python',
    aliases: ['python', 'py', 'py3', 'arcpy'],
    language: pythonLanguage,
    aliasDisplayLabels: { arcpy: 'ArcPy' },
  },
  {
    id: 'sql',
    label: 'SQL',
    aliases: ['sql', 'arcgis-sql'],
    language: PostgreSQL.language,
  },
  {
    id: 'postgresql',
    label: 'PostgreSQL',
    aliases: ['postgres', 'postgresql', 'pgsql'],
    language: PostgreSQL.language,
  },
  {
    id: 'sqlite',
    label: 'SQLite',
    aliases: ['sqlite'],
    language: SQLite.language,
  },
  {
    id: 'tsql',
    label: 'T-SQL',
    aliases: ['tsql', 'mssql'],
    language: MSSQL.language,
  },
  {
    id: 'mysql',
    label: 'MySQL',
    aliases: ['mysql'],
    language: MySQL.language,
  },
  {
    id: 'plsql',
    label: 'PL/SQL',
    aliases: ['plsql'],
    language: PLSQL.language,
  },
  {
    id: 'json',
    label: 'JSON',
    aliases: ['json', 'json5', 'jsonc', 'geojson', 'topojson'],
    language: jsonLanguage,
    aliasDisplayLabels: {
      geojson: 'GeoJSON',
      topojson: 'TopoJSON',
      json5: 'JSON5',
      jsonc: 'JSONC',
    },
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    aliases: ['javascript', 'js', 'mjs', 'cjs', 'esri-js'],
    language: javascriptLanguage,
    aliasDisplayLabels: { 'esri-js': 'ArcGIS JS' },
  },
  {
    id: 'jsx',
    label: 'JSX',
    aliases: ['jsx'],
    language: jsxLanguage,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    aliases: ['typescript', 'ts'],
    language: typescriptLanguage,
  },
  {
    id: 'tsx',
    label: 'TSX',
    aliases: ['tsx'],
    language: tsxLanguage,
  },
  {
    id: 'html',
    label: 'HTML',
    aliases: ['html', 'htm'],
    language: htmlLanguage,
  },
  {
    id: 'xml',
    label: 'XML',
    aliases: ['xml', 'kml', 'gml', 'sld', 'svg', 'xaml'],
    language: xmlLanguage,
    aliasDisplayLabels: {
      kml: 'KML',
      gml: 'GML',
      sld: 'SLD',
      svg: 'SVG',
      xaml: 'XAML',
    },
  },
  {
    id: 'css',
    label: 'CSS',
    aliases: ['css', 'scss', 'less'],
    language: cssLanguage,
    aliasDisplayLabels: { scss: 'SCSS', less: 'Less' },
  },
  {
    id: 'yaml',
    label: 'YAML',
    aliases: ['yaml', 'yml'],
    language: yamlLanguage,
  },
  {
    id: 'bash',
    label: 'Bash',
    aliases: ['bash', 'sh', 'shell', 'zsh', 'console'],
    language: bashLanguage,
    aliasDisplayLabels: { shell: 'Shell', sh: 'Shell', zsh: 'Zsh', console: 'Console' },
  },
  {
    id: 'powershell',
    label: 'PowerShell',
    aliases: ['powershell', 'ps1', 'pwsh'],
    language: powerShellLanguage,
  },
  {
    id: 'csharp',
    label: 'C#',
    aliases: ['csharp', 'cs', 'c#', 'dotnet'],
    language: csharpLanguage,
  },
];

const aliasLookupMap = new Map<string, { id: string; label: string; language: Language }>();

for (const entry of LANGUAGE_ENTRIES) {
  for (const alias of entry.aliases) {
    const key = alias.toLowerCase();
    aliasLookupMap.set(key, {
      id: key === 'geojson' || key === 'topojson' ? key : entry.id,
      label: entry.aliasDisplayLabels?.[key] || entry.label,
      language: entry.language,
    });
  }
}

export function resolveCodeMirrorCodeLanguage(info: string): Language | null {
  return resolveCodeLanguage(info).language;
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

export function resolveCodeLanguage(rawInfo?: string): ResolvedCodeLanguage {
  const token = normalizeCodeInfoToken(rawInfo);
  if (!token) {
    return { id: 'text', label: 'text', language: null };
  }
  const hit = aliasLookupMap.get(token);
  if (hit) {
    return hit;
  }
  return { id: token, label: token, language: null };
}

export const codeHtmlHighlighter = tagHighlighter([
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
const MAX_CODE_BLOCK_HTML_CACHE = 200;
const highlightedCodeInnerCache = new Map<string, string>();

function setBoundedCodeCache(key: string, html: string): void {
  if (highlightedCodeInnerCache.size >= MAX_CODE_BLOCK_HTML_CACHE) {
    const oldest = highlightedCodeInnerCache.keys().next().value;
    if (oldest !== undefined) highlightedCodeInnerCache.delete(oldest);
  }
  highlightedCodeInnerCache.set(key, html);
}

/**
 * Renders syntax-highlighted inner HTML (`<span class="tok-...">`) for plain-text code.
 */
export function highlightCodeToHtml(rawCode: string, rawInfo?: string): string {
  const resolved = resolveCodeLanguage(rawInfo);
  if (!rawCode) return '';
  if (!resolved.language || rawCode.length > MAX_HIGHLIGHTED_CODE_CHARS) {
    return escapeHtmlText(rawCode);
  }

  const cacheKey = `${resolved.id}:${getContentCacheKey(rawCode)}`;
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
 * containers featuring syntax-highlighted tokens, an unboxed language header, and (when
 * interactive) a Copy button.
 */
export function transformRenderedCodeBlocksHtml(
  html: string,
  options: { interactive?: boolean } = {}
): string {
  if (!html || !html.includes('<pre>')) {
    return html;
  }

  const interactive = Boolean(options.interactive);
  const preBlockRegex = /<pre><code(?:\s+class="([^"]*)")?>([\s\S]*?)<\/code><\/pre>/g;

  return html.replace(preBlockRegex, (_, rawClassAttr: string | undefined, innerHtml: string) => {
    const classTokens = (rawClassAttr || '').split(/\s+/).filter(Boolean);
    const langClass = classTokens.find((c) => c.startsWith('language-')) || '';
    const rawInfo = langClass ? langClass.slice('language-'.length) : '';
    const resolved = resolveCodeLanguage(rawInfo);

    const rawCode = decodeHtmlEntities(innerHtml);
    const highlightedInner = highlightCodeToHtml(rawCode, resolved.id);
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
