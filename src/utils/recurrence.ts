export type RecurrenceUnit = 'd' | 'b' | 'w' | 'm' | 'y';

export interface ParsedRecurrence {
  raw: string; // e.g. "rec:+1w"
  pattern: string; // e.g. "+1w"
  strict: boolean;
  amount: number;
  unit: RecurrenceUnit;
}

const REC_TOKEN_REGEX = /(?:^|\s)(rec:(\+?)(\d+)([dbwmyDBWMY]))(?=\s|$)/;

export function parseRecurrenceFromLine(line: string): ParsedRecurrence | null {
  const match = line.match(REC_TOKEN_REGEX);
  if (!match) return null;
  const amount = parseInt(match[3], 10);
  if (!amount || amount <= 0) return null;
  const unit = match[4].toLowerCase() as RecurrenceUnit;
  const strict = match[2] === '+';
  return {
    raw: match[1],
    pattern: `${strict ? '+' : ''}${amount}${unit}`,
    strict,
    amount,
    unit,
  };
}

export function parseDateStr(dateStr: string): Date | null {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return null;
  const [y, m, d] = parts;
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  dt.setHours(0, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

export function formatDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addRecurrenceInterval(
  baseDateStr: string,
  amount: number,
  unit: RecurrenceUnit
): string {
  const base = parseDateStr(baseDateStr);
  if (!base) return baseDateStr;

  const next = new Date(base.getTime());

  switch (unit) {
    case 'd': {
      next.setDate(next.getDate() + amount);
      break;
    }
    case 'b': {
      let remaining = amount;
      while (remaining > 0) {
        next.setDate(next.getDate() + 1);
        const day = next.getDay();
        if (day !== 0 && day !== 6) {
          remaining--;
        }
      }
      break;
    }
    case 'w': {
      next.setDate(next.getDate() + amount * 7);
      break;
    }
    case 'm': {
      const targetDay = next.getDate();
      next.setDate(1);
      next.setMonth(next.getMonth() + amount);
      const daysInTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, daysInTargetMonth));
      break;
    }
    case 'y': {
      const targetDay = next.getDate();
      const targetMonth = next.getMonth();
      next.setDate(1);
      next.setFullYear(next.getFullYear() + amount);
      next.setMonth(targetMonth);
      const daysInTargetMonth = new Date(next.getFullYear(), targetMonth + 1, 0).getDate();
      next.setDate(Math.min(targetDay, daysInTargetMonth));
      break;
    }
  }

  return formatDateStr(next);
}

/**
 * Given an active todo.txt task line containing a `rec:` tag, computes the next
 * active recurring task line when the current task is marked complete.
 */
export function buildNextRecurringTaskLine(
  activeTaskLine: string,
  completionDateStr: string
): string | null {
  const rec = parseRecurrenceFromLine(activeTaskLine);
  if (!rec) return null;

  let working = activeTaskLine.trim();

  // Extract leading priority "(A) " so we preserve it cleanly on the spawned task
  let priorityPrefix = '';
  const priMatch = working.match(/^\(([A-Za-z])\)\s+/);
  if (priMatch) {
    priorityPrefix = `(${priMatch[1].toUpperCase()}) `;
    working = working.substring(priMatch[0].length);
  }

  // Strip old creation date if present, replace with today's completionDateStr
  working = working.replace(/^\d{4}-\d{2}-\d{2}\s+/, '');

  const dueMatch = working.match(/(?:^|\s)due:(\d{4}-\d{2}-\d{2})(?=\s|$)/);
  const tMatch = working.match(/(?:^|\s)t:(\d{4}-\d{2}-\d{2})(?=\s|$)/);

  const oldDueStr = dueMatch?.[1] || null;
  const oldTStr = tMatch?.[1] || null;

  let newDueStr: string | null = null;
  let newTStr: string | null = null;

  if (oldDueStr) {
    const dueBase = rec.strict ? oldDueStr : completionDateStr;
    newDueStr = addRecurrenceInterval(dueBase, rec.amount, rec.unit);
  }

  if (oldTStr) {
    if (rec.strict) {
      newTStr = addRecurrenceInterval(oldTStr, rec.amount, rec.unit);
    } else if (oldDueStr && newDueStr) {
      // Preserve lead-time gap between threshold and due date
      const oldDueDate = parseDateStr(oldDueStr);
      const oldTDate = parseDateStr(oldTStr);
      const newDueDate = parseDateStr(newDueStr);
      if (oldDueDate && oldTDate && newDueDate) {
        const diffDays = Math.round(
          (oldDueDate.getTime() - oldTDate.getTime()) / (1000 * 60 * 60 * 24)
        );
        const shiftedT = new Date(newDueDate.getTime());
        shiftedT.setDate(shiftedT.getDate() - diffDays);
        newTStr = formatDateStr(shiftedT);
      } else {
        newTStr = addRecurrenceInterval(completionDateStr, rec.amount, rec.unit);
      }
    } else {
      newTStr = addRecurrenceInterval(completionDateStr, rec.amount, rec.unit);
    }
  }

  // If task had neither due: nor t:, attach the next due: date so the recurrence schedule is explicit
  if (!oldDueStr && !oldTStr) {
    newDueStr = addRecurrenceInterval(completionDateStr, rec.amount, rec.unit);
  }

  if (newDueStr) {
    if (oldDueStr) {
      working = working.replace(/(^|\s)due:\d{4}-\d{2}-\d{2}(?=\s|$)/, `$1due:${newDueStr}`);
    } else {
      working = `${working} due:${newDueStr}`;
    }
  }

  if (newTStr) {
    if (oldTStr) {
      working = working.replace(/(^|\s)t:\d{4}-\d{2}-\d{2}(?=\s|$)/, `$1t:${newTStr}`);
    } else {
      working = `${working} t:${newTStr}`;
    }
  }

  return `${priorityPrefix}${completionDateStr} ${working}`;
}
