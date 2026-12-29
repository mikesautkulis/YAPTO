import React from 'react';
import { ArrowUpDown, CalendarPlus, ChevronLeft, ChevronRight, Plus, Sun } from 'lucide-react';
import type { ThemeDefinition } from '../../types';
import { TodayDatePickerPopover } from '../TodayDatePickerPopover';

export interface TodayHeaderActionButtonProps {
  icon: React.ReactNode;
  mobileLabel: string;
  desktopLabel: string;
  title: string;
  ariaLabel: string;
  ariaExpanded?: boolean;
  active?: boolean;
  theme: ThemeDefinition;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * Shared header action button used across the Today tab toolbar.
 * Spans equal full-width columns with 14px text, 16px icons, and 44px touch targets
 * below 640px; collapses to compact right-aligned buttons with full labels on desktop.
 */
export const TodayHeaderActionButton: React.FC<TodayHeaderActionButtonProps> = ({
  icon,
  mobileLabel,
  desktopLabel,
  title,
  ariaLabel,
  ariaExpanded,
  active = false,
  theme,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-[44px] sm:min-h-[38px] flex-1 basis-0 min-w-0 sm:flex-none px-1.5 sm:px-2.5 rounded-[2px] border text-sm sm:text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer whitespace-nowrap"
    style={{
      borderColor: active ? theme.accent : theme.border,
      backgroundColor: active ? theme.accentTonal : 'transparent',
      color: active ? theme.accent : theme.textPrimary,
    }}
    title={title}
    aria-label={ariaLabel}
    aria-expanded={ariaExpanded}
  >
    <span className="shrink-0 flex items-center" style={{ color: theme.accent }}>
      {icon}
    </span>
    <span className="sm:hidden truncate">{mobileLabel}</span>
    <span className="hidden sm:inline">{desktopLabel}</span>
  </button>
);

export interface TodayHeaderBarProps {
  headerLabel: string;
  anchorIso: string;
  realTodayIso: string;
  isViewingRealToday: boolean;
  horizonDays: 1 | 3 | 7;
  existingDailyIsoDates: Set<string>;
  activeTotalCount: number;
  totalCalendarEventsCount: number;
  overdueCount: number;
  reminderCount: number;
  inboxCount: number;
  completedTodayCount: number;
  showCalendarSection: boolean;
  orderPopoverOpen: boolean;
  theme: ThemeDefinition;
  onStepDays: (delta: number) => void;
  onSelectDate: (iso: string) => void;
  onJumpRealToday: () => void;
  onSelectHorizon: (days: 1 | 3 | 7) => void;
  onQuickAddToday?: (target: 'daily' | 'todo') => void;
  onLoadIcsClick: () => void;
  onToggleOrderPopover?: (
    rect: { top: number; bottom: number; left: number; right: number },
    triggerEl: HTMLElement
  ) => void;
}

export const TodayHeaderBar: React.FC<TodayHeaderBarProps> = ({
  headerLabel,
  anchorIso,
  realTodayIso,
  isViewingRealToday,
  horizonDays,
  existingDailyIsoDates,
  activeTotalCount,
  totalCalendarEventsCount,
  overdueCount,
  reminderCount,
  inboxCount,
  completedTodayCount,
  showCalendarSection,
  orderPopoverOpen,
  theme,
  onStepDays,
  onSelectDate,
  onJumpRealToday,
  onSelectHorizon,
  onQuickAddToday,
  onLoadIcsClick,
  onToggleOrderPopover,
}) => (
  <section
    className="pb-3 border-b flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
    style={{ borderColor: theme.border }}
  >
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <div
            className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider shrink-0"
            style={{ color: theme.accent }}
          >
            <Sun size={13} />
            <span>{horizonDays === 1 ? 'Today' : `Agenda · ${horizonDays}D`}</span>
          </div>

          {/* Back / Forward step by active horizon (44px touch targets on mobile) */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onStepDays(-horizonDays)}
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 rounded-[2px] flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.96] transition-[background-color,transform] duration-150 cursor-pointer"
              style={{ color: theme.textSecondary }}
              title={`Previous ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
              aria-label={`Previous ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
            >
              <ChevronLeft size={18} className="sm:w-[15px] sm:h-[15px]" />
            </button>
            <button
              type="button"
              onClick={() => onStepDays(horizonDays)}
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 rounded-[2px] flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.96] transition-[background-color,transform] duration-150 cursor-pointer"
              style={{ color: theme.textSecondary }}
              title={`Next ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
              aria-label={`Next ${horizonDays === 1 ? 'day' : `${horizonDays} days`}`}
            >
              <ChevronRight size={18} className="sm:w-[15px] sm:h-[15px]" />
            </button>
            {!isViewingRealToday && (
              <button
                type="button"
                onClick={onJumpRealToday}
                className="min-h-[44px] sm:min-h-0 sm:h-6 px-2.5 sm:px-2 ml-0.5 rounded-[2px] text-xs sm:text-[11px] font-semibold cursor-pointer hover:brightness-110 active:scale-[0.97] transition-[filter,transform] duration-150 whitespace-nowrap"
                style={{
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
                title="Jump back to today"
              >
                Today
              </button>
            )}
          </div>
        </div>

        {/* Temporary Horizon Switcher (44px touch targets on mobile) */}
        <div
          className="inline-flex items-center p-0.5 rounded-[2px] border shrink-0"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.bgSurface,
          }}
          role="group"
          aria-label="Agenda horizon"
          title="Switch active agenda view temporarily (change default in Settings)"
        >
          {([1, 3, 7] as const).map((daysOption) => {
            const isActive = horizonDays === daysOption;
            return (
              <button
                key={daysOption}
                type="button"
                onClick={() => onSelectHorizon(daysOption)}
                className="min-h-[40px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-6 px-2.5 sm:px-2 rounded-[2px] text-xs sm:text-[11px] font-bold tabular-nums transition-colors duration-150 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: isActive ? theme.accent : 'transparent',
                  color: isActive ? theme.accentForeground : theme.textSecondary,
                }}
                aria-pressed={isActive}
                title={
                  daysOption === 1
                    ? '1-day view'
                    : daysOption === 3
                      ? '3-day view'
                      : '7-day week view'
                }
              >
                {daysOption}D
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-1">
        <TodayDatePickerPopover
          label={headerLabel}
          anchorIso={anchorIso}
          realTodayIso={realTodayIso}
          horizonDays={horizonDays}
          existingDailyIsoDates={existingDailyIsoDates}
          theme={theme}
          onSelectDate={onSelectDate}
        />
      </div>

      <p className="mt-0.5 text-xs tabular-nums" style={{ color: theme.textSecondary }}>
        {activeTotalCount === 0 && totalCalendarEventsCount === 0
          ? horizonDays === 1
            ? isViewingRealToday
              ? 'All clear for today'
              : 'All clear for this date'
            : `All clear across next ${horizonDays} days`
          : `${activeTotalCount} open`}
        {totalCalendarEventsCount > 0 &&
          ` · ${totalCalendarEventsCount} ${totalCalendarEventsCount === 1 ? 'event' : 'events'}`}
        {overdueCount > 0 && ` · ${overdueCount} overdue`}
        {reminderCount > 0 &&
          horizonDays === 1 &&
          ` · ${reminderCount} ${reminderCount === 1 ? 'reminder' : 'reminders'}`}
        {inboxCount > 0 && ` · ${inboxCount} inbox`}
        {completedTodayCount > 0 && ` · ${completedTodayCount} done`}
      </p>
    </div>

    <div className="w-full sm:w-auto flex flex-nowrap items-center gap-1.5 sm:gap-2 shrink-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {onQuickAddToday && (
        <>
          <TodayHeaderActionButton
            icon={<Plus size={16} className="w-4 h-4 sm:w-[13px] sm:h-[13px]" />}
            mobileLabel="Inbox"
            desktopLabel="Inbox item"
            title="Add Inbox item to todo.txt"
            ariaLabel="Add Inbox item"
            theme={theme}
            onClick={() => onQuickAddToday('todo')}
          />
          <TodayHeaderActionButton
            icon={<Plus size={16} className="w-4 h-4 sm:w-[13px] sm:h-[13px]" />}
            mobileLabel="Daily"
            desktopLabel="Daily item"
            title="Add Daily item to Today"
            ariaLabel="Add Daily item"
            theme={theme}
            onClick={() => onQuickAddToday('daily')}
          />
        </>
      )}
      {!showCalendarSection && (
        <TodayHeaderActionButton
          icon={<CalendarPlus size={16} className="w-4 h-4 sm:w-[13px] sm:h-[13px]" />}
          mobileLabel=".ics"
          desktopLabel="Load .ics"
          title="Load an .ics calendar file for Agenda"
          ariaLabel="Load .ics calendar file"
          theme={theme}
          onClick={onLoadIcsClick}
        />
      )}
      {onToggleOrderPopover && (
        <TodayHeaderActionButton
          icon={<ArrowUpDown size={16} className="w-4 h-4 sm:w-[13px] sm:h-[13px]" />}
          mobileLabel="Order"
          desktopLabel="Order"
          title="Reorder Today tab headings"
          ariaLabel="Reorder Today headings"
          ariaExpanded={orderPopoverOpen}
          active={orderPopoverOpen}
          theme={theme}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            onToggleOrderPopover(
              {
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right,
              },
              e.currentTarget
            );
          }}
        />
      )}
    </div>
  </section>
);
