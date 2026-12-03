import { CalendarEventItem, DeviceCalendarInfo } from '../types';
import { toValidatedIsoDate } from './dateFormatter';

interface IcsDateTimeValue {
  isAllDay: boolean;
  isoDate: string; // YYYY-MM-DD in source zone (or UTC for Z)
  epochMs: number;
  hours: number;
  minutes: number;
  seconds: number;
  isUtc: boolean;
  tzid?: string;
}

export interface ParsedIcsEvent {
  uid: string;
  title: string;
  location: string;
  status: string;
  start: IcsDateTimeValue;
  end: IcsDateTimeValue;
  durationMs: number;
  spanDays: number;
  rrule?: string;
  exdates: string[]; // YYYY-MM-DD list
}

export interface ParsedIcsCalendar {
  calendar: DeviceCalendarInfo;
  events: ParsedIcsEvent[];
}

function sanitizeSingleLine(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function unescapeIcsText(raw: string): string {
  return raw.replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
}

function parseIsoToYmd(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m, d];
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = parseIsoToYmd(isoDate);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function diffIsoDays(startIso: string, endIso: string): number {
  const [sy, sm, sd] = parseIsoToYmd(startIso);
  const [ey, em, ed] = parseIsoToYmd(endIso);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((endUtc - startUtc) / 86400000);
}

function getIsoWeekdayCode(isoDate: string): string {
  const [y, m, d] = parseIsoToYmd(isoDate);
  const day = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  return ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][day];
}

function getDaysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function resolveZonedWallTimeToEpochMs(
  year: number,
  month: number,
  day: number,
  hours: number,
  minutes: number,
  seconds: number,
  tzid?: string
): number {
  if (!tzid) {
    return new Date(year, month - 1, day, hours, minutes, seconds, 0).getTime();
  }
  const cleanTz = tzid.replace(/^["']|["']$/g, '').trim();
  const utcGuess = Date.UTC(year, month - 1, day, hours, minutes, seconds);
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: cleanTz,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const parts = formatter.formatToParts(new Date(utcGuess));
    const lookup = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const zYear = lookup('year');
    const zMonth = lookup('month');
    const zDay = lookup('day');
    const zHour = lookup('hour') % 24;
    const zMin = lookup('minute');
    const zSec = lookup('second');
    const zonedAsUtc = Date.UTC(zYear, zMonth - 1, zDay, zHour, zMin, zSec);
    const offsetMs = zonedAsUtc - utcGuess;
    return utcGuess - offsetMs;
  } catch {
    return new Date(year, month - 1, day, hours, minutes, seconds, 0).getTime();
  }
}

function parseIcsDateTime(
  rawValue: string,
  params: Record<string, string>
): IcsDateTimeValue | null {
  const val = rawValue.trim();
  const valueParam = (params.VALUE || '').toUpperCase();
  const tzid = params.TZID;

  // All-day date: YYYYMMDD
  const dateOnlyMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(val);
  if (dateOnlyMatch || valueParam === 'DATE') {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(val);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const isoDate = toValidatedIsoDate(y, mo, d);
    if (!isoDate) return null;
    return {
      isAllDay: true,
      isoDate,
      epochMs: new Date(y, mo - 1, d, 0, 0, 0, 0).getTime(),
      hours: 0,
      minutes: 0,
      seconds: 0,
      isUtc: false,
    };
  }

  // DateTime: YYYYMMDDTHHMMSS(Z?)
  const dtMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(val);
  if (!dtMatch) return null;

  const y = Number(dtMatch[1]);
  const mo = Number(dtMatch[2]);
  const d = Number(dtMatch[3]);
  const hh = Number(dtMatch[4]);
  const mm = Number(dtMatch[5]);
  const ss = dtMatch[6] ? Number(dtMatch[6]) : 0;
  const isUtc = Boolean(dtMatch[7]);

  const isoDate = toValidatedIsoDate(y, mo, d);
  if (!isoDate) return null;

  const epochMs = isUtc
    ? Date.UTC(y, mo - 1, d, hh, mm, ss)
    : resolveZonedWallTimeToEpochMs(y, mo, d, hh, mm, ss, tzid);

  return {
    isAllDay: false,
    isoDate,
    epochMs,
    hours: hh,
    minutes: mm,
    seconds: ss,
    isUtc,
    tzid,
  };
}

function parseIcsDurationMs(rawDuration: string): { durationMs: number; days: number } | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    rawDuration.trim()
  );
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const weeks = Number(match[2] || 0);
  const days = Number(match[3] || 0);
  const hours = Number(match[4] || 0);
  const mins = Number(match[5] || 0);
  const secs = Number(match[6] || 0);
  const totalDays = weeks * 7 + days;
  const ms = sign * ((totalDays * 86400 + hours * 3600 + mins * 60 + secs) * 1000);
  return { durationMs: ms, days: sign * totalDays };
}

