import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Settings2,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { AppSettings, CalendarEventItem, DeviceCalendarInfo, ThemeDefinition } from '../types';
import {
  clearIcsCalendarSources,
  getCalendarPermissionState,
  getLoadedIcsCalendars,
  importIcsFilesToSession,
  isDeviceCalendarNativeSupported,
  loadCalendarEventsForDate,
  openDeviceCalendarSettings,
  removeIcsCalendarSource,
  requestCalendarPermissionState,
} from '../services/calendarService';
import {
  analyzeCalendarFilterState,
  collectDailySectionSignatures,
  formatCalendarEventLine,
  formatCalendarTimeToken,
  isCalendarEventAlreadyAdded,
  sortCalendarEvents,
  spliceCalendarEventsIntoDailyNote,
} from '../utils/dailyCalendar';
import { formatDateTokens, getLocalTodayString } from '../utils/dateFormatter';
import { getErrorMessage } from '../utils/errorUtils';

interface DailyCalendarImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  content: string;
  initialIsoDate?: string;
  settings: AppSettings;
  theme: ThemeDefinition;
  onChangeContent: (newContent: string) => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onJumpToLine?: (lineIndex: number) => void;
  onOpenCalendarSettings?: () => void;
}

function shiftIsoDate(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : new Date();
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 12, 0, 0);
  return getLocalTodayString(next);
}

function formatHumanDateLabel(isoDate: string, pattern: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  return formatDateTokens(dt, pattern || 'YYYY-MM-DD ddd');
}

