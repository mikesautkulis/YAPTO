import type { WorkspaceTemplate } from './templates';
import { buildStarterMarkdownTable } from './markdownTable';

export interface SlashCommandTrigger {
  from: number;
  to: number;
  query: string;
}

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  category: 'Block' | 'Task' | 'Table' | 'Date' | 'Template';
  keywords: string[];
  insertText?: string;
  cursorOffset?: number;
  action?: 'add-table-row' | 'cycle-table-align' | 'open-template-picker';
  template?: WorkspaceTemplate;
}

export interface SlashDocReader {
  length: number;
  line: (lineNumber1Based: number) => { text: string; from: number };
  lineAt: (pos: number) => { number: number; from: number; text: string };
}

const SLASH_TOKEN_ON_LINE_RE = /(?:^|\s)(\/([a-zA-Z0-9_-]{0,24}))$/;
const FENCE_LINE_RE = /^\s{0,3}(`{3,}|~{3,})/;

function isInsideFencedCodeBlock(textBeforeCursor: string): boolean {
  let openFenceChar: '`' | '~' | null = null;
  let openFenceLen = 0;

  const lines = textBeforeCursor.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    const match = lines[i].match(FENCE_LINE_RE);
    if (!match) continue;
    const marker = match[1];
    const ch = marker[0] as '`' | '~';
    if (!openFenceChar) {
      openFenceChar = ch;
      openFenceLen = marker.length;
    } else if (ch === openFenceChar && marker.length >= openFenceLen) {
      openFenceChar = null;
      openFenceLen = 0;
    }
  }
  return openFenceChar !== null;
}

export function detectSlashCommandTrigger(
  docText: string,
  cursorPos: number
): SlashCommandTrigger | null {
  if (cursorPos <= 0 || cursorPos > docText.length) return null;
  const lineStart = docText.lastIndexOf('\n', cursorPos - 1) + 1;
  const beforeOnLine = docText.slice(lineStart, cursorPos);

  const match = beforeOnLine.match(SLASH_TOKEN_ON_LINE_RE);
  if (!match) return null;

  const fullToken = match[1];
  const query = match[2] || '';
  const from = cursorPos - fullToken.length;

  const textBefore = docText.slice(0, from);
  if (isInsideFencedCodeBlock(textBefore)) return null;

  return {
    from,
    to: cursorPos,
    query: query.toLowerCase(),
  };
}

export function detectSlashCommandTriggerFromDoc(
  doc: SlashDocReader,
  cursorPos: number
): SlashCommandTrigger | null {
  if (cursorPos <= 0 || cursorPos > doc.length) return null;
  const activeLine = doc.lineAt(cursorPos);
  const relPos = cursorPos - activeLine.from;
  if (relPos <= 0) return null;

  const beforeOnLine = activeLine.text.slice(0, relPos);
  if (!beforeOnLine.includes('/')) return null;

  const match = beforeOnLine.match(SLASH_TOKEN_ON_LINE_RE);
  if (!match) return null;

  const fullToken = match[1];
  const query = match[2] || '';
  const from = cursorPos - fullToken.length;

  let openFenceChar: '`' | '~' | null = null;
  let openFenceLen = 0;
  for (let ln = 1; ln < activeLine.number; ln++) {
    const lineText = doc.line(ln).text;
    const fenceMatch = lineText.match(FENCE_LINE_RE);
    if (!fenceMatch) continue;
    const marker = fenceMatch[1];
    const ch = marker[0] as '`' | '~';
    if (!openFenceChar) {
      openFenceChar = ch;
      openFenceLen = marker.length;
    } else if (ch === openFenceChar && marker.length >= openFenceLen) {
      openFenceChar = null;
      openFenceLen = 0;
    }
  }
  if (openFenceChar !== null) return null;

  return {
    from,
    to: cursorPos,
    query: query.toLowerCase(),
  };
}

