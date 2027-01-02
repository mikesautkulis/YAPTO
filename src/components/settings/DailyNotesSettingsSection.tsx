import React, { useRef } from 'react';
import { AlarmClock, Archive, Calendar, CalendarDays, ChevronDown, RotateCcw } from 'lucide-react';
import {
  AppSettings,
  DailyNotesStarterMode,
  NoteFile,
  ThemeDefinition,
  TodaySectionId,
} from '../../types';
import { DATE_PRESETS, TIME_PRESETS, buildDailyNoteHeader } from '../../utils/dateFormatter';
import { DAILY_TEMPLATE_PRESETS, buildDailyTemplateBody } from '../../utils/dailyNotes';
import {
  DEFAULT_TODAY_SECTION_ORDER,
  helperItemsToTodaySectionOrder,
  normalizeTodaySectionOrder,
  TODAY_SECTION_META,
  todaySectionOrderToHelperItems,
} from '../../utils/todaySections';
import { SortableActionList } from '../SortableActionList';
import { getTodaySectionIcon } from '../TodaySectionOrderPopover';
import { DailyRemindersSettingsSection } from './DailyRemindersSettingsSection';
import { DailyCalendarSettingsSection } from './DailyCalendarSettingsSection';
import { DailyNotesSubTab } from './settingsSearchIndex';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

interface DailyNotesSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  notes: NoteFile[];
  activeTab: DailyNotesSubTab;
  onSelectTab: (tab: DailyNotesSubTab) => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onJumpToWorkspacePaths: () => void;
  onJumpToReminderLine?: (lineIndex: number) => void;
  onNotify?: (msg: string) => void;
}

