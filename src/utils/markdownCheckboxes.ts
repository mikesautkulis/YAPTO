import type { NoteFile } from '../types';

export type MarkdownCheckboxMarker = ' ' | 'x' | '-' | '>' | '<' | '/';

export type MarkdownCheckboxStateKey =
  'unchecked' | 'checked' | 'in-progress' | 'deferred' | 'scheduled' | 'cancelled';

export interface MarkdownCheckboxStateMeta {
  marker: MarkdownCheckboxMarker;
  stateKey: MarkdownCheckboxStateKey;
  label: string;
  token: string;
  accentColor: string;
  bgTint: string;
  borderTint: string;
}

export const MARKDOWN_CHECKBOX_STATES: readonly MarkdownCheckboxStateMeta[] = [
  {
    marker: ' ',
    stateKey: 'unchecked',
    label: 'Unchecked',
    token: '[ ]',
    accentColor: '#64748b',
    bgTint: 'rgba(100, 116, 139, 0.10)',
    borderTint: 'rgba(100, 116, 139, 0.38)',
  },
  {
    marker: 'x',
    stateKey: 'checked',
    label: 'Done',
    token: '[x]',
    accentColor: '#10b981',
    bgTint: 'rgba(16, 185, 129, 0.14)',
    borderTint: 'rgba(16, 185, 129, 0.45)',
  },
  {
    marker: '/',
    stateKey: 'in-progress',
    label: 'In progress',
    token: '[/]',
    accentColor: '#6366f1',
    bgTint: 'rgba(99, 102, 241, 0.16)',
    borderTint: 'rgba(99, 102, 241, 0.48)',
  },
  {
    marker: '>',
    stateKey: 'deferred',
    label: 'Deferred',
    token: '[>]',
    accentColor: '#f59e0b',
    bgTint: 'rgba(245, 158, 11, 0.16)',
    borderTint: 'rgba(245, 158, 11, 0.48)',
  },
  {
    marker: '<',
    stateKey: 'scheduled',
    label: 'Scheduled',
    token: '[<]',
    accentColor: '#0ea5e9',
    bgTint: 'rgba(14, 165, 233, 0.16)',
    borderTint: 'rgba(14, 165, 233, 0.48)',
  },
  {
    marker: '-',
    stateKey: 'cancelled',
    label: 'Cancelled',
    token: '[-]',
    accentColor: '#f43f5e',
    bgTint: 'rgba(244, 63, 94, 0.14)',
    borderTint: 'rgba(244, 63, 94, 0.42)',
  },
];

export type CheckboxAdmonitionSymbol = '!' | '*' | '?' | '"';

export interface CheckboxAdmonitionMeta {
  symbol: CheckboxAdmonitionSymbol;
  key: 'important' | 'priority' | 'question' | 'quote';
  label: string;
}

export const CHECKBOX_ADMONITIONS: readonly CheckboxAdmonitionMeta[] = [
  { symbol: '!', key: 'important', label: 'Important' },
  { symbol: '*', key: 'priority', label: 'Priority' },
  { symbol: '?', key: 'question', label: 'Question' },
  { symbol: '"', key: 'quote', label: 'Quote' },
];

const ADMONITION_BY_SYMBOL = new Map<CheckboxAdmonitionSymbol, CheckboxAdmonitionMeta>(
  CHECKBOX_ADMONITIONS.map((a) => [a.symbol, a])
);

const ADMONITION_BY_KEY = new Map<CheckboxAdmonitionMeta['key'], CheckboxAdmonitionMeta>(
  CHECKBOX_ADMONITIONS.map((a) => [a.key, a])
);

export function getCheckboxAdmonitionMeta(rawSymbol: string): CheckboxAdmonitionMeta | null {
  const normalized = rawSymbol === '&quot;' ? '"' : rawSymbol;
  return ADMONITION_BY_SYMBOL.get(normalized as CheckboxAdmonitionSymbol) ?? null;
}