function parseContentLine(line: string): {
  name: string;
  params: Record<string, string>;
  value: string;
} | null {
  let colonIdx = -1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ':' && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx === -1) return null;

  const left = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const segments: string[] = [];
  let current = '';
  inQuotes = false;
  for (let i = 0; i < left.length; i++) {
    const ch = left[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ';' && !inQuotes) {
      segments.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  segments.push(current);

  const name = segments[0].trim().toUpperCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < segments.length; i++) {
    const eqIdx = segments[i].indexOf('=');
    if (eqIdx === -1) continue;
    const k = segments[i].slice(0, eqIdx).trim().toUpperCase();
    const v = segments[i].slice(eqIdx + 1).trim();
    params[k] = v;
  }

  return { name, params, value };
}

export function parseIcsCalendar(
  icsText: string,
  options?: { calendarId?: string; fileName?: string }
): ParsedIcsCalendar {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const fallbackName = sanitizeSingleLine(
    (options?.fileName || 'Imported Calendar').replace(/\.ics$/i, '')
  );
  let calendarName = fallbackName || 'Imported Calendar';
  let calendarId =
    options?.calendarId || `ics-${fallbackName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  const events: ParsedIcsEvent[] = [];
  let inCalendar = false;
  let inEvent = false;
  let subComponentDepth = 0;

  let curUid = '';
  let curSummary = '';
  let curLocation = '';
  let curStatus = 'CONFIRMED';
  let curStart: IcsDateTimeValue | null = null;
  let curEnd: IcsDateTimeValue | null = null;
  let curDuration: { durationMs: number; days: number } | null = null;
  let curRrule: string | undefined;
  let curExdates: string[] = [];

  const resetEvent = () => {
    curUid = '';
    curSummary = '';
    curLocation = '';
    curStatus = 'CONFIRMED';
    curStart = null;
    curEnd = null;
    curDuration = null;
    curRrule = undefined;
    curExdates = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line) continue;

    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VCALENDAR') {
      inCalendar = true;
      continue;
    }
    if (upper === 'END:VCALENDAR') {
      inCalendar = false;
      inEvent = false;
      subComponentDepth = 0;
      continue;
    }

    if (!inCalendar) continue;

    if (upper === 'BEGIN:VEVENT') {
      inEvent = true;
      subComponentDepth = 0;
      resetEvent();
      continue;
    }

    if (upper === 'END:VEVENT') {
      if (inEvent && curStart && curStatus !== 'CANCELLED') {
        let resolvedEnd = curEnd;
        if (!resolvedEnd) {
          if (curStart.isAllDay) {
            const addDays = curDuration && curDuration.days > 0 ? curDuration.days : 1;
            const endIso = addDaysIso(curStart.isoDate, addDays);
            const [ey, em, ed] = parseIsoToYmd(endIso);
            resolvedEnd = {
              isAllDay: true,
              isoDate: endIso,
              epochMs: new Date(ey, em - 1, ed, 0, 0, 0, 0).getTime(),
              hours: 0,
              minutes: 0,
              seconds: 0,
              isUtc: false,
            };
          } else {
            const durMs = curDuration ? Math.max(0, curDuration.durationMs) : 30 * 60 * 1000;
            const endMs = curStart.epochMs + durMs;
            const endDt = new Date(endMs);
            resolvedEnd = {
              isAllDay: false,
              isoDate: `${endDt.getFullYear()}-${String(endDt.getMonth() + 1).padStart(
                2,
                '0'
              )}-${String(endDt.getDate()).padStart(2, '0')}`,
              epochMs: endMs,
              hours: endDt.getHours(),
              minutes: endDt.getMinutes(),
              seconds: endDt.getSeconds(),
              isUtc: curStart.isUtc,
              tzid: curStart.tzid,
            };
          }
        }

        const spanDays = curStart.isAllDay
          ? Math.max(1, diffIsoDays(curStart.isoDate, resolvedEnd.isoDate))
          : 1;
        const durationMs = Math.max(0, resolvedEnd.epochMs - curStart.epochMs);

        events.push({
          uid: curUid || `ev-${events.length}`,
          title: sanitizeSingleLine(unescapeIcsText(curSummary)) || '(Untitled event)',
          location: sanitizeSingleLine(unescapeIcsText(curLocation)),
          status: curStatus,
          start: curStart,
          end: resolvedEnd,
          durationMs,
          spanDays,
          rrule: curRrule,
          exdates: curExdates,
        });
      }
      inEvent = false;
      subComponentDepth = 0;
      continue;
    }

    if (inEvent) {
      if (upper.startsWith('BEGIN:')) {
        subComponentDepth++;
        continue;
      }
      if (upper.startsWith('END:')) {
        if (subComponentDepth > 0) subComponentDepth--;
        continue;
      }
      if (subComponentDepth > 0) continue;
    }

    const parsed = parseContentLine(line);
    if (!parsed) continue;

    if (!inEvent) {
      if (parsed.name === 'X-WR-CALNAME') {
        const cleanName = sanitizeSingleLine(unescapeIcsText(parsed.value));
        if (cleanName) {
          calendarName = cleanName;
          if (!options?.calendarId) {
            calendarId = `ics-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          }
        }
      }
      continue;
    }

    switch (parsed.name) {
      case 'UID':
        curUid = sanitizeSingleLine(parsed.value);
        break;
      case 'SUMMARY':
        curSummary = parsed.value;
        break;
      case 'LOCATION':
        curLocation = parsed.value;
        break;
      case 'STATUS':
        curStatus = parsed.value.trim().toUpperCase();
        break;
      case 'DTSTART':
        curStart = parseIcsDateTime(parsed.value, parsed.params);
        break;
      case 'DTEND':
        curEnd = parseIcsDateTime(parsed.value, parsed.params);
        break;
      case 'DURATION':
        curDuration = parseIcsDurationMs(parsed.value);
        break;
      case 'RRULE':
        curRrule = parsed.value.trim();
        break;
      case 'EXDATE': {
        for (const token of parsed.value.split(',')) {
          const dt = parseIcsDateTime(token, parsed.params);
          if (dt) {
            curExdates.push(dt.isoDate);
          }
        }
        break;
      }
      default:
        break;
    }
  }

  return {
    calendar: {
      id: calendarId,
      name: calendarName,
      color: '#38bdf8',
      source: 'ics',
    },
    events,
  };
}