export function buildSlashCommandItems(options: {
  todayDate: string;
  isInsideTable?: boolean;
  templates?: WorkspaceTemplate[];
}): SlashCommandItem[] {
  const { todayDate, isInsideTable = false, templates = [] } = options;

  const items: SlashCommandItem[] = [];

  if (isInsideTable) {
    items.push(
      {
        id: 'table-add-row',
        label: 'Add Table Row',
        description: 'Insert an empty row below cursor',
        category: 'Table',
        keywords: ['row', 'table', 'insert', 'below'],
        action: 'add-table-row',
      },
      {
        id: 'table-cycle-align',
        label: 'Cycle Column Alignment',
        description: 'Switch none, left, center, right',
        category: 'Table',
        keywords: ['align', 'center', 'left', 'right', 'table'],
        action: 'cycle-table-align',
      }
    );
  }

  items.push(
    {
      id: 'h1',
      label: 'Heading 1',
      description: 'Large section title (#)',
      category: 'Block',
      keywords: ['h1', 'title', 'heading'],
      insertText: '# ',
    },
    {
      id: 'h2',
      label: 'Heading 2',
      description: 'Section heading (##)',
      category: 'Block',
      keywords: ['h2', 'heading', 'section'],
      insertText: '## ',
    },
    {
      id: 'h3',
      label: 'Heading 3',
      description: 'Subheading (###)',
      category: 'Block',
      keywords: ['h3', 'heading', 'sub'],
      insertText: '### ',
    },
    {
      id: 'todo',
      label: 'Checklist Item',
      description: 'Open Markdown task (- [ ])',
      category: 'Task',
      keywords: ['task', 'checkbox', 'todo', 'check'],
      insertText: '- [ ] ',
    },
    {
      id: 'admonition-important',
      label: 'Important Note',
      description: 'Inline admonition (!)',
      category: 'Task',
      keywords: ['important', 'alert', 'warn', 'admonition'],
      insertText: '- ! ',
    },
    {
      id: 'admonition-priority',
      label: 'Priority Item',
      description: 'Inline admonition (*)',
      category: 'Task',
      keywords: ['priority', 'star', 'admonition'],
      insertText: '- * ',
    },
    {
      id: 'admonition-question',
      label: 'Question',
      description: 'Inline admonition (?)',
      category: 'Task',
      keywords: ['question', 'ask', 'admonition'],
      insertText: '- ? ',
    },
    {
      id: 'admonition-quote',
      label: 'Quote Note',
      description: 'Inline quote bullet (")',
      category: 'Task',
      keywords: ['quote', 'note', 'admonition'],
      insertText: '- " ',
    },
    {
      id: 'table',
      label: 'Markdown Table',
      description: 'Insert 3-column table starter',
      category: 'Table',
      keywords: ['table', 'grid', 'columns', 'csv'],
      insertText: `${buildStarterMarkdownTable(3, 2)}\n`,
      cursorOffset: 2,
    },
    {
      id: 'today',
      label: "Today's Date",
      description: todayDate,
      category: 'Date',
      keywords: ['date', 'today', 'iso'],
      insertText: todayDate,
    },
    {
      id: 'code-block',
      label: 'Code Block',
      description: 'Fenced code block (```)',
      category: 'Block',
      keywords: ['code', 'fence', 'snippet', 'pre'],
      insertText: '```\n\n```',
      cursorOffset: 3,
    }
  );

  for (const tpl of templates.slice(0, 6)) {
    items.push({
      id: `tpl-${tpl.id}`,
      label: tpl.label,
      description: tpl.kind === 'snippet' ? 'Snippet' : 'Template',
      category: 'Template',
      keywords: ['template', 'snippet', tpl.name.toLowerCase()],
      template: tpl,
    });
  }

  items.push({
    id: 'template-picker',
    label: 'Browse Templates',
    description: 'Open all templates and snippets',
    category: 'Template',
    keywords: ['template', 'snippet', 'browse', 'insert'],
    action: 'open-template-picker',
  });

  return items;
}

export function filterSlashCommandItems(
  items: SlashCommandItem[],
  query: string
): SlashCommandItem[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return items;
  return items.filter(
    (item) =>
      item.label.toLowerCase().includes(clean) ||
      item.description.toLowerCase().includes(clean) ||
      item.category.toLowerCase().includes(clean) ||
      item.keywords.some((kw) => kw.includes(clean))
  );
}
