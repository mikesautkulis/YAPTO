import { HelperBarItemConfig, TodaySectionId } from '../types';

export interface TodaySectionMeta {
  id: TodaySectionId;
  label: string;
  description: string;
}

export const DEFAULT_TODAY_SECTION_ORDER: TodaySectionId[] = [
  'calendar',
  'reminders',
  'checklist',
  'overdue',
  'due',
  'inbox',
  'previousDays',
];

export const TODAY_SECTION_META: Record<TodaySectionId, TodaySectionMeta> = {
  calendar: {
    id: 'calendar',
    label: 'Calendar',
    description: 'Device calendar & .ics events for today',
  },
  reminders: {
    id: 'reminders',
    label: 'Reminders',
    description: 'Timed @time reminders from Daily Notes',
  },
  checklist: {
    id: 'checklist',
    label: "Today's Daily Checklist",
    description: 'Open checkboxes under today’s Daily Notes heading',
  },
  overdue: {
    id: 'overdue',
    label: 'Overdue Tasks',
    description: 'Past-due tasks from todo.txt',
  },
  due: {
    id: 'due',
    label: 'Due & Surfacing Today',
    description: 'Tasks from todo.txt due or starting today',
  },
  inbox: {
    id: 'inbox',
    label: 'Inbox',
    description: 'Unprioritized tasks from todo.txt not in Overdue/Today',
  },
  previousDays: {
    id: 'previousDays',
    label: 'Previous Days',
    description: 'Open checklist items carried from recent Daily Notes',
  },
};

const VALID_SECTION_IDS = new Set<string>(DEFAULT_TODAY_SECTION_ORDER);

/**
 * Deduplicates valid Today section IDs and appends any missing defaults so
 * persisted or imported settings always preserve every section in a safe order.
 */
export function normalizeTodaySectionOrder(raw?: unknown): TodaySectionId[] {
  const seen = new Set<TodaySectionId>();
  const out: TodaySectionId[] = [];

  if (Array.isArray(raw)) {
    for (const candidate of raw) {
      if (typeof candidate !== 'string') continue;
      if (!VALID_SECTION_IDS.has(candidate)) continue;
      const id = candidate as TodaySectionId;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }

  for (const fallbackId of DEFAULT_TODAY_SECTION_ORDER) {
    if (!seen.has(fallbackId)) {
      seen.add(fallbackId);
      out.push(fallbackId);
    }
  }

  return out;
}

export function todaySectionOrderToHelperItems(
  raw?: unknown
): HelperBarItemConfig<TodaySectionId>[] {
  return normalizeTodaySectionOrder(raw).map((id) => ({ id, visible: true }));
}

export function helperItemsToTodaySectionOrder(
  items: HelperBarItemConfig<TodaySectionId>[]
): TodaySectionId[] {
  return normalizeTodaySectionOrder(items.map((item) => item.id));
}
