import React from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Bold,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckSquare,
  Clock,
  Code,
  EyeOff,
  FileCode2,
  Folder,
  Hash,
  History,
  Hourglass,
  Indent,
  Italic,
  LayoutTemplate,
  Link as LinkIcon,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Outdent,
  Paperclip,
  Plus,
  Quote,
  Repeat,
  Star,
  Strikethrough,
  Sun,
  Table as TableIcon,
  Trash2,
  WrapText,
} from 'lucide-react';
import { BottomNavActionId, MarkdownHelperActionId, TodoHelperActionId } from '../../types';

export interface ToolbarActionMeta {
  label: string;
  desc: string;
  icon: React.ReactNode;
}

export const MARKDOWN_ACTION_INFO: Record<MarkdownHelperActionId, ToolbarActionMeta> = {
  bold: { label: 'Bold', desc: 'Wrap selection in **bold**', icon: <Bold size={15} /> },
  italic: { label: 'Italic', desc: 'Wrap selection in _italic_', icon: <Italic size={15} /> },
  strikethrough: {
    label: 'Strikethrough',
    desc: 'Wrap selection in ~~strikethrough~~',
    icon: <Strikethrough size={15} />,
  },
  heading: {
    label: 'Heading Picker (H1–H6)',
    desc: 'Pick # Heading level 1–6 or reset to normal text',
    icon: <span className="font-bold text-xs">H#</span>,
  },
  checklist: {
    label: 'Checklist Task',
    desc: 'Toggle checklist item (- [ ])',
    icon: <CheckSquare size={15} />,
  },
  bulletList: {
    label: 'Bullet List',
    desc: 'Toggle bullet list item (- )',
    icon: <List size={15} />,
  },
  numberedList: {
    label: 'Numbered List',
    desc: 'Toggle numbered list (1. )',
    icon: <ListOrdered size={15} />,
  },
  quote: { label: 'Blockquote', desc: 'Toggle blockquote (> )', icon: <Quote size={15} /> },
  code: { label: 'Inline Code', desc: 'Wrap selection in `code`', icon: <Code size={15} /> },
  codeBlock: {
    label: 'Fenced Code Block',
    desc: 'Insert ``` fenced code block ```',
    icon: <FileCode2 size={15} />,
  },
  link: { label: 'Hyperlink', desc: 'Insert link [title](url)', icon: <LinkIcon size={15} /> },
  wikiLink: {
    label: 'Wiki-Link',
    desc: 'Insert bi-directional wiki-link [[Note Name]]',
    icon: <span className="text-xs font-bold">[[ ]]</span>,
  },
  hashtag: {
    label: 'Tag Picker (#)',
    desc: 'Insert or manage #tags across notes',
    icon: <Hash size={15} />,
  },
  table: {
    label: 'Table Template',
    desc: 'Insert markdown table structure',
    icon: <TableIcon size={15} />,
  },
  horizontalRule: {
    label: 'Horizontal Rule',
    desc: 'Insert divider line (---)',
    icon: <Minus size={15} />,
  },
  indent: {
    label: 'Indent Line',
    desc: 'Add indentation to current line',
    icon: <Indent size={15} />,
  },
  outdent: {
    label: 'Outdent Line',
    desc: 'Remove indentation from line',
    icon: <Outdent size={15} />,
  },
  moveUp: {
    label: 'Move Line Up',
    desc: 'Move current line or selection up',
    icon: <ArrowUp size={15} />,
  },
  moveDown: {
    label: 'Move Line Down',
    desc: 'Move current line or selection down',
    icon: <ArrowDown size={15} />,
  },
  dailyHeader: {
    label: 'Date Picker',
    desc: 'Select from calendar or type formatted date',
    icon: <Calendar size={15} />,
  },
  timestamp: {
    label: 'Time Picker',
    desc: 'Insert formatted timestamp',
    icon: <Clock size={15} />,
  },
  sendToCalendar: {
    label: 'Send to Calendar',
    desc: 'Send selected lines or current line to Android calendar app',
    icon: <CalendarPlus size={15} />,
  },
  sendToTodo: {
    label: 'Add to todo.txt',
    desc: 'Review and copy selected lines or current line to todo.txt',
    icon: <ListTodo size={15} />,
  },
  template: {
    label: 'Templates & Snippets',
    desc: 'Insert, save, or edit /Templates and /Templates/Snippets files',
    icon: <LayoutTemplate size={15} />,
  },
  asset: {
    label: 'Attach Local Asset',
    desc: 'Copy local image, PDF, or file into /assets',
    icon: <Paperclip size={15} />,
  },
  format: {
    label: 'Format & Fix Note',
    desc: 'Auto-fix markdownlint issues & format with Prettier',
    icon: <WrapText size={15} />,
  },
};

