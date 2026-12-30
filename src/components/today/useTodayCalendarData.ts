import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarEventItem, DeviceCalendarInfo } from '../../types';
import {
  getCalendarPermissionState,
  getLoadedIcsCalendars,
  importIcsFilesToSession,
  isDeviceCalendarNativeSupported,
  loadCalendarEventsForDate,
  requestCalendarPermissionState,
  subscribeIcsCalendarChanges,
} from '../../services/calendarService';
import { analyzeCalendarFilterState, sortCalendarEvents } from '../../utils/dailyCalendar';
import { getErrorMessage } from '../../utils/errorUtils';
import { TodayDayAgenda } from '../../utils/todayAgenda';

export type TodayCalendarStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'permission-required'
  | 'permission-denied'
  | 'web-no-ics'
  | 'error';

interface UseTodayCalendarDataOptions {
  days: TodayDayAgenda[];
  excludedCalendarIds?: string[];
  includeAllDay?: boolean;
  onNotify?: (message: string) => void;
}

export function useTodayCalendarData({
  days,
  excludedCalendarIds,
  includeAllDay,
  onNotify,
}: UseTodayCalendarDataOptions) {
  const isNativeCalendarSupported = isDeviceCalendarNativeSupported();
  const [calendarStatus, setCalendarStatus] = useState<TodayCalendarStatus>('idle');
  const [calendarPermission, setCalendarPermission] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >('default');
  const [deviceCalendars, setDeviceCalendars] = useState<DeviceCalendarInfo[]>([]);
  const [eventsByDate, setEventsByDate] = useState<Record<string, CalendarEventItem[]>>({});
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [isCalendarRefreshing, setIsCalendarRefreshing] = useState(false);
  const [calendarReloadNonce, setCalendarReloadNonce] = useState(0);

  const icsInputRef = useRef<HTMLInputElement>(null);
  const calendarRequestIdRef = useRef(0);

  const visibleIsoDatesKey = useMemo(() => days.map((d) => d.isoDate).join(','), [days]);

  const refreshAgendaCalendars = useCallback(
    async (isoDates: string[]) => {
      if (isoDates.length === 0) return;
      const reqId = ++calendarRequestIdRef.current;
      setIsCalendarRefreshing(true);
      setCalendarStatus((prev) => (prev === 'idle' ? 'loading' : prev));
      setCalendarError(null);

      const dedupeCalendars = (lists: DeviceCalendarInfo[][]): DeviceCalendarInfo[] => {
        const seen = new Map<string, DeviceCalendarInfo>();
        for (const list of lists) {
          for (const cal of list) {
            if (!seen.has(cal.id)) seen.set(cal.id, cal);
          }
        }
        return Array.from(seen.values());
      };

      try {
        if (isNativeCalendarSupported) {
          const perm = await getCalendarPermissionState();
          if (calendarRequestIdRef.current !== reqId) return;
          setCalendarPermission(perm.permission);

          if (!perm.granted) {
            const loadedIcs = getLoadedIcsCalendars();
            if (loadedIcs.length > 0) {
              const results = await Promise.all(isoDates.map((d) => loadCalendarEventsForDate(d)));
              if (calendarRequestIdRef.current !== reqId) return;
              const nextByDate: Record<string, CalendarEventItem[]> = {};
              results.forEach((res, idx) => {
                nextByDate[isoDates[idx]] = sortCalendarEvents(res.events);
              });
              setDeviceCalendars(dedupeCalendars(results.map((r) => r.calendars)));
              setEventsByDate(nextByDate);
              setCalendarStatus('ready');
            } else {
              setDeviceCalendars([]);
              setEventsByDate({});
              setCalendarStatus(
                perm.permission === 'denied' ? 'permission-denied' : 'permission-required'
              );
            }
            return;
          }
        } else {
          setCalendarPermission('unsupported');
        }

        const results = await Promise.all(isoDates.map((d) => loadCalendarEventsForDate(d)));
        if (calendarRequestIdRef.current !== reqId) return;

        const allDenied =
          results.every((r) => r.permissionDenied) && getLoadedIcsCalendars().length === 0;
        if (allDenied) {
          setCalendarPermission('denied');
          setDeviceCalendars([]);
          setEventsByDate({});
          setCalendarStatus('permission-denied');
          return;
        }

        const calendars = dedupeCalendars(results.map((r) => r.calendars));
        const nextByDate: Record<string, CalendarEventItem[]> = {};
        let totalEvents = 0;
        let firstError: string | null = null;
        results.forEach((res, idx) => {
          const sorted = sortCalendarEvents(res.events);
          nextByDate[isoDates[idx]] = sorted;
          totalEvents += sorted.length;
          if (!firstError && res.error) firstError = res.error;
        });

        if (firstError && totalEvents === 0 && calendars.length === 0) {
          setDeviceCalendars([]);
          setEventsByDate({});
          setCalendarError(firstError);
          setCalendarStatus('error');
          return;
        }

        setDeviceCalendars(calendars);
        setEventsByDate(nextByDate);
        if (firstError) {
          setCalendarError(firstError);
        }

        if (!isNativeCalendarSupported && calendars.length === 0) {
          setCalendarStatus('web-no-ics');
        } else {
          setCalendarStatus('ready');
        }
      } catch (err: unknown) {
        if (calendarRequestIdRef.current !== reqId) return;
        setCalendarError(getErrorMessage(err, 'Unable to read calendar events.'));
        setCalendarStatus('error');
      } finally {
        if (calendarRequestIdRef.current === reqId) {
          setIsCalendarRefreshing(false);
        }
      }
    },
    [isNativeCalendarSupported]
  );

  useEffect(() => {
    const isoDates = visibleIsoDatesKey ? visibleIsoDatesKey.split(',') : [];
    void refreshAgendaCalendars(isoDates);
  }, [visibleIsoDatesKey, calendarReloadNonce, refreshAgendaCalendars]);

  // Keep Today Calendar synchronized when .ics files are imported/removed or tab regains focus
  useEffect(() => {
    const unsubIcs = subscribeIcsCalendarChanges(() => {
      setCalendarReloadNonce((n) => n + 1);
    });
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        setCalendarReloadNonce((n) => n + 1);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      unsubIcs();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  const excludedCalendarIdSet = useMemo(
    () => new Set(excludedCalendarIds ?? []),
    [excludedCalendarIds]
  );
  const includeAllDayEvents = includeAllDay ?? true;

  const getFilteredEventsForDate = useCallback(
    (isoDate: string) => {
      const raw = eventsByDate[isoDate] ?? [];
      const diag = analyzeCalendarFilterState(
        raw,
        deviceCalendars,
        excludedCalendarIdSet,
        includeAllDayEvents
      );
      const visible = raw.filter((ev) => {
        if (excludedCalendarIdSet.has(ev.calendarId)) return false;
        if (!includeAllDayEvents && ev.isAllDay) return false;
        return true;
      });
      return { raw, diag, visible };
    },
    [eventsByDate, deviceCalendars, excludedCalendarIdSet, includeAllDayEvents]
  );

  const totalVisibleCalendarEventsAcrossRange = useMemo(() => {
    let total = 0;
    for (const day of days) {
      total += getFilteredEventsForDate(day.isoDate).visible.length;
    }
    return total;
  }, [days, getFilteredEventsForDate]);

  const handleConnectNativeCalendar = async () => {
    const res = await requestCalendarPermissionState();
    setCalendarPermission(res.permission);
    if (res.ok) {
      setCalendarReloadNonce((n) => n + 1);
    } else if (res.permission === 'denied') {
      setCalendarStatus('permission-denied');
    }
  };

  const handleIcsFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const result = await importIcsFilesToSession(files);
    if (result.error) {
      setCalendarError(result.error);
      onNotify?.(result.error);
    } else if (result.importedCalendars.length > 0) {
      setCalendarError(null);
      const count = result.importedCalendars.length;
      onNotify?.(`Loaded ${count} ${count === 1 ? 'calendar' : 'calendars'} for Today`);
    }
  };

  const hasConnectedCalendarSource =
    (isNativeCalendarSupported && calendarPermission === 'granted') ||
    getLoadedIcsCalendars().length > 0;

  return {
    isNativeCalendarSupported,
    calendarStatus,
    calendarPermission,
    calendarError,
    isCalendarRefreshing,
    hasConnectedCalendarSource,
    icsInputRef,
    getFilteredEventsForDate,
    totalVisibleCalendarEventsAcrossRange,
    handleConnectNativeCalendar,
    handleIcsFilesPicked,
    triggerCalendarReload: () => setCalendarReloadNonce((n) => n + 1),
    openIcsFilePicker: () => icsInputRef.current?.click(),
  };
}
