import React, { useEffect, useRef } from 'react';
import { Bell, Clock, RotateCcw } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { TodayReminderAgendaItem } from '../utils/todayAgenda';
import {
  computePostponedReminderTarget,
  REMINDER_ADVANCE_PRESETS,
  REMINDER_POSTPONE_PRESETS,
  ReminderTimingAdjustment,
} from '../utils/todayInlineEdit';

interface ReminderTimingPopoverProps {
  isOpen: boolean;
  anchorRect: { top: number; bottom: number; left: number; right: number } | null;
  reminder: TodayReminderAgendaItem | null;
  theme: ThemeDefinition;
  onAdjust: (reminder: TodayReminderAgendaItem, adjustment: ReminderTimingAdjustment) => void;
  onClose: () => void;
}

export const ReminderTimingPopover: React.FC<ReminderTimingPopoverProps> = ({
  isOpen,
  anchorRect,
  reminder,
  theme,
  onAdjust,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !anchorRect || !reminder) return null;

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const viewportH =
    typeof window !== 'undefined' && window.visualViewport
      ? window.visualViewport.height
      : typeof window !== 'undefined'
        ? window.innerHeight
        : 700;

  const menuWidth = Math.min(316, viewportW - 16);
  const estimatedHeight = 336;
  const spaceBelow = viewportH - anchorRect.bottom;
  const openAbove = spaceBelow < estimatedHeight && anchorRect.top > spaceBelow;

  const topPos = openAbove
    ? Math.max(8, anchorRect.top - estimatedHeight - 6)
    : Math.min(viewportH - estimatedHeight - 8, anchorRect.bottom + 6);
  const leftPos = Math.max(8, Math.min(viewportW - menuWidth - 8, anchorRect.right - menuWidth));

  const [hoursStr, minsStr] = reminder.time24.split(':');
  const hours24 = Number(hoursStr);
  const minutes = Number(minsStr);
  const activeAdvanceSet = new Set(
    reminder.offsetLabels
      .filter((label) => !label.startsWith('+'))
      .map((label) => label.toLowerCase())
  );
  const now = new Date();

  return (
    <div
      ref={menuRef}
      role="dialog"
      aria-label={`Timing options for ${reminder.title}`}
      className="fixed z-50 rounded-[2px] border p-2.5 select-none animate-in fade-in zoom-in-95 duration-100"
      style={{
        top: `${topPos}px`,
        left: `${leftPos}px`,
        width: `${menuWidth}px`,
        maxHeight: '78vh',
        overflowY: 'auto',
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
    >
      {/* Header */}
      <div
        className="pb-2 mb-2 border-b flex items-center justify-between gap-2"
        style={{ borderColor: theme.border }}
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">{reminder.title}</div>
          <div
            className="text-[11px] font-mono tabular-nums"
            style={{ color: theme.textSecondary }}
          >
            {reminder.displayTimeRange}
            {reminder.targetDateIso !== reminder.sectionDateIso
              ? ` · ${reminder.targetDateIso}`
              : ''}
          </div>
        </div>
      </div>

      {/* Early alerts (−) */}
      <div className="space-y-1.5 pb-2.5 mb-2.5 border-b" style={{ borderColor: theme.border }}>
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: theme.textSecondary }}
          >
            <Bell size={11} style={{ color: theme.accent }} />
            <span>Early alerts (−)</span>
          </span>
          {activeAdvanceSet.size > 0 && (
            <button
              type="button"
              onClick={() => onAdjust(reminder, { kind: 'clear-offsets' })}
              className="text-[11px] font-semibold flex items-center gap-1 hover:underline cursor-pointer whitespace-nowrap"
              style={{ color: theme.accent }}
            >
              <RotateCcw size={10} />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-1">
          {REMINDER_ADVANCE_PRESETS.map((token) => {
            const isActive = activeAdvanceSet.has(token.toLowerCase());
            return (
              <button
                key={token}
                type="button"
                aria-pressed={isActive}
                onClick={() => onAdjust(reminder, { kind: 'toggle-offset', token })}
                className="min-h-[36px] px-1 rounded-[2px] border text-[11px] font-mono font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap hover:brightness-110"
                style={{
                  backgroundColor: isActive ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: isActive ? theme.accent : theme.border,
                  color: isActive ? theme.accent : theme.textPrimary,
                }}
                title={isActive ? `Remove ${token} alert` : `Add ${token} early alert`}
              >
                {token}
              </button>
            );
          })}
        </div>
      </div>

      {/* Postpone (+) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 pb-0.5">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: theme.textSecondary }}
          >
            <Clock size={11} style={{ color: theme.accent }} />
            <span>Postpone (+)</span>
          </span>
          <span className="text-[10px]" style={{ color: theme.textSecondary }}>
            Updates @time
          </span>
        </div>

        <div className="space-y-1">
          {REMINDER_POSTPONE_PRESETS.map((preset) => {
            const preview =
              Number.isFinite(hours24) && Number.isFinite(minutes)
                ? computePostponedReminderTarget(
                    {
                      targetDateIso: reminder.targetDateIso,
                      hours24,
                      minutes,
                      endTime24: reminder.endTime24,
                    },
                    preset.id,
                    now
                  )
                : null;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onAdjust(reminder, { kind: 'postpone', preset: preset.id });
                  onClose();
                }}
                className="w-full min-h-[38px] px-2.5 rounded-[2px] border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                <span className="text-xs font-mono font-semibold tabular-nums whitespace-nowrap">
                  {preset.label}
                </span>
                {preview && (
                  <span
                    className="text-[11px] font-mono tabular-nums whitespace-nowrap"
                    style={{ color: theme.textSecondary }}
                  >
                    {preview.previewLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
