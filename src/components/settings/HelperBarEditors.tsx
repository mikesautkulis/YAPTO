import React, { useState } from 'react';
import { RotateCcw, Sliders } from 'lucide-react';
import {
  AppSettings,
  BottomNavActionId,
  HelperBarItemConfig,
  MarkdownHelperActionId,
  ThemeDefinition,
  TodoHelperActionId,
} from '../../types';
import {
  DEFAULT_BOTTOM_NAV_BAR,
  DEFAULT_MARKDOWN_HELPER_BAR,
  DEFAULT_TODO_HELPER_BAR,
} from '../../services/storageService';
import { SortableActionList } from '../SortableActionList';
import {
  BOTTOM_NAV_ACTION_INFO,
  MARKDOWN_ACTION_INFO,
  TODO_ACTION_INFO,
} from './toolbarActionMeta';
import { SectionSubheader } from './SettingsPrimitives';

interface BarEditorProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
}

export const MarkdownHelperBarEditor: React.FC<BarEditorProps> = ({
  settings,
  theme,
  onUpdateSettings,
}) => {
  const markdownItems = settings.markdownHelperBar || DEFAULT_MARKDOWN_HELPER_BAR;
  const visibleCount = markdownItems.filter((item) => item.visible).length;

  const applyPreset = (preset: 'minimal' | 'standard' | 'full') => {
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
  };

  return (
    <div className="space-y-3">
      <SectionSubheader
        title="Markdown Helper Bar"
        icon={<Sliders size={14} style={{ color: theme.accent }} />}
        rightMeta={`${visibleCount}/${markdownItems.length} visible`}
        theme={theme}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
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
              onClick={() => applyPreset(preset.id)}
              className="min-h-[36px] px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateSettings({ ...settings, markdownHelperBar: DEFAULT_MARKDOWN_HELPER_BAR })
          }
          className="min-h-[36px] flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
          style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
        >
          <RotateCcw size={11} />
          <span>Reset Bar</span>
        </button>
      </div>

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
    </div>
  );
};

export const TodoHelperBarEditor: React.FC<BarEditorProps> = ({
  settings,
  theme,
  onUpdateSettings,
}) => {
  const todoItems = settings.todoHelperBar || DEFAULT_TODO_HELPER_BAR;
  const visibleCount = todoItems.filter((item) => item.visible).length;

  const applyPreset = (preset: 'minimal' | 'standard' | 'full') => {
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
  };

  return (
    <div className="space-y-3">
      <SectionSubheader
        title="Task Helper Bar"
        icon={<Sliders size={14} style={{ color: theme.accent }} />}
        rightMeta={`${visibleCount}/${todoItems.length} visible`}
        theme={theme}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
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
              onClick={() => applyPreset(preset.id)}
              className="min-h-[36px] px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onUpdateSettings({ ...settings, todoHelperBar: DEFAULT_TODO_HELPER_BAR })}
          className="min-h-[36px] flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
          style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
        >
          <RotateCcw size={11} />
          <span>Reset Bar</span>
        </button>
      </div>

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
    </div>
  );
};

export const BottomNavBarEditor: React.FC<BarEditorProps> = ({
  settings,
  theme,
  onUpdateSettings,
}) => {
  const [bottomNavDraft, setBottomNavDraft] = useState<
    HelperBarItemConfig<BottomNavActionId>[] | null
  >(null);

  const bottomNavItems = settings.bottomNavBar || DEFAULT_BOTTOM_NAV_BAR;
  const effectiveBottomNavItems = bottomNavDraft ?? bottomNavItems;
  const visibleBottomNavCount = effectiveBottomNavItems.filter((item) => item.visible).length;

  return (
    <div className="space-y-3">
      <SectionSubheader
        title="Mobile Bottom Nav"
        icon={<Sliders size={14} style={{ color: theme.accent }} />}
        rightMeta={`${visibleBottomNavCount}/${bottomNavItems.length} visible`}
        theme={theme}
      />

      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px]" style={{ color: theme.textSecondary }}>
          Reorder or hide tabs shown in the bottom bar on phones.
        </p>
        <button
          type="button"
          onClick={() => {
            setBottomNavDraft(null);
            onUpdateSettings({ ...settings, bottomNavBar: DEFAULT_BOTTOM_NAV_BAR });
          }}
          className="min-h-[36px] flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
          style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
        >
          <RotateCcw size={11} />
          <span>Reset Bar</span>
        </button>
      </div>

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
            return (
              <div
                key={item.id}
                className="flex-1 flex items-center justify-center min-w-0"
                title={info.label}
                style={{ color: theme.textSecondary }}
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
  );
};
