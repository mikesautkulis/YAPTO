import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { getLocalDateOffsetString, getLocalTodayString } from '../utils/dateFormatter';
import { addDaysToIso, parseIsoToLocalDate } from '../utils/todayAgenda';

interface TodayDatePickerPopoverProps {
  label: string;
  anchorIso: string;
  realTodayIso: string;
  horizonDays: 1 | 3 | 7;
  existingDailyIsoDates: Set<string>;
  theme: ThemeDefinition;
  onSelectDate: (isoDate: string) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toIsoDate(year: number, monthZeroIndexed: number, day: number): string {
  const m = String(monthZeroIndexed + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export const TodayDatePickerPopover: React.FC<TodayDatePickerPopoverProps> = ({
  label,
  anchorIso,
  realTodayIso,
  horizonDays,
  existingDailyIsoDates,
  theme,
  onSelectDate,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => {
    const dt = parseIsoToLocalDate(anchorIso) ?? new Date();
    return { year: dt.getFullYear(), month: dt.getMonth() };
  });
  const [directDateInput, setDirectDateInput] = useState(anchorIso);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const rangeIsoSet = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < horizonDays; i++) {
      set.add(addDaysToIso(anchorIso, i));
    }
    return set;
  }, [anchorIso, horizonDays]);

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        const dt = parseIsoToLocalDate(anchorIso) ?? new Date();
        setViewMonth({ year: dt.getFullYear(), month: dt.getMonth() });
        setDirectDateInput(anchorIso);
      }
      return next;
    });
  };

  const handlePickDate = (iso: string) => {
    if (!parseIsoToLocalDate(iso)) return;
    setIsOpen(false);
    onSelectDate(iso);
  };

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewMonth.year, viewMonth.month, 1).getDay();
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const cells: { day: number | null; iso: string | null }[] = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: toIsoDate(viewMonth.year, viewMonth.month, d),
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null });
    }
    return cells;
  }, [viewMonth.year, viewMonth.month]);

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const nextDate = new Date(prev.year, prev.month + delta, 1);
      return { year: nextDate.getFullYear(), month: nextDate.getMonth() };
    });
  };

  const presets = useMemo(() => {
    const ref = parseIsoToLocalDate(realTodayIso) ?? new Date();
    return [
      { label: 'Today', iso: getLocalTodayString(ref) },
      { label: 'Yest', iso: getLocalDateOffsetString(-1, ref) },
      { label: 'Tmrw', iso: getLocalDateOffsetString(1, ref) },
      { label: '+7d', iso: getLocalDateOffsetString(7, ref) },
    ];
  }, [realTodayIso]);

  return (
    <div ref={wrapperRef} className="relative min-w-0">
      <button
        type="button"
        onClick={handleToggle}
        className="group inline-flex items-center gap-1.5 min-w-0 max-w-full rounded-[2px] px-1.5 -mx-1.5 py-0.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer text-left"
        aria-expanded={isOpen}
        aria-label={`Choose agenda date, currently ${label}`}
        title="Pick agenda start date"
      >
        <CalendarDays size={16} className="shrink-0 opacity-75" style={{ color: theme.accent }} />
        <span
          className="text-lg sm:text-2xl font-bold tracking-tight truncate"
          style={{ color: theme.textPrimary }}
        >
          {label}
        </span>
        <ChevronDown
          size={15}
          className={`shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : 'opacity-60 group-hover:opacity-100'
          }`}
          style={{ color: theme.textSecondary }}
        />
      </button>

      {isOpen && (
        <div
          className="absolute left-0 top-full mt-1.5 w-[276px] max-w-[calc(100vw-24px)] max-h-[min(380px,68vh)] overflow-y-auto rounded-[2px] border p-3 space-y-2.5 z-50"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
            color: theme.textPrimary,
          }}
        >
          {/* Quick Presets */}
          <div className="grid grid-cols-4 gap-1 text-[11px] font-semibold">
            {presets.map((preset) => {
              const isSelected = preset.iso === anchorIso;
              const isRealTodayPreset = preset.iso === realTodayIso;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handlePickDate(preset.iso)}
                  className="py-1 px-1.5 rounded-[2px] text-center hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: isSelected
                      ? theme.accent
                      : isRealTodayPreset
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    color: isSelected
                      ? theme.accentForeground
                      : isRealTodayPreset
                        ? theme.accent
                        : theme.textPrimary,
                  }}
                  title={`Jump to ${preset.iso}`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Month Header */}
          <div className="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              title="Previous month"
              aria-label="Previous month"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="text-xs font-bold tracking-tight">
              {MONTH_NAMES[viewMonth.month]} {viewMonth.year}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              title="Next month"
              aria-label="Next month"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold opacity-60">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-0.5">
                {wd}
              </div>
            ))}
          </div>

          {/* Calendar Day Grid */}
          <div className="grid grid-cols-7 gap-0.5 text-[11px] tabular-nums">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.iso) {
                return <div key={`empty-${idx}`} className="h-7" />;
              }
              const isAnchorCell = cell.iso === anchorIso;
              const isRealTodayCell = cell.iso === realTodayIso;
              const isInRange = horizonDays > 1 && rangeIsoSet.has(cell.iso) && !isAnchorCell;
              const hasEntry = existingDailyIsoDates.has(cell.iso);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handlePickDate(cell.iso!)}
                  className="h-7 rounded-[2px] flex flex-col items-center justify-center relative hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isAnchorCell
                      ? theme.accent
                      : isInRange
                        ? theme.accentTonal
                        : 'transparent',
                    color: isAnchorCell
                      ? theme.accentForeground
                      : isRealTodayCell || isInRange
                        ? theme.accent
                        : theme.textPrimary,
                    fontWeight: isAnchorCell || isRealTodayCell || hasEntry ? 700 : 400,
                    outline:
                      isRealTodayCell && !isAnchorCell ? `1px solid ${theme.accent}` : undefined,
                    outlineOffset: '-1px',
                  }}
                  title={hasEntry ? `View ${cell.iso} (Daily Note exists)` : `View ${cell.iso}`}
                >
                  <span className="leading-none">{cell.day}</span>
                  {hasEntry && !isAnchorCell && (
                    <span
                      className="w-2 h-[2px] mt-0.5"
                      style={{ backgroundColor: theme.accent }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Direct Date Picker Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handlePickDate(directDateInput.trim());
            }}
            className="pt-2 border-t flex items-center gap-1.5"
            style={{ borderColor: theme.border }}
          >
            <input
              type="date"
              value={directDateInput}
              onChange={(e) => {
                setDirectDateInput(e.target.value);
                if (parseIsoToLocalDate(e.target.value)) {
                  handlePickDate(e.target.value);
                }
              }}
              aria-label="Pick date"
              className="flex-1 min-w-0 px-2 py-1 rounded-[2px] border text-[11px] outline-none"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
            <button
              type="submit"
              disabled={!parseIsoToLocalDate(directDateInput.trim())}
              className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentForeground,
              }}
            >
              Go
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