interface ParsedRRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  count?: number;
  untilIso?: string;
  byDay: string[];
  byMonthDay: number[];
}

function parseRRule(raw: string): ParsedRRule | null {
  const parts = new Map<string, string>();
  for (const seg of raw.split(';')) {
    const eq = seg.indexOf('=');
    if (eq === -1) continue;
    parts.set(
      seg.slice(0, eq).trim().toUpperCase(),
      seg
        .slice(eq + 1)
        .trim()
        .toUpperCase()
    );
  }
  const freq = parts.get('FREQ');
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') {
    return null;
  }
  const rawInterval = Number.parseInt(parts.get('INTERVAL') || '1', 10);
  const interval = Number.isFinite(rawInterval) && rawInterval >= 1 ? rawInterval : 1;
  const rawCount = parts.get('COUNT') ? Number.parseInt(parts.get('COUNT') || '', 10) : undefined;
  const count =
    rawCount !== undefined && Number.isFinite(rawCount) && rawCount > 0 ? rawCount : undefined;

  let untilIso: string | undefined;
  const rawUntil = parts.get('UNTIL');
  if (rawUntil) {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(rawUntil);
    if (m) {
      untilIso = toValidatedIsoDate(Number(m[1]), Number(m[2]), Number(m[3])) || undefined;
    }
  }

  const byDay = (parts.get('BYDAY') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const byMonthDay = (parts.get('BYMONTHDAY') || '')
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n));

  return { freq, interval, count, untilIso, byDay, byMonthDay };
}

