import React from 'react';
import { Check, EyeOff, RotateCcw } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../../types';
import {
  DEFAULT_PRESERVED_ROLLOVER_STATES,
  DEFAULT_ROLLOVER_CHECKBOX_STATES,
  MarkdownCheckboxMarker,
  ROLLOVER_CONFIGURABLE_CHECKBOX_STATES,
  getCheckboxIconSvg,
  getEffectivePreservedRolloverMarkerSet,
  getEffectiveRolloverMarkerSet,
} from '../../utils/markdownCheckboxes';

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

  const activeRolloverList = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter((s) =>
    activeRolloverSet.has(s.marker)
  ).map((s) => s.marker);

  const preservedRolloverList = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter(
    (s) => activeRolloverSet.has(s.marker) && preservedRolloverSet.has(s.marker)
  ).map((s) => s.marker);

  const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';
  const ignoredTasks = settings.ignoredRolloverTasks ?? EMPTY_IGNORED;

  const isDefaultRolloverConfig =
    targetMode === 'unchecked' &&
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
              })
            }
            className="text-[11px] font-semibold hover:underline cursor-pointer shrink-0 whitespace-nowrap"
            style={{ color: theme.accent }}
          >
            Reset defaults
          </button>
        )}
      </div>

      {/* Included Checkbox States */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold">Included Checkbox States</span>
          <span className="font-mono tabular-nums opacity-70">
            {activeRolloverList.length} of {ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.length} selected
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.map((state) => {
            const isEnabled = activeRolloverSet.has(state.marker);
            return (
              <button
                key={state.stateKey}
                type="button"
                onClick={() => handleToggleRolloverState(state.marker)}
                aria-pressed={isEnabled}
                className="flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer min-w-0"
                style={{
                  backgroundColor: isEnabled ? state.bgTint : theme.bgSurfaceContainer,
                  borderColor: isEnabled ? state.borderTint : theme.border,
                  color: theme.textPrimary,
                }}
              >
                <span
                  className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: isEnabled ? state.bgTint : 'rgba(148, 163, 184, 0.08)',
                    borderColor: isEnabled ? state.borderTint : theme.border,
                    color: isEnabled ? state.accentColor : theme.textSecondary,
                  }}
                  dangerouslySetInnerHTML={{
                    __html: getCheckboxIconSvg(state.marker, 12),
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold truncate">{state.label}</div>
                  <div
                    className="text-[10px] font-mono opacity-70"
                    style={{ color: theme.textSecondary }}
                  >
                    {state.token}
                  </div>
                </div>
                <span
                  className="w-4 h-4 rounded border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: isEnabled ? state.accentColor : 'transparent',
                    borderColor: isEnabled ? state.accentColor : theme.border,
                    color: '#ffffff',
                  }}
                >
                  {isEnabled && <Check size={10} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>

        {activeRolloverList.length === 0 && (
          <p
            className="text-[11px] px-2.5 py-1.5 rounded-xl border"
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

      {/* Keep Past-Day Record For */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: theme.border }}>
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold">Keep Past-Day Record For</span>
          <span className="font-mono tabular-nums opacity-70">
            {preservedRolloverList.length === 0
              ? 'Move all (none kept)'
              : `${preservedRolloverList.length} kept`}
          </span>
        </div>
        <p className="text-[11px]" style={{ color: theme.textSecondary }}>
          Enabled states stay intact on past days when rolled over so your work record remains, and
          won&apos;t repeat once carried forward.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.map((state) => {
            const isIncluded = activeRolloverSet.has(state.marker);
            const isPreserved = isIncluded && preservedRolloverSet.has(state.marker);
            return (
              <button
                key={`preserve-${state.stateKey}`}
                type="button"
                disabled={!isIncluded}
                onClick={() => handleTogglePreservedState(state.marker)}
                aria-pressed={isPreserved}
                title={
                  isIncluded
                    ? `Toggle keeping ${state.label} (${state.token}) on its original day`
                    : `Enable ${state.label} in Included Checkbox States first`
                }
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-left transition-colors min-w-0 ${
                  isIncluded ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'
                }`}
                style={{
                  backgroundColor: isPreserved ? state.bgTint : theme.bgSurfaceContainer,
                  borderColor: isPreserved ? state.borderTint : theme.border,
                  color: theme.textPrimary,
                }}
              >
                <span
                  className="w-4 h-4 rounded flex items-center justify-center shrink-0"
                  style={{ color: isPreserved ? state.accentColor : theme.textSecondary }}
                  dangerouslySetInnerHTML={{
                    __html: getCheckboxIconSvg(state.marker, 12),
                  }}
                />
                <span className="text-[11px] font-medium truncate flex-1">{state.label}</span>
                <span
                  className="w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: isPreserved ? state.accentColor : 'transparent',
                    borderColor: isPreserved ? state.accentColor : theme.border,
                    color: '#ffffff',
                  }}
                >
                  {isPreserved && <Check size={9} strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* State When Moved to Today */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: theme.border }}>
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-semibold block">State When Moved to Today</label>
          <span className="text-[10px] font-mono opacity-70">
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
                className="min-h-[44px] py-2 px-3 rounded-xl border text-center transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: active ? theme.accent : theme.border,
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

      {/* Ignored Rollover Tasks Management */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: theme.border }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold flex items-center gap-1.5">
            <EyeOff size={12} style={{ color: theme.accent }} />
            <span>Ignored Rollover Tasks</span>
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[10px] font-mono tabular-nums opacity-70">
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

        {ignoredTasks.length === 0 ? (
          <p className="text-[11px] opacity-70" style={{ color: theme.textSecondary }}>
            No tasks are currently ignored from Roll Over.
          </p>
        ) : (
          <div
            className="max-h-40 overflow-y-auto divide-y rounded-xl border"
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
                <span className="truncate flex-1 font-mono text-[11px]">{signature}</span>
                <button
                  type="button"
                  onClick={() => handleRestoreIgnoredTask(signature)}
                  className="px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0 whitespace-nowrap"
                  style={{ borderColor: theme.border, color: theme.textSecondary }}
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
