import React, { useEffect, useState } from 'react';
import { CalendarPlus, Clock, MapPin, Smartphone, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import {
  insertDeviceCalendarEvent,
  isDeviceCalendarNativeSupported,
} from '../services/calendarService';
import { buildNativeInsertCalendarPayload, DraftCalendarEvent } from '../utils/dailyCalendarExport';

interface SendToCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDraft: DraftCalendarEvent | null;
  sourceNoteName: string;
  theme: ThemeDefinition;
  onSuccess?: (message: string) => void;
}

function addOneHourClamped(time24: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time24);
  if (!m) return '10:00';
  const total = Math.min(23 * 60 + 59, Number(m[1]) * 60 + Number(m[2]) + 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const SendToCalendarModal: React.FC<SendToCalendarModalProps> = ({
  isOpen,
  onClose,
  initialDraft,
  sourceNoteName,
  theme,
  onSuccess,
}) => {
  const isNative = isDeviceCalendarNativeSupported();

  const [title, setTitle] = useState('');
  const [dateIso, setDateIso] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [startTime24, setStartTime24] = useState('09:00');
  const [endTime24, setEndTime24] = useState('10:00');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !initialDraft) return;
    setTitle(initialDraft.title);
    setDateIso(initialDraft.dateIso);
    setIsAllDay(initialDraft.isAllDay);
    setStartTime24(initialDraft.startTime24);
    setEndTime24(initialDraft.endTime24);
    setLocation(initialDraft.location);
    setDescription(initialDraft.description);
    setErrorMsg(null);
    setIsSubmitting(false);
  }, [isOpen, initialDraft]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !initialDraft) return null;

  const contrastFg = theme.type === 'dark' ? '#000000' : '#ffffff';

  const handleStartTimeChange = (nextStart: string) => {
    setStartTime24(nextStart);
    if (nextStart && (!endTime24 || nextStart >= endTime24)) {
      setEndTime24(addOneHourClamped(nextStart));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Please enter an event title.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso.trim())) {
      setErrorMsg('Please choose a valid event date.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const payload = buildNativeInsertCalendarPayload({
        title: trimmedTitle,
        dateIso: dateIso.trim(),
        isAllDay,
        startTime24,
        endTime24,
        location,
        description,
        hasDetectedTime: initialDraft.hasDetectedTime,
        hasDetectedDate: initialDraft.hasDetectedDate,
      });

      const res = await insertDeviceCalendarEvent(payload);
      if (res.ok) {
        onSuccess?.('Opened device calendar app');
        onClose();
      } else {
        setErrorMsg(res.error || 'Unable to open device calendar app.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-to-calendar-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-[2px] border flex flex-col max-h-[90vh] overflow-hidden transition-transform duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
          <span
            className="w-10 h-1 rounded-full opacity-35"
            style={{ backgroundColor: theme.textSecondary }}
          />
        </div>

        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarPlus size={18} style={{ color: theme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <h2
                id="send-to-calendar-modal-title"
                className="text-sm font-bold leading-tight truncate"
              >
                Send to Device Calendar
              </h2>
              <p
                className="text-[11px] tabular-nums truncate"
                style={{ color: theme.textSecondary }}
              >
                {sourceNoteName} ·{' '}
                {initialDraft.hasDetectedTime ? 'Time detected' : 'Default 09:00'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          {!isNative && (
            <div
              className="px-3 py-2.5 rounded-[2px] border text-xs flex items-start gap-2.5"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textSecondary,
              }}
            >
              <Smartphone size={15} className="shrink-0 mt-0.5" style={{ color: theme.accent }} />
              <span>
                Native calendar app handoff (Google Calendar, Outlook, etc.) runs inside the Android
                APK. You can still preview and adjust parsed fields here.
              </span>
            </div>
          )}

          {/* Event Title */}
          <div className="space-y-1">
            <label
              htmlFor="calendar-event-title"
              className="block text-xs font-medium"
              style={{ color: theme.textSecondary }}
            >
              Event title
            </label>
            <input
              id="calendar-event-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Event title"
              className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border text-sm outline-none focus:ring-1"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              autoFocus
            />
          </div>

          {/* Date & All-Day Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div className="space-y-1">
              <label
                htmlFor="calendar-event-date"
                className="block text-xs font-medium"
                style={{ color: theme.textSecondary }}
              >
                Date
              </label>
              <input
                id="calendar-event-date"
                type="date"
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border text-sm tabular-nums outline-none"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => setIsAllDay((prev) => !prev)}
              aria-pressed={isAllDay}
              className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border flex items-center justify-between text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: isAllDay ? theme.accentTonal : theme.bgCanvas,
                borderColor: isAllDay ? theme.accent : theme.border,
                color: isAllDay ? theme.accent : theme.textPrimary,
              }}
            >
              <span>All-day event</span>
              <span className="tabular-nums font-semibold">{isAllDay ? 'On' : 'Off'}</span>
            </button>
          </div>

          {/* Start & End Time */}
          {!isAllDay && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="calendar-event-start"
                  className="flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: theme.textSecondary }}
                >
                  <Clock size={12} />
                  <span>Start time</span>
                </label>
                <input
                  id="calendar-event-start"
                  type="time"
                  value={startTime24}
                  onChange={(e) => handleStartTimeChange(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border text-sm tabular-nums outline-none"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="calendar-event-end"
                  className="flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: theme.textSecondary }}
                >
                  <Clock size={12} />
                  <span>End time</span>
                </label>
                <input
                  id="calendar-event-end"
                  type="time"
                  value={endTime24}
                  onChange={(e) => setEndTime24(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border text-sm tabular-nums outline-none"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
              </div>
            </div>
          )}

          {/* Location */}
          <div className="space-y-1">
            <label
              htmlFor="calendar-event-location"
              className="flex items-center gap-1.5 text-xs font-medium"
              style={{ color: theme.textSecondary }}
            >
              <MapPin size={12} />
              <span>Location (optional)</span>
            </label>
            <input
              id="calendar-event-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Room, address, or meeting link"
              className="w-full min-h-[44px] px-3 py-2 rounded-[2px] border text-sm outline-none"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {/* Description */}
          <div className="space-y-1">
            <label
              htmlFor="calendar-event-description"
              className="block text-xs font-medium"
              style={{ color: theme.textSecondary }}
            >
              Notes / description
            </label>
            <textarea
              id="calendar-event-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Additional details from your note"
              className="w-full px-3 py-2 rounded-[2px] border text-sm outline-none resize-y min-h-[76px]"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="px-3 py-2 rounded-[2px] border text-xs"
              style={{
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                borderColor: 'rgba(239, 68, 68, 0.45)',
                color: theme.textPrimary,
              }}
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div
          className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-[2px] border text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            style={{
              backgroundColor: theme.accent,
              color: contrastFg,
            }}
          >
            <CalendarPlus size={15} />
            <span>{isSubmitting ? 'Opening...' : 'Open in Calendar App'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
