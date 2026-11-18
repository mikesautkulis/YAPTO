/**
 * Custom date/time token parser for Daily Notes
 * Tokens supported:
 * YYYY: Full year (2026)
 * YY: 2-digit year (26)
 * MMMM: Full month name (October)
 * MMM: Short month name (Oct)
 * MM: 2-digit month (01-12)
 * M: Month (1-12)
 * DD: 2-digit day (01-31)
 * D: Day (1-31)
 * dddd: Full day of week (Saturday)
 * ddd: Short uppercase day of week (SAT, SUN, MON...)
 * HH: 24-hour (00-23)
 * hh: 12-hour (01-12)
 * mm: Minutes (00-59)
 * ss: Seconds (00-59)
 * A: AM/PM
 * a: am/pm
 */

const DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_SHORT_UPPER = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS_FULL = [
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
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDateTokens(date: Date, pattern: string): string {
  if (!pattern) return '';
  if (pattern === 'system' || pattern.toLowerCase() === 'system default') {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  const year = date.getFullYear();
  const month = date.getMonth(); // 0-indexed
  const day = date.getDate();
  const dayOfWeek = date.getDay(); // 0-6
  const hours24 = date.getHours();
  const hours12 = hours24 % 12 || 12;
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();
  const isPM = hours24 >= 12;

  // Replacement dictionary (ordered by token length descending to avoid partial replacements)
  const map: [RegExp, string][] = [
    [/\bYYYY\b/g, String(year)],
    [/\bYY\b/g, String(year).slice(-2)],
    [/\bMMMM\b/g, MONTHS_FULL[month]],
    [/\bMMM\b/g, MONTHS_SHORT[month]],
    [/\bMM\b/g, String(month + 1).padStart(2, '0')],
    [/\bM\b/g, String(month + 1)],
    [/\bDD\b/g, String(day).padStart(2, '0')],
    [/\bD\b/g, String(day)],
    [/\bdddd\b/g, DAYS_FULL[dayOfWeek]],
    [/\bddd\b/g, DAYS_SHORT_UPPER[dayOfWeek]],
    [/\bHH\b/g, String(hours24).padStart(2, '0')],
    [/\bhh\b/g, String(hours12).padStart(2, '0')],
    [/\bmm\b/g, String(minutes).padStart(2, '0')],
    [/\bss\b/g, String(seconds).padStart(2, '0')],
    [/\bA\b/g, isPM ? 'PM' : 'AM'],
    [/\ba\b/g, isPM ? 'pm' : 'am'],
  ];

  let result = pattern;
  for (const [regex, replacement] of map) {
    result = result.replace(regex, replacement);
  }

  return result;
}

/**
 * Returns local calendar YYYY-MM-DD without UTC timezone shift.
 */
export function getLocalTodayString(date: Date = new Date()): string {
  return formatDateTokens(date, 'YYYY-MM-DD');
}

/**
 * Returns local calendar YYYY-MM-DD offset by N days from reference date.
 */
export function getLocalDateOffsetString(days: number, fromDate: Date = new Date()): string {
  const target = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() + days);
  return formatDateTokens(target, 'YYYY-MM-DD');
}

export const DATE_PRESETS = [
  { label: 'YYYY-MM-DD ddd (e.g. 2026-10-10 SAT)', pattern: 'YYYY-MM-DD ddd' },
  { label: 'YYYY-MM-DD (e.g. 2026-10-10)', pattern: 'YYYY-MM-DD' },
  { label: 'dddd, MMMM D, YYYY (e.g. Saturday, October 10, 2026)', pattern: 'dddd, MMMM D, YYYY' },
  { label: 'DD/MM/YYYY ddd (e.g. 10/10/2026 SAT)', pattern: 'DD/MM/YYYY ddd' },
  { label: 'MM/DD/YYYY (e.g. 10/10/2026)', pattern: 'MM/DD/YYYY' },
  { label: 'MMM D, YYYY (e.g. Oct 10, 2026)', pattern: 'MMM D, YYYY' },
];

/**
 * Detects whether the user's host system/browser locale prefers 12-hour or 24-hour time
 */
export function getSystemTimeFormatPattern(): string {
  try {
    const testDate = new Date(2026, 0, 1, 13, 0);
    const formatted = testDate.toLocaleTimeString(undefined, { hour: 'numeric' });
    return formatted.includes('13') ? 'HH:mm' : 'hh:mm A';
  } catch (e) {
    return 'hh:mm A';
  }
}

export const TIME_PRESETS = [
  {
    label: `System Default (${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })})`,
    pattern: 'system',
  },
  { label: 'hh:mm A (12-hour AM/PM)', pattern: 'hh:mm A' },
  { label: 'HH:mm (24-hour 00-23)', pattern: 'HH:mm' },
  { label: 'hh:mm:ss A (12-hour with seconds)', pattern: 'hh:mm:ss A' },
  { label: 'HH:mm:ss (24-hour with seconds)', pattern: 'HH:mm:ss' },
];

/**
 * Builds the Markdown Header string for a Daily Note entry (Defaults to Level 2: '## Date')
 */
export function buildDailyNoteHeader(
  date: Date,
  datePattern: string = 'YYYY-MM-DD ddd',
  headerLevel: 1 | 2 | 3 = 2
): string {
  const hashes = '#'.repeat(headerLevel);
  const formattedDate = formatDateTokens(date, datePattern);
  return `${hashes} ${formattedDate}`;
}

/**
 * Builds a timestamp sub-header or inline stamp (Defaults to Level 3: '### Time')
 */
export function buildTimestampEntry(
  date: Date,
  timePattern: string = getSystemTimeFormatPattern(),
  subLevel: number = 3
): string {
  const level = Math.min(6, Math.max(1, subLevel));
  const hashes = '#'.repeat(level);
  const formattedTime = formatDateTokens(date, timePattern);
  return `${hashes} ${formattedTime}`;
}

export type DateProximityTierId = 'a' | 'b' | 'c' | 'd' | 'e';

export interface DateProximityResult {
  daysDiff: number;
  tier: DateProximityTierId;
  isOverdue: boolean;
  isToday: boolean;
  color: string;
  bg: string;
  label: string;
  className: string;
}

/**
 * Calculates date proximity and maps directly to the Priority color ramp:
 * - Tier A (Red): Overdue or Due Today (<= 0 days)
 * - Tier B (Amber): 1-2 days away
 * - Tier C (Green): 3-7 days away
 * - Tier D (Sky Blue): 8-14 days away
 * - Tier E (Purple): 15+ days away
 */
export function getDateProximityTier(
  dateStr: string,
  isLightTheme: boolean = false
): DateProximityResult {
  if (!dateStr) {
    return {
      daysDiff: 999,
      tier: 'e',
      isOverdue: false,
      isToday: false,
      color: '#c084fc',
      bg: 'rgba(192, 132, 252, 0.16)',
      label: 'No date',
      className: 'cm-todo-date-tier-e',
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) {
    return {
      daysDiff: 999,
      tier: 'e',
      isOverdue: false,
      isToday: false,
      color: '#c084fc',
      bg: 'rgba(192, 132, 252, 0.16)',
      label: 'Invalid date',
      className: 'cm-todo-date-tier-e',
    };
  }

  const target = new Date(y, m - 1, d);
  target.setHours(0, 0, 0, 0);

  const diffMs = target.getTime() - today.getTime();
  const daysDiff = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (daysDiff <= 0) {
    const isOverdue = daysDiff < 0;
    const isToday = daysDiff === 0;
    return {
      daysDiff,
      tier: 'a',
      isOverdue,
      isToday,
      color: isLightTheme ? '#dc2626' : '#ef4444',
      bg: isLightTheme
        ? isOverdue
          ? 'rgba(220, 38, 38, 0.24)'
          : 'rgba(220, 38, 38, 0.16)'
        : isOverdue
          ? 'rgba(239, 68, 68, 0.28)'
          : 'rgba(239, 68, 68, 0.18)',
      label: isToday ? 'Today' : `${Math.abs(daysDiff)}d overdue`,
      className: isOverdue ? 'cm-todo-date-tier-a cm-todo-date-overdue' : 'cm-todo-date-tier-a',
    };
  } else if (daysDiff <= 2) {
    return {
      daysDiff,
      tier: 'b',
      isOverdue: false,
      isToday: false,
      color: isLightTheme ? '#d97706' : '#f59e0b',
      bg: isLightTheme ? 'rgba(217, 119, 6, 0.16)' : 'rgba(245, 158, 11, 0.18)',
      label: daysDiff === 1 ? 'Tomorrow' : 'In 2 days',
      className: 'cm-todo-date-tier-b',
    };
  } else if (daysDiff <= 7) {
    return {
      daysDiff,
      tier: 'c',
      isOverdue: false,
      isToday: false,
      color: isLightTheme ? '#059669' : '#10b981',
      bg: isLightTheme ? 'rgba(5, 150, 105, 0.16)' : 'rgba(16, 185, 129, 0.18)',
      label: `In ${daysDiff} days`,
      className: 'cm-todo-date-tier-c',
    };
  } else if (daysDiff <= 14) {
    return {
      daysDiff,
      tier: 'd',
      isOverdue: false,
      isToday: false,
      color: isLightTheme ? '#0284c7' : '#38bdf8',
      bg: isLightTheme ? 'rgba(2, 132, 199, 0.16)' : 'rgba(56, 189, 248, 0.18)',
      label: `In ${daysDiff} days`,
      className: 'cm-todo-date-tier-d',
    };
  } else {
    return {
      daysDiff,
      tier: 'e',
      isOverdue: false,
      isToday: false,
      color: isLightTheme ? '#9333ea' : '#c084fc',
      bg: isLightTheme ? 'rgba(147, 51, 234, 0.14)' : 'rgba(192, 132, 252, 0.16)',
      label: `In ${daysDiff} days`,
      className: 'cm-todo-date-tier-e',
    };
  }
}

/**
 * Calculates date proximity and color for due: and t: threshold dates (backwards-compatible)
 */
export function getDateProximity(
  dateStr: string,
  isLightTheme: boolean = false
): {
  daysDiff: number;
  textColor: string;
  badgeBg: string;
  status: 'far' | 'approaching' | 'soon' | 'overdue_or_today';
} {
  const result = getDateProximityTier(dateStr, isLightTheme);
  let status: 'far' | 'approaching' | 'soon' | 'overdue_or_today' = 'far';
  if (result.tier === 'a') status = 'overdue_or_today';
  else if (result.tier === 'b') status = 'soon';
  else if (result.tier === 'c') status = 'approaching';

  return {
    daysDiff: result.daysDiff,
    textColor: result.color,
    badgeBg: result.bg,
    status,
  };
}
