import React, { useState } from 'react';
import { RotateCcw, Sliders } from 'lucide-react';
import {
  AppSettings,
  BottomNavActionId,
  HelperBarItemConfig,
  MarkdownHelperActionId,
  ThemeDefinition,
  ToastOptions,
  TodoHelperActionId,
} from '../../types';
import {
  DEFAULT_BOTTOM_NAV_BAR,
  DEFAULT_MARKDOWN_HELPER_BAR,
  DEFAULT_TODO_HELPER_BAR,
} from '../../services/storageService';
import { SortableActionList } from '../SortableActionList';
import { ToolbarsActionTab } from './settingsSearchIndex';
import {
  BOTTOM_NAV_ACTION_INFO,
  MARKDOWN_ACTION_INFO,
  TODO_ACTION_INFO,
} from './toolbarActionMeta';
import { TagsAndVisibilitySettingsPanel } from './TagsAndVisibilitySettingsPanel';
import { QuickAddAndTraySettingsPanel } from './QuickAddAndTraySettingsPanel';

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

  const markdownItems = settings.markdownHelperBar || DEFAULT_MARKDOWN_HELPER_BAR;
  const todoItems = settings.todoHelperBar || DEFAULT_TODO_HELPER_BAR;
  const bottomNavItems = settings.bottomNavBar || DEFAULT_BOTTOM_NAV_BAR;
  const effectiveBottomNavItems = bottomNavDraft ?? bottomNavItems;
  const visibleBottomNavCount = effectiveBottomNavItems.filter((item) => item.visible).length;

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
      <TagsAndVisibilitySettingsPanel
        settings={settings}
        theme={theme}
        onUpdateSettings={onUpdateSettings}
      />

      {/* 3 & 4. Quick Add (+) Behavior + Tray Capture & PWA Install */}
      <QuickAddAndTraySettingsPanel
        settings={settings}
        theme={theme}
        onUpdateSettings={onUpdateSettings}
        isNativeApk={isNativeApk}
        inEmbeddedFrame={inEmbeddedFrame}
        standaloneUrl={standaloneUrl}
        notificationPermission={notificationPermission}
        inlineReplySupport={inlineReplySupport}
        isNotificationBusy={isNotificationBusy}
        notificationError={notificationError}
        onToggleNotificationQuickAdd={onToggleNotificationQuickAdd}
        onRepinNotification={onRepinNotification}
        onRetryNotificationPin={onRetryNotificationPin}
        onOpenNotificationQuickAdd={onOpenNotificationQuickAdd}
        onNotify={onNotify}
        isInstalled={isInstalled}
        isInstallable={isInstallable}
        isIOS={isIOS}
      />
    </div>
  );
};