export const TODO_ACTION_INFO: Record<TodoHelperActionId, ToolbarActionMeta> = {
  toggleDone: {
    label: 'Toggle Done',
    desc: 'Toggle done (x) & sort to bottom',
    icon: <Check size={15} />,
  },
  cancel: {
    label: "Cancel / Won't Do",
    desc: 'Mark status:cancelled (x) without recurring',
    icon: <Ban size={15} className="text-rose-400" />,
  },
  priority: {
    label: 'Priority (Star)',
    desc: 'Set or clear task priority (A-Z)',
    icon: <Star size={15} className="text-amber-400 fill-amber-400/20" />,
  },
  creationDate: {
    label: 'Creation Date',
    desc: 'Insert or update task creation date',
    icon: <Calendar size={15} className="text-blue-400" />,
  },
  dueDate: {
    label: 'Due Date',
    desc: 'Insert due:YYYY-MM-DD picker',
    icon: <Clock size={15} className="text-amber-400" />,
  },
  thresholdDate: {
    label: 'Threshold Date',
    desc: 'Insert t:YYYY-MM-DD picker',
    icon: <Hourglass size={15} className="text-purple-400" />,
  },
  recurrence: {
    label: 'Recurrence (rec:)',
    desc: 'Set repeat interval (daily, weekly, monthly)',
    icon: <Repeat size={15} className="text-indigo-400" />,
  },
  toggleHidden: {
    label: 'Hidden (h:1)',
    desc: 'Mark or unmark task as hidden (h:1)',
    icon: <EyeOff size={15} className="text-slate-400" />,
  },
  project: {
    label: 'Project (+)',
    desc: 'Insert +project tag or autocomplete',
    icon: <span className="font-bold text-emerald-400 text-sm leading-none">+</span>,
  },
  context: {
    label: 'Context (@)',
    desc: 'Insert @context tag or autocomplete',
    icon: <span className="font-bold text-sky-400 text-sm leading-none">@</span>,
  },
  moveUp: { label: 'Move Line Up', desc: 'Move current task line up', icon: <ArrowUp size={15} /> },
  moveDown: {
    label: 'Move Line Down',
    desc: 'Move current task line down',
    icon: <ArrowDown size={15} />,
  },
  sendToCalendar: {
    label: 'Send to Calendar',
    desc: 'Send selected or current task line to Android calendar app',
    icon: <CalendarPlus size={15} />,
  },
  sendToDaily: {
    label: 'Copy to Daily Note',
    desc: "Copy selected or current task line under Today's Daily Note",
    icon: <CalendarDays size={15} />,
  },
  sort: {
    label: 'Sort Tasks',
    desc: 'Sort by priority, date, or text',
    icon: <ArrowUpDown size={15} />,
  },
  archive: {
    label: 'Archive to done.txt',
    desc: 'Archive completed tasks',
    icon: <Archive size={15} className="text-emerald-400" />,
  },
  delete: {
    label: 'Delete Task',
    desc: 'Delete current task line immediately (undoable)',
    icon: <Trash2 size={15} className="text-rose-400" />,
  },
};

export const BOTTOM_NAV_ACTION_INFO: Record<BottomNavActionId, ToolbarActionMeta> = {
  today: {
    label: 'Today',
    desc: 'Unified Today agenda (due tasks, checklist & reminders)',
    icon: <Sun size={15} />,
  },
  todo: {
    label: 'ToDo',
    desc: 'Active tasks workspace (todo.txt)',
    icon: <CheckSquare size={15} />,
  },
  done: {
    label: 'Done',
    desc: 'Completed task archive (done.txt)',
    icon: <History size={15} />,
  },
  'daily-notes': {
    label: 'Daily Notes',
    desc: 'Daily journal and date entries',
    icon: <Calendar size={15} />,
  },
  files: {
    label: 'Notebook / Files',
    desc: 'Browse folders, notes, and #tags',
    icon: <Folder size={15} />,
  },
  quickAdd: {
    label: 'Quick Add (+)',
    desc: 'Open quick capture bar for current document',
    icon: <Plus size={15} />,
  },
};
