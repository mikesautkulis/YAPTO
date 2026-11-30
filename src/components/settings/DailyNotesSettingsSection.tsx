import React from 'react';
import { AlarmClock, Archive, Calendar, ChevronDown, Clock, Repeat } from 'lucide-react';
import {
  AppSettings,
  DailyNotesStarterMode,
  NoteFile,
  ThemeDefinition,
} from '../../types';
import { DATE_PRESETS, TIME_PRESETS, buildDailyNoteHeader } from '../../utils/dateFormatter';
import { DAILY_TEMPLATE_PRESETS, buildDailyTemplateBody } from '../../utils/dailyNotes';
import { DailyRolloverSettingsSection } from './DailyRolloverSettingsSection';
import { DailyRemindersSettingsSection } from './DailyRemindersSettingsSection';
import { DailyNotesSubTab } from './settingsSearchIndex';
import { SettingSwitchRow } from './SettingsPrimitives';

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
  const now = new Date();
  const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
  const previewHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
  const previewBody = buildDailyTemplateBody(now, settings);
  const previewBlock = previewBody ? `${previewHeader}\n\n${previewBody}` : previewHeader;

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher */}
      <div
        className="grid grid-cols-3 gap-1 p-1 rounded-xl border"
        style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
      >
        {[
          { id: 'format' as const, label: 'Format & Template', icon: <Calendar size={13} /> },
          { id: 'rollover' as const, label: 'Rollover', icon: <Repeat size={13} /> },
          { id: 'reminders' as const, label: 'Reminders', icon: <AlarmClock size={13} /> },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-pressed={isActive}
              className="min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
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
              <span className="font-mono font-semibold" style={{ color: theme.textPrimary }}>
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
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">Date Header Format</label>
              <span className="text-[11px] font-mono opacity-75">
                {settings.dailyNotesDateFormat}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {DATE_PRESETS.map((preset) => {
                const isSelected = settings.dailyNotesDateFormat === preset.pattern;
                return (
                  <button
                    key={preset.pattern}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        dailyNotesDateFormat: preset.pattern,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl border text-left font-mono truncate transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                    title={preset.label}
                  >
                    {preset.pattern}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={settings.dailyNotesDateFormat}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  dailyNotesDateFormat: e.target.value,
                })
              }
              placeholder="Custom date pattern (e.g. YYYY-MM-DD ddd)"
              className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border text-xs outline-none font-mono"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Time Format */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">Time Format</label>
              <span className="text-[11px] font-mono opacity-75">
                {settings.dailyNotesTimeFormat}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {TIME_PRESETS.map((preset) => {
                const isSelected = settings.dailyNotesTimeFormat === preset.pattern;
                return (
                  <button
                    key={preset.pattern}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        dailyNotesTimeFormat: preset.pattern,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl border text-left font-mono truncate transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Heading Level + Insert Position */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold block">Heading Level</label>
              <div className="grid grid-cols-3 gap-1.5 text-xs font-semibold">
                {[
                  { level: 1 as const, label: '# H1' },
                  { level: 2 as const, label: '## H2' },
                  { level: 3 as const, label: '### H3' },
                ].map((opt) => {
                  const isSelected = (settings.dailyNotesHeaderLevel || 2) === opt.level;
                  return (
                    <button
                      key={opt.level}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          dailyNotesHeaderLevel: opt.level,
                        })
                      }
                      aria-pressed={isSelected}
                      className="min-h-[44px] px-2 py-2 rounded-xl border font-mono text-center transition-colors cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                        borderColor: isSelected ? theme.accent : theme.border,
                        color: isSelected ? theme.accent : theme.textPrimary,
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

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
                      className="min-h-[44px] px-2.5 py-2 rounded-xl border text-center transition-colors cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                        borderColor: isSelected ? theme.accent : theme.border,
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
              label="Auto-insert Timestamp"
              description="Add a timestamp sub-heading under new date headers."
              icon={<Clock size={15} style={{ color: theme.accent }} />}
              checked={Boolean(settings.dailyNotesIncludeTimestamp)}
              onToggle={() =>
                onUpdateSettings({
                  ...settings,
                  dailyNotesIncludeTimestamp: !settings.dailyNotesIncludeTimestamp,
                })
              }
              theme={theme}
            />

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

          {/* Starter Line */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
            <label className="text-xs font-semibold block">Auto-Created Entry Starter</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs font-semibold">
              {(
                [
                  { id: 'bullet', label: 'Bullet', sample: '-' },
                  { id: 'checkbox', label: 'Checkbox', sample: '- [ ]' },
                  { id: 'spaced-bullet', label: 'Spaced', sample: '"- "' },
                  { id: 'none', label: 'Heading Only', sample: '(empty)' },
                ] as {
                  id: DailyNotesStarterMode;
                  label: string;
                  sample: string;
                }[]
              ).map((opt) => {
                const isSelected = (settings.dailyNotesStarterMode ?? 'bullet') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        dailyNotesStarterMode: opt.id,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    <div className="text-[11px] truncate">{opt.label}</div>
                    <div className="text-[10px] font-mono opacity-75 truncate mt-0.5">
                      {opt.sample}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily Section Template */}
          <div className="pt-3 border-t space-y-2" style={{ borderColor: theme.border }}>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">Daily Section Template</label>
              {(settings.dailyNotesTemplate || '').trim() && (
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
            <div className="flex flex-wrap gap-1.5">
              {DAILY_TEMPLATE_PRESETS.map((preset) => {
                const isSelected =
                  (settings.dailyNotesTemplate || '').trim() === preset.template.trim();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        dailyNotesTemplate: preset.template,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <textarea
              rows={3}
              value={settings.dailyNotesTemplate || ''}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  dailyNotesTemplate: e.target.value,
                })
              }
              placeholder="Optional template supporting {{date}} and {{time}}..."
              className="w-full px-3 py-2 rounded-xl border text-xs outline-none font-mono resize-y"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Compact Header Preview */}
          <div className="pt-3 border-t space-y-1" style={{ borderColor: theme.border }}>
            <span className="text-[11px] font-semibold block" style={{ color: theme.textSecondary }}>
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

      {activeTab === 'rollover' && (
        <DailyRolloverSettingsSection
          noBorderTop
          settings={settings}
          theme={theme}
          onUpdateSettings={onUpdateSettings}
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
