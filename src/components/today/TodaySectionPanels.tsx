import React from 'react';
import { ChevronDown, ChevronRight, History, RefreshCw } from 'lucide-react';
import { AppSettings, CalendarEventItem, ThemeDefinition } from '../../types';
import { openDeviceCalendarSettings } from '../../services/calendarService';
import {
  collectDailySectionSignatures,
  isCalendarEventAlreadyAdded,
} from '../../utils/dailyCalendar';
import { PreviousDayOpenItem, PreviousDayTargetStatus } from '../../utils/dailyNotes';
import {
  TodayDailyChecklistItem,
  TodayDayAgenda,
  TodayReminderAgendaItem,
  TodayTodoAgendaItem,
} from '../../utils/todayAgenda';
import { stripInlineMarkdownForLabel } from '../../utils/todayChecklistFormat';
import { makeChecklistGroupKey, TodaySectionHeader } from './TodayRowRenderers';
import { TodayCalendarStatus } from './useTodayCalendarData';

export interface PreviousDayGroup {
  key: string;
  isoDate: string | null;
  label: string;
  items: PreviousDayOpenItem[];
}

interface FilteredCalendarDayData {
  visible: CalendarEventItem[];
  diag: {
    hiddenByCalendarCount: number;
    hiddenByAllDayCount: number;
    allCalendarsExcluded: boolean;
  };
}

interface TodayAnchorCalendarSectionProps {
  theme: ThemeDefinition;
  settings: AppSettings;
  todayIso: string;
  anchorCalendar: FilteredCalendarDayData;
  signatures: ReturnType<typeof collectDailySectionSignatures> | undefined;
  calendarStatus: TodayCalendarStatus;
  calendarError: string | null;
  calendarPermission: 'granted' | 'denied' | 'default' | 'unsupported';
  isNativeCalendarSupported: boolean;
  hasConnectedCalendarSource: boolean;
  isCalendarRefreshing: boolean;
  onOpenIcsPicker: () => void;
  onOpenCalendarImport?: (isoDate?: string) => void;
  onReloadCalendars: () => void;
  onConnectNativeCalendar: () => void;
  renderCalendarEventRow: (
    ev: CalendarEventItem,
    alreadyInDaily: boolean,
    targetIsoDate: string
  ) => React.ReactNode;
}

