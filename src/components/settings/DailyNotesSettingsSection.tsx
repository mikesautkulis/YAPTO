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
import { SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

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
    <div className="space-y-4">
      {/* Sub-tab Switcher */}
      <div
        className="grid grid-cols-3 gap-1 p-1 rounded-[2px] border"
        style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
      >
        {[
          { id: 'format' as const, label: 'Format & Template', icon: <Calendar size={13} /> },
          { id: 'calendar' as const, label: 'Calendar', icon: <CalendarDays size={13} /> },
          { id: 'reminders' as const, label: 'Reminders', icon: <AlarmClock size={13} /> },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-pressed={isActive}
              className="min-h-[38px] px-2 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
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
          {/* Active File Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="text-[11px]" style={{ color: theme.textSecondary }}>
                File:{' '}
              </span>
              <span className="font-semibold" style={{ color: theme.textPrimary }}>
                {settings.dailyNotesFileName || 'daily-notes.md'}
              </span>
            </div>
            <button
              type="button"
              onClick={onJumpToWorkspacePaths}
              className="text-[11px] font-semibold hover:underline cursor-pointer whitespace-nowrap"
              style={{ color: theme.accent }}
            >
              Edit Path
            </button>
          </div>

          {/* Date Format */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
            <SettingNativeSelect
              label="Date Header Format"
              rightMeta={settings.dailyNotesDateFormat}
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
                placeholder="Custom date pattern (e.g. YYYY-MM-DD ddd)"
                className="w-full min-h-[44px] px-3 py-1.5 rounded-[2px] border text-xs font-mono outline-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>
          </div>

          {/* Time Format */}
          <SettingNativeSelect
            layout="row"
            label="Time Format"
            description={<span className="font-mono">{settings.dailyNotesTimeFormat}</span>}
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

          {/* Heading Level (3-option dropdown) + Insert Position (2-option buttons) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <SettingNativeSelect
              label="Heading Level"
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

            <div className="space-y-1.5">
              <label className="text-xs font-semibold block">New Entry Position</label>
              <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
                {[
                  { id: 'prepend' as const, label: 'Top (Newest)' },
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
                      className="min-h-[44px] px-2.5 py-2 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                        color: isSelected ? theme.accent : theme.textPrimary,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Switches */}
          <div className="space-y-1">
            <SettingSwitchRow
              label="Archive Tasks to Daily Note"
              description='Append completed tasks under "### Completed Tasks" when archiving.'
              icon={<Archive size={15} style={{ color: theme.accent }} />}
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
              label="Collapse Empty Past Entries"
              description="Fold past dates with only blank bullets/checkboxes, keeping today open."
              icon={<ChevronDown size={15} style={{ color: theme.accent }} />}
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

          {/* Starter Line (3-option dropdown) */}
          <div className="pt-3 border-t" style={{ borderColor: theme.border }}>
            <SettingNativeSelect
              layout="row"
              label="Auto-Created Entry Starter"
              description="Initial line inserted beneath newly created date headings."
              value={settings.dailyNotesStarterMode ?? 'none'}
              options={[
                { value: 'none', label: 'Heading Only (empty)' },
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

          {/* Daily Section Template */}
          <div className="pt-3 border-t space-y-2.5" style={{ borderColor: theme.border }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold">Daily Section Template</label>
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
                <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Inserted automatically under new daily date headings (separate from reusable{' '}
                  <span className="font-mono">/Templates</span> note files).
                </p>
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
                selectWidthClass="w-full sm:w-56 shrink-0"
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
              placeholder="Optional template supporting {{date}}, {{time}}, and {{recurring}}..."
              className="w-full px-3 py-2 rounded-[2px] border text-xs outline-none font-editor-mono resize-y"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Recurring Daily Checklist Rules */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <label className="text-xs font-semibold block">
                  Recurring Daily Checklist Rules
                </label>
                <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Prefixes: <span className="font-mono">[weekdays]</span>,{' '}
                  <span className="font-mono">[weekends]</span>,{' '}
                  <span className="font-mono">[mon,wed,fri]</span>,{' '}
                  <span className="font-mono">[1st]</span>, or plain lines (daily).
                </p>
              </div>
              {(settings.dailyRecurringChecklist || '').trim() && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      dailyRecurringChecklist: '',
                    })
                  }
                  className="text-[11px] font-semibold hover:underline cursor-pointer"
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
              className="w-full px-3 py-2 rounded-[2px] border text-xs outline-none font-editor-mono resize-y"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Previous Days Lookback Window */}
          <div className="pt-3 border-t space-y-1.5" style={{ borderColor: theme.border }}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="previous-days-lookback"
                  className="text-xs font-semibold block"
                  style={{ color: theme.textPrimary }}
                >
                  Previous Days Lookback Window
                </label>
                <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Controls how far back the <strong>Today</strong> tab and <strong>Review</strong>{' '}
                  modal scan for incomplete or scheduled items.
                </p>
              </div>
              <SettingNativeSelect
                id="previous-days-lookback"
                value={String(settings.rolloverLookbackDays ?? 30)}
                onChange={(val) =>
                  onUpdateSettings({
                    ...settings,
                    rolloverLookbackDays: Number(val),
                  })
                }
                theme={theme}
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
          </div>

          {/* Auto-migrate [<] Scheduled items to todo.txt */}
          <div className="pt-3 border-t space-y-1.5" style={{ borderColor: theme.border }}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="auto-migrate-scheduled-todo"
                  className="text-xs font-semibold block cursor-pointer"
                  style={{ color: theme.textPrimary }}
                >
                  Auto-migrate <code>[&lt;]</code> scheduled items to <code>todo.txt</code>
                </label>
                <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                  When enabled, marking any Daily Notes item <code>[&lt;]</code> (in{' '}
                  <strong>Today</strong>, <strong>Previous Days</strong>, <strong>Review</strong>,
                  or the editor) silently adds it to <code>todo.txt</code> with duplicate skipping
                  and <strong>Undo</strong>.
                </p>
              </div>
              <input
                id="auto-migrate-scheduled-todo"
                type="checkbox"
                checked={Boolean(settings.autoMigrateScheduledToTodo)}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    autoMigrateScheduledToTodo: e.target.checked,
                  })
                }
                className="w-4 h-4 rounded-[2px] shrink-0 cursor-pointer"
                style={{ accentColor: theme.accent }}
              />
            </div>
          </div>

          {/* Today Tab Section Order */}
          {(() => {
            const currentOrder = normalizeTodaySectionOrder(settings.todaySectionOrder);
            const isDefaultOrder = DEFAULT_TODAY_SECTION_ORDER.every(
              (id, idx) => currentOrder[idx] === id
            );
            return (
              <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <label className="text-xs font-semibold block">Today Tab Section Order</label>
                    <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                      Drag handles or use arrows to reorder Today headings. Completed Today always
                      stays last.
                    </p>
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

          {/* Compact Header Preview */}
          <div className="pt-3 border-t space-y-1" style={{ borderColor: theme.border }}>
            <span
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              Live Header Preview
            </span>
            <pre
              className="text-xs font-editor-mono whitespace-pre font-bold overflow-x-auto"
              style={{ color: theme.headerColor }}
            >
              {previewBlock}
            </pre>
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
