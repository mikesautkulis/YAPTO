import { CalendarEventItem, DeviceCalendarInfo } from '../types';
import { getIcsEventsForIsoDate, parseIcsCalendar, ParsedIcsCalendar } from '../utils/icsParser';
import {
  getNativeCalendarEventsForDay,
  getNativeCalendarPermissionStatus,
  insertNativeCalendarEvent,
  isNativeAndroidRuntime,
  listNativeDeviceCalendars,
  NativeCalendarPermissionStatus,
  NativeInsertCalendarEventInput,
  openNativeAppSettings,
  openNativeCalendarEvent,
  requestNativeCalendarPermission,
} from './yaptoNativeBridge';

let sessionIcsCalendars: ParsedIcsCalendar[] = [];
const icsChangeListeners = new Set<() => void>();

function notifyIcsCalendarChanges(): void {
  for (const listener of icsChangeListeners) {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeIcsCalendarChanges(listener: () => void): () => void {
  icsChangeListeners.add(listener);
  return () => {
    icsChangeListeners.delete(listener);
  };
}

export function isDeviceCalendarNativeSupported(): boolean {
  return isNativeAndroidRuntime();
}

export async function getCalendarPermissionState(): Promise<NativeCalendarPermissionStatus> {
  if (!isNativeAndroidRuntime()) {
    return { permission: 'unsupported', granted: false };
  }
  return getNativeCalendarPermissionStatus();
}

export async function requestCalendarPermissionState(): Promise<{
  ok: boolean;
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
}> {
  if (!isNativeAndroidRuntime()) {
    return { ok: false, permission: 'unsupported' };
  }
  return requestNativeCalendarPermission();
}

export async function openDeviceCalendarSettings(): Promise<boolean> {
  return openNativeAppSettings();
}

export function getLoadedIcsCalendars(): DeviceCalendarInfo[] {
  return sessionIcsCalendars.map((c) => c.calendar);
}

export function removeIcsCalendarSource(calendarId: string): void {
  const prevLen = sessionIcsCalendars.length;
  sessionIcsCalendars = sessionIcsCalendars.filter((c) => c.calendar.id !== calendarId);
  if (sessionIcsCalendars.length !== prevLen) {
    notifyIcsCalendarChanges();
  }
}

export function clearIcsCalendarSources(): void {
  if (sessionIcsCalendars.length === 0) return;
  sessionIcsCalendars = [];
  notifyIcsCalendarChanges();
}

export async function importIcsFilesToSession(files: File[]): Promise<{
  importedCalendars: DeviceCalendarInfo[];
  error?: string;
}> {
  const validFiles = files.filter(
    (f) => f.name.toLowerCase().endsWith('.ics') || f.type === 'text/calendar'
  );
  if (validFiles.length === 0) {
    return {
      importedCalendars: [],
      error: 'Please choose one or more .ics calendar files.',
    };
  }

  const importedCalendars: DeviceCalendarInfo[] = [];
  for (const file of validFiles) {
    try {
      const content = await file.text();
      const stableId = `ics:${file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}`;
      const parsed = parseIcsCalendar(content, {
        calendarId: stableId,
        fileName: file.name,
      });
      const existingIdx = sessionIcsCalendars.findIndex(
        (c) => c.calendar.id === parsed.calendar.id
      );
      if (existingIdx !== -1) {
        sessionIcsCalendars[existingIdx] = parsed;
      } else {
        sessionIcsCalendars = [...sessionIcsCalendars, parsed];
      }
      importedCalendars.push(parsed.calendar);
    } catch {
      if (importedCalendars.length > 0) {
        notifyIcsCalendarChanges();
      }
      return {
        importedCalendars,
        error: `Unable to parse "${file.name}". Ensure it is a valid .ics calendar file.`,
      };
    }
  }

  if (importedCalendars.length > 0) {
    notifyIcsCalendarChanges();
  }
  return { importedCalendars };
}

export async function loadCalendarEventsForDate(targetIsoDate: string): Promise<{
  permissionDenied: boolean;
  calendars: DeviceCalendarInfo[];
  events: CalendarEventItem[];
  error?: string;
}> {
  const calendars: DeviceCalendarInfo[] = [];
  const events: CalendarEventItem[] = [];
  const errors: string[] = [];
  let permissionDenied = false;

  if (isNativeAndroidRuntime()) {
    const [calRes, evRes] = await Promise.all([
      listNativeDeviceCalendars(),
      getNativeCalendarEventsForDay(targetIsoDate),
    ]);
    if (calRes.permissionDenied || evRes.permissionDenied) {
      permissionDenied = true;
    } else {
      if (calRes.error) errors.push(calRes.error);
      if (evRes.error) errors.push(evRes.error);
      for (const c of calRes.calendars) {
        calendars.push({
          id: `android:${c.id}`,
          name: c.name,
          accountName: c.accountName || undefined,
          color: c.color,
          isPrimary: c.isPrimary,
          source: 'android',
        });
      }
      for (const e of evRes.events) {
        events.push({
          id: `android:${e.id}`,
          eventId: e.eventId,
          calendarId: `android:${e.calendarId}`,
          calendarName: e.calendarName,
          calendarColor: e.calendarColor,
          title: e.title,
          startMs: e.startMs,
          endMs: e.endMs,
          isAllDay: e.isAllDay,
          location: e.location || undefined,
          source: 'android',
        });
      }
    }
  }

  if (sessionIcsCalendars.length > 0) {
    for (const cal of sessionIcsCalendars) {
      calendars.push(cal.calendar);
    }
    const icsEvents = getIcsEventsForIsoDate(sessionIcsCalendars, targetIsoDate);
    events.push(...icsEvents);
  }

  return {
    permissionDenied,
    calendars,
    events,
    error: errors.length > 0 ? Array.from(new Set(errors)).join(' ') : undefined,
  };
}

export async function insertDeviceCalendarEvent(input: NativeInsertCalendarEventInput): Promise<{
  ok: boolean;
  noCalendarApp?: boolean;
  error?: string;
}> {
  return insertNativeCalendarEvent(input);
}

export async function openDeviceCalendarEvent(
  event: Pick<CalendarEventItem, 'source' | 'eventId' | 'startMs' | 'endMs'>
): Promise<{
  ok: boolean;
  unsupported?: boolean;
  noCalendarApp?: boolean;
  error?: string;
}> {
  if (event.source !== 'android' || !isNativeAndroidRuntime()) {
    return {
      ok: false,
      unsupported: true,
      error: 'Opening in device calendar is available for Android device calendar events.',
    };
  }
  return openNativeCalendarEvent({
    eventId: event.eventId,
    startMs: event.startMs,
    endMs: event.endMs,
  });
}
