import React, { useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Bell,
  BellOff,
  Bold,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckSquare,
  Clock,
  Code,
  Edit3,
  ExternalLink,
  EyeOff,
  FileCode2,
  Folder,
  Hash,
  History,
  Hourglass,
  Indent,
  Info,
  Italic,
  LayoutTemplate,
  Link as LinkIcon,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Outdent,
  Paperclip,
  Pin,
  Plus,
  Quote,
  Repeat,
  RotateCcw,
  RotateCw,
  Sliders,
  Smartphone,
  Star,
  Strikethrough,
  Sun,
  Table as TableIcon,
  Trash2,
  WrapText,
  X,
} from 'lucide-react';
import {
  AppSettings,
  BottomNavActionId,
  HelperBarItemConfig,
  MarkdownHelperActionId,
  ThemeDefinition,
  ToastOptions,
  TodayWidgetFilterMode,
  TodoCompletionBehavior,
  TodoHelperActionId,
} from '../../types';
import {
  DEFAULT_BOTTOM_NAV_BAR,
  DEFAULT_MARKDOWN_HELPER_BAR,
  DEFAULT_TODO_HELPER_BAR,
} from '../../services/storageService';
import {
  pinCustomNativeLauncherShortcut,
  pinNativeTodayWidget,
} from '../../services/yaptoNativeBridge';
import { isNotificationQuickAddSupported } from '../../utils/notificationQuickAdd';
import { PWAInstallButton } from '../PWAInstallButton';
import { SortableActionList } from '../SortableActionList';
import { ToolbarsActionTab } from './settingsSearchIndex';
import { SectionSubheader, SettingSwitchRow } from './SettingsPrimitives';

const MARKDOWN_ACTION_INFO: Record<
  MarkdownHelperActionId,
  { label: string; desc: string; icon: React.ReactNode }
