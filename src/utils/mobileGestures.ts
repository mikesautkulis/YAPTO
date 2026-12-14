import { AppTab, BottomNavActionId, HelperBarItemConfig } from '../types';
import { setTodoDateTagOnLine } from './todoTags';
import { isClosedTodoLine } from './todoStatus';

/**
 * Inner-left safe band (dp/px) so dragging out the File Drawer never intercepts
 * Android's edge Back gesture zone (~0-24px from screen left edge).
 */
export const SAFE_DRAWER_EDGE_MIN_PX = 16;
export const SAFE_DRAWER_EDGE_MAX_PX = 90;

export const PRIORITY_CYCLE_ORDER = ['A', 'B', 'C', ''] as const;

const claimedTaskRowTouchEvents = typeof WeakSet !== 'undefined' ? new WeakSet<Event>() : null;

export function claimTaskRowTouchEvent(event: Event | null | undefined): void {
  if (!event || !claimedTaskRowTouchEvents) return;
  claimedTaskRowTouchEvents.add(event);
}

export function isTaskRowTouchEventClaimed(event: Event | null | undefined): boolean {
  if (!event || !claimedTaskRowTouchEvents) return false;
  return claimedTaskRowTouchEvents.has(event);
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isWithinSafeDrawerEdgeZone(clientX: number, containerLeft = 0): boolean {
  const localX = clientX - containerLeft;
  return localX >= SAFE_DRAWER_EDGE_MIN_PX && localX <= SAFE_DRAWER_EDGE_MAX_PX;
}

export function getNavigableBottomTabs(
  bottomNavBar?: HelperBarItemConfig<BottomNavActionId>[]
): AppTab[] {
  const configured = Array.isArray(bottomNavBar) ? bottomNavBar : [];
  const tabs: AppTab[] = [];
  for (const item of configured) {
    if (!item?.visible) continue;
    if (item.id === 'quickAdd') continue;
    tabs.push(item.id as AppTab);
  }
  if (tabs.length > 0) return tabs;
  return ['today', 'todo', 'daily-notes', 'files'];
}

export function resolveSwipeTabTarget(
  currentTab: AppTab,
  direction: 'next' | 'prev',
  bottomNavBar?: HelperBarItemConfig<BottomNavActionId>[]
): AppTab | null {
  if (currentTab === 'settings') return null;

  const tabs = getNavigableBottomTabs(bottomNavBar);
  if (tabs.length <= 1) return null;

  let effectiveTab: AppTab = currentTab;
  if (effectiveTab === 'editor') {
    effectiveTab = tabs.includes('files') ? 'files' : tabs[tabs.length - 1];
  } else if (effectiveTab === 'done' && !tabs.includes('done')) {
    effectiveTab = tabs.includes('todo') ? 'todo' : tabs[0];
  }

  const idx = tabs.indexOf(effectiveTab);
  if (idx === -1) return null;

  const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= tabs.length) return null;
  return tabs[nextIdx];
}

export function hasHorizontalScrollableAncestor(
  target: EventTarget | null,
  boundary?: HTMLElement | null
): boolean {
  if (typeof HTMLElement === 'undefined') return false;
  let node =
    target instanceof HTMLElement ? target : ((target as Node | null)?.parentElement ?? null);

  while (node && node !== boundary) {
    if (node.dataset?.gesturePause === 'true') {
      return true;
    }

    const tag = node.tagName;
    if (tag === 'INPUT' && (node as HTMLInputElement).type === 'range') {
      return true;
    }

    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(node);
      const overflowX = style.overflowX;
      const canScrollX = overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'overlay';
      if (canScrollX && node.scrollWidth > node.clientWidth + 2) {
        return true;
      }
    } else if (node.scrollWidth > node.clientWidth + 2) {
      return true;
    }

    node = node.parentElement;
  }

  return false;
}

export function isEditableGestureTarget(target: EventTarget | null): boolean {
  if (typeof document !== 'undefined') {
    const active = document.activeElement as HTMLElement | null;
    if (active) {
      const activeTag = active.tagName;
      if (
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        active.isContentEditable ||
        Boolean(active.closest?.('.cm-editor.cm-focused'))
      ) {
        return true;
      }
    }
    if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
        return true;
      }
    }
  }

  if (typeof HTMLElement === 'undefined') return false;
  const el =
    target instanceof HTMLElement ? target : ((target as Node | null)?.parentElement ?? null);
  if (!el) return false;

  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
    return true;
  }
  if (el.isContentEditable || Boolean(el.closest?.('[contenteditable="true"]'))) {
    return true;
  }
  if (el.closest?.('.cm-editor.cm-focused')) {
    return true;
  }
  return false;
}

export function addDaysToIsoDate(baseIso: string, deltaDays: number): string {
  const m = baseIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return baseIso;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month, day + deltaDays));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

export function deferTodoLineToDate(rawLine: string, targetIsoDate: string): string {
  const trimmed = rawLine.trim();
  if (!trimmed || isClosedTodoLine(trimmed)) return rawLine;
  return setTodoDateTagOnLine(rawLine, 'due', targetIsoDate).line;
}

export function cycleTodoLinePriority(rawLine: string): {
  updatedLine: string;
  nextPriority: string;
} {
  const trimmed = rawLine.trim();
  if (!trimmed || isClosedTodoLine(trimmed)) {
    return { updatedLine: rawLine, nextPriority: '' };
  }

  const leadingWs = rawLine.match(/^(\s*)/)?.[1] ?? '';
  const trailingWs = rawLine.match(/(\s*)$/)?.[1] ?? '';
  const priMatch = trimmed.match(/^\(([A-Za-z])\)\s+(.*)$/);
  const currentPri = priMatch ? priMatch[1].toUpperCase() : '';
  const rest = priMatch ? priMatch[2] : trimmed;

  const currentIdx = PRIORITY_CYCLE_ORDER.indexOf(
    currentPri as (typeof PRIORITY_CYCLE_ORDER)[number]
  );
  const nextPriority =
    currentIdx === -1 ? 'A' : PRIORITY_CYCLE_ORDER[(currentIdx + 1) % PRIORITY_CYCLE_ORDER.length];

  const core = nextPriority ? `(${nextPriority}) ${rest}` : rest;
  return {
    updatedLine: `${leadingWs}${core}${trailingWs}`,
    nextPriority,
  };
}
