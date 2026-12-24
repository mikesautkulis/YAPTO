import React, { useEffect, useRef, useState } from 'react';
import { Bell, Clock, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { TodayReminderAgendaItem } from '../utils/todayAgenda';
import {
  computePostponedByOffsetTarget,
  computePostponedReminderTarget,
  REMINDER_ADVANCE_PRESETS,
  REMINDER_POSTPONE_PRESETS,
  ReminderCustomOffsetUnit,
  ReminderTimingAdjustment,
} from '../utils/todayInlineEdit';

interface ReminderTimingPopoverProps {
  isOpen: boolean;
  anchorRect: { top: number; bottom: number; left: number; right: number } | null;
  triggerEl?: HTMLElement | null;
  reminder: TodayReminderAgendaItem | null;
  theme: ThemeDefinition;
  onAdjust: (reminder: TodayReminderAgendaItem, adjustment: ReminderTimingAdjustment) => void;
  onClose: () => void;
}

export const ReminderTimingPopover: React.FC<ReminderTimingPopoverProps> = ({
  isOpen,
  anchorRect,
  triggerEl = null,
  reminder,
  theme,
  onAdjust,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [customUnit, setCustomUnit] = useState<ReminderCustomOffsetUnit>('m');

  useEffect(() => {
    if (!isOpen || !reminder) return;
    setCustomAmount('');
    setCustomUnit('m');
  }, [isOpen, reminder?.id]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (triggerEl && triggerEl.contains(target)) return;
      onClose();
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
  }, [isOpen, onClose, triggerEl]);

  if (!isOpen || !anchorRect || !reminder) return null;

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const viewportH =
    typeof window !== 'undefined' && window.visualViewport
      ? window.visualViewport.height
      : typeof window !== 'undefined'
        ? window.innerHeight
        : 700;

  const menuWidth = Math.min(344, viewportW - 16);
  const estimatedHeight = 312;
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
  const hasValidClock = Number.isFinite(hours24) && Number.isFinite(minutes);

  const trimmedAmount = customAmount.trim();
  const parsedAmount = /^\d+$/.test(trimmedAmount) ? Number(trimmedAmount) : NaN;
  const validAmount =
    Number.isInteger(parsedAmount) && parsedAmount >= 1 && parsedAmount <= 999
      ? parsedAmount
      : null;

  const customEarlyToken = validAmount !== null ? `-${validAmount}${customUnit}` : null;
  const isCustomEarlyActive = Boolean(
    customEarlyToken && activeAdvanceSet.has(customEarlyToken.toLowerCase())
  );
  const customPostponePreview =
    validAmount !== null && hasValidClock
      ? computePostponedByOffsetTarget(
          {
            targetDateIso: reminder.targetDateIso,
            hours24,
            minutes,
            endTime24: reminder.endTime24,
          },
          validAmount,
          customUnit,
          now
        )
      : null;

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
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-tight"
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
                className="min-h-[40px] px-1 rounded-[2px] border text-[11px] font-mono font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap hover:brightness-110"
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

      {/* Postpone (+) — visually mirrored 5-column preset grid */}
      <div className="space-y-1.5 pb-2.5 mb-2.5 border-b" style={{ borderColor: theme.border }}>
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-tight"
            style={{ color: theme.textSecondary }}
          >
            <Clock size={11} style={{ color: theme.accent }} />
            <span>Postpone (+)</span>
          </span>
          <span className="text-[10px]" style={{ color: theme.textSecondary }}>
            Updates @time
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1">
          {REMINDER_POSTPONE_PRESETS.map((preset) => {
            const preview = hasValidClock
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
            const isTomorrow = preset.id === 'tomorrow';

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onAdjust(reminder, { kind: 'postpone', preset: preset.id });
                  onClose();
                }}
                className={`min-h-[40px] px-1 rounded-[2px] border font-semibold transition-colors cursor-pointer whitespace-nowrap hover:brightness-110 ${
                  isTomorrow ? 'text-[10px]' : 'text-[11px] font-mono tabular-nums'
                }`}
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
                title={
                  preview
                    ? `Postpone ${preset.label} → ${preview.previewLabel}`
                    : `Postpone ${preset.label}`
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom +/− Offset Bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-tight"
            style={{ color: theme.textSecondary }}
          >
            <SlidersHorizontal size={11} style={{ color: theme.accent }} />
            <span>Custom offset</span>
          </span>
          <span
            className="text-[10px] font-mono tabular-nums truncate"
            style={{ color: validAmount !== null ? theme.accent : theme.textSecondary }}
          >
            {validAmount !== null
              ? `${customEarlyToken} · +${validAmount}${customUnit}${
                  customPostponePreview ? ` → ${customPostponePreview.previewLabel}` : ''
                }`
              : 'Enter m / h / d'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1}
            max={999}
            step={1}
            inputMode="numeric"
            placeholder="45"
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)}
            aria-label="Custom offset amount"
            className="w-14 min-h-[40px] px-2 rounded-[2px] border text-xs font-mono tabular-nums text-center outline-none focus:ring-1 shrink-0"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          />
          <select
            value={customUnit}
            onChange={(e) => setCustomUnit(e.target.value as ReminderCustomOffsetUnit)}
            aria-label="Custom offset unit"
            className="w-13 min-h-[40px] px-1.5 rounded-[2px] border text-xs font-mono font-semibold outline-none focus:ring-1 shrink-0 cursor-pointer"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
              colorScheme: theme.type,
            }}
          >
            <option value="m">m</option>
            <option value="h">h</option>
            <option value="d">d</option>
          </select>

          <button
            type="button"
            disabled={validAmount === null}
            aria-pressed={isCustomEarlyActive}
            onClick={() => {
              if (!customEarlyToken) return;
              onAdjust(reminder, { kind: 'toggle-offset', token: customEarlyToken });
            }}
            className={`flex-1 min-h-[40px] px-2 rounded-[2px] border text-xs font-semibold whitespace-nowrap transition-colors ${
              validAmount === null
                ? 'opacity-40 cursor-not-allowed'
                : 'cursor-pointer hover:brightness-110'
            }`}
            style={{
              backgroundColor: isCustomEarlyActive ? theme.accentTonal : theme.bgSurfaceContainer,
              borderColor: isCustomEarlyActive ? theme.accent : theme.border,
              color: isCustomEarlyActive ? theme.accent : theme.textPrimary,
            }}
            title={
              customEarlyToken
                ? isCustomEarlyActive
                  ? `Remove ${customEarlyToken} early alert`
                  : `Add ${customEarlyToken} early alert`
                : 'Enter an amount to toggle early alert'
            }
          >
            − Early
          </button>

          <button
            type="button"
            disabled={validAmount === null}
            onClick={() => {
              if (validAmount === null) return;
              onAdjust(reminder, {
                kind: 'postpone-offset',
                amount: validAmount,
                unit: customUnit,
              });
              onClose();
            }}
            className={`flex-1 min-h-[40px] px-2 rounded-[2px] text-xs font-semibold whitespace-nowrap transition-opacity ${
              validAmount === null
                ? 'opacity-40 cursor-not-allowed'
                : 'cursor-pointer hover:brightness-110'
            }`}
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
            title={
              validAmount !== null && customPostponePreview
                ? `Postpone +${validAmount}${customUnit} → ${customPostponePreview.previewLabel}`
                : 'Enter an amount to postpone reminder'
            }
          >
            + Postpone
          </button>
        </div>
      </div>
    </div>
  );
};
