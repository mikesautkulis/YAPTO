import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import { extractDailyDateHeadings, ensureDailyHeadingForDate } from '../utils/dailyNotes';
import { getLocalDateOffsetString, getLocalTodayString } from '../utils/dateFormatter';

interface DailyNotesJumpStripProps {
  content: string;
  settings: AppSettings;
  theme: ThemeDefinition;
  getLiveContent?: () => string;
  onChangeContent: (newContent: string) => void;
  onJumpToLine: (lineIndex: number) => void;
  onOpenCalendarImport?: (targetIsoDate?: string) => void;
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

export const DailyNotesJumpStrip: React.FC<DailyNotesJumpStripProps> = ({
  content,
  settings,
  theme,
  getLiveContent,
  onChangeContent,
  onJumpToLine,
  onOpenCalendarImport,
}) => {
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [directDateInput, setDirectDateInput] = useState('');
  const popoverWrapperRef = useRef<HTMLDivElement>(null);
  const pendingJumpIsoDateRef = useRef<string | null>(null);
  const pendingJumpToBlankLineRef = useRef<boolean>(false);

  const headings = useMemo(() => extractDailyDateHeadings(content, settings), [content, settings]);

  const existingIsoDates = useMemo(() => {
    const set = new Set<string>();
    for (const h of headings) {
      if (h.isoDate) set.add(h.isoDate);
    }
    return set;
  }, [headings]);

  const todayIso = getLocalTodayString();

  // Execute deferred jump once newly created heading appears in headings/editor doc
  useEffect(() => {
    const targetIso = pendingJumpIsoDateRef.current;
    if (!targetIso) return;
    const match = headings.find((h) => h.isoDate === targetIso || h.titleText.includes(targetIso));
    if (match) {
      const jumpToBlankLine = pendingJumpToBlankLineRef.current;
      pendingJumpIsoDateRef.current = null;
      pendingJumpToBlankLineRef.current = false;
      const lines = content.split('\n');
      const nextLineIdx = match.lineIndex + 1;
      const canJumpToBlankLine =
        jumpToBlankLine && nextLineIdx < lines.length && lines[nextLineIdx].trim() === '';
      requestAnimationFrame(() => {
        onJumpToLine(canJumpToBlankLine ? nextLineIdx : match.lineIndex);
      });
    }
  }, [content, headings, onJumpToLine]);

  // Dismiss popover on outside click or Escape key
  useEffect(() => {
    if (!isCalendarOpen) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (popoverWrapperRef.current && !popoverWrapperRef.current.contains(e.target as Node)) {
        setIsCalendarOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsCalendarOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCalendarOpen]);

  const handleToggleCalendar = () => {
    setIsCalendarOpen((prev) => {
      const next = !prev;
      if (next) {
        const now = new Date();
        setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
        setDirectDateInput(getLocalTodayString(now));
      }
      return next;
    });
  };

  const handlePickDate = (targetDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return;
    setIsCalendarOpen(false);

    const liveContent = getLiveContent ? getLiveContent() : content;
    const liveHeadings = extractDailyDateHeadings(liveContent, settings);
    const existing = liveHeadings.find(
      (h) => h.isoDate === targetDate || h.titleText.includes(targetDate)
    );
    if (existing) {
      onJumpToLine(existing.lineIndex);
      return;
    }

    const result = ensureDailyHeadingForDate(liveContent, targetDate, settings);
    if (result.created) {
      pendingJumpIsoDateRef.current = targetDate;
      pendingJumpToBlankLineRef.current = true;
      onChangeContent(result.updatedContent);
    }
  };

  const handleJumpToday = () => {
    const todayHeading = headings.find((h) => h.isToday);
    if (todayHeading) {
      onJumpToLine(todayHeading.lineIndex);
      return;
    }
    handlePickDate(todayIso);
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

  return (
    <div
      ref={popoverWrapperRef}
      className="min-h-[44px] sm:min-h-0 sm:h-9 px-2 border-b flex items-center gap-1.5 shrink-0 select-none text-xs relative z-30"
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
    >
      {/* Jump / Create Date Trigger */}
      <button
        type="button"
        onClick={handleToggleCalendar}
        className="min-h-[38px] sm:min-h-0 sm:h-6 px-2.5 sm:px-2 rounded-[2px] flex items-center gap-1 text-xs sm:text-[11px] font-medium hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
        style={{
          backgroundColor: isCalendarOpen ? theme.accentTonal : theme.bgSurfaceContainer,
          color: isCalendarOpen ? theme.accent : theme.textSecondary,
        }}
        title="Jump to or create any date entry"
        aria-expanded={isCalendarOpen}
        aria-label="Jump to date"
      >
        <CalendarPlus size={12} style={{ color: theme.accent }} />
        <span>Date</span>
        <ChevronDown
          size={11}
          className={`transition-transform duration-150 ${isCalendarOpen ? 'rotate-180' : 'opacity-65'}`}
        />
      </button>

      {onOpenCalendarImport && (
        <button
          type="button"
          onClick={() => onOpenCalendarImport()}
          className="min-h-[38px] sm:min-h-0 sm:h-6 px-2.5 sm:px-2 rounded-[2px] flex items-center gap-1 text-xs sm:text-[11px] font-medium hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            color: theme.textSecondary,
          }}
          title="Import events from calendar into daily-notes.md"
          aria-label="Import calendar events"
        >
          <CalendarDays size={12} style={{ color: theme.accent }} />
          <span>Events</span>
        </button>
      )}

      {/* Interactive Calendar Popover */}
      {isCalendarOpen && (
        <div
          className="absolute left-2 top-full mt-1 w-[276px] max-w-[calc(100vw-16px)] max-h-[min(360px,65vh)] overflow-y-auto rounded-[2px] border p-3 space-y-2.5 z-50 animate-in fade-in slide-in-from-top-1"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
            color: theme.textPrimary,
          }}
        >
          {/* Quick Presets */}
          <div className="grid grid-cols-4 gap-1 text-[11px] font-semibold">
            {[
              { label: 'Today', iso: getLocalDateOffsetString(0) },
              { label: 'Yest', iso: getLocalDateOffsetString(-1) },
              { label: 'Tmrw', iso: getLocalDateOffsetString(1) },
              { label: '+7d', iso: getLocalDateOffsetString(7) },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handlePickDate(preset.iso)}
                className="py-1 px-1.5 rounded-[2px] text-center hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor:
                    preset.iso === todayIso ? theme.accentTonal : theme.bgSurfaceContainer,
                  color: preset.iso === todayIso ? theme.accent : theme.textPrimary,
                }}
                title={`Jump to ${preset.iso}`}
              >
                {preset.label}
              </button>
            ))}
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
              const isTodayCell = cell.iso === todayIso;
              const hasEntry = existingIsoDates.has(cell.iso);
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handlePickDate(cell.iso!)}
                  className="h-7 rounded-[2px] flex flex-col items-center justify-center relative hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isTodayCell
                      ? theme.accent
                      : hasEntry
                        ? theme.accentTonal
                        : 'transparent',
                    color: isTodayCell
                      ? theme.accentForeground
                      : hasEntry
                        ? theme.accent
                        : theme.textPrimary,
                    fontWeight: isTodayCell || hasEntry ? 700 : 400,
                  }}
                  title={
                    hasEntry ? `Jump to ${cell.iso} (entry exists)` : `Create & jump to ${cell.iso}`
                  }
                >
                  <span className="leading-none">{cell.day}</span>
                  {hasEntry && !isTodayCell && (
                    <span
                      className="w-2 h-[2px] mt-0.5"
                      style={{ backgroundColor: theme.accent }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Direct YYYY-MM-DD Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handlePickDate(directDateInput.trim());
            }}
            className="pt-2 border-t flex items-center gap-1.5"
            style={{ borderColor: theme.border }}
          >
            <input
              type="text"
              value={directDateInput}
              onChange={(e) => setDirectDateInput(e.target.value)}
              placeholder="YYYY-MM-DD"
              aria-label="Enter date YYYY-MM-DD"
              className="flex-1 min-w-0 px-2 py-1 rounded-[2px] border text-[11px] outline-none"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
            <button
              type="submit"
              disabled={!/^\d{4}-\d{2}-\d{2}$/.test(directDateInput.trim())}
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

      {/* Scrollable Date Heading Jump Buttons */}
      <div className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
        {headings.length === 0 ? (
          <button
            type="button"
            onClick={handleJumpToday}
            className="min-h-[38px] sm:min-h-0 sm:h-6 px-2.5 sm:px-2 rounded-[2px] text-xs sm:text-[11px] font-medium flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.accentTonal,
              color: theme.accent,
            }}
          >
            <CalendarDays size={12} />
            <span>Add Today</span>
          </button>
        ) : (
          headings.slice(0, 20).map((h, idx) => (
            <button
              key={`${h.lineIndex}-${idx}`}
              type="button"
              onClick={() => onJumpToLine(h.lineIndex)}
              className="min-h-[38px] sm:min-h-0 sm:h-6 px-2.5 sm:px-2 rounded-[2px] text-xs sm:text-[11px] tabular-nums hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1"
              style={{
                backgroundColor: h.isToday ? theme.accentTonal : theme.bgSurfaceContainer,
                color: h.isToday ? theme.accent : theme.textSecondary,
                fontWeight: h.isToday ? 600 : 400,
              }}
              title={
                h.isToday
                  ? `Jump to today (${h.titleText})`
                  : `Jump to ${h.titleText}${
                      h.uncheckedCount > 0 ? ` · ${h.uncheckedCount} open tasks` : ''
                    }`
              }
            >
              <span>{h.isToday ? 'Today' : h.isoDate || h.titleText}</span>
              {!h.isToday && h.uncheckedCount > 0 && (
                <span className="tabular-nums opacity-70">({h.uncheckedCount})</span>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
};