export const DailyCalendarImportModal: React.FC<DailyCalendarImportModalProps> = ({
  isOpen,
  onClose,
  content,
  initialIsoDate,
  settings,
  theme,
  onChangeContent,
  onUpdateSettings,
  onJumpToLine,
  onOpenCalendarSettings,
}) => {
  const isNative = isDeviceCalendarNativeSupported();
  const todayIso = getLocalTodayString();

  const [targetIsoDate, setTargetIsoDate] = useState<string>(() => initialIsoDate || todayIso);
  const [permissionState, setPermissionState] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >('default');
  const [calendars, setCalendars] = useState<DeviceCalendarInfo[]>([]);
  const [rawEvents, setRawEvents] = useState<CalendarEventItem[]>([]);
  const [selectedEventIds, setSelectedEventIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const excludedIdSet = useMemo(
    () => new Set(settings.dailyCalendarExcludedIds ?? []),
    [settings.dailyCalendarExcludedIds]
  );
  const includeAllDay = settings.dailyCalendarIncludeAllDay ?? true;

  // Reset initial date whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setTargetIsoDate(
        initialIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(initialIsoDate)
          ? initialIsoDate
          : getLocalTodayString()
      );
      setErrorMsg(null);
    }
  }, [isOpen, initialIsoDate]);

  // Escape key dismissal
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const refreshEvents = useCallback(
    async (isoDate: string) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        if (isNative) {
          const perm = await getCalendarPermissionState();
          setPermissionState(perm.permission);
          if (!perm.granted) {
            const icsOnly = getLoadedIcsCalendars();
            if (icsOnly.length > 0) {
              const data = await loadCalendarEventsForDate(isoDate);
              setCalendars(data.calendars);
              setRawEvents(sortCalendarEvents(data.events));
            } else {
              setCalendars([]);
              setRawEvents([]);
            }
            setIsLoading(false);
            return;
          }
        } else {
          setPermissionState('unsupported');
        }

        const data = await loadCalendarEventsForDate(isoDate);
        if (data.permissionDenied) {
          setPermissionState('denied');
        }
        if (data.error) {
          setErrorMsg(data.error);
        }
        setCalendars(data.calendars);
        setRawEvents(sortCalendarEvents(data.events));
      } catch (err: unknown) {
        setErrorMsg(getErrorMessage(err, 'Unable to read calendar events for this date.'));
        setRawEvents([]);
      } finally {
        setIsLoading(false);
      }
    },
    [isNative]
  );

  useEffect(() => {
    if (!isOpen) return;
    void refreshEvents(targetIsoDate);
  }, [isOpen, targetIsoDate, reloadNonce, refreshEvents]);

  const sectionSignatures = useMemo(
    () => collectDailySectionSignatures(content, targetIsoDate, settings),
    [content, targetIsoDate, settings]
  );

  const filterDiag = useMemo(
    () => analyzeCalendarFilterState(rawEvents, calendars, excludedIdSet, includeAllDay),
    [rawEvents, calendars, excludedIdSet, includeAllDay]
  );

  const visibleEvents = useMemo(() => {
    return rawEvents.filter((ev) => {
      if (excludedIdSet.has(ev.calendarId)) return false;
      if (!includeAllDay && ev.isAllDay) return false;
      return true;
    });
  }, [rawEvents, excludedIdSet, includeAllDay]);

  const eventStates = useMemo(() => {
    return visibleEvents.map((ev) => ({
      event: ev,
      alreadyAdded: isCalendarEventAlreadyAdded(ev, sectionSignatures, settings),
    }));
  }, [visibleEvents, sectionSignatures, settings]);

  // Auto-select all visible events that are NOT already in daily-notes.md when events load/filter changes
  useEffect(() => {
    if (!isOpen) return;
    setSelectedEventIds(
      eventStates.filter((entry) => !entry.alreadyAdded).map((entry) => entry.event.id)
    );
  }, [isOpen, eventStates]);

  const selectedSet = useMemo(() => new Set(selectedEventIds), [selectedEventIds]);

  const selectedEvents = useMemo(
    () =>
      eventStates.filter((e) => !e.alreadyAdded && selectedSet.has(e.event.id)).map((e) => e.event),
    [eventStates, selectedSet]
  );

  const previewLines = useMemo(
    () => selectedEvents.slice(0, 3).map((ev) => formatCalendarEventLine(ev, settings)),
    [selectedEvents, settings]
  );

  if (!isOpen) return null;

  const selectableCount = eventStates.filter((e) => !e.alreadyAdded).length;
  const alreadyAddedCount = eventStates.filter((e) => e.alreadyAdded).length;
  const loadedIcsCalendars = calendars.filter((c) => c.source === 'ics');

  const handleRequestPermission = async () => {
    const res = await requestCalendarPermissionState();
    setPermissionState(res.permission);
    if (res.ok) {
      setReloadNonce((n) => n + 1);
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const result = await importIcsFilesToSession(files);
    if (result.error) {
      setErrorMsg(result.error);
    } else {
      setErrorMsg(null);
    }
    setReloadNonce((n) => n + 1);
  };

  const handleToggleCalendarFilter = (calendarId: string) => {
    const nextExcluded = new Set(settings.dailyCalendarExcludedIds ?? []);
    if (nextExcluded.has(calendarId)) {
      nextExcluded.delete(calendarId);
    } else {
      nextExcluded.add(calendarId);
    }
    onUpdateSettings({
      ...settings,
      dailyCalendarExcludedIds: Array.from(nextExcluded),
    });
  };

  const handleToggleAllDay = () => {
    onUpdateSettings({
      ...settings,
      dailyCalendarIncludeAllDay: !includeAllDay,
    });
  };

  const handleRevealHiddenCalendars = (calendarIdsToEnable?: string[]) => {
    if (!calendarIdsToEnable || calendarIdsToEnable.length === 0) {
      onUpdateSettings({
        ...settings,
        dailyCalendarExcludedIds: [],
      });
      return;
    }
    const toEnable = new Set(calendarIdsToEnable);
    onUpdateSettings({
      ...settings,
      dailyCalendarExcludedIds: (settings.dailyCalendarExcludedIds ?? []).filter(
        (id) => !toEnable.has(id)
      ),
    });
  };

  const handleToggleEvent = (eventId: string) => {
    setSelectedEventIds((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  };

  const handleToggleSelectAll = () => {
    const allNewIds = eventStates.filter((e) => !e.alreadyAdded).map((e) => e.event.id);
    if (selectedEvents.length === allNewIds.length) {
      setSelectedEventIds([]);
    } else {
      setSelectedEventIds(allNewIds);
    }
  };

  const handleRemoveIcsSource = (calendarId: string) => {
    removeIcsCalendarSource(calendarId);
    setReloadNonce((n) => n + 1);
  };

  const handleClearIcsSources = () => {
    clearIcsCalendarSources();
    setReloadNonce((n) => n + 1);
  };

  const handleConfirmImport = () => {
    if (selectedEvents.length === 0) return;
    const result = spliceCalendarEventsIntoDailyNote(
      content,
      targetIsoDate,
      selectedEvents,
      settings
    );
    if (result.addedCount > 0) {
      onChangeContent(result.updatedContent);
      if (onJumpToLine) {
        const jumpIdx = result.targetLineIndex;
        requestAnimationFrame(() => {
          onJumpToLine(jumpIdx);
        });
      }
    }
    onClose();
  };

  const dateLabel = formatHumanDateLabel(
    targetIsoDate,
    settings.dailyNotesDateFormat || 'YYYY-MM-DD ddd'
  );
  const contrastFg = theme.accentForeground;

  const formatTimeLabel = (ev: CalendarEventItem): string => {
    if (ev.isAllDay) return 'All day';
    const timeStyle = settings.dailyCalendarTimeStyle ?? '24h';
    const startStr = formatCalendarTimeToken(new Date(ev.startMs), timeStyle);
    if ((settings.dailyCalendarIncludeEndTime ?? true) && ev.endMs > ev.startMs) {
      const endStr = formatCalendarTimeToken(new Date(ev.endMs), timeStyle);
      if (endStr !== startStr) return `${startStr}–${endStr}`;
    }
    return startStr;
  };

  const showAndroidPermissionCard =
    isNative && permissionState !== 'granted' && loadedIcsCalendars.length === 0;
  const showIcsEmptyDropzone = !isNative && loadedIcsCalendars.length === 0 && !isLoading;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-calendar-modal-title"
    >
      <div
        className="w-full sm:max-w-lg rounded-t-[2px] sm:rounded-[2px] border flex flex-col max-h-[90vh] overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDraggingOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingOver(false);
          void handleFilesSelected(e.dataTransfer.files);
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarDays size={18} style={{ color: theme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <h2
                id="daily-calendar-modal-title"
                className="text-sm font-bold leading-tight truncate"
              >
                Import Calendar Events
              </h2>
              <p
                className="text-[11px] font-mono tabular-nums truncate"
                style={{ color: theme.textSecondary }}
              >
                Target section: {dateLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".ics,text/calendar"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-2.5 rounded-[2px] text-[11px] font-medium flex items-center gap-1.5 border hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              title="Load local .ics calendar file"
            >
              <Upload size={12} />
              <span>.ics</span>
            </button>
            {onOpenCalendarSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCalendarSettings();
                }}
                className="w-8 h-8 rounded-[2px] flex items-center justify-center hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
                title="Calendar import settings"
                aria-label="Calendar import settings"
              >
                <SlidersHorizontal size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[2px] flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Date Stepper Bar */}
        <div
          className="px-4 py-2 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTargetIsoDate((d) => shiftIsoDate(d, -1))}
              className="h-8 w-8 rounded-[2px] border flex items-center justify-center hover:brightness-110 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              aria-label="Previous day"
              title="Previous day"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => setTargetIsoDate(getLocalTodayString())}
              className="h-8 px-2.5 rounded-[2px] border text-[11px] font-semibold cursor-pointer hover:brightness-110"
              style={{
                backgroundColor:
                  targetIsoDate === todayIso ? theme.accentTonal : theme.bgSurfaceContainer,
                borderColor: targetIsoDate === todayIso ? theme.accent : theme.border,
                color: targetIsoDate === todayIso ? theme.accent : theme.textPrimary,
              }}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setTargetIsoDate((d) => shiftIsoDate(d, 1))}
              className="h-8 w-8 rounded-[2px] border flex items-center justify-center hover:brightness-110 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              aria-label="Next day"
              title="Next day"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <input
            type="date"
            value={targetIsoDate}
            onChange={(e) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                setTargetIsoDate(e.target.value);
              }
            }}
            className="h-8 px-2 rounded-[2px] border text-xs font-mono tabular-nums outline-none"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            aria-label="Select target date"
          />
        </div>

        {/* Calendar Filter & Source Strip */}
        {(calendars.length > 0 || loadedIcsCalendars.length > 0) && (
          <div
            className="px-4 py-2 border-b flex items-center justify-between gap-2 flex-wrap shrink-0"
            style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
          >
            <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
              {calendars.map((cal) => {
                const enabled = !excludedIdSet.has(cal.id);
                return (
                  <div
                    key={cal.id}
                    className="inline-flex items-center rounded-[2px] border text-[11px] overflow-hidden"
                    style={{
                      backgroundColor: enabled ? theme.accentTonal : theme.bgCanvas,
                      borderColor: enabled ? theme.accent : theme.border,
                      color: enabled ? theme.textPrimary : theme.textSecondary,
                      opacity: enabled ? 1 : 0.72,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleCalendarFilter(cal.id)}
                      className="px-2 py-1 flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                      title={
                        enabled ? `Hide events from ${cal.name}` : `Show events from ${cal.name}`
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-[1px] shrink-0"
                        style={{ backgroundColor: cal.color || theme.accent }}
                      />
                      <span className="truncate max-w-[140px] font-medium">{cal.name}</span>
                    </button>
                    {cal.source === 'ics' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveIcsSource(cal.id)}
                        className="px-1.5 py-1 border-l hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                        style={{ borderColor: theme.border }}
                        title={`Remove ${cal.name}`}
                        aria-label={`Remove ${cal.name}`}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                );
              })}

              {loadedIcsCalendars.length > 1 && (
                <button
                  type="button"
                  onClick={handleClearIcsSources}
                  className="px-2 py-1 rounded-[2px] text-[10px] font-medium hover:underline cursor-pointer"
                  style={{ color: theme.textSecondary }}
                >
                  Clear .ics
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleAllDay}
              className="px-2 py-1 rounded-[2px] border text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
              style={{
                backgroundColor: includeAllDay ? theme.accentTonal : theme.bgCanvas,
                borderColor: includeAllDay ? theme.accent : theme.border,
                color: includeAllDay ? theme.accent : theme.textSecondary,
              }}
              title="Toggle all-day events"
            >
              All-day {includeAllDay ? 'On' : 'Off'}
            </button>
          </div>
        )}

        {/* Body */}
        <div
          className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 min-h-[200px]"
          style={{
            outline: isDraggingOver ? `2px dashed ${theme.accent}` : undefined,
            outlineOffset: isDraggingOver ? '-6px' : undefined,
          }}
        >
          {errorMsg && (
            <div
              className="px-3.5 py-3 rounded-[2px] border text-xs flex items-center justify-between gap-3"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold">Unable to read device calendar events</p>
                <p className="text-[11px] break-words" style={{ color: theme.textSecondary }}>
                  {errorMsg}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="min-h-[44px] px-3.5 rounded-[2px] border text-xs font-semibold cursor-pointer hover:brightness-110 shrink-0 whitespace-nowrap"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                Retry
              </button>
            </div>
          )}

          {showAndroidPermissionCard ? (
            <div
              className="p-4 rounded-[2px] border space-y-3"
              style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold">Read-only Calendar Access Needed</p>
                <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
                  {permissionState === 'denied'
                    ? 'Calendar permission is currently denied in Android Settings. Enable Calendar access to import events offline directly into daily-notes.md.'
                    : 'Allow YAPTO to read your device calendars offline so you can pick meetings and all-day events for any day note.'}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {permissionState === 'denied' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void openDeviceCalendarSettings()}
                      className="h-9 px-3 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                      style={{ backgroundColor: theme.accent, color: contrastFg }}
                    >
                      <Settings2 size={14} />
                      <span>Open App Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReloadNonce((n) => n + 1)}
                      className="h-9 px-3 rounded-[2px] border text-xs font-medium cursor-pointer hover:brightness-110"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    >
                      Check Again
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRequestPermission()}
                    className="h-9 px-3 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                    style={{ backgroundColor: theme.accent, color: contrastFg }}
                  >
                    <CalendarDays size={14} />
                    <span>Allow Calendar Access</span>
                  </button>
                )}
              </div>
            </div>
          ) : showIcsEmptyDropzone ? (
            <div
              className="p-5 rounded-[2px] border border-dashed text-center space-y-3"
              style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
            >
              <FolderOpen size={24} className="mx-auto" style={{ color: theme.accent }} />
              <div className="space-y-1">
                <p className="text-xs font-semibold">Load a Local Calendar File (.ics)</p>
                <p
                  className="text-[11px] leading-relaxed max-w-sm mx-auto"
                  style={{ color: theme.textSecondary }}
                >
                  Drop a `.ics` export from Apple Calendar, Google Calendar, Outlook, or Thunderbird
                  here. Everything is parsed offline in your browser.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3.5 rounded-[2px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                style={{ backgroundColor: theme.accent, color: contrastFg }}
              >
                <Upload size={14} />
                <span>Choose .ics File</span>
              </button>
            </div>
          ) : isLoading ? (
            <div className="py-10 text-center text-xs" style={{ color: theme.textSecondary }}>
              Loading events for {targetIsoDate}…
            </div>
          ) : eventStates.length === 0 ? (
            errorMsg ? null : (
              <div
                className="p-4 rounded-[2px] border text-center space-y-2.5"
                style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
              >
                {filterDiag.rawCount > 0 ? (
                  <>
                    <p className="text-xs font-semibold">
                      {filterDiag.rawCount} {filterDiag.rawCount === 1 ? 'event' : 'events'} hidden
                      by active filters on {dateLabel}.
                    </p>
                    <p
                      className="text-[11px] leading-relaxed"
                      style={{ color: theme.textSecondary }}
                    >
                      {filterDiag.hiddenByCalendarCount > 0 && filterDiag.hiddenByAllDayCount > 0
                        ? `${filterDiag.hiddenByCalendarCount} hidden in excluded calendars (${filterDiag.hiddenCalendarNames.join(', ')}) · ${filterDiag.hiddenByAllDayCount} hidden because All-day is Off.`
                        : filterDiag.hiddenByCalendarCount > 0
                          ? `Hidden calendars: ${filterDiag.hiddenCalendarNames.join(', ')}.`
                          : `${filterDiag.hiddenByAllDayCount} all-day ${filterDiag.hiddenByAllDayCount === 1 ? 'event is' : 'events are'} hidden because All-day is Off.`}
                    </p>
                    <div className="flex items-center justify-center gap-2 flex-wrap pt-0.5">
                      {filterDiag.hiddenByCalendarCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleRevealHiddenCalendars(filterDiag.hiddenCalendarIds)}
                          className="min-h-[44px] px-3.5 rounded-[2px] text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap"
                          style={{ backgroundColor: theme.accent, color: contrastFg }}
                        >
                          Show Hidden Calendars
                        </button>
                      )}
                      {filterDiag.hiddenByAllDayCount > 0 && (
                        <button
                          type="button"
                          onClick={handleToggleAllDay}
                          className="min-h-[44px] px-3.5 rounded-[2px] border text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap"
                          style={{
                            backgroundColor: theme.bgSurfaceContainer,
                            borderColor: theme.border,
                            color: theme.textPrimary,
                          }}
                        >
                          Turn All-day On
                        </button>
                      )}
                    </div>
                  </>
                ) : filterDiag.allCalendarsExcluded ? (
                  <>
                    <p className="text-xs font-semibold">
                      All {filterDiag.totalCalendarCount} calendars are currently excluded.
                    </p>
                    <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                      Enable at least one calendar above to check events on {dateLabel}.
                    </p>
                    <div className="flex justify-center pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleRevealHiddenCalendars()}
                        className="min-h-[44px] px-3.5 rounded-[2px] text-xs font-semibold cursor-pointer hover:brightness-110 whitespace-nowrap"
                        style={{ backgroundColor: theme.accent, color: contrastFg }}
                      >
                        Show All Calendars
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-medium">No events found for {dateLabel}.</p>
                    <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                      {filterDiag.totalCalendarCount > 0
                        ? `Checked ${filterDiag.enabledCalendarCount} selected ${filterDiag.enabledCalendarCount === 1 ? 'calendar' : 'calendars'}. Try another date or load an additional .ics file.`
                        : 'Try another date above or load an additional .ics file.'}
                    </p>
                  </>
                )}
              </div>
            )
          ) : (
            <>
              {/* Select All Row */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span style={{ color: theme.textSecondary }}>
                  {selectableCount > 0
                    ? `${selectedEvents.length} of ${selectableCount} new selected`
                    : 'All events already present in note'}
                  {alreadyAddedCount > 0 && selectableCount > 0
                    ? ` · ${alreadyAddedCount} already added`
                    : ''}
                </span>
                {selectableCount > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="font-semibold hover:underline cursor-pointer"
                    style={{ color: theme.accent }}
                  >
                    {selectedEvents.length === selectableCount ? 'Select none' : 'Select all'}
                  </button>
                )}
              </div>

              {/* Event List */}
              <div className="space-y-1.5">
                {eventStates.map(({ event: ev, alreadyAdded }) => {
                  const isChecked = !alreadyAdded && selectedSet.has(ev.id);
                  const metaParts = [ev.calendarName];
                  if (ev.location) metaParts.push(ev.location);
                  if (alreadyAdded) metaParts.push('Already added');

                  return (
                    <button
                      key={ev.id}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleToggleEvent(ev.id)}
                      className={`w-full min-h-[46px] px-3 py-2 rounded-[2px] border flex items-start gap-2.5 text-left transition-colors ${
                        alreadyAdded
                          ? 'opacity-55 cursor-default'
                          : 'cursor-pointer hover:brightness-105'
                      }`}
                      style={{
                        backgroundColor: isChecked ? theme.accentTonal : theme.bgCanvas,
                        borderColor: isChecked ? theme.accent : theme.border,
                      }}
                    >
                      <span
                        className="mt-0.5 w-4 h-4 rounded-[2px] flex items-center justify-center shrink-0 border"
                        style={{
                          backgroundColor: isChecked
                            ? theme.accent
                            : alreadyAdded
                              ? theme.bgSurfaceContainer
                              : theme.bgSurface,
                          borderColor: isChecked ? theme.accent : theme.border,
                          color: isChecked ? contrastFg : theme.textSecondary,
                        }}
                      >
                        {(isChecked || alreadyAdded) && <Check size={11} strokeWidth={3} />}
                      </span>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span
                            className="text-xs font-mono tabular-nums font-semibold shrink-0"
                            style={{ color: ev.isAllDay ? theme.accent : theme.textPrimary }}
                          >
                            {formatTimeLabel(ev)}
                          </span>
                          <span className="text-xs font-medium break-words min-w-0">
                            {ev.title}
                          </span>
                        </div>
                        <div
                          className="flex items-center gap-1.5 mt-0.5 text-[11px] truncate"
                          style={{ color: theme.textSecondary }}
                        >
                          <span
                            className="w-2 h-2 rounded-[1px] shrink-0"
                            style={{ backgroundColor: ev.calendarColor || theme.accent }}
                          />
                          <span className="truncate">{metaParts.join(' · ')}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Live Markdown Output Preview */}
        {previewLines.length > 0 && (
          <div
            className="px-4 py-2 border-t space-y-1 shrink-0"
            style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
          >
            <div
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: theme.textSecondary }}
            >
              Markdown preview
            </div>
            <div className="font-mono text-[11px] leading-snug space-y-0.5 overflow-hidden">
              {previewLines.map((line, idx) => (
                <div key={idx} className="truncate">
                  {line}
                </div>
              ))}
              {selectedEvents.length > 3 && (
                <div className="text-[10px]" style={{ color: theme.textSecondary }}>
                  +{selectedEvents.length - 3} more…
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div
          className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: theme.border }}
        >
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 rounded-[2px] border text-xs font-medium cursor-pointer hover:brightness-110"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedEvents.length === 0}
            onClick={handleConfirmImport}
            className="h-9 px-3.5 rounded-[2px] text-xs font-semibold disabled:opacity-40 cursor-pointer hover:brightness-110 transition-all"
            style={{
              backgroundColor: theme.accent,
              color: contrastFg,
            }}
          >
            Add Events ({selectedEvents.length})
          </button>
        </div>
      </div>
    </div>
  );
};