function getCheckboxAdmonitionByKey(key: string): CheckboxAdmonitionMeta | null {
  return ADMONITION_BY_KEY.get(key as CheckboxAdmonitionMeta['key']) ?? null;
}

export function matchCheckboxBodyAdmonition(
  body: string
): { symbol: CheckboxAdmonitionSymbol; meta: CheckboxAdmonitionMeta } | null {
  if (!body) return null;
  const match = body.match(/^([!*?"])(?=\s|$)/);
  if (!match) return null;
  const symbol = match[1] as CheckboxAdmonitionSymbol;
  const meta = ADMONITION_BY_SYMBOL.get(symbol);
  return meta ? { symbol, meta } : null;
}

const BULLET_ADMONITION_LINE_REGEX = /^(\s*)((?:[-*+]|\d+[.)])\s+)([!*?"])(?=\s|$)([ \t]*)(.*)$/;

export interface ParsedBulletAdmonitionLine {
  indent: string;
  listPrefix: string;
  symbol: CheckboxAdmonitionSymbol;
  meta: CheckboxAdmonitionMeta;
  separator: string;
  body: string;
}

export function matchBulletAdmonitionLine(line: string): ParsedBulletAdmonitionLine | null {
  if (!line || CHECKBOX_LINE_REGEX.test(line)) return null;
  const match = line.match(BULLET_ADMONITION_LINE_REGEX);
  if (!match) return null;
  const [, indent, listPrefix, rawSymbol, separator, body] = match;
  const symbol = rawSymbol as CheckboxAdmonitionSymbol;
  const meta = ADMONITION_BY_SYMBOL.get(symbol);
  if (!meta) return null;
  return {
    indent,
    listPrefix,
    symbol,
    meta,
    separator,
    body,
  };
}

const STATE_BY_MARKER = new Map<MarkdownCheckboxMarker, MarkdownCheckboxStateMeta>(
  MARKDOWN_CHECKBOX_STATES.map((s) => [s.marker, s])
);

const STATE_BY_KEY = new Map<string, MarkdownCheckboxStateMeta>(
  MARKDOWN_CHECKBOX_STATES.map((s) => [s.stateKey, s])
);

export const ROLLOVER_CONFIGURABLE_CHECKBOX_STATES: readonly MarkdownCheckboxStateMeta[] =
  MARKDOWN_CHECKBOX_STATES.filter((s) => s.marker !== 'x');

export const DEFAULT_ROLLOVER_CHECKBOX_STATES: readonly MarkdownCheckboxMarker[] = [' ', '>', '/'];

export const DEFAULT_PRESERVED_ROLLOVER_STATES: readonly MarkdownCheckboxMarker[] = ['/'];

const VALID_ROLLOVER_MARKER_SET = new Set<MarkdownCheckboxMarker>(
  ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.map((s) => s.marker)
);

const DEFAULT_PRESERVED_ROLLOVER_MARKER_SET = new Set<MarkdownCheckboxMarker>(
  DEFAULT_PRESERVED_ROLLOVER_STATES
);

export function sanitizeRolloverCheckboxStates(rawStates: unknown): MarkdownCheckboxMarker[] {
  if (!Array.isArray(rawStates)) {
    return [...DEFAULT_ROLLOVER_CHECKBOX_STATES];
  }
  const seen = new Set<MarkdownCheckboxMarker>();
  const cleaned: MarkdownCheckboxMarker[] = [];
  for (const item of rawStates) {
    if (typeof item === 'string' && VALID_ROLLOVER_MARKER_SET.has(item as MarkdownCheckboxMarker)) {
      const m = item as MarkdownCheckboxMarker;
      if (!seen.has(m)) {
        seen.add(m);
        cleaned.push(m);
      }
    }
  }
  return cleaned;
}

export function sanitizePreservedRolloverStates(rawStates: unknown): MarkdownCheckboxMarker[] {
  if (!Array.isArray(rawStates)) {
    return [...DEFAULT_PRESERVED_ROLLOVER_STATES];
  }
  const seen = new Set<MarkdownCheckboxMarker>();
  const cleaned: MarkdownCheckboxMarker[] = [];
  for (const item of rawStates) {
    if (typeof item === 'string' && VALID_ROLLOVER_MARKER_SET.has(item as MarkdownCheckboxMarker)) {
      const m = item as MarkdownCheckboxMarker;
      if (!seen.has(m)) {
        seen.add(m);
        cleaned.push(m);
      }
    }
  }
  return cleaned;
}

export function getEffectiveRolloverMarkerSet(settings?: {
  rolloverCheckboxStates?: MarkdownCheckboxMarker[];
}): Set<MarkdownCheckboxMarker> {
  if (Array.isArray(settings?.rolloverCheckboxStates)) {
    return new Set(sanitizeRolloverCheckboxStates(settings.rolloverCheckboxStates));
  }
  return new Set(DEFAULT_ROLLOVER_CHECKBOX_STATES);
}

export function getEffectivePreservedRolloverMarkerSet(settings?: {
  rolloverPreserveStates?: MarkdownCheckboxMarker[];
}): Set<MarkdownCheckboxMarker> {
  if (Array.isArray(settings?.rolloverPreserveStates)) {
    return new Set(sanitizePreservedRolloverStates(settings.rolloverPreserveStates));
  }
  return new Set(DEFAULT_PRESERVED_ROLLOVER_STATES);
}

export function shouldPreservePastLineOnRollover(
  marker: MarkdownCheckboxMarker,
  preservedSet: Set<MarkdownCheckboxMarker> = DEFAULT_PRESERVED_ROLLOVER_MARKER_SET
): boolean {
  return preservedSet.has(marker);
}

const CHECKBOX_LINE_REGEX = /^(\s*)((?:[-*+]|\d+[.)])\s+)(\[([ xX\-><\/])\])([ \t]*)(.*)$/;

function normalizeCheckboxMarker(rawChar: string): MarkdownCheckboxMarker | null {
  if (!rawChar || rawChar.length !== 1) return null;
  if (rawChar === 'X') return 'x';
  return STATE_BY_MARKER.has(rawChar as MarkdownCheckboxMarker)
    ? (rawChar as MarkdownCheckboxMarker)
    : null;
}

export function getCheckboxStateMeta(marker: string): MarkdownCheckboxStateMeta {
  const normalized = normalizeCheckboxMarker(marker) ?? ' ';
  return STATE_BY_MARKER.get(normalized)!;
}

export function getCheckboxStateByKey(stateKey: string): MarkdownCheckboxStateMeta | null {
  return STATE_BY_KEY.get(stateKey) ?? null;
}

export interface ParsedCheckboxLine {
  indent: string;
  listPrefix: string;
  bracketToken: string;
  rawMarker: string;
  marker: MarkdownCheckboxMarker;
  separator: string;
  body: string;
  fullPrefixLenAfterIndent: number;
  meta: MarkdownCheckboxStateMeta;
}

export function matchMarkdownCheckboxLine(line: string): ParsedCheckboxLine | null {
  const match = line.match(CHECKBOX_LINE_REGEX);
  if (!match) return null;
  const [, indent, listPrefix, bracketToken, rawMarker, separator, body] = match;
  const marker = normalizeCheckboxMarker(rawMarker);
  if (!marker) return null;
  return {
    indent,
    listPrefix,
    bracketToken,
    rawMarker,
    marker,
    separator,
    body,
    fullPrefixLenAfterIndent: listPrefix.length + bracketToken.length + separator.length,
    meta: getCheckboxStateMeta(marker),
  };
}

export function getCheckboxIconSvg(marker: MarkdownCheckboxMarker, size: number = 14): string {
  const common = `width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  switch (marker) {
    case ' ':
      return `<svg ${common}><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3" /></svg>`;
    case 'x':
      return `<svg ${common}><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3" /><path d="M5.1 8.2l2 2 3.8-4.2" /></svg>`;
    case '-':
      return `<svg ${common}><path d="M4.2 8h7.6" /></svg>`;
    case '>':
      return `<svg ${common}><path d="M4 8h7.2" /><path d="M8.4 4.8L11.6 8l-3.2 3.2" /></svg>`;
    case '<':
      return `<svg ${common}><path d="M12 8H4.8" /><path d="M7.6 4.8L4.4 8l3.2 3.2" /></svg>`;
    case '/':
      return `<svg ${common}><circle cx="8" cy="8" r="5.5" /><path d="M8 2.5A5.5 5.5 0 0 1 8 13.5Z" fill="currentColor" stroke="none" /></svg>`;
    default:
      return `<svg ${common}><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3" /></svg>`;
  }
}

const MENU_DOTS_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3.5" cy="8" r="1.35"/><circle cx="8" cy="8" r="1.35"/><circle cx="12.5" cy="8" r="1.35"/></svg>`;

/**
 * Rewrites custom checkbox lines (`[-]`, `[>]`, `[<]`, `[/]`)
 * outside fenced code blocks into standard GFM `[ ] YAPTOCHK_<stateKey>_ ` sentinels so
 * `marked` preserves nested lists, ordered lists, bold/italic, wiki links, and `#tags`.
 */
export function preprocessMarkdownCheckboxesForMarked(markdown: string): string {
  if (!markdown) return markdown;
  if (!markdown.includes('[') && !/^\s*(?:[-*+]|\d+[.)])\s+[!*?"]/m.test(markdown)) {
    return markdown;
  }
  const lines = markdown.split('\n');
  const out: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const trimmedStart = line.trimStart();
    if (!inFence) {
      const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          out.push(line);
          continue;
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
      out.push(line);
      continue;
    }

    const parsed = matchMarkdownCheckboxLine(line);
    if (parsed && parsed.marker !== ' ' && parsed.marker !== 'x') {
      const suffix = parsed.body ? ` ${parsed.body}` : '';
      out.push(
        `${parsed.indent}${parsed.listPrefix}[ ] YAPTOCHK_${parsed.meta.stateKey}_${suffix}`
      );
      continue;
    }

    const bulletAdmonition = !parsed ? matchBulletAdmonitionLine(line) : null;
    if (bulletAdmonition) {
      const suffix = bulletAdmonition.body
        ? `${bulletAdmonition.separator || ' '}${bulletAdmonition.body}`
        : '';
      out.push(
        `${bulletAdmonition.indent}${bulletAdmonition.listPrefix}YAPTOBULADM_${bulletAdmonition.meta.key}_${suffix}`
      );
      continue;
    }

    out.push(line);
  }

  return out.join('\n');
}

function appendClassesToLiAttrs(attrs: string, extraClasses: string): string {
  const cleanAttrs = (attrs || '').trim();
  if (/class=["']([^"']*)["']/i.test(cleanAttrs)) {
    return (
      ' ' +
      cleanAttrs.replace(/class=["']([^"']*)["']/i, (_m, existing: string) => {
        return `class="${existing} ${extraClasses}"`;
      })
    );
  }
  return cleanAttrs ? ` ${cleanAttrs} class="${extraClasses}"` : ` class="${extraClasses}"`;
}

/**
 * Post-processes `marked`-generated HTML to render both standard (`[ ]`, `[x]`) and
 * extended checkbox states with semantic classes, crisp icons, task-index hooks, and
 * subtle inline styling for leading admonition tokens (`!`, `*`, `?`, `"`) on both
 * checkboxes and regular bullet / numbered list items.
 */
export function transformRenderedTaskListHtml(
  html: string,
  options: { interactive: boolean }
): string {
  if (!html || (!html.includes('<input') && !html.includes('YAPTOBULADM_'))) return html;

  let taskIndex = 0;
  const checkboxPattern =
    /<li([^>]*)>(\s*(?:<p>)?\s*)<input\b([^>]*type=["']?checkbox["']?[^>]*)>(?:\s*YAPTOCHK_([a-z-]+)_[ \t]*)?(?:([ \t]*)(&quot;|[!*?"])(?=\s|<|$))?/gi;

  let transformed = html.replace(
    checkboxPattern,
    (
      _full,
      liAttrs: string,
      leadGap: string,
      inputAttrs: string,
      customStateKey?: string,
      admSpace?: string,
      rawAdmonition?: string
    ) => {
      const idx = taskIndex++;
      const customMeta = customStateKey ? getCheckboxStateByKey(customStateKey) : null;
      const admMeta = rawAdmonition ? getCheckboxAdmonitionMeta(rawAdmonition) : null;
      const admHtml = admMeta
        ? `<span class="task-admonition task-admonition-${admMeta.key}" title="${admMeta.label} (${admMeta.symbol === '"' ? '&quot;' : admMeta.symbol})" aria-label="${admMeta.label} admonition">${rawAdmonition}</span>`
        : '';

      if (customMeta) {
        const nextLiAttrs = appendClassesToLiAttrs(
          liAttrs,
          `task-list-item task-state-${customMeta.stateKey}`
        );
        const iconSvg = getCheckboxIconSvg(customMeta.marker, 14);
        const controlMarkup = options.interactive
          ? `<span class="task-control-group"><button type="button" class="task-state-btn task-state-btn-${customMeta.stateKey}" data-task-index="${idx}" data-task-state="${customMeta.stateKey}" title="${customMeta.label} (${customMeta.token}) — Click to change status" aria-label="${customMeta.label} task">${iconSvg}</button></span>`
          : `<span class="task-state-badge task-state-btn-${customMeta.stateKey}" aria-label="${customMeta.label}">${iconSvg}</span>`;

        return `<li${nextLiAttrs}>${leadGap}${controlMarkup} ${admHtml}`;
      }

      const isChecked = /\bchecked\b/i.test(inputAttrs);
      const stdMeta = getCheckboxStateMeta(isChecked ? 'x' : ' ');
      const nextLiAttrs = appendClassesToLiAttrs(
        liAttrs,
        `task-list-item task-state-${stdMeta.stateKey}`
      );
      const checkboxInput = `<input type="checkbox"${isChecked ? ' checked' : ''}${
        options.interactive ? '' : ' disabled'
      } class="task-checkbox${options.interactive ? ' cursor-pointer' : ''}" data-task-index="${idx}" data-task-state="${stdMeta.stateKey}" aria-label="${stdMeta.label} task">`;

      if (!options.interactive) {
        return `<li${nextLiAttrs}>${leadGap}${checkboxInput}${admHtml ? `${admSpace || ' '}${admHtml}` : ''}`;
      }

      const menuTrigger = `<button type="button" class="task-state-menu-trigger" data-task-menu-index="${idx}" data-task-state="${stdMeta.stateKey}" title="Set checkbox status" aria-label="Set checkbox status">${MENU_DOTS_SVG}</button>`;
      return `<li${nextLiAttrs}>${leadGap}<span class="task-control-group"><span class="task-checkbox-hitarea">${checkboxInput}</span>${menuTrigger}</span>${admHtml ? `${admSpace || ' '}${admHtml}` : ''}`;
    }
  );

  if (transformed.includes('YAPTOBULADM_')) {
    transformed = transformed.replace(
      /YAPTOBULADM_(important|priority|question|quote)_(?=\s|<|$)/gi,
      (_full, admKey: string) => {
        const admMeta = getCheckboxAdmonitionByKey(admKey.toLowerCase());
        if (!admMeta) return _full;
        const symbolHtml = admMeta.symbol === '"' ? '&quot;' : admMeta.symbol;
        return `<span class="task-admonition task-admonition-${admMeta.key}" title="${admMeta.label} (${symbolHtml})" aria-label="${admMeta.label} admonition">${symbolHtml}</span>`;
      }
    );
  }

  return transformed;
}

export interface CheckboxTargetLike {
  tagName?: string;
  type?: string;
  closest?: (selector: string) => CheckboxTargetLike | null;
  querySelector?: (selector: string) => CheckboxTargetLike | null;
  getAttribute?: (name: string) => string | null;
}

/**
 * Resolves the interactive standard checkbox element ONLY when clicking directly
 * on the checkbox input or within its dedicated `.task-checkbox-hitarea` wrapper.
 * Task item text, blank row space, links, and status buttons return `null`.
 */
export function resolveInteractiveTaskCheckboxTarget(
  target: CheckboxTargetLike | null | undefined
): CheckboxTargetLike | null {
  if (!target) return null;
  if (target.closest?.('a, button, .task-state-menu-trigger, .task-state-btn')) {
    return null;
  }

  const isDirectCheckbox = target.tagName === 'INPUT' && target.type === 'checkbox';
  if (isDirectCheckbox) {
    return target;
  }

  const hitArea = target.closest?.('.task-checkbox-hitarea');
  if (!hitArea) {
    return null;
  }

  return (
    hitArea.querySelector?.('input.task-checkbox[type="checkbox"], input[type="checkbox"]') ?? null
  );
}

/**
 * Updates the N-th Markdown checkbox line in `content` to `nextMarker` and returns updated content.
 */
export function updateNthCheckboxStateInContent(
  content: string,
  targetTaskIndex: number,
  nextMarker: MarkdownCheckboxMarker
): { updatedContent: string; changed: boolean } {
  if (targetTaskIndex < 0 || !content) {
    return { updatedContent: content, changed: false };
  }

  const lines = content.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let currentIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedStart = line.trimStart();
    if (!inFence) {
      const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          continue;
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
      continue;
    }

    const parsed = matchMarkdownCheckboxLine(line);
    if (!parsed) continue;

    if (currentIdx === targetTaskIndex) {
      if (parsed.marker === nextMarker) {
        return { updatedContent: content, changed: false };
      }
      const sep = parsed.separator || (parsed.body ? ' ' : '');
      lines[i] = `${parsed.indent}${parsed.listPrefix}[${nextMarker}]${sep}${parsed.body}`;
      return { updatedContent: lines.join('\n'), changed: true };
    }
    currentIdx++;
  }

  return { updatedContent: content, changed: false };
}

/**
 * Toggles, swaps, or clears the leading admonition (`!`, `*`, `?`, `"`) on a single
 * Markdown checkbox line. Returns `null` if the line is not a checkbox line.
 */
export function toggleAdmonitionOnCheckboxLine(
  line: string,
  targetSymbol: CheckboxAdmonitionSymbol
): string | null {
  const parsed = matchMarkdownCheckboxLine(line);
  if (!parsed) return null;

  const existingAdm = matchCheckboxBodyAdmonition(parsed.body);
  const sep = parsed.separator || ' ';
  let nextBody: string;
  if (existingAdm) {
    const afterAdm = parsed.body.slice(existingAdm.symbol.length).replace(/^[ \t]+/, '');
    if (existingAdm.symbol === targetSymbol) {
      nextBody = afterAdm;
    } else {
      nextBody = afterAdm.length > 0 ? `${targetSymbol} ${afterAdm}` : targetSymbol;
    }
  } else {
    const cleanBody = parsed.body.replace(/^[ \t]+/, '');
    nextBody = cleanBody.length > 0 ? `${targetSymbol} ${cleanBody}` : targetSymbol;
  }
  return `${parsed.indent}${parsed.listPrefix}${parsed.bracketToken}${nextBody ? `${sep}${nextBody}` : ' '}`;
}

/**
 * Toggles, swaps, or clears the leading admonition (`!`, `*`, `?`, `"`) on the N-th
 * Markdown checkbox line in `content`.
 */
export function updateNthTaskAdmonitionInContent(
  content: string,
  targetTaskIndex: number,
  targetSymbol: CheckboxAdmonitionSymbol
): { updatedContent: string; changed: boolean } {
  if (targetTaskIndex < 0 || !content) {
    return { updatedContent: content, changed: false };
  }

  const lines = content.split('\n');
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let currentIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedStart = line.trimStart();
    if (!inFence) {
      const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          continue;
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
      continue;
    }

    const parsed = matchMarkdownCheckboxLine(line);
    if (!parsed) continue;

    if (currentIdx === targetTaskIndex) {
      const nextLine = toggleAdmonitionOnCheckboxLine(line, targetSymbol);
      if (nextLine === null || nextLine === line) {
        return { updatedContent: content, changed: false };
      }
      lines[i] = nextLine;
      return { updatedContent: lines.join('\n'), changed: true };
    }
    currentIdx++;
  }

  return { updatedContent: content, changed: false };
}

const LEGACY_CHECKBOX_LINE_REGEX = /^(\s*)((?:[-*+]|\d+[.)])\s+)(\[([!*?"])\])([ \t]*)(.*)$/;

/**
 * Migrates removed checkbox markers (`[!]`, `[*]`, `[?]`, `["]`) outside fenced code blocks
 * into standard unchecked `[ ]` tasks with the marker preserved as a leading admonition
 * right after the checkbox (e.g. `- [!] Pay rent` -> `- [ ] ! Pay rent`).
 */
export function migrateLegacyCheckboxMarkersInMarkdown(content: string): {
  updatedContent: string;
  changed: boolean;
  convertedCount: number;
} {
  if (!content || !/\[[!*?"]\]/.test(content)) {
    return { updatedContent: content, changed: false, convertedCount: 0 };
  }

  const lineEnding = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let convertedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedStart = line.trimStart();

    if (!inFence) {
      const fenceOpen = trimmedStart.match(/^(`{3,}|~{3,})(.*)$/);
      if (fenceOpen) {
        const marker = fenceOpen[1];
        const info = fenceOpen[2] || '';
        if (!(marker[0] === '`' && info.includes('`'))) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          continue;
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
      continue;
    }

    const legacyMatch = line.match(LEGACY_CHECKBOX_LINE_REGEX);
    if (!legacyMatch) continue;

    const [, indent, listPrefix, _bracketToken, legacyMarker, _separator, body] = legacyMatch;
    const trimmedBody = body.trimStart();
    const alreadyHasLeadingAdmonition =
      trimmedBody === legacyMarker ||
      trimmedBody.startsWith(`${legacyMarker} `) ||
      trimmedBody.startsWith(`${legacyMarker}\t`);

    if (alreadyHasLeadingAdmonition) {
      lines[i] = `${indent}${listPrefix}[ ] ${trimmedBody}`;
    } else if (trimmedBody.length > 0) {
      lines[i] = `${indent}${listPrefix}[ ] ${legacyMarker} ${trimmedBody}`;
    } else {
      lines[i] = `${indent}${listPrefix}[ ] ${legacyMarker}`;
    }
    convertedCount++;
  }

  if (convertedCount === 0) {
    return { updatedContent: content, changed: false, convertedCount: 0 };
  }

  return {
    updatedContent: lines.join(lineEnding),
    changed: true,
    convertedCount,
  };
}

/**
 * Runs legacy checkbox migration across Markdown notes (excluding `todo.txt`, `done.txt`,
 * and other `.txt` files).
 */
export function migrateLegacyCheckboxMarkersInNotes(
  notes: NoteFile[],
  shouldSkipNote?: (note: NoteFile) => boolean
): { notes: NoteFile[]; migratedCount: number; convertedLines: number } {
  let migratedCount = 0;
  let convertedLines = 0;
  const now = Date.now();

  const nextNotes = notes.map((note) => {
    if (note.isTodo || /\.txt$/i.test(note.name) || shouldSkipNote?.(note)) {
      return note;
    }
    const { updatedContent, changed, convertedCount } = migrateLegacyCheckboxMarkersInMarkdown(
      note.content
    );
    if (!changed) {
      return note;
    }
    migratedCount++;
    convertedLines += convertedCount;
    return {
      ...note,
      content: updatedContent,
      modifiedAt: Math.max(note.modifiedAt || 0, now),
      syncStatus: 'modified' as const,
    };
  });

  return { notes: nextNotes, migratedCount, convertedLines };
}
