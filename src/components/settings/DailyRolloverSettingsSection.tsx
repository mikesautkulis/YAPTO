import React from 'react';
import { EyeOff, History, RotateCcw } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../../types';
import { ROLLOVER_LOOKBACK_PRESETS, normalizeRolloverLookbackDays } from '../../utils/dailyNotes';
import {
  DEFAULT_PRESERVED_ROLLOVER_STATES,
  DEFAULT_ROLLOVER_CHECKBOX_STATES,
  MarkdownCheckboxMarker,
  ROLLOVER_CONFIGURABLE_CHECKBOX_STATES,
  getCheckboxIconSvg,
  getEffectivePreservedRolloverMarkerSet,
  getEffectiveRolloverMarkerSet,
} from '../../utils/markdownCheckboxes';
import {
  ChecklistDropdownOption,
  SettingChecklistDropdown,
  SettingNativeSelect,
  SettingSwitchRow,
} from './SettingsPrimitives';

interface DailyRolloverSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  noBorderTop?: boolean;
}

const EMPTY_IGNORED: string[] = [];

export const DailyRolloverSettingsSection: React.FC<DailyRolloverSettingsSectionProps> = ({
  settings,
  theme,
  onUpdateSettings,
  noBorderTop = false,
}) => {
  const activeRolloverSet = getEffectiveRolloverMarkerSet(settings);
  const preservedRolloverSet = getEffectivePreservedRolloverMarkerSet(settings);

  const activeRolloverStates = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter((s) =>
    activeRolloverSet.has(s.marker)
  );
  const activeRolloverList = activeRolloverStates.map((s) => s.marker);

  const preservedRolloverStates = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter(
    (s) => activeRolloverSet.has(s.marker) && preservedRolloverSet.has(s.marker)
  );
  const preservedRolloverList = preservedRolloverStates.map((s) => s.marker);

  const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';
  const markSourceDeferred = Boolean(settings.rolloverMarkSourceDeferred);
  const hasNonDefaultPreservedStates = preservedRolloverList.some((m) => m !== '/');
  const lookbackDays = normalizeRolloverLookbackDays(settings.rolloverLookbackDays);
  const lookbackSelectValue = lookbackDays === null ? 'all' : String(lookbackDays);
  const lookbackOptions = [
    ...ROLLOVER_LOOKBACK_PRESETS.map((p) => ({ value: p.value, label: p.label })),
    ...(lookbackDays !== null && !ROLLOVER_LOOKBACK_PRESETS.some((p) => p.days === lookbackDays)
      ? [{ value: String(lookbackDays), label: `${lookbackDays} days` }]
      : []),
  ];
  const ignoredTasks = settings.ignoredRolloverTasks ?? EMPTY_IGNORED;

  const isDefaultRolloverConfig =
    targetMode === 'unchecked' &&
    !markSourceDeferred &&
    lookbackDays === null &&
    activeRolloverList.length === DEFAULT_ROLLOVER_CHECKBOX_STATES.length &&
    DEFAULT_ROLLOVER_CHECKBOX_STATES.every((m) => activeRolloverSet.has(m)) &&
    preservedRolloverList.length === DEFAULT_PRESERVED_ROLLOVER_STATES.length &&
    DEFAULT_PRESERVED_ROLLOVER_STATES.every((m) => preservedRolloverSet.has(m));

  const handleToggleRolloverState = (marker: MarkdownCheckboxMarker) => {
    const nextSet = new Set(activeRolloverSet);
    if (nextSet.has(marker)) {
      nextSet.delete(marker);
    } else {
      nextSet.add(marker);
    }
    const nextList = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter((s) => nextSet.has(s.marker)).map(
      (s) => s.marker
    );
    onUpdateSettings({
      ...settings,
      rolloverCheckboxStates: nextList,
    });
  };

  const handleTogglePreservedState = (marker: MarkdownCheckboxMarker) => {
    if (!activeRolloverSet.has(marker)) return;
    const nextSet = new Set(preservedRolloverSet);
    if (nextSet.has(marker)) {
      nextSet.delete(marker);
    } else {
      nextSet.add(marker);
    }
    const nextList = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter((s) => nextSet.has(s.marker)).map(
      (s) => s.marker
    );
    onUpdateSettings({
      ...settings,
      rolloverPreserveStates: nextList,
    });
  };

  const handleRestoreIgnoredTask = (signature: string) => {
    onUpdateSettings({
      ...settings,
      ignoredRolloverTasks: ignoredTasks.filter(
        (item) => item.toLowerCase() !== signature.toLowerCase()
      ),
    });
  };

  const handleClearIgnoredTasks = () => {
    onUpdateSettings({
      ...settings,
      ignoredRolloverTasks: [],
    });
  };

  const formatSummary = (
    items: typeof ROLLOVER_CONFIGURABLE_CHECKBOX_STATES,
    emptyLabel: string
  ) => {
    if (items.length === 0) return emptyLabel;
    if (items.length <= 2) {
      return items.map((s) => `${s.label} (${s.token})`).join(', ');
    }
    return `${items
      .slice(0, 2)
      .map((s) => s.label)
      .join(', ')} +${items.length - 2} more`;
  };

  const includedOptions: ChecklistDropdownOption[] = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.map(
    (state) => ({
      id: state.marker,
      label: state.label,
      token: state.token,
      iconHtml: getCheckboxIconSvg(state.marker, 12),
      checked: activeRolloverSet.has(state.marker),
      accentColor: state.accentColor,
      bgTint: state.bgTint,
      borderTint: state.borderTint,
    })
  );

  const preservedOptions: ChecklistDropdownOption[] = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.map(
    (state) => {
      const isIncluded = activeRolloverSet.has(state.marker);
      const isPreserved = isIncluded && preservedRolloverSet.has(state.marker);
      return {
        id: state.marker,
        label: state.label,
        token: state.token,
        iconHtml: getCheckboxIconSvg(state.marker, 12),
        checked: isPreserved,
        disabled: !isIncluded,
        disabledReason: `Enable ${state.label} in Included Checkbox States first`,
        accentColor: state.accentColor,
        bgTint: state.bgTint,
        borderTint: state.borderTint,
      };
    }
  );

  return (
    <div
      className={noBorderTop ? 'space-y-3' : 'space-y-3 pt-3 border-t'}
      style={{ borderColor: theme.border }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <label className="text-xs font-semibold block">Task Rollover Options</label>
          <p className="text-[11px]" style={{ color: theme.textSecondary }}>
            Choose which checkbox states from past days appear in Roll Over, which states keep their
            past-day record, and how moved items are written into Today.
          </p>
        </div>
        {!isDefaultRolloverConfig && (
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                ...settings,
                rolloverCheckboxStates: [...DEFAULT_ROLLOVER_CHECKBOX_STATES],
                rolloverPreserveStates: [...DEFAULT_PRESERVED_ROLLOVER_STATES],
                rolloverTargetStateMode: 'unchecked',
                rolloverMarkSourceDeferred: false,
                rolloverLookbackDays: null,
              })
            }
            className="text-[11px] font-semibold hover:underline cursor-pointer shrink-0 whitespace-nowrap"
            style={{ color: theme.accent }}
          >
            Reset defaults
          </button>
        )}
      </div>

      {/* Included Checkbox States Checklist Dropdown */}
      <div className="space-y-1.5">
        <SettingChecklistDropdown
          label="Included Checkbox States"
          rightMeta={`${activeRolloverList.length} of ${ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.length} selected`}
          summaryText={formatSummary(activeRolloverStates, 'None selected (rollover paused)')}
          options={includedOptions}
          onToggle={(id) => handleToggleRolloverState(id as MarkdownCheckboxMarker)}
          theme={theme}
        />

        {activeRolloverList.length === 0 && (
          <p
            className="text-[11px] px-2.5 py-1.5 rounded-[2px] border"
            style={{
              borderColor: theme.border,
              backgroundColor: theme.bgSurfaceContainer,
              color: theme.textSecondary,
            }}
          >
            No states selected — Daily Notes rollover counts and prompts are paused until at least
            one state is enabled.
          </p>
        )}
      </div>

      {/* Keep Past-Day Record For Checklist Dropdown */}
      <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
        <SettingChecklistDropdown
          label="Keep Past-Day Record For"
          rightMeta={
            preservedRolloverList.length === 0
              ? 'Move all (none kept)'
              : `${preservedRolloverList.length} kept`
          }
          description="Enabled states stay completely unchanged on past days when rolled over, overriding both Move (remove) and Mark Past-Day Item Deferred [>]."
          summaryText={formatSummary(preservedRolloverStates, 'Move all (none kept)')}
          options={preservedOptions}
          onToggle={(id) => handleTogglePreservedState(id as MarkdownCheckboxMarker)}
          theme={theme}
        />

        {hasNonDefaultPreservedStates && (
          <div
            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] border text-[11px]"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            <span className="min-w-0 leading-snug">
              Extra preserved states keep past-day items unchanged instead of removing or marking
              them [&gt;].
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  rolloverPreserveStates: [...DEFAULT_PRESERVED_ROLLOVER_STATES],
                })
              }
              className="px-2 py-1 rounded-[2px] text-[10px] font-semibold shrink-0 whitespace-nowrap cursor-pointer hover:brightness-110 transition-all"
              style={{
                backgroundColor: theme.accentTonal,
                color: theme.accent,
              }}
            >
              Reset to [/] only
            </button>
          </div>
        )}
      </div>

      {/* Lookback Window */}
      <div className="pt-2 border-t" style={{ borderColor: theme.border }}>
        <SettingNativeSelect
          layout="row"
          label="Lookback Window"
          description="How many calendar days back Roll Over scans across the modal, batch rollover, and Daily Notes badge."
          icon={<History size={13} style={{ color: theme.accent }} />}
          value={lookbackSelectValue}
          options={lookbackOptions}
          onChange={(val) => {
            const parsedDays = val === 'all' ? null : Number.parseInt(val, 10);
            onUpdateSettings({
              ...settings,
              rolloverLookbackDays:
                parsedDays !== null && Number.isFinite(parsedDays) && parsedDays >= 1
                  ? parsedDays
                  : null,
            });
          }}
          theme={theme}
          selectWidthClass="w-full sm:w-48 shrink-0"
        />
      </div>

      {/* State When Moved to Today */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: theme.border }}>
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-semibold block">State When Moved to Today</label>
          <span className="text-[10px] opacity-70">
            {targetMode === 'unchecked' ? 'Reset to [ ]' : 'Keep original'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
          {[
            {
              id: 'unchecked' as const,
              label: 'Reset to Unchecked [ ]',
              desc: 'Clear status tags when moving',
            },
            {
              id: 'unchanged' as const,
              label: 'Keep State Unchanged',
              desc: 'Preserve [>], [/], [<], etc.',
            },
          ].map((opt) => {
            const active = targetMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    rolloverTargetStateMode: opt.id,
                  })
                }
                className="min-h-[44px] py-2 px-3 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer"
                style={{
                  backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                  color: active ? theme.accent : theme.textPrimary,
                }}
              >
                <div className="text-[11px]">{opt.label}</div>
                <div className="text-[10px] opacity-70 font-normal">{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mark Past-Day Source Items Deferred */}
      <SettingSwitchRow
        label="Mark Past-Day Item Deferred [>]"
        description="Keep rolled-over items in their original past day marked [>] instead of deleting them. States listed under Keep Past-Day Record For (like [/]) keep their existing symbol."
        checked={markSourceDeferred}
        onToggle={() =>
          onUpdateSettings({
            ...settings,
            rolloverMarkSourceDeferred: !markSourceDeferred,
          })
        }
        theme={theme}
      />

      {/* Ignored Rollover Tasks Management */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: theme.border }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold flex items-center gap-1.5">
            <EyeOff size={12} style={{ color: theme.accent }} />
            <span>Ignored Rollover Tasks</span>
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[10px] tabular-nums opacity-70">
              {ignoredTasks.length} {ignoredTasks.length === 1 ? 'task' : 'tasks'}
            </span>
            {ignoredTasks.length > 0 && (
              <button
                type="button"
                onClick={handleClearIgnoredTasks}
                className="text-[11px] font-semibold hover:underline cursor-pointer"
                style={{ color: theme.accent }}
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        <p className="text-[11px] leading-snug opacity-75" style={{ color: theme.textSecondary }}>
          Only tasks you manually ignore are added here. Older builds may have listed tasks rolled
          to todo.txt—restore or clear them anytime.
        </p>

        {ignoredTasks.length === 0 ? (
          <p className="text-[11px] opacity-70" style={{ color: theme.textSecondary }}>
            No tasks are currently ignored from Roll Over.
          </p>
        ) : (
          <div
            className="max-h-40 overflow-y-auto divide-y rounded-[2px] border"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            {ignoredTasks.map((signature) => (
              <div
                key={signature}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <span className="truncate flex-1 text-[11px]">{signature}</span>
                <button
                  type="button"
                  onClick={() => handleRestoreIgnoredTask(signature)}
                  className="px-2 py-1 rounded-[2px] text-[10px] font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer shrink-0 whitespace-nowrap"
                  style={{ backgroundColor: theme.bgSurface, color: theme.textSecondary }}
                  title="Restore task so it can appear in Roll Over again"
                >
                  <RotateCcw size={10} />
                  <span>Restore</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
