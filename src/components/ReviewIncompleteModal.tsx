import React, { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowUpRight, Check, CheckSquare, Inbox, ListTodo, X } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import {
  extractReviewableDailyItems,
  PreviousDayTargetStatus,
  ReviewableDailyItem,
  ReviewableDailyMarker,
} from '../utils/dailyNotes';
import {
  CheckboxAdmonitionSymbol,
  getCheckboxIconSvg,
  MARKDOWN_CHECKBOX_STATES,
} from '../utils/markdownCheckboxes';
import { computeQuickViewCounts } from '../utils/todoFilter';
import {
  WeeklyReviewSessionState,
  createInitialWeeklyReviewState,
  reconcileWeeklyAutoChecks,
  resetWeeklyReviewChecks,
  toggleWeeklyStepCheck,
} from '../utils/flowHelpers';
import { stripInlineMarkdownForLabel } from '../utils/todayChecklistFormat';
import { CheckboxSplitButton } from './CheckboxSplitButton';
import { CheckboxStatusMenu } from './CheckboxStatusMenu';

type WeeklyPresetTarget = 'inbox' | 'followup' | 'someday';

interface ReviewIncompleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  dailyContent: string;
  todoContent?: string;
  todoFileName?: string;
  settings: AppSettings;
  theme: ThemeDefinition;
  onBatchUpdateStatus: (lineIndices: number[], targetMarker: PreviousDayTargetStatus) => void;
  onToggleAdmonition?: (
    lineIndex: number,
    expectedRawLine: string,
    symbol: CheckboxAdmonitionSymbol
  ) => void;
  onSendItemsToTodo: (items: ReviewableDailyItem[]) => void;
  onAutoMigrateItems?: (items: ReviewableDailyItem[]) => void;
  onOpenTodoPreset?: (presetId: WeeklyPresetTarget) => void;
  onArchiveDoneTasks?: () => void;
  sessionState?: WeeklyReviewSessionState;
  onSessionStateChange?: React.Dispatch<React.SetStateAction<WeeklyReviewSessionState>>;
  onJumpToLine?: (lineIndex: number) => void;
}

type ReviewFilter = 'all' | ReviewableDailyMarker;

const STATE_BY_MARKER = new Map(MARKDOWN_CHECKBOX_STATES.map((s) => [s.marker, s]));

const FILTER_OPTIONS: Array<{ id: ReviewFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: ' ', label: 'Open' },
  { id: '/', label: 'In Progress' },
  { id: '>', label: 'Deferred' },
];