function matchesByDayToken(isoDate: string, token: string): boolean {
  const match = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(token);
  if (!match) return false;
  const targetCode = match[2];
  if (getIsoWeekdayCode(isoDate) !== targetCode) return false;
  if (!match[1]) return true;

  const ordinal = Number.parseInt(match[1], 10);
  const [y, m, d] = parseIsoToYmd(isoDate);
  if (ordinal > 0) {
    const computedOrdinal = Math.floor((d - 1) / 7) + 1;
    return computedOrdinal === ordinal;
  }
  if (ordinal < 0) {
    const totalDays = getDaysInMonth(y, m);
    const reverseOrdinal = Math.floor((totalDays - d) / 7) + 1;
    return reverseOrdinal === Math.abs(ordinal);
  }
  return false;
}

function expandRecurringStartDates(event: ParsedIcsEvent, targetIsoDate: string): string[] {
  const startIso = event.start.isAllDay
    ? event.start.isoDate
    : (() => {
        const dt = new Date(event.start.epochMs);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
          dt.getDate()
        ).padStart(2, '0')}`;
      })();

  if (targetIsoDate < startIso) return [];
  if (!event.rrule) {
    return [startIso];
  }

  const rule = parseRRule(event.rrule);
  if (!rule) {
    return [startIso];
  }

  const maxSearchEndIso = targetIsoDate;
  const minRelevantStartIso = addDaysIso(targetIsoDate, -Math.max(1, event.spanDays));
  const excluded = new Set(event.exdates);
  const matchedStarts: string[] = [];

  const [sy, sm, sd] = parseIsoToYmd(startIso);
  let generatedCount = 0;

  if (rule.freq === 'DAILY') {
    let cursorIso = startIso;
    for (let step = 0; step < 5000; step++) {
      if (cursorIso > maxSearchEndIso) break;
      if (rule.untilIso && cursorIso > rule.untilIso) break;
      if (rule.count !== undefined && generatedCount >= rule.count) break;
      generatedCount++;
      if (!excluded.has(cursorIso) && cursorIso >= minRelevantStartIso) {
        matchedStarts.push(cursorIso);
      }
      cursorIso = addDaysIso(cursorIso, rule.interval);
    }
    return matchedStarts;
  }

  if (rule.freq === 'WEEKLY') {
    const targetDays = rule.byDay.length > 0 ? rule.byDay : [getIsoWeekdayCode(startIso)];
    let weekStartIso = startIso;
    const startDow = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0)).getUTCDay();
    weekStartIso = addDaysIso(startIso, -startDow);

    for (let w = 0; w < 2000; w++) {
      if (weekStartIso > maxSearchEndIso) break;
      if (rule.untilIso && weekStartIso > rule.untilIso) break;
      for (let d = 0; d < 7; d++) {
        const candidateIso = addDaysIso(weekStartIso, d);
        if (candidateIso < startIso) continue;
        if (candidateIso > maxSearchEndIso) break;
        if (rule.untilIso && candidateIso > rule.untilIso) break;
        const code = getIsoWeekdayCode(candidateIso);
        if (!targetDays.some((tok) => tok.endsWith(code))) continue;
        if (rule.count !== undefined && generatedCount >= rule.count) break;
        generatedCount++;
        if (!excluded.has(candidateIso) && candidateIso >= minRelevantStartIso) {
          matchedStarts.push(candidateIso);
        }
      }
      if (rule.count !== undefined && generatedCount >= rule.count) break;
      weekStartIso = addDaysIso(weekStartIso, 7 * rule.interval);
    }
    return matchedStarts;
  }

  if (rule.freq === 'MONTHLY') {
    for (let mStep = 0; mStep < 600; mStep++) {
      const totalMonths = sy * 12 + (sm - 1) + mStep * rule.interval;
      const curY = Math.floor(totalMonths / 12);
      const curM = (totalMonths % 12) + 1;
      const daysInCurMonth = getDaysInMonth(curY, curM);
      const monthFirstIso = `${curY}-${String(curM).padStart(2, '0')}-01`;
      if (monthFirstIso > maxSearchEndIso) break;
      if (rule.untilIso && monthFirstIso > rule.untilIso) break;

      const candidateDays: string[] = [];
      if (rule.byDay.length > 0) {
        for (let day = 1; day <= daysInCurMonth; day++) {
          const iso = `${curY}-${String(curM).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          if (rule.byDay.some((tok) => matchesByDayToken(iso, tok))) {
            candidateDays.push(iso);
          }
        }
      } else {
        const targetDays = rule.byMonthDay.length > 0 ? rule.byMonthDay : [sd];
        for (const md of targetDays) {
          const resolvedDay = md < 0 ? daysInCurMonth + 1 + md : md;
          if (resolvedDay >= 1 && resolvedDay <= daysInCurMonth) {
            candidateDays.push(
              `${curY}-${String(curM).padStart(2, '0')}-${String(resolvedDay).padStart(2, '0')}`
            );
          }
        }
      }

      for (const candidateIso of candidateDays) {
        if (candidateIso < startIso) continue;
        if (candidateIso > maxSearchEndIso) break;
        if (rule.untilIso && candidateIso > rule.untilIso) break;
        if (rule.count !== undefined && generatedCount >= rule.count) break;
        generatedCount++;
        if (!excluded.has(candidateIso) && candidateIso >= minRelevantStartIso) {
          matchedStarts.push(candidateIso);
        }
      }
      if (rule.count !== undefined && generatedCount >= rule.count) break;
    }
    return matchedStarts;
  }

  // YEARLY
  for (let yStep = 0; yStep < 200; yStep++) {
    const curY = sy + yStep * rule.interval;
    const candidateIso = toValidatedIsoDate(curY, sm, sd);
    if (!candidateIso) continue;
    if (candidateIso > maxSearchEndIso) break;
    if (rule.untilIso && candidateIso > rule.untilIso) break;
    if (rule.count !== undefined && generatedCount >= rule.count) break;
    generatedCount++;
    if (!excluded.has(candidateIso) && candidateIso >= minRelevantStartIso) {
      matchedStarts.push(candidateIso);
    }
  }
  return matchedStarts;
}

