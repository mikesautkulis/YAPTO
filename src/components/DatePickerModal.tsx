import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, X } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import { formatDateTokens, getLocalTodayString } from '../utils/dateFormatter';

interface DatePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (formattedDate: string) => void;
  settings: AppSettings;
  theme: ThemeDefinition;
}

export const DatePickerModal: React.FC<DatePickerModalProps> = ({
  isOpen,
  onClose,
  onInsert,
  settings,
  theme,
}) => {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [customDateStr, setCustomDateStr] = useState('');
  const dateFormatPattern = settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd';

  // Reset custom input to today whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setCustomDateStr(getLocalTodayString());
    }
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const dates = useMemo(() => {
    const today = new Date();
    const tmrw = new Date(Date.now() + 86400000);
    const in3Days = new Date(Date.now() + 86400000 * 3);
    const inWeek = new Date(Date.now() + 86400000 * 7);

    return {
      today,
      tmrw,
      in3Days,
      inWeek,
      todayFormatted: formatDateTokens(today, dateFormatPattern),
    };
  }, [dateFormatPattern, isOpen]);

  const handleSelectDate = (date: Date) => {
    const formatted = formatDateTokens(date, dateFormatPattern);
    onInsert(formatted);
    onClose();
  };

  const handleSelectIsoDate = (iso: string) => {
    const trimmed = iso.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return;
    const [year, month, day] = trimmed.split('-').map(Number);
    if (!year || !month || !day) return;
    handleSelectDate(new Date(year, month - 1, day, 12, 0, 0));
  };

  const openDatePicker = () => {
    const el = dateInputRef.current;
    if (!el) return;
    try {
      if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function') {
        el.showPicker();
      } else {
        el.focus();
      }
    } catch {
      el.focus();
    }
  };

  if (!isOpen) return null;

  const isCustomValid = /^\d{4}-\d{2}-\d{2}$/.test(customDateStr.trim());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/65 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-y-auto rounded-[2px] p-5 border animate-in fade-in zoom-in-95 space-y-3"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between pb-2 border-b"
          style={{ borderColor: theme.border }}
        >
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Calendar size={16} className="text-amber-400" />
            <span>Insert Date</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-1.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => handleSelectDate(dates.today)}
            className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all text-red-400 cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            Today ({dates.todayFormatted})
          </button>

          <button
            type="button"
            onClick={() => handleSelectDate(dates.tmrw)}
            className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all text-amber-400 cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            Tomorrow
          </button>

          <button
            type="button"
            onClick={() => handleSelectDate(dates.in3Days)}
            className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all text-yellow-500 cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            In 3 Days
          </button>

          <button
            type="button"
            onClick={() => handleSelectDate(dates.inWeek)}
            className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
          >
            Next Week (7 days)
          </button>

          <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
            <label
              htmlFor="markdown-custom-date-input"
              className="text-[11px] opacity-70 block cursor-pointer select-none"
              onClick={openDatePicker}
            >
              Custom Date:
            </label>
            <input
              id="markdown-custom-date-input"
              ref={dateInputRef}
              type="date"
              value={isCustomValid ? customDateStr.trim() : ''}
              onClick={(e) => {
                e.stopPropagation();
                openDatePicker();
              }}
              onChange={(e) => {
                if (e.target.value) {
                  setCustomDateStr(e.target.value);
                  handleSelectIsoDate(e.target.value);
                }
              }}
              className="w-full px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
                colorScheme: theme.type === 'dark' ? 'dark' : 'light',
              }}
            />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSelectIsoDate(customDateStr);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={customDateStr}
                onChange={(e) => setCustomDateStr(e.target.value)}
                placeholder="YYYY-MM-DD"
                aria-label="Enter custom date YYYY-MM-DD"
                className="flex-1 min-w-0 px-2 py-1 rounded-[2px] border text-xs outline-none"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
              <button
                type="submit"
                disabled={!isCustomValid}
                className="px-2.5 py-1 rounded-[2px] text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.type === 'dark' ? '#000000' : '#ffffff',
                }}
              >
                Apply
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
