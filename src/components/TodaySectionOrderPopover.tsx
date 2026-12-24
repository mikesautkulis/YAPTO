import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  AlarmClock,
  Calendar,
  CalendarClock,
  CheckSquare,
  History,
  Inbox,
  RotateCcw,
} from 'lucide-react';
import { ThemeDefinition, TodaySectionId } from '../types';
import {
  DEFAULT_TODAY_SECTION_ORDER,
  helperItemsToTodaySectionOrder,
  normalizeTodaySectionOrder,
  TODAY_SECTION_META,
  todaySectionOrderToHelperItems,
} from '../utils/todaySections';
import { SortableActionList } from './SortableActionList';

export function getTodaySectionIcon(id: TodaySectionId, size = 14): React.ReactNode {
  switch (id) {
    case 'calendar':
      return <Calendar size={size} />;
    case 'reminders':
      return <AlarmClock size={size} />;
    case 'checklist':
      return <CheckSquare size={size} />;
    case 'overdue':
      return <AlertTriangle size={size} />;
    case 'due':
      return <CalendarClock size={size} />;
    case 'inbox':
      return <Inbox size={size} />;
    case 'previousDays':
      return <History size={size} />;
  }
}

interface TodaySectionOrderPopoverProps {
  isOpen: boolean;
  anchorRect: { top: number; bottom: number; left: number; right: number } | null;
  triggerEl?: HTMLElement | null;
  sectionOrder: TodaySectionId[];
  theme: ThemeDefinition;
  onChangeOrder: (nextOrder: TodaySectionId[]) => void;
  onResetOrder: () => void;
  onClose: () => void;
}

export const TodaySectionOrderPopover: React.FC<TodaySectionOrderPopoverProps> = ({
  isOpen,
  anchorRect,
  triggerEl = null,
  sectionOrder,
  theme,
  onChangeOrder,
  onResetOrder,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (triggerEl && triggerEl.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose, triggerEl]);

  if (!isOpen || !anchorRect) return null;

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const viewportH =
    typeof window !== 'undefined' && window.visualViewport
      ? window.visualViewport.height
      : typeof window !== 'undefined'
        ? window.innerHeight
        : 700;

  const menuWidth = Math.min(352, viewportW - 16);
  const estimatedHeight = 420;
  const spaceBelow = viewportH - anchorRect.bottom;
  const openAbove = spaceBelow < estimatedHeight && anchorRect.top > spaceBelow;

  const topPos = openAbove
    ? Math.max(8, anchorRect.top - estimatedHeight - 6)
    : Math.min(viewportH - estimatedHeight - 8, anchorRect.bottom + 6);
  const leftPos = Math.max(8, Math.min(viewportW - menuWidth - 8, anchorRect.right - menuWidth));

  const normalized = normalizeTodaySectionOrder(sectionOrder);
  const isDefaultOrder = DEFAULT_TODAY_SECTION_ORDER.every((id, idx) => normalized[idx] === id);

  return (
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Reorder Today tab headings"
      className="fixed z-50 rounded-[2px] border p-2.5 select-none animate-in fade-in zoom-in-95 duration-100"
      style={{
        top: `${topPos}px`,
        left: `${leftPos}px`,
        width: `${menuWidth}px`,
        maxHeight: '78vh',
        overflowY: 'auto',
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
    >
      <div
        className="pb-2 mb-2 border-b flex items-center justify-between gap-2"
        style={{ borderColor: theme.border }}
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold">Today Section Order</div>
          <p className="text-[11px]" style={{ color: theme.textSecondary }}>
            Drag handles or use arrows to reorder headings.
          </p>
        </div>
        <button
          type="button"
          disabled={isDefaultOrder}
          onClick={onResetOrder}
          className={`min-h-[32px] px-2 rounded-[2px] text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 ${
            isDefaultOrder ? 'opacity-40 cursor-not-allowed' : 'hover:underline cursor-pointer'
          }`}
          style={{ color: theme.accent }}
          title="Restore default Today heading order"
        >
          <RotateCcw size={11} />
          <span>Reset</span>
        </button>
      </div>

      <SortableActionList<TodaySectionId>
        items={todaySectionOrderToHelperItems(normalized)}
        showVisibilityToggle={false}
        maxHeightClass="max-h-[48vh] overflow-y-auto pr-0.5"
        getItemMeta={(id) => {
          const meta = TODAY_SECTION_META[id];
          return {
            label: meta.label,
            desc: meta.description,
            icon: getTodaySectionIcon(id, 14),
          };
        }}
        theme={theme}
        onReorder={(nextItems) => onChangeOrder(helperItemsToTodaySectionOrder(nextItems))}
      />

      <p className="pt-2 text-[10px]" style={{ color: theme.textSecondary }}>
        Completed Today stays anchored at the bottom.
      </p>
    </div>
  );
};