export function getIcsEventsForIsoDate(
  calendars: ParsedIcsCalendar[],
  targetIsoDate: string
): CalendarEventItem[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetIsoDate.trim());
  if (!m) return [];
  const [ty, tm, td] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dayStartMs = new Date(ty, tm - 1, td, 0, 0, 0, 0).getTime();
  const dayEndMs = new Date(ty, tm - 1, td + 1, 0, 0, 0, 0).getTime();

  const results: CalendarEventItem[] = [];

  for (const parsedCal of calendars) {
    const cal = parsedCal.calendar;
    for (const ev of parsedCal.events) {
      const startDates = expandRecurringStartDates(ev, targetIsoDate);
      for (const occStartIso of startDates) {
        if (ev.start.isAllDay) {
          const occEndIso = addDaysIso(occStartIso, ev.spanDays);
          if (occStartIso <= targetIsoDate && targetIsoDate < occEndIso) {
            const [oy, om, od] = parseIsoToYmd(occStartIso);
            const [ey, em, ed] = parseIsoToYmd(occEndIso);
            results.push({
              id: `${cal.id}:${ev.uid}:${occStartIso}`,
              eventId: ev.uid,
              calendarId: cal.id,
              calendarName: cal.name,
              calendarColor: cal.color,
              title: ev.title,
              startMs: new Date(oy, om - 1, od, 0, 0, 0, 0).getTime(),
              endMs: new Date(ey, em - 1, ed, 0, 0, 0, 0).getTime(),
              isAllDay: true,
              location: ev.location || undefined,
              source: 'ics',
            });
          }
        } else {
          const [oy, om, od] = parseIsoToYmd(occStartIso);
          let occStartMs: number;
          if (!ev.rrule) {
            occStartMs = ev.start.epochMs;
          } else {
            const baseLocal = new Date(ev.start.epochMs);
            occStartMs = new Date(
              oy,
              om - 1,
              od,
              baseLocal.getHours(),
              baseLocal.getMinutes(),
              baseLocal.getSeconds(),
              0
            ).getTime();
          }
          const occEndMs = occStartMs + ev.durationMs;
          const overlaps =
            occStartMs < dayEndMs && (occEndMs > dayStartMs || occStartMs >= dayStartMs);
          if (overlaps) {
            results.push({
              id: `${cal.id}:${ev.uid}:${occStartMs}`,
              eventId: ev.uid,
              calendarId: cal.id,
              calendarName: cal.name,
              calendarColor: cal.color,
              title: ev.title,
              startMs: occStartMs,
              endMs: occEndMs,
              isAllDay: false,
              location: ev.location || undefined,
              source: 'ics',
            });
          }
        }
      }
    }
  }

  return results;
}