export const ReviewIncompleteModal: React.FC<ReviewIncompleteModalProps> = ({
  isOpen,
  onClose,
  dailyContent,
  todoContent = '',
  todoFileName = 'todo.txt',
  settings,
  theme,
  onBatchUpdateStatus,
  onToggleAdmonition,
  onSendItemsToTodo,
  onAutoMigrateItems,
  onOpenTodoPreset,
  onArchiveDoneTasks,
  sessionState,
  onSessionStateChange,
  onJumpToLine,
}) => {
  const [localReviewState, setLocalReviewState] = useState<WeeklyReviewSessionState>(() =>
    createInitialWeeklyReviewState()
  );
  const reviewState = sessionState ?? localReviewState;
  const setReviewState = onSessionStateChange ?? setLocalReviewState;
  const activeMode = reviewState.activeMode;
  const weeklyCheckedIds = reviewState.checkedIds;
  const setActiveMode = (mode: 'daily' | 'weekly') => {
    setReviewState((prev) => (prev.activeMode === mode ? prev : { ...prev, activeMode: mode }));
  };
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [statusMenu, setStatusMenu] = useState<{
    item: ReviewableDailyItem;
    anchorRect: { top: number; bottom: number; left: number; right: number };
    triggerEl: HTMLElement | null;
  } | null>(null);

  const allItems = useMemo(
    () => (isOpen ? extractReviewableDailyItems(dailyContent, settings, new Date()) : []),
    [isOpen, dailyContent, settings]
  );

  const weeklyCounts = useMemo(
    () =>
      isOpen
        ? computeQuickViewCounts(todoContent, {
            showHiddenTasks: Boolean(settings.showHiddenTasks),
            hideFutureThresholdTasks: Boolean(settings.hideFutureThresholdTasks),
            hideSomedayZTasks: Boolean(settings.hideSomedayZTasks),
          })
        : { engage: 0, followup: 0, inbox: 0, someday: 0, completedInTodo: 0 },
    [
      isOpen,
      todoContent,
      settings.showHiddenTasks,
      settings.hideFutureThresholdTasks,
      settings.hideSomedayZTasks,
    ]
  );

  const weeklyStepCounts = useMemo<Record<string, number>>(
    () => ({
      'past-daily': allItems.length,
      'todo-inbox': weeklyCounts.inbox,
      'todo-followup': weeklyCounts.followup,
      'todo-someday': weeklyCounts.someday,
      'archive-done': weeklyCounts.completedInTodo,
    }),
    [
      allItems.length,
      weeklyCounts.inbox,
      weeklyCounts.followup,
      weeklyCounts.someday,
      weeklyCounts.completedInTodo,
    ]
  );

  useEffect(() => {
    if (!isOpen) return;
    setReviewState((prev) => reconcileWeeklyAutoChecks(prev, weeklyStepCounts));
  }, [isOpen, weeklyStepCounts, setReviewState]);

  useEffect(() => {
    if (!isOpen) {
      setSelectedIds(new Set());
      setFilter('all');
      setStatusMenu(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, onClose]);

  // Keep selectedIds pruned to items that still exist after updates
  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(allItems.map((i) => i.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [isOpen, allItems]);

  const counts = useMemo(() => {
    const map: Record<ReviewFilter, number> = {
      all: allItems.length,
      ' ': 0,
      '/': 0,
      '>': 0,
    };
    for (const item of allItems) {
      map[item.marker]++;
    }
    return map;
  }, [allItems]);

  const visibleItems = useMemo(
    () => (filter === 'all' ? allItems : allItems.filter((item) => item.marker === filter)),
    [allItems, filter]
  );

  const groups = useMemo(() => {
    const byKey = new Map<
      string,
      { key: string; label: string; isoDate: string | null; items: ReviewableDailyItem[] }
    >();
    for (const item of visibleItems) {
      const key = item.sourceIsoDate || item.sourceHeadingTitle;
      let group = byKey.get(key);
      if (!group) {
        group = {
          key,
          label: item.sourceHeadingTitle,
          isoDate: item.sourceIsoDate,
          items: [],
        };
        byKey.set(key, group);
      }
      group.items.push(item);
    }
    return Array.from(byKey.values());
  }, [visibleItems]);

  const selectedItems = useMemo(
    () => allItems.filter((item) => selectedIds.has(item.id)),
    [allItems, selectedIds]
  );

  const allVisibleSelected =
    visibleItems.length > 0 && visibleItems.every((item) => selectedIds.has(item.id));

  if (!isOpen) return null;

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of visibleItems) next.delete(item.id);
      } else {
        for (const item of visibleItems) next.add(item.id);
      }
      return next;
    });
  };

  const toggleGroup = (items: ReviewableDailyItem[]) => {
    const everySelected = items.every((item) => selectedIds.has(item.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (everySelected) {
        for (const item of items) next.delete(item.id);
      } else {
        for (const item of items) next.add(item.id);
      }
      return next;
    });
  };

  const runBatchStatus = (targetMarker: PreviousDayTargetStatus) => {
    if (selectedItems.length === 0) return;
    onBatchUpdateStatus(
      selectedItems.map((item) => item.lineIndex),
      targetMarker
    );
    setSelectedIds(new Set());
  };

  const runSendToTodo = () => {
    if (selectedItems.length === 0) return;
    const picked = [...selectedItems];
    setSelectedIds(new Set());
    onSendItemsToTodo(picked);
  };

  const lookbackDays = settings.rolloverLookbackDays ?? 30;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Review incomplete items"
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] sm:max-h-[84vh] flex flex-col rounded-t-[2px] sm:rounded-[2px] border overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
        >
          <div className="min-w-0 flex items-center gap-2">
            <CheckSquare size={16} style={{ color: theme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight truncate">
                {activeMode === 'daily' ? 'Review Incomplete Items' : 'Weekly Review'}
              </h2>
              <p
                className="text-[11px] flex items-center gap-1.5 truncate tabular-nums"
                style={{ color: theme.textSecondary }}
              >
                <span className="truncate">
                  {activeMode === 'daily'
                    ? `Past ${lookbackDays} days · ${allItems.length} item${allItems.length === 1 ? '' : 's'}`
                    : `${weeklyCheckedIds.size} of 5 steps checked`}
                </span>
                {activeMode === 'weekly' && weeklyCheckedIds.size > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        setReviewState((prev) => resetWeeklyReviewChecks(prev, weeklyStepCounts))
                      }
                      className="font-semibold hover:underline cursor-pointer shrink-0"
                      style={{ color: theme.accent }}
                    >
                      Reset
                    </button>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-[2px] border"
              style={{ borderColor: theme.border, backgroundColor: theme.bgCanvas }}
              role="group"
              aria-label="Review mode"
            >
              {(
                [
                  { id: 'daily' as const, label: 'Daily', count: allItems.length },
                  { id: 'weekly' as const, label: 'Weekly', count: null },
                ] as const
              ).map((mode) => {
                const active = activeMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveMode(mode.id)}
                    className="min-h-[30px] px-2.5 rounded-[2px] text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : 'transparent',
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    <span>{mode.label}</span>
                    {mode.count !== null && mode.count > 0 && (
                      <span className="tabular-nums opacity-80">{mode.count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-[2px] flex items-center justify-center shrink-0 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              style={{ color: theme.textSecondary }}
              aria-label="Close review modal"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {activeMode === 'weekly' ? (
          <div className="flex-1 overflow-y-auto min-h-0 p-4 space-y-3">
            {(() => {
              const toggleWeekly = (id: string) => {
                setReviewState((prev) =>
                  toggleWeeklyStepCheck(prev, id, (weeklyStepCounts[id] ?? 0) === 0)
                );
              };
              const steps: Array<{
                id: string;
                title: string;
                detail: string;
                countLabel: string;
                actionLabel: string;
                disabled?: boolean;
                onAction: () => void;
              }> = [
                {
                  id: 'past-daily',
                  title: '1. Clear past Daily Notes',
                  detail: `Triage open, in-progress, and deferred items from the past ${lookbackDays} days.`,
                  countLabel: `${allItems.length} open`,
                  actionLabel: 'Open Daily',
                  onAction: () => setActiveMode('daily'),
                },
                {
                  id: 'todo-inbox',
                  title: `2. Process ${todoFileName} Inbox`,
                  detail: 'Assign priorities and optional due:/t: dates to unprioritized tasks.',
                  countLabel: `${weeklyCounts.inbox} unprioritized`,
                  actionLabel: 'Open Inbox',
                  disabled: !onOpenTodoPreset,
                  onAction: () => {
                    setActiveMode('weekly');
                    onClose();
                    onOpenTodoPreset?.('inbox');
                  },
                },
                {
                  id: 'todo-followup',
                  title: '3. Check Follow-Up (D / W)',
                  detail: 'Review Delegated and Waiting tasks for nudges or updates.',
                  countLabel: `${weeklyCounts.followup} waiting`,
                  actionLabel: 'Open Follow-Up',
                  disabled: !onOpenTodoPreset,
                  onAction: () => {
                    setActiveMode('weekly');
                    onClose();
                    onOpenTodoPreset?.('followup');
                  },
                },
                {
                  id: 'todo-someday',
                  title: '4. Scan Someday / Maybe (Z)',
                  detail: 'Promote anything ready to act on or prune stale ideas.',
                  countLabel: `${weeklyCounts.someday} parked`,
                  actionLabel: 'Open Someday',
                  disabled: !onOpenTodoPreset,
                  onAction: () => {
                    setActiveMode('weekly');
                    onClose();
                    onOpenTodoPreset?.('someday');
                  },
                },
                {
                  id: 'archive-done',
                  title: '5. Archive completed tasks',
                  detail: `Move closed tasks from ${todoFileName} cleanly into done.txt.`,
                  countLabel: `${weeklyCounts.completedInTodo} done`,
                  actionLabel: weeklyCounts.completedInTodo > 0 ? 'Archive' : 'Up to date',
                  disabled: !onArchiveDoneTasks || weeklyCounts.completedInTodo === 0,
                  onAction: () => {
                    onArchiveDoneTasks?.();
                  },
                },
              ];
              const allDone = steps.every((s) => weeklyCheckedIds.has(s.id));
              return (
                <>
                  {allDone && (
                    <div
                      className="px-3.5 py-2.5 rounded-[2px] border flex items-center gap-2 text-xs font-semibold"
                      style={{
                        borderColor: theme.accent,
                        backgroundColor: theme.accentTonal,
                        color: theme.accent,
                      }}
                    >
                      <Check size={14} className="shrink-0" />
                      <span>Weekly review complete — everything is clear and current.</span>
                    </div>
                  )}

                  <div
                    className="rounded-[2px] border divide-y"
                    style={{ borderColor: theme.border, backgroundColor: theme.bgCanvas }}
                  >
                    {steps.map((step) => {
                      const isChecked = weeklyCheckedIds.has(step.id);
                      return (
                        <div
                          key={step.id}
                          className="px-3.5 py-3 flex items-center justify-between gap-3"
                          style={{ borderColor: theme.border }}
                        >
                          <label className="flex items-start gap-2.5 min-w-0 cursor-pointer select-none flex-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleWeekly(step.id)}
                              className="w-4 h-4 mt-0.5 shrink-0 rounded-[2px] cursor-pointer"
                              style={{ accentColor: theme.accent }}
                            />
                            <div className="min-w-0">
                              <div
                                className={`text-xs font-semibold leading-snug ${isChecked ? 'line-through opacity-65' : ''}`}
                                style={{ color: theme.textPrimary }}
                              >
                                {step.title}
                              </div>
                              <div
                                className="text-[11px] leading-snug mt-0.5"
                                style={{ color: theme.textSecondary }}
                              >
                                {step.detail}
                              </div>
                              <div
                                className="text-[11px] font-medium tabular-nums mt-1"
                                style={{ color: theme.accent }}
                              >
                                {step.countLabel}
                              </div>
                            </div>
                          </label>

                          <button
                            type="button"
                            disabled={step.disabled}
                            onClick={step.onAction}
                            className={`min-h-[38px] px-2.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                              step.disabled
                                ? 'opacity-45 cursor-not-allowed'
                                : 'cursor-pointer hover:brightness-110'
                            }`}
                            style={{
                              borderColor: theme.border,
                              backgroundColor: theme.bgSurfaceContainer,
                              color: theme.textPrimary,
                            }}
                          >
                            {step.id === 'archive-done' ? (
                              <Archive size={13} />
                            ) : (
                              <ArrowUpRight size={13} />
                            )}
                            <span>{step.actionLabel}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                    Empty steps check off automatically and stay saved for this session—no extra
                    files are created on disk.
                  </p>
                </>
              );
            })()}
          </div>
        ) : (
          <>
            {/* Filter & Select All bar */}
            {allItems.length > 0 && (
              <div
                className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
                style={{ borderColor: theme.border }}
              >
                <div className="flex flex-wrap items-center gap-1">
                  {FILTER_OPTIONS.map((opt) => {
                    const active = filter === opt.id;
                    const count = counts[opt.id];
                    if (opt.id !== 'all' && count === 0) return null;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFilter(opt.id)}
                        aria-pressed={active}
                        className="px-2 py-1 rounded-[2px] border text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: active ? theme.accentTonal : 'transparent',
                          borderColor: active ? theme.accent : theme.border,
                          color: active ? theme.textPrimary : theme.textSecondary,
                        }}
                      >
                        <span>{opt.label}</span>
                        <span className="tabular-nums opacity-75">{count}</span>
                      </button>
                    );
                  })}
                </div>

                {visibleItems.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleAllVisible}
                    className="px-2 py-1 rounded-[2px] text-[11px] font-semibold hover:underline cursor-pointer whitespace-nowrap"
                    style={{ color: theme.accent }}
                  >
                    {allVisibleSelected ? 'Clear selection' : `Select all (${visibleItems.length})`}
                  </button>
                )}
              </div>
            )}

            {/* Item List */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {visibleItems.length === 0 ? (
                <div
                  className="px-6 py-12 flex flex-col items-center justify-center text-center gap-2"
                  style={{ color: theme.textSecondary }}
                >
                  <Inbox size={28} className="opacity-45" />
                  <p className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
                    {allItems.length === 0 ? 'All caught up!' : 'No items match this filter'}
                  </p>
                  <p className="text-xs max-w-sm">
                    {allItems.length === 0
                      ? `No open, in-progress, or deferred items found in the past ${lookbackDays} days.`
                      : 'Switch filters above to see other incomplete items.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: theme.border }}>
                  {groups.map((group) => {
                    const groupAllSelected = group.items.every((i) => selectedIds.has(i.id));
                    return (
                      <div key={group.key}>
                        <div
                          className="px-4 py-2 flex items-center justify-between gap-2 sticky top-0 z-10 border-b"
                          style={{
                            backgroundColor: theme.bgSurfaceContainer,
                            borderColor: theme.border,
                          }}
                        >
                          <label className="flex items-center gap-2 min-w-0 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={groupAllSelected}
                              onChange={() => toggleGroup(group.items)}
                              className="w-4 h-4 rounded-[2px] cursor-pointer accent-current"
                              style={{ accentColor: theme.accent }}
                            />
                            <span className="text-xs font-semibold truncate">{group.label}</span>
                            {group.isoDate && (
                              <span
                                className="text-[11px] font-mono tabular-nums shrink-0"
                                style={{ color: theme.textSecondary }}
                              >
                                {group.isoDate}
                              </span>
                            )}
                          </label>
                          <span
                            className="text-[11px] tabular-nums shrink-0"
                            style={{ color: theme.textSecondary }}
                          >
                            {group.items.length}
                          </span>
                        </div>

                        <div>
                          {group.items.map((item) => {
                            const checked = selectedIds.has(item.id);
                            const plainLabel = stripInlineMarkdownForLabel(item.body) || item.body;
                            const parentTrail =
                              item.ancestorHeaders.length > 0
                                ? item.ancestorHeaders.map((a) => a.displayText).join(' › ')
                                : null;
                            return (
                              <div
                                key={item.id}
                                className="px-3 sm:px-4 py-1.5 border-t first:border-t-0 flex items-center gap-2 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                                style={{
                                  borderColor: theme.border,
                                  backgroundColor: checked ? theme.accentTonal : 'transparent',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleItem(item.id)}
                                  aria-label={`Select ${plainLabel}`}
                                  className="w-4 h-4 shrink-0 rounded-[2px] cursor-pointer"
                                  style={{ accentColor: theme.accent }}
                                />

                                <CheckboxSplitButton
                                  marker={item.marker}
                                  theme={theme}
                                  primaryAriaLabel={`Mark ${plainLabel} as Done`}
                                  primaryTitle={`Mark ${plainLabel} as Done in Today`}
                                  onPrimaryClick={() => onBatchUpdateStatus([item.lineIndex], 'x')}
                                  menuAriaLabel={`Change status or admonition for ${plainLabel}`}
                                  menuOpen={statusMenu?.item.id === item.id}
                                  onMenuTrigger={(anchorRect, triggerEl) => {
                                    if (statusMenu?.item.id === item.id) {
                                      setStatusMenu(null);
                                      return;
                                    }
                                    setStatusMenu({ item, anchorRect, triggerEl });
                                  }}
                                />

                                <button
                                  type="button"
                                  onClick={() => toggleItem(item.id)}
                                  className="flex-1 min-w-0 py-1 text-left cursor-pointer"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {item.admonitionSymbol && (
                                      <span
                                        className="px-1 rounded-[2px] text-[10px] font-bold border shrink-0"
                                        style={{
                                          borderColor: theme.border,
                                          color: theme.textSecondary,
                                        }}
                                      >
                                        {item.admonitionSymbol}
                                      </span>
                                    )}
                                    <span className="text-sm truncate">{plainLabel}</span>
                                  </div>
                                  {(item.subheading || parentTrail) && (
                                    <div
                                      className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] truncate"
                                      style={{ color: theme.textSecondary }}
                                    >
                                      {item.subheading && <span>{item.subheading}</span>}
                                      {item.subheading && parentTrail && (
                                        <span aria-hidden="true">·</span>
                                      )}
                                      {parentTrail && (
                                        <span className="truncate">{parentTrail}</span>
                                      )}
                                    </div>
                                  )}
                                </button>

                                {onJumpToLine && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onJumpToLine(item.lineIndex);
                                    }}
                                    title="Jump to line in Daily Notes"
                                    aria-label={`Jump to ${plainLabel} in Daily Notes`}
                                    className="w-10 min-h-[44px] rounded-[2px] flex items-center justify-center shrink-0 opacity-60 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                                    style={{ color: theme.textSecondary }}
                                  >
                                    <ArrowUpRight size={14} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sticky Bulk Action Footer (grouped by decision) */}
            <div
              className="px-4 py-2.5 border-t shrink-0 flex flex-wrap items-center justify-between gap-2"
              style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
            >
              <span
                className="text-xs font-medium tabular-nums whitespace-nowrap"
                style={{ color: theme.textSecondary }}
              >
                {selectedItems.length} selected
              </span>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {(
                  [
                    {
                      group: 'Finish',
                      items: [
                        { marker: 'x' as const, label: 'Done' },
                        { marker: '-' as const, label: 'Cancelled' },
                      ],
                    },
                    {
                      group: 'Keep',
                      items: [
                        { marker: '/' as const, label: 'In Progress' },
                        { marker: '>' as const, label: 'Deferred' },
                        { marker: ' ' as const, label: 'To Today' },
                      ],
                    },
                    {
                      group: 'Move',
                      items: [{ marker: '<' as const, label: 'Scheduled' }],
                    },
                  ] as const
                ).map((section) => (
                  <div key={section.group} className="flex flex-wrap items-center gap-1">
                    <span
                      className="text-[10px] font-semibold uppercase tracking-wide mr-0.5 select-none"
                      style={{ color: theme.textSecondary }}
                    >
                      {section.group}
                    </span>
                    {section.items.map((action) => {
                      const meta = STATE_BY_MARKER.get(action.marker);
                      const disabled = selectedItems.length === 0;
                      return (
                        <button
                          key={action.marker}
                          type="button"
                          disabled={disabled}
                          onClick={() => runBatchStatus(action.marker)}
                          title={
                            action.marker === '>'
                              ? 'Mark selected items [>] deferred on past days only'
                              : action.marker === '<'
                                ? onAutoMigrateItems
                                  ? `Mark selected [<] scheduled and auto-send to ${todoFileName}`
                                  : 'Mark selected items [<] scheduled on past days'
                                : `Mark selected as ${action.label} in Today`
                          }
                          className={`min-h-[36px] px-2 py-1.5 rounded-[2px] border text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                            disabled
                              ? 'opacity-45 cursor-not-allowed'
                              : 'hover:brightness-110 cursor-pointer'
                          }`}
                          style={{
                            borderColor: disabled
                              ? theme.border
                              : (meta?.borderTint ?? theme.border),
                            backgroundColor: disabled
                              ? 'transparent'
                              : (meta?.bgTint ?? 'transparent'),
                            color: disabled ? theme.textSecondary : theme.textPrimary,
                          }}
                        >
                          <span
                            className="flex items-center justify-center shrink-0"
                            style={{ color: disabled ? theme.textSecondary : meta?.accentColor }}
                            dangerouslySetInnerHTML={{
                              __html: getCheckboxIconSvg(action.marker, 12),
                            }}
                          />
                          <span>{action.label}</span>
                        </button>
                      );
                    })}
                    {section.group === 'Move' && (
                      <button
                        type="button"
                        disabled={selectedItems.length === 0}
                        onClick={runSendToTodo}
                        title={`Open ${todoFileName} export dialog to schedule selected items`}
                        className={`min-h-[36px] px-2.5 py-1.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                          selectedItems.length === 0
                            ? 'opacity-45 cursor-not-allowed'
                            : 'hover:brightness-110 cursor-pointer'
                        }`}
                        style={{
                          borderColor:
                            selectedItems.length === 0
                              ? theme.border
                              : (STATE_BY_MARKER.get('<')?.borderTint ?? theme.accent),
                          backgroundColor:
                            selectedItems.length === 0
                              ? 'transparent'
                              : (STATE_BY_MARKER.get('<')?.bgTint ?? theme.accentTonal),
                          color:
                            selectedItems.length === 0 ? theme.textSecondary : theme.textPrimary,
                        }}
                      >
                        <ListTodo
                          size={13}
                          style={{
                            color:
                              selectedItems.length === 0
                                ? theme.textSecondary
                                : STATE_BY_MARKER.get('<')?.accentColor,
                          }}
                        />
                        <span>To {todoFileName}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <CheckboxStatusMenu
        isOpen={Boolean(statusMenu)}
        anchorRect={statusMenu?.anchorRect ?? null}
        triggerEl={statusMenu?.triggerEl ?? null}
        currentMarker={statusMenu?.item.marker ?? null}
        currentAdmonition={statusMenu?.item.admonitionSymbol ?? null}
        theme={theme}
        onSelect={(marker) => {
          if (!statusMenu) return;
          const picked = statusMenu.item;
          setStatusMenu(null);
          if (marker === '<') {
            if (onAutoMigrateItems) {
              onBatchUpdateStatus([picked.lineIndex], '<');
            } else {
              onBatchUpdateStatus([picked.lineIndex], '<');
              onSendItemsToTodo([picked]);
            }
            return;
          }
          onBatchUpdateStatus([picked.lineIndex], marker);
        }}
        onSelectAdmonition={(symbol) => {
          if (!statusMenu) return;
          const picked = statusMenu.item;
          setStatusMenu(null);
          onToggleAdmonition?.(picked.lineIndex, picked.rawLine, symbol);
        }}
        onClose={() => setStatusMenu(null)}
      />
    </div>
  );
};