export const TodayAnchorCalendarSection: React.FC<TodayAnchorCalendarSectionProps> = ({
  theme,
  settings,
  todayIso,
  anchorCalendar,
  signatures,
  calendarStatus,
  calendarError,
  calendarPermission,
  isNativeCalendarSupported,
  hasConnectedCalendarSource,
  isCalendarRefreshing,
  onOpenIcsPicker,
  onOpenCalendarImport,
  onReloadCalendars,
  onConnectNativeCalendar,
  renderCalendarEventRow,
}) => {
  const totalHidden =
    anchorCalendar.diag.hiddenByCalendarCount + anchorCalendar.diag.hiddenByAllDayCount;

  return (
    <section>
      <TodaySectionHeader
        title="Calendar"
        count={anchorCalendar.visible.length}
        theme={theme}
        action={
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenIcsPicker}
              className="text-[11px] font-medium hover:underline cursor-pointer"
              style={{ color: theme.accent }}
            >
              Load .ics
            </button>
            {onOpenCalendarImport && (
              <button
                type="button"
                onClick={() => onOpenCalendarImport(todayIso)}
                className="text-[11px] font-medium hover:underline cursor-pointer"
                style={{ color: theme.textSecondary }}
              >
                Filters
              </button>
            )}
            {hasConnectedCalendarSource && (
              <button
                type="button"
                onClick={onReloadCalendars}
                className="p-1 rounded-[2px] opacity-75 hover:opacity-100 cursor-pointer"
                style={{ color: theme.textSecondary }}
                title="Refresh calendar events"
                aria-label="Refresh calendar events"
              >
                <RefreshCw size={12} className={isCalendarRefreshing ? 'animate-spin' : ''} />
              </button>
            )}
          </div>
        }
      />

      {calendarStatus === 'error' && anchorCalendar.visible.length === 0 ? (
        <div
          className="py-2.5 px-3 border rounded-[2px] flex flex-wrap items-center justify-between gap-2"
          style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
        >
          <span className="text-xs min-w-0" style={{ color: '#ef4444' }}>
            {calendarError || 'Unable to load calendar events.'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onReloadCalendars}
              className="min-h-[44px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onOpenIcsPicker}
              className="min-h-[44px] px-3 rounded-[2px] border text-xs font-medium cursor-pointer"
              style={{ borderColor: theme.border, color: theme.textPrimary }}
            >
              Load .ics
            </button>
          </div>
        </div>
      ) : anchorCalendar.visible.length === 0 ? (
        <div className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span style={{ color: theme.textSecondary }}>
            {anchorCalendar.diag.allCalendarsExcluded
              ? 'All calendars are currently excluded by filters.'
              : `${totalHidden} ${totalHidden === 1 ? 'event' : 'events'} hidden by calendar filters.`}
          </span>
          {onOpenCalendarImport && (
            <button
              type="button"
              onClick={() => onOpenCalendarImport(todayIso)}
              className="font-medium hover:underline cursor-pointer"
              style={{ color: theme.accent }}
            >
              Adjust filters
            </button>
          )}
        </div>
      ) : (
        <div>
          {anchorCalendar.visible.map((ev) =>
            renderCalendarEventRow(
              ev,
              isCalendarEventAlreadyAdded(
                ev,
                signatures ?? {
                  headingExists: false,
                  exactSignatures: new Set(),
                  fuzzyKeys: new Set(),
                },
                settings
              ),
              todayIso
            )
          )}
          {(totalHidden > 0 || (isNativeCalendarSupported && calendarPermission !== 'granted')) && (
            <div
              className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              style={{ color: theme.textSecondary }}
            >
              <span>
                {totalHidden > 0
                  ? `${totalHidden} hidden by calendar filters`
                  : 'Showing loaded .ics schedule'}
              </span>
              <div className="flex items-center gap-3">
                {totalHidden > 0 && onOpenCalendarImport && (
                  <button
                    type="button"
                    onClick={() => onOpenCalendarImport(todayIso)}
                    className="font-medium hover:underline cursor-pointer"
                    style={{ color: theme.accent }}
                  >
                    Adjust filters
                  </button>
                )}
                {isNativeCalendarSupported && calendarPermission !== 'granted' && (
                  <button
                    type="button"
                    onClick={() =>
                      calendarPermission === 'denied'
                        ? void openDeviceCalendarSettings()
                        : void onConnectNativeCalendar()
                    }
                    className="font-medium hover:underline cursor-pointer"
                    style={{ color: theme.accent }}
                  >
                    {calendarPermission === 'denied'
                      ? 'Enable device calendar'
                      : 'Connect device calendar'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

interface TodayUpcomingDaySectionProps {
  day: TodayDayAgenda;
  theme: ThemeDefinition;
  settings: AppSettings;
  dayCalendarVisible: CalendarEventItem[];
  signatures: ReturnType<typeof collectDailySectionSignatures> | undefined;
  onJumpToSource: (target: 'todo' | 'done' | 'daily-notes', lineIndex: number) => void;
  renderCalendarEventRow: (
    ev: CalendarEventItem,
    alreadyInDaily: boolean,
    targetIsoDate: string
  ) => React.ReactNode;
  renderReminderRow: (rem: TodayReminderAgendaItem, rowDayIso: string) => React.ReactNode;
  renderTodoRow: (item: TodayTodoAgendaItem, dayLabel?: string) => React.ReactNode;
  renderDailyChecklistList: (items: TodayDailyChecklistItem[]) => React.ReactNode;
}

export const TodayUpcomingDaySection: React.FC<TodayUpcomingDaySectionProps> = ({
  day,
  theme,
  settings,
  dayCalendarVisible,
  signatures,
  onJumpToSource,
  renderCalendarEventRow,
  renderReminderRow,
  renderTodoRow,
  renderDailyChecklistList,
}) => {
  const hasEvents = dayCalendarVisible.length > 0;
  const hasReminders = day.reminders.length > 0;
  const hasTasks = day.tasks.length > 0;
  const hasChecklist = day.dailyChecklist.length > 0;
  const totalCount =
    dayCalendarVisible.length + day.reminders.length + day.tasks.length + day.dailyChecklist.length;

  return (
    <section className="space-y-3">
      <div
        className="flex items-baseline justify-between gap-2 pb-1.5 border-b"
        style={{ borderColor: theme.border }}
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <h2
            className="text-sm font-bold tracking-tight truncate"
            style={{ color: day.isRealToday ? theme.accent : theme.textPrimary }}
          >
            {day.shortLabel}
          </h2>
          <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
            {day.formattedHeader}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {totalCount > 0 && (
            <span
              className="text-[11px] tabular-nums font-semibold"
              style={{ color: theme.textSecondary }}
            >
              {totalCount}
            </span>
          )}
          {day.hasDailySection && (
            <button
              type="button"
              onClick={() => onJumpToSource('daily-notes', day.dailyHeadingLineIndex ?? 0)}
              className="text-[11px] font-medium hover:underline cursor-pointer"
              style={{ color: theme.accent }}
            >
              Open note
            </button>
          )}
        </div>
      </div>

      {totalCount === 0 ? (
        <p className="text-xs py-1" style={{ color: theme.textSecondary }}>
          Nothing scheduled.
        </p>
      ) : (
        <div className="space-y-4">
          {hasEvents && (
            <div>
              <TodaySectionHeader
                title="Calendar"
                count={dayCalendarVisible.length}
                theme={theme}
              />
              <div>
                {dayCalendarVisible.map((ev) =>
                  renderCalendarEventRow(
                    ev,
                    signatures ? isCalendarEventAlreadyAdded(ev, signatures, settings) : false,
                    day.isoDate
                  )
                )}
              </div>
            </div>
          )}

          {hasReminders && (
            <div>
              <TodaySectionHeader title="Reminders" count={day.reminders.length} theme={theme} />
              <div>{day.reminders.map((rem) => renderReminderRow(rem, day.isoDate))}</div>
            </div>
          )}

          {hasTasks && (
            <div>
              <TodaySectionHeader title="Tasks" count={day.tasks.length} theme={theme} />
              <div>{day.tasks.map((task) => renderTodoRow(task, day.shortLabel))}</div>
            </div>
          )}

          {hasChecklist && (
            <div>
              <TodaySectionHeader
                title="Daily Checklist"
                count={day.dailyChecklist.length}
                theme={theme}
              />
              <div>{renderDailyChecklistList(day.dailyChecklist)}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

interface TodayPreviousDaysSectionProps {
  theme: ThemeDefinition;
  realTodayIso: string;
  previousDaysExpanded: boolean;
  previousDayItemsCount: number;
  previousDayGroups: PreviousDayGroup[];
  activeDrag: { groupKey: string; draftLineIndices: number[] } | null;
  canReorderDailyChecklist: boolean;
  canUpdatePreviousDayItemStatus: boolean;
  onToggleExpanded: () => void;
  onOpenRolloverModal?: () => void;
  onUpdatePreviousDayItemStatus?: (
    lineIndex: number,
    targetMarker: PreviousDayTargetStatus
  ) => void;
  renderDailyChecklistRow: (
    item: TodayDailyChecklistItem,
    dragOptions?: {
      groupKey: string;
      groupLineIndices: number[];
      showHandle: boolean;
    },
    rowOptions?: {
      scope?: 'today' | 'previous-day';
      editorKey?: string;
      parentTrail?: string | null;
      sourceIsoDate?: string | null;
      primaryDisabled?: boolean;
      primaryAriaLabel?: string;
      primaryTitle?: string;
      onPrimaryClick?: () => void;
      borderEdge?: 'top' | 'bottom';
    }
  ) => React.ReactNode;
}

export const TodayPreviousDaysSection: React.FC<TodayPreviousDaysSectionProps> = ({
  theme,
  realTodayIso,
  previousDaysExpanded,
  previousDayItemsCount,
  previousDayGroups,
  activeDrag,
  canReorderDailyChecklist,
  canUpdatePreviousDayItemStatus,
  onToggleExpanded,
  onOpenRolloverModal,
  onUpdatePreviousDayItemStatus,
  renderDailyChecklistRow,
}) => (
  <section
    className="rounded-[2px] border"
    style={{
      backgroundColor: theme.bgSurface,
      borderColor: theme.border,
      color: theme.textPrimary,
    }}
  >
    <div
      className={`flex items-center justify-between gap-2 ${
        previousDaysExpanded ? 'border-b' : ''
      }`}
      style={{ borderColor: theme.border }}
    >
      <button
        type="button"
        aria-expanded={previousDaysExpanded}
        onClick={onToggleExpanded}
        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 flex items-center gap-2 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03] cursor-pointer focus-visible:outline-offset-[-2px]"
        style={{ color: theme.textPrimary }}
      >
        {previousDaysExpanded ? (
          <ChevronDown size={14} className="shrink-0" style={{ color: theme.textSecondary }} />
        ) : (
          <ChevronRight size={14} className="shrink-0" style={{ color: theme.textSecondary }} />
        )}
        <History size={14} className="shrink-0" style={{ color: theme.accent }} />
        <span className="text-xs font-semibold whitespace-nowrap shrink-0">Previous Days</span>
        <span
          className="text-xs tabular-nums whitespace-nowrap shrink-0"
          style={{ color: theme.textSecondary }}
        >
          · {previousDayItemsCount} open
        </span>
      </button>

      {onOpenRolloverModal && (
        <button
          type="button"
          onClick={onOpenRolloverModal}
          className="min-h-[44px] px-3 text-xs font-semibold whitespace-nowrap shrink-0 hover:underline cursor-pointer focus-visible:outline-offset-[-2px]"
          style={{ color: theme.accent }}
        >
          Review
        </button>
      )}
    </div>

    {previousDaysExpanded && (
      <div className="divide-y" style={{ borderColor: theme.border }}>
        {previousDayGroups.map((group) => {
          const subBlocks: Array<{
            groupKey: string;
            subheading: string | null;
            items: PreviousDayOpenItem[];
          }> = [];
          const subBlockByKey = new Map<string, (typeof subBlocks)[number]>();
          for (const it of group.items) {
            const key = makeChecklistGroupKey(group.isoDate || group.key, it.subheading);
            const existing = subBlockByKey.get(key);
            if (existing) {
              existing.items.push(it);
            } else {
              const nextBlock = { groupKey: key, subheading: it.subheading, items: [it] };
              subBlockByKey.set(key, nextBlock);
              subBlocks.push(nextBlock);
            }
          }

          return (
            <div key={group.key} className="py-1">
              <div
                className="px-3 pt-2 pb-1 flex items-center gap-1.5 text-[11px] font-medium"
                style={{ color: theme.textSecondary }}
              >
                <span style={{ color: theme.textPrimary }}>{group.label}</span>
                {group.isoDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{group.isoDate}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{group.items.length}</span>
              </div>

              <div>
                {subBlocks.map((block) => {
                  const itemByLine = new Map(block.items.map((it) => [it.lineIndex, it]));
                  const baseIndices = block.items.map((it) => it.lineIndex);
                  const orderedIndices =
                    activeDrag && activeDrag.groupKey === block.groupKey
                      ? activeDrag.draftLineIndices
                      : baseIndices;
                  const showHandle = canReorderDailyChecklist && block.items.length >= 2;

                  return (
                    <React.Fragment key={block.groupKey}>
                      {orderedIndices.map((lineIdx) => {
                        const item = itemByLine.get(lineIdx);
                        if (!item) return null;
                        const plainLabel = stripInlineMarkdownForLabel(item.body) || item.body;
                        const parentTrail =
                          item.ancestorHeaders.length > 0
                            ? item.ancestorHeaders.map((a) => a.displayText).join(' › ')
                            : null;
                        const editableItem: TodayDailyChecklistItem = {
                          id: item.id,
                          lineIndex: item.lineIndex,
                          dayIsoDate: item.sourceIsoDate || realTodayIso,
                          marker: item.marker,
                          body: item.body,
                          rawLine: item.rawLine,
                          subheading: item.subheading,
                          admonitionSymbol: item.admonitionSymbol,
                          isDone: false,
                        };

                        return renderDailyChecklistRow(
                          editableItem,
                          {
                            groupKey: block.groupKey,
                            groupLineIndices: baseIndices,
                            showHandle,
                          },
                          {
                            scope: 'previous-day',
                            editorKey: `prev-chk:${item.lineIndex}`,
                            parentTrail,
                            sourceIsoDate: item.sourceIsoDate,
                            primaryDisabled: !canUpdatePreviousDayItemStatus,
                            primaryAriaLabel: `Mark ${plainLabel} as Done`,
                            primaryTitle:
                              item.marker === ' '
                                ? 'Mark Done in Today (marks past day [>] deferred)'
                                : `Mark Done in Today (keeps [${item.marker}] on past day)`,
                            onPrimaryClick: () =>
                              onUpdatePreviousDayItemStatus?.(item.lineIndex, 'x'),
                            borderEdge: 'top',
                          }
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    )}
  </section>
);