> = {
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

const TODO_ACTION_INFO: Record<
  TodoHelperActionId,
  { label: string; desc: string; icon: React.ReactNode }
> = {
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

const BOTTOM_NAV_ACTION_INFO: Record<
  BottomNavActionId,
  { label: string; desc: string; icon: React.ReactNode }
> = {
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

interface ToolbarsAndTasksSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  activeBarTab: ToolbarsActionTab;
  onSelectBarTab: (tab: ToolbarsActionTab) => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  isNativeApk: boolean;
  inEmbeddedFrame: boolean;
  standaloneUrl: string;
  notificationPermission: NotificationPermission | 'unsupported';
  inlineReplySupport: 'supported' | 'actions-only' | 'unsupported';
  isNotificationBusy: boolean;
  notificationError: string | null;
  onToggleNotificationQuickAdd: () => void;
  onRepinNotification: () => void;
  onRetryNotificationPin: () => void;
  onOpenNotificationQuickAdd?: () => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
}

export const ToolbarsAndTasksSettingsSection: React.FC<ToolbarsAndTasksSettingsSectionProps> = ({
  settings,
  theme,
  activeBarTab,
  onSelectBarTab,
  onUpdateSettings,
  isNativeApk,
  inEmbeddedFrame,
  standaloneUrl,
  notificationPermission,
  inlineReplySupport,
  isNotificationBusy,
  notificationError,
  onToggleNotificationQuickAdd,
  onRepinNotification,
  onRetryNotificationPin,
  onOpenNotificationQuickAdd,
  onNotify,
  isInstalled,
  isInstallable,
  isIOS,
}) => {
  const [bottomNavDraft, setBottomNavDraft] = useState<
    HelperBarItemConfig<BottomNavActionId>[] | null
  >(null);
  const [newProjectInput, setNewProjectInput] = useState('');
  const [newContextInput, setNewContextInput] = useState('');

  const markdownItems = settings.markdownHelperBar || DEFAULT_MARKDOWN_HELPER_BAR;
  const todoItems = settings.todoHelperBar || DEFAULT_TODO_HELPER_BAR;
  const bottomNavItems = settings.bottomNavBar || DEFAULT_BOTTOM_NAV_BAR;
  const effectiveBottomNavItems = bottomNavDraft ?? bottomNavItems;
  const visibleBottomNavCount = effectiveBottomNavItems.filter((item) => item.visible).length;

  const currentProjects = settings.customProjects || ['workspace', 'notes', 'design'];
  const currentContexts = settings.customContexts || [
    'office',
    'cloud',
    'tasks',
    'calls',
    'errands',
  ];

  const handleResetActiveBar = () => {
    setBottomNavDraft(null);
    if (activeBarTab === 'markdown') {
      onUpdateSettings({ ...settings, markdownHelperBar: DEFAULT_MARKDOWN_HELPER_BAR });
    } else if (activeBarTab === 'todo') {
      onUpdateSettings({ ...settings, todoHelperBar: DEFAULT_TODO_HELPER_BAR });
    } else {
      onUpdateSettings({ ...settings, bottomNavBar: DEFAULT_BOTTOM_NAV_BAR });
    }
  };

  const applyHelperPreset = (preset: 'minimal' | 'standard' | 'full') => {
    if (activeBarTab === 'markdown') {
      const minimalIds = new Set<MarkdownHelperActionId>([
        'bold',
        'italic',
        'heading',
        'checklist',
        'bulletList',
        'wikiLink',
        'format',
      ]);
      const standardIds = new Set<MarkdownHelperActionId>(
        DEFAULT_MARKDOWN_HELPER_BAR.filter((i) => i.visible).map((i) => i.id)
      );
      const next = markdownItems.map((item) => ({
        ...item,
        visible:
          preset === 'full'
            ? true
            : preset === 'minimal'
              ? minimalIds.has(item.id)
              : standardIds.has(item.id),
      }));
      onUpdateSettings({ ...settings, markdownHelperBar: next });
    } else if (activeBarTab === 'todo') {
      const minimalIds = new Set<TodoHelperActionId>([
        'toggleDone',
        'priority',
        'dueDate',
        'project',
        'context',
        'sort',
      ]);
      const standardIds = new Set<TodoHelperActionId>(
        DEFAULT_TODO_HELPER_BAR.filter((i) => i.visible).map((i) => i.id)
      );
      const next = todoItems.map((item) => ({
        ...item,
        visible:
          preset === 'full'
            ? true
            : preset === 'minimal'
              ? minimalIds.has(item.id)
              : standardIds.has(item.id),
      }));
      onUpdateSettings({ ...settings, todoHelperBar: next });
    }
  };

  const handleAddProject = () => {
    const clean = newProjectInput.trim().replace(/^\++/, '').trim();
    if (!clean) return;
    if (!currentProjects.includes(clean)) {
      onUpdateSettings({ ...settings, customProjects: [...currentProjects, clean] });
    }
    setNewProjectInput('');
  };

  const handleAddContext = () => {
    const clean = newContextInput.trim().replace(/^@+/, '').trim();
    if (!clean) return;
    if (!currentContexts.includes(clean)) {
      onUpdateSettings({ ...settings, customContexts: [...currentContexts, clean] });
    }
    setNewContextInput('');
  };

  const permissionStatusText =
    notificationPermission === 'granted'
      ? 'Permission: Granted'
      : notificationPermission === 'denied'
        ? isNativeApk
          ? 'Permission: Blocked in Android Settings'
          : 'Permission: Blocked in Browser'
        : notificationPermission === 'default'
          ? 'Permission: Not requested'
          : 'Permission: Unsupported';

  const inlineReplyText =
    inlineReplySupport === 'supported'
      ? isNativeApk
        ? 'Inline Reply: Native Shade'
        : 'Inline Reply: Supported'
      : 'Inline Reply: Opens Compact Capture';

  return (
    <div className="space-y-5">
      {/* 1. Helper & Navigation Bars */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sliders size={14} style={{ color: theme.accent }} />
            <h4 className="text-xs font-bold truncate">Helper &amp; Navigation Bars</h4>
          </div>
          <button
            type="button"
            onClick={handleResetActiveBar}
            className="min-h-[34px] flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
          >
            <RotateCcw size={11} />
            <span>Reset Bar</span>
          </button>
        </div>

        {/* Segmented Bar Switcher */}
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-[2px] border"
          style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
        >
          {[
            {
              id: 'markdown' as const,
              label: 'Markdown',
              count: `${markdownItems.filter((i) => i.visible).length}/${markdownItems.length}`,
            },
            {
              id: 'todo' as const,
              label: 'Todo.txt',
              count: `${todoItems.filter((i) => i.visible).length}/${todoItems.length}`,
            },
            {
              id: 'bottomNav' as const,
              label: 'Bottom Nav',
              count: `${visibleBottomNavCount}/${bottomNavItems.length}`,
            },
          ].map((tab) => {
            const active = activeBarTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setBottomNavDraft(null);
                  onSelectBarTab(tab.id);
                }}
                aria-pressed={active}
                className="min-h-[38px] px-2 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: active ? theme.bgSurface : 'transparent',
                  color: active ? theme.accent : theme.textSecondary,
                }}
              >
                <span className="truncate">{tab.label}</span>
                <span className="text-[10px] tabular-nums opacity-75">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {(activeBarTab === 'markdown' || activeBarTab === 'todo') && (
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-medium" style={{ color: theme.textSecondary }}>
              Quick Presets
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'minimal', label: 'Minimal' },
                  { id: 'standard', label: 'Standard' },
                  { id: 'full', label: 'Full' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyHelperPreset(preset.id)}
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    color: theme.textPrimary,
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeBarTab === 'markdown' && (
          <SortableActionList
            items={markdownItems}
            getItemMeta={(id) =>
              MARKDOWN_ACTION_INFO[id] || {
                label: id,
                desc: '',
                icon: <span className="text-xs">#</span>,
              }
            }
            theme={theme}
            onReorder={(updated) => onUpdateSettings({ ...settings, markdownHelperBar: updated })}
            onToggleVisibility={(id) =>
              onUpdateSettings({
                ...settings,
                markdownHelperBar: markdownItems.map((item) =>
                  item.id === id ? { ...item, visible: !item.visible } : item
                ),
              })
            }
          />
        )}

        {activeBarTab === 'todo' && (
          <SortableActionList
            items={todoItems}
            getItemMeta={(id) =>
              TODO_ACTION_INFO[id] || {
                label: id,
                desc: '',
                icon: <span className="text-xs">✓</span>,
              }
            }
            theme={theme}
            onReorder={(updated) => onUpdateSettings({ ...settings, todoHelperBar: updated })}
            onToggleVisibility={(id) =>
              onUpdateSettings({
                ...settings,
                todoHelperBar: todoItems.map((item) =>
                  item.id === id ? { ...item, visible: !item.visible } : item
                ),
              })
            }
          />
        )}

        {activeBarTab === 'bottomNav' && (
          <div className="space-y-2.5">
            <div
              className="h-11 rounded-[2px] border flex items-stretch overflow-hidden"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
              aria-label="Mobile bottom navigation preview"
            >
              {effectiveBottomNavItems
                .filter((item) => item.visible)
                .map((item) => {
                  const info = BOTTOM_NAV_ACTION_INFO[item.id];
                  const isQuickAdd = item.id === 'quickAdd';
                  return (
                    <div
                      key={item.id}
                      className="flex-1 flex items-center justify-center min-w-0 border-t-2"
                      title={info.label}
                      style={{
                        backgroundColor: isQuickAdd ? theme.accentTonal : 'transparent',
                        borderTopColor: isQuickAdd ? theme.accent : 'transparent',
                        color: isQuickAdd ? theme.accent : theme.textSecondary,
                      }}
                    >
                      {info.icon}
                    </div>
                  );
                })}
            </div>

            <SortableActionList
              items={bottomNavItems}
              getItemMeta={(id) => BOTTOM_NAV_ACTION_INFO[id]}
              theme={theme}
              onReorder={(updated) => onUpdateSettings({ ...settings, bottomNavBar: updated })}
              onToggleVisibility={(id) => {
                const target = bottomNavItems.find((item) => item.id === id);
                if (target?.visible && bottomNavItems.filter((item) => item.visible).length <= 1) {
                  return;
                }
                onUpdateSettings({
                  ...settings,
                  bottomNavBar: bottomNavItems.map((item) =>
                    item.id === id ? { ...item, visible: !item.visible } : item
                  ),
                });
              }}
              minVisibleCount={1}
              maxHeightClass=""
              moveUpTitle="Move Left / Up"
              moveDownTitle="Move Right / Down"
              lastVisibleTitle="At least one bottom navigation button must remain visible"
              onPreviewOrderChange={setBottomNavDraft}
            />
          </div>
        )}
      </div>

      {/* 2. Streamlined +Projects & @Contexts + Visibility Defaults */}
      <div className="space-y-3">
        <SectionSubheader
          title="Todo.txt Tags & Visibility"
          icon={<CheckSquare size={14} style={{ color: theme.accent }} />}
          rightMeta={
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  customProjects: ['workspace', 'notes', 'design'],
                  customContexts: ['office', 'cloud', 'tasks', 'calls', 'errands'],
                })
              }
              className="text-[11px] font-semibold hover:underline cursor-pointer"
              style={{ color: theme.accent }}
            >
              Reset tags
            </button>
          }
          theme={theme}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* +Projects column (flat, no nested box) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-400">+ Projects</span>
              <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
                {currentProjects.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div
                className="flex-1 min-h-[40px] flex items-center gap-1.5 px-3 rounded-[2px] border text-xs"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <span className="font-bold text-emerald-400">+</span>
                <input
                  type="text"
                  value={newProjectInput}
                  onChange={(e) => setNewProjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddProject();
                    }
                  }}
                  placeholder="Add project..."
                  className="w-full bg-transparent outline-none font-medium"
                  style={{ color: theme.textPrimary }}
                />
              </div>
              <button
                type="button"
                onClick={handleAddProject}
                disabled={!newProjectInput.trim()}
                className="min-h-[40px] px-3.5 rounded-[2px] text-xs font-semibold transition-opacity disabled:opacity-40 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                Add
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto no-scrollbar">
              {currentProjects.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border text-xs font-medium"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurfaceContainer,
                    color: '#10b981',
                  }}
                >
                  <span>+{p}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        customProjects: currentProjects.filter((item) => item !== p),
                      })
                    }
                    className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label={`Remove +${p}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {currentProjects.length === 0 && (
                <span className="text-[11px] opacity-60 italic">No custom projects</span>
              )}
            </div>
          </div>

          {/* @Contexts column (flat, no nested box) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-sky-400">@ Contexts</span>
              <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
                {currentContexts.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div
                className="flex-1 min-h-[40px] flex items-center gap-1.5 px-3 rounded-[2px] border text-xs"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <span className="font-bold text-sky-400">@</span>
                <input
                  type="text"
                  value={newContextInput}
                  onChange={(e) => setNewContextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddContext();
                    }
                  }}
                  placeholder="Add context..."
                  className="w-full bg-transparent outline-none font-medium"
                  style={{ color: theme.textPrimary }}
                />
              </div>
              <button
                type="button"
                onClick={handleAddContext}
                disabled={!newContextInput.trim()}
                className="min-h-[40px] px-3.5 rounded-[2px] text-xs font-semibold transition-opacity disabled:opacity-40 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                Add
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto no-scrollbar">
              {currentContexts.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border text-xs font-medium"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurfaceContainer,
                    color: '#38bdf8',
                  }}
                >
                  <span>@{c}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        customContexts: currentContexts.filter((item) => item !== c),
                      })
                    }
                    className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label={`Remove @${c}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {currentContexts.length === 0 && (
                <span className="text-[11px] opacity-60 italic">No custom contexts</span>
              )}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t space-y-2" style={{ borderColor: theme.border }}>
          <SectionSubheader
            title="Default List Visibility"
            icon={<Sliders size={14} style={{ color: theme.accent }} />}
            theme={theme}
          />
          <SettingSwitchRow
            label="Show Hidden Tasks (h:1)"
            description="Show tasks tagged with h:1 inside todo.txt by default."
            icon={<EyeOff size={15} style={{ color: theme.accent }} />}
            checked={Boolean(settings.showHiddenTasks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                showHiddenTasks: !settings.showHiddenTasks,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            label="Hide Future Threshold Tasks (t:)"
            description="Hide tasks whose t:YYYY-MM-DD threshold date has not arrived yet."
            icon={<Hourglass size={15} style={{ color: theme.accent }} />}
            checked={Boolean(settings.hideFutureThresholdTasks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                hideFutureThresholdTasks: !settings.hideFutureThresholdTasks,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            label="Hide Someday/Maybe Tasks (Z)"
            description="Hide (Z) tasks in todo.txt unless explicitly filtering for (Z) or viewing closed items."
            icon={<Archive size={15} style={{ color: theme.accent }} />}
            checked={Boolean(settings.hideSomedayZTasks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                hideSomedayZTasks: !settings.hideSomedayZTasks,
              })
            }
            theme={theme}
          />
        </div>

        <div className="pt-2 border-t space-y-3" style={{ borderColor: theme.border }}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
                Task Checkbox Completion
              </div>
              <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                Choose what happens when you tap an inline checkbox in todo.txt.
              </div>
            </div>
            <div
              className="flex flex-wrap items-center gap-1 p-0.5 rounded-[2px] shrink-0"
              style={{ backgroundColor: theme.bgSurfaceContainer }}
            >
              {(
                [
                  { id: 'in-place', label: 'Keep in place' },
                  { id: 'move-to-bottom', label: 'Move to bottom' },
                  { id: 'auto-archive', label: 'Auto-archive' },
                ] as const
              ).map((opt) => {
                const active = (settings.todoCompletionBehavior ?? 'in-place') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        todoCompletionBehavior: opt.id as TodoCompletionBehavior,
                      })
                    }
                    className="min-h-[36px] px-2.5 rounded-[2px] text-xs font-semibold cursor-pointer transition-all whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.bgSurface : 'transparent',
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
                Todo Display Mode
              </div>
              <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                Choose between the interactive structured task list and raw text editor.
              </div>
            </div>
            <div
              className="flex items-center gap-1 p-0.5 rounded-[2px] shrink-0"
              style={{ backgroundColor: theme.bgSurfaceContainer }}
            >
              {[
                { id: 'list', label: 'Structured List' },
                { id: 'editor', label: 'Raw Editor' },
              ].map((opt) => {
                const active = (settings.todoDisplayMode ?? 'list') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        todoDisplayMode: opt.id as 'list' | 'editor',
                      })
                    }
                    className="min-h-[36px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer transition-all whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.bgSurface : 'transparent',
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Quick Add (+) Behavior */}
      <div className="space-y-3">
        <SectionSubheader
          title="Quick Add (+) Behavior"
          icon={<Plus size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* todo.txt position */}
          <div className="space-y-1.5">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <CheckSquare size={12} style={{ color: theme.accent }} />
              <span>todo.txt Insert Position</span>
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                { id: 'top' as const, label: 'Top of file' },
                { id: 'bottom' as const, label: 'Before done (x)' },
              ].map((opt) => {
                const active = (settings.quickAddTodoPosition ?? 'top') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, quickAddTodoPosition: opt.id })}
                    aria-pressed={active}
                    className="min-h-[44px] px-2.5 py-2 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* daily-notes position */}
          <div className="space-y-1.5">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <Calendar size={12} style={{ color: theme.accent }} />
              <span>Daily Notes Insert Position</span>
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                { id: 'top' as const, label: 'Top of today' },
                { id: 'bottom' as const, label: 'End of today' },
              ].map((opt) => {
                const active = (settings.quickAddDailyNotesPosition ?? 'top') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, quickAddDailyNotesPosition: opt.id })
                    }
                    aria-pressed={active}
                    className="min-h-[44px] px-2.5 py-2 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Markdown notes position */}
          <div className="space-y-1.5">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <Edit3 size={12} style={{ color: theme.accent }} />
              <span>Other Markdown Notes</span>
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                { id: 'bottom' as const, label: 'Bottom' },
                { id: 'top' as const, label: 'Top' },
              ].map((opt) => {
                const active = (settings.quickAddMarkdownPosition ?? 'bottom') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, quickAddMarkdownPosition: opt.id })
                    }
                    aria-pressed={active}
                    className="min-h-[44px] px-2.5 py-2 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Submission behavior */}
          <div className="space-y-1.5">
            <label
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              After Submitting
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                { val: true, label: 'Auto-close' },
                { val: false, label: 'Keep open' },
              ].map((opt) => {
                const active = (settings.quickAddAutoClose ?? true) === opt.val;
                return (
                  <button
                    key={String(opt.val)}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, quickAddAutoClose: opt.val })}
                    aria-pressed={active}
                    className="min-h-[44px] px-2.5 py-2 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Tray Capture & PWA Install */}
      <div className="space-y-3">
        <SectionSubheader
          title="Notification Tray Capture & App Install"
          icon={<Bell size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
              Pin a persistent notification for fast single-line Save Note &amp; Save to Inbox
              capture.
            </p>
            <div className="text-[11px]" style={{ color: theme.textSecondary }}>
              <span>{permissionStatusText}</span>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              <span>{inlineReplyText}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isNotificationBusy || !isNotificationQuickAddSupported()}
              onClick={onToggleNotificationQuickAdd}
              className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer disabled:opacity-45 whitespace-nowrap"
              style={
                settings.notificationQuickAddEnabled && notificationPermission === 'granted'
                  ? {
                      backgroundColor: theme.accent,
                      color: theme.accentForeground,
                    }
                  : {
                      backgroundColor: theme.bgSurfaceContainer,
                      color: theme.textPrimary,
                    }
              }
            >
              {settings.notificationQuickAddEnabled && notificationPermission === 'granted' ? (
                <>
                  <Bell size={14} />
                  <span>Pinned</span>
                </>
              ) : (
                <>
                  <BellOff size={14} />
                  <span>Pin Notification</span>
                </>
              )}
            </button>

            {settings.notificationQuickAddEnabled && notificationPermission === 'granted' && (
              <button
                type="button"
                disabled={isNotificationBusy}
                onClick={onRepinNotification}
                aria-label="Re-pin notification"
                title="Refresh tray notification"
                className="min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                <RotateCw size={14} />
              </button>
            )}

            {onOpenNotificationQuickAdd && (
              <button
                type="button"
                onClick={onOpenNotificationQuickAdd}
                className="min-h-[44px] px-3 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
              >
                <Plus size={13} />
                <span>Quick Capture</span>
              </button>
            )}
          </div>
        </div>

        {(notificationError || notificationPermission === 'denied') && (
          <div
            className="pt-2 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-amber-300"
            style={{ borderColor: theme.border }}
          >
            <div className="min-w-0 break-words">
              {notificationError ||
                (inEmbeddedFrame
                  ? 'Notifications are blocked inside embedded preview frames.'
                  : 'Notifications are blocked. Allow Notifications in browser or Android settings, then tap Retry.')}
            </div>
            {isNotificationQuickAddSupported() &&
              (!inEmbeddedFrame || notificationPermission === 'granted') && (
                <button
                  type="button"
                  disabled={isNotificationBusy}
                  onClick={onRetryNotificationPin}
                  className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RotateCw size={13} className={isNotificationBusy ? 'animate-spin' : ''} />
                  <span>{isNotificationBusy ? 'Retrying...' : 'Retry'}</span>
                </button>
              )}
          </div>
        )}

        {inEmbeddedFrame && notificationPermission !== 'granted' && (
          <div
            className="pt-2 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
            style={{ borderColor: theme.border, color: theme.textSecondary }}
          >
            <div className="flex items-start gap-2 min-w-0">
              <Info size={14} style={{ color: theme.accent }} className="shrink-0 mt-0.5" />
              <span>
                Browsers block notification prompts in preview frames. Open YAPTO in a standalone
                tab to pin notifications.
              </span>
            </div>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentForeground,
              }}
            >
              <ExternalLink size={13} />
              <span>Open Standalone Tab</span>
            </a>
          </div>
        )}

        {/* Android Home Screen Widget & Shortcuts (APK only) */}
        {isNativeApk && (
          <div className="pt-3 border-t space-y-3" style={{ borderColor: theme.border }}>
            <div className="space-y-0.5">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Pin size={14} style={{ color: theme.accent }} />
                <span>Today Widget &amp; Home Screen Shortcuts</span>
              </div>
              <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                Control which items sync to the Android Today widget and pin direct shortcuts.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
                  Widget Source Filter
                </div>
                <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Show tasks, daily checklists, timed reminders, or everything.
                </div>
              </div>
              <div
                className="flex flex-wrap items-center gap-1 p-0.5 rounded-[2px] shrink-0"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                {(
                  [
                    { id: 'both', label: 'Both' },
                    { id: 'todo', label: 'Todo' },
                    { id: 'daily', label: 'Daily' },
                    { id: 'reminders', label: 'Reminders' },
                  ] as const
                ).map((opt) => {
                  const active = (settings.todayWidgetFilter ?? 'both') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          todayWidgetFilter: opt.id as TodayWidgetFilterMode,
                        })
                      }
                      className="min-h-[36px] px-2.5 rounded-[2px] text-xs font-semibold cursor-pointer transition-all whitespace-nowrap"
                      style={{
                        backgroundColor: active ? theme.bgSurface : 'transparent',
                        color: active ? theme.accent : theme.textSecondary,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
                  Widget Max Items
                </div>
                <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Maximum visible rows synced to the Android home screen widget.
                </div>
              </div>
              <div
                className="flex items-center gap-1 p-0.5 rounded-[2px] shrink-0"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                {[5, 10, 15, 20, 25].map((count) => {
                  const active = (settings.todayWidgetMaxItems ?? 15) === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          todayWidgetMaxItems: count,
                        })
                      }
                      className="min-h-[36px] min-w-[36px] px-2 rounded-[2px] text-xs font-semibold tabular-nums cursor-pointer transition-all"
                      style={{
                        backgroundColor: active ? theme.bgSurface : 'transparent',
                        color: active ? theme.accent : theme.textSecondary,
                      }}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void pinNativeTodayWidget().then((res) => {
                    if (res.ok) {
                      onNotify?.('Requested Today widget pin from Android launcher');
                    } else {
                      onNotify?.(res.error || 'Could not request Today widget pin.');
                    }
                  });
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
              >
                <Pin size={13} />
                <span>Pin Today Widget</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void pinCustomNativeLauncherShortcut({
                    shortcutType: 'daily-notes',
                    shortLabel: 'Daily Notes',
                    longLabel: 'Open Daily Notes',
                  }).then((res) => {
                    if (res.ok) {
                      onNotify?.('Pinned Daily Notes shortcut to home screen');
                    } else {
                      onNotify?.(res.error || 'Could not pin Daily Notes shortcut.');
                    }
                  });
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                <Calendar size={13} />
                <span>Pin Daily Notes Shortcut</span>
              </button>
            </div>
          </div>
        )}

        {/* PWA Install Row */}
        <div
          className="pt-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-start gap-2 min-w-0">
            <Smartphone size={14} style={{ color: theme.accent }} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-semibold">Install App (PWA)</div>
              <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                {isInstalled
                  ? 'Running in standalone app mode with offline cache.'
                  : isInstallable || isIOS
                    ? 'Install YAPTO to your home screen for offline use.'
                    : 'Use your browser Install / Add to Home Screen menu.'}
              </p>
            </div>
          </div>
          <PWAInstallButton theme={theme} />
        </div>
      </div>
    </div>
  );
};