export const DailyNotesSettingsSection: React.FC<DailyNotesSettingsSectionProps> = ({
  settings,
  theme,
  notes,
  activeTab,
  onSelectTab,
  onUpdateSettings,
  onJumpToWorkspacePaths,
  onJumpToReminderLine,
  onNotify,
}) => {
  const customDateInputRef = useRef<HTMLInputElement>(null);
  const templateTextareaRef = useRef<HTMLTextAreaElement>(null);

  const now = new Date();
  const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
  const previewHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
  const previewBody = buildDailyTemplateBody(now, settings);
  const previewBlock = previewBody ? `${previewHeader}\n\n${previewBody}` : previewHeader;

  const matchesDatePreset = DATE_PRESETS.some((p) => p.pattern === settings.dailyNotesDateFormat);
  const dateSelectValue = matchesDatePreset ? settings.dailyNotesDateFormat : '__custom__';
  const dateSelectOptions = [
    ...DATE_PRESETS.map((preset) => ({
      value: preset.pattern,
      label: preset.label,
    })),
    {
      value: '__custom__',
      label: matchesDatePreset ? 'Custom Pattern...' : `Custom (${settings.dailyNotesDateFormat})`,
    },
  ];

  const matchesTimePreset = TIME_PRESETS.some((p) => p.pattern === settings.dailyNotesTimeFormat);
  const timeSelectValue = matchesTimePreset ? settings.dailyNotesTimeFormat : '__custom__';
  const timeSelectOptions = [
    ...TIME_PRESETS.map((preset) => ({
      value: preset.pattern,
      label: preset.label,
    })),
    ...(!matchesTimePreset
      ? [{ value: '__custom__', label: `Custom (${settings.dailyNotesTimeFormat})` }]
      : []),
  ];

  const currentTemplateTrimmed = (settings.dailyNotesTemplate || '').trim();
  const matchedTemplatePreset = DAILY_TEMPLATE_PRESETS.find(
    (p) => p.template.trim() === currentTemplateTrimmed
  );
  const templateSelectValue = !currentTemplateTrimmed
    ? '__none__'
    : matchedTemplatePreset
      ? matchedTemplatePreset.id
      : '__custom__';
  const templateSelectOptions = [
    { value: '__none__', label: 'None (Blank)' },
    ...DAILY_TEMPLATE_PRESETS.map((preset) => ({
      value: preset.id,
      label: preset.label,
    })),
    {
      value: '__custom__',
      label:
        !currentTemplateTrimmed || matchedTemplatePreset
          ? 'Custom Template...'
          : 'Custom Template (Active)',
    },
  ];

  return (
    <div className="space-y-3.5">
      {/* Sub-tab Switcher */}
      <div
        className="grid grid-cols-3 gap-1 p-1 rounded-[2px] border"
        style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
      >
        {[
          { id: 'format' as const, label: 'Format & Template', icon: <Calendar size={13} /> },
          { id: 'calendar' as const, label: 'Calendar Events', icon: <CalendarDays size={13} /> },
          { id: 'reminders' as const, label: 'Reminders', icon: <AlarmClock size={13} /> },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-pressed={isActive}
              className="min-h-[36px] px-2 py-1 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: isActive ? theme.bgSurface : 'transparent',
                color: isActive ? theme.accent : theme.textSecondary,
              }}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'format' && (
        <div className="space-y-4">
          {/* 1. Date, Time & Entry Format */}
          <div className="space-y-2.5">
            <SectionSubheader
              noBorderTop
              title="Date, Time & Entry Format"
              icon={<Calendar size={14} style={{ color: theme.accent }} />}
              rightMeta={
                <button
                  type="button"
                  onClick={onJumpToWorkspacePaths}
                  className="text-[11px] font-semibold hover:underline cursor-pointer whitespace-nowrap"
                  style={{ color: theme.accent }}
                  title="Edit daily-notes file path"
                >
                  {settings.dailyNotesFileName || 'daily-notes.md'} · Edit Path
                </button>
              }
              theme={theme}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 items-end">
              <SettingNativeSelect
                label="Date Format Preset"
                mutedLabel
                compact
                monospace
                value={dateSelectValue}
                options={dateSelectOptions}
                onChange={(val) => {
                  if (val === '__custom__') {
                    customDateInputRef.current?.focus();
                    return;
                  }
                  onUpdateSettings({
                    ...settings,
                    dailyNotesDateFormat: val,
                  });
                }}
                theme={theme}
              />

              <div className="space-y-1">
                <label
                  className="text-[11px] font-semibold block"
                  style={{ color: theme.textSecondary }}
                >
                  Custom Date Pattern
                </label>
                <input
                  ref={customDateInputRef}
                  type="text"
                  value={settings.dailyNotesDateFormat}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      dailyNotesDateFormat: e.target.value,
                    })
                  }
                  placeholder="YYYY-MM-DD ddd"
                  className="w-full min-h-[36px] px-2.5 py-1 rounded-[2px] border text-xs font-mono outline-none"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
              </div>

              <SettingNativeSelect
                label="Time Format"
                mutedLabel
                compact
                monospace
                value={timeSelectValue}
                options={timeSelectOptions}
                onChange={(val) => {
                  if (val === '__custom__') return;
                  onUpdateSettings({
                    ...settings,
                    dailyNotesTimeFormat: val,
                  });
                }}
                theme={theme}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
              <SettingNativeSelect
                label="Heading Level"
                mutedLabel
                compact
                value={String(dateHeaderLevel)}
                options={[
                  { value: '1', label: '# H1' },
                  { value: '2', label: '## H2' },
                  { value: '3', label: '### H3' },
                ]}
                onChange={(val) =>
                  onUpdateSettings({
                    ...settings,
                    dailyNotesHeaderLevel: (parseInt(val, 10) as 1 | 2 | 3) || 2,
                  })
                }
                theme={theme}
              />

              <div className="space-y-1">
                <label
                  className="text-[11px] font-semibold block"
                  style={{ color: theme.textSecondary }}
                >
                  New Entry Position
                </label>
                <div className="grid grid-cols-2 gap-1 text-xs font-semibold">
                  {[
                    { id: 'prepend' as const, label: 'Top' },
                    { id: 'append' as const, label: 'Bottom' },
                  ].map((opt) => {
                    const isSelected = settings.dailyNotesInsertPosition === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            dailyNotesInsertPosition: opt.id,
                          })
                        }
                        aria-pressed={isSelected}
                        className="min-h-[36px] px-2 py-1 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: isSelected
                            ? theme.accentTonal
                            : theme.bgSurfaceContainer,
                          color: isSelected ? theme.accent : theme.textPrimary,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <SettingNativeSelect
                label="Auto-Created Starter"
                mutedLabel
                compact
                value={settings.dailyNotesStarterMode ?? 'none'}
                options={[
                  { value: 'none', label: 'Heading Only' },
                  { value: 'bullet', label: 'Bullet (-)' },
                  { value: 'checkbox', label: 'Checkbox (- [ ])' },
                ]}
                onChange={(val) =>
                  onUpdateSettings({
                    ...settings,
                    dailyNotesStarterMode: val as DailyNotesStarterMode,
                  })
                }
                theme={theme}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-5 gap-y-1">
              <SettingSwitchRow
                borderBottom
                label="Archive Tasks to Daily Note"
                description='Append completed tasks under "### Completed Tasks".'
                icon={<Archive size={14} style={{ color: theme.accent }} />}
                checked={Boolean(settings.archiveToDailyNotes)}
                onToggle={() =>
                  onUpdateSettings({
                    ...settings,
                    archiveToDailyNotes: !settings.archiveToDailyNotes,
                  })
                }
                theme={theme}
              />

              <SettingSwitchRow
                borderBottom
                label="Collapse Empty Past Entries"
                description="Fold older dates with only blank bullets or checkboxes."
                icon={<ChevronDown size={14} style={{ color: theme.accent }} />}
                checked={Boolean(settings.collapseEmptyDailyEntries)}
                onToggle={() =>
                  onUpdateSettings({
                    ...settings,
                    collapseEmptyDailyEntries: !settings.collapseEmptyDailyEntries,
                  })
                }
                theme={theme}
              />
            </div>
          </div>

          {/* 2. Daily Template & Recurring Rules */}
          <div className="space-y-2.5">
            <SectionSubheader title="Daily Template & Recurring Rules" theme={theme} />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <label className="text-xs font-semibold truncate">Daily Section Template</label>
                    {currentTemplateTrimmed && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            dailyNotesTemplate: '',
                          })
                        }
                        className="text-[11px] font-semibold hover:underline cursor-pointer"
                        style={{ color: theme.accent }}
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <SettingNativeSelect
                    ariaLabel="Daily Section Template Preset"
                    compact
                    value={templateSelectValue}
                    options={templateSelectOptions}
                    onChange={(val) => {
                      if (val === '__none__') {
                        onUpdateSettings({
                          ...settings,
                          dailyNotesTemplate: '',
                        });
                        return;
                      }
                      if (val === '__custom__') {
                        templateTextareaRef.current?.focus();
                        return;
                      }
                      const preset = DAILY_TEMPLATE_PRESETS.find((p) => p.id === val);
                      if (preset) {
                        onUpdateSettings({
                          ...settings,
                          dailyNotesTemplate: preset.template,
                        });
                      }
                    }}
                    theme={theme}
                    selectWidthClass="w-44 shrink-0"
                  />
                </div>

                <textarea
                  ref={templateTextareaRef}
                  rows={3}
                  value={settings.dailyNotesTemplate || ''}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      dailyNotesTemplate: e.target.value,
                    })
                  }
                  placeholder="Optional template supporting {{date}}, {{time}}, {{recurring}}..."
                  className="w-full px-2.5 py-1.5 rounded-[2px] border text-xs outline-none font-editor-mono resize-y"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                <p className="text-[10px]" style={{ color: theme.textSecondary }}>
                  Inserted under new daily date headings (separate from <code>/Templates</code>).
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 min-h-[36px]">
                  <label className="text-xs font-semibold truncate">
                    Recurring Daily Checklist Rules
                  </label>
                  {(settings.dailyRecurringChecklist || '').trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          dailyRecurringChecklist: '',
                        })
                      }
                      className="text-[11px] font-semibold hover:underline cursor-pointer shrink-0"
                      style={{ color: theme.accent }}
                    >
                      Clear
                    </button>
                  )}
                </div>

                <textarea
                  rows={3}
                  value={settings.dailyRecurringChecklist || ''}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      dailyRecurringChecklist: e.target.value,
                    })
                  }
                  placeholder={
                    '[weekdays] Review top 3 priorities\n[mon,wed,fri] Hydrate & stretch\n[1st] Monthly backup verification'
                  }
                  className="w-full px-2.5 py-1.5 rounded-[2px] border text-xs outline-none font-editor-mono resize-y"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
                <p className="text-[10px]" style={{ color: theme.textSecondary }}>
                  Prefixes: <code>[weekdays]</code>, <code>[weekends]</code>,{' '}
                  <code>[mon,wed,fri]</code>, <code>[1st]</code>, or plain daily lines.
                </p>
              </div>
            </div>

            <div
              className="px-2.5 py-1.5 rounded-[2px] border space-y-0.5"
              style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
            >
              <span
                className="text-[10px] font-semibold block"
                style={{ color: theme.textSecondary }}
              >
                Live Header Preview
              </span>
              <pre
                className="text-xs font-editor-mono whitespace-pre font-bold overflow-x-auto leading-snug"
                style={{ color: theme.headerColor }}
              >
                {previewBlock}
              </pre>
            </div>
          </div>

          {/* 3. Today Review & Section Order */}
          <div className="space-y-2.5">
            <SectionSubheader title="Today Review & Section Order" theme={theme} />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-center">
              <div className="flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <label
                    htmlFor="previous-days-lookback"
                    className="text-xs font-semibold block"
                    style={{ color: theme.textPrimary }}
                  >
                    Previous Days Lookback
                  </label>
                  <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                    Range scanned by Today and Review for open items.
                  </p>
                </div>
                <SettingNativeSelect
                  id="previous-days-lookback"
                  compact
                  value={String(settings.rolloverLookbackDays ?? 30)}
                  onChange={(val) =>
                    onUpdateSettings({
                      ...settings,
                      rolloverLookbackDays: Number(val),
                    })
                  }
                  theme={theme}
                  selectWidthClass="w-28 shrink-0"
                  options={[
                    { value: '7', label: '7 days' },
                    { value: '14', label: '14 days' },
                    { value: '30', label: '30 days' },
                    { value: '60', label: '60 days' },
                    { value: '90', label: '90 days' },
                    { value: '0', label: 'All days' },
                  ]}
                />
              </div>

              <SettingSwitchRow
                noBorderTop
                label="Auto-migrate [<] items to todo.txt"
                description="Marking an item [<] copies it to todo.txt with Undo."
                checked={Boolean(settings.autoMigrateScheduledToTodo)}
                onToggle={() =>
                  onUpdateSettings({
                    ...settings,
                    autoMigrateScheduledToTodo: !settings.autoMigrateScheduledToTodo,
                  })
                }
                theme={theme}
              />
            </div>

            {(() => {
              const currentOrder = normalizeTodaySectionOrder(settings.todaySectionOrder);
              const isDefaultOrder = DEFAULT_TODAY_SECTION_ORDER.every(
                (id, idx) => currentOrder[idx] === id
              );
              return (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <label className="text-xs font-semibold">Today Tab Section Order</label>
                      <span className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
                        Completed Today always stays last.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isDefaultOrder}
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          todaySectionOrder: [...DEFAULT_TODAY_SECTION_ORDER],
                        })
                      }
                      className={`text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        isDefaultOrder
                          ? 'opacity-40 cursor-not-allowed'
                          : 'hover:underline cursor-pointer'
                      }`}
                      style={{ color: theme.accent }}
                    >
                      <RotateCcw size={11} />
                      <span>Reset Order</span>
                    </button>
                  </div>

                  <SortableActionList<TodaySectionId>
                    items={todaySectionOrderToHelperItems(currentOrder)}
                    showVisibilityToggle={false}
                    maxHeightClass="max-h-none"
                    getItemMeta={(id) => {
                      const meta = TODAY_SECTION_META[id];
                      return {
                        label: meta.label,
                        desc: meta.description,
                        icon: getTodaySectionIcon(id, 14),
                      };
                    }}
                    theme={theme}
                    onReorder={(nextItems) =>
                      onUpdateSettings({
                        ...settings,
                        todaySectionOrder: helperItemsToTodaySectionOrder(nextItems),
                      })
                    }
                  />
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {activeTab === 'calendar' && (
        <DailyCalendarSettingsSection
          noBorderTop
          settings={settings}
          theme={theme}
          onUpdateSettings={onUpdateSettings}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'reminders' && (
        <DailyRemindersSettingsSection
          noBorderTop
          settings={settings}
          theme={theme}
          notes={notes}
          onUpdateSettings={onUpdateSettings}
          onJumpToReminderLine={onJumpToReminderLine}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
