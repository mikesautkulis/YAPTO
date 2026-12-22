import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CheckSquare, Inbox, ListTodo, X } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import {
  extractReviewableDailyItems,
  PreviousDayTargetStatus,
  ReviewableDailyItem,
  ReviewableDailyMarker,
} from '../utils/dailyNotes';
import { getCheckboxIconSvg, MARKDOWN_CHECKBOX_STATES } from '../utils/markdownCheckboxes';
import { buildActiveTodoDedupSet } from '../utils/todoSelectionExport';
import { stripInlineMarkdownForLabel } from '../utils/todayChecklistFormat';

interface ReviewIncompleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  dailyContent: string;
  todoContent: string;
  todoFileName?: string;
  settings: AppSettings;
  theme: ThemeDefinition;
  onBatchUpdateStatus: (lineIndices: number[], targetMarker: PreviousDayTargetStatus) => void;
  onSendItemsToTodo: (items: ReviewableDailyItem[]) => void;
  onJumpToLine?: (lineIndex: number) => void;
}

type ReviewFilter = 'all' | ReviewableDailyMarker;

const STATE_BY_MARKER = new Map(MARKDOWN_CHECKBOX_STATES.map((s) => [s.marker, s]));

const FILTER_OPTIONS: Array<{ id: ReviewFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: ' ', label: 'Open' },
  { id: '/', label: 'In Progress' },
  { id: '>', label: 'Deferred' },
  { id: '<', label: 'Scheduled' },
];

export const ReviewIncompleteModal: React.FC<ReviewIncompleteModalProps> = ({
  isOpen,
  onClose,
  dailyContent,
  todoContent,
  todoFileName = 'todo.txt',
  settings,
  theme,
  onBatchUpdateStatus,
  onSendItemsToTodo,
  onJumpToLine,
}) => {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const activeTodoDedupSet = useMemo(
    () => (isOpen ? buildActiveTodoDedupSet(todoContent) : new Set<string>()),
    [isOpen, todoContent]
  );

  const allItems = useMemo(
    () =>
      isOpen
        ? extractReviewableDailyItems(dailyContent, settings, new Date(), activeTodoDedupSet)
        : [],
    [isOpen, dailyContent, settings, activeTodoDedupSet]
  );

  useEffect(() => {
    if (!isOpen) {
      setSelectedIds(new Set());
      setFilter('all');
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
      '<': 0,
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

  const hasSelectedOpenBlank = selectedItems.some((item) => item.marker === ' ');
  const hasSelectedNonScheduled = selectedItems.some((item) => item.marker !== '<');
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
    const eligible =
      targetMarker === '>'
        ? selectedItems.filter((item) => item.marker === ' ')
        : selectedItems.filter((item) => item.marker !== '<');
    if (eligible.length === 0) return;
    onBatchUpdateStatus(
      eligible.map((item) => item.lineIndex),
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
              <h2 className="text-sm font-bold leading-tight truncate">Review Incomplete Items</h2>
              <p className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
                Past {lookbackDays} days · {allItems.length} item{allItems.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-[2px] flex items-center justify-center shrink-0 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
            style={{ color: theme.textSecondary }}
            aria-label="Close review modal"
          >
            <X size={16} />
          </button>
        </div>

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
                  ? `No open, deferred, or scheduled items found in the past ${lookbackDays} days.`
                  : 'Switch filters above to see other incomplete or scheduled items.'}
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
                        const stateMeta = STATE_BY_MARKER.get(item.marker);
                        const plainLabel = stripInlineMarkdownForLabel(item.body) || item.body;
                        const parentTrail =
                          item.ancestorHeaders.length > 0
                            ? item.ancestorHeaders.map((a) => a.displayText).join(' › ')
                            : null;
                        return (
                          <div
                            key={item.id}
                            className="px-4 py-2 border-t first:border-t-0 flex items-center gap-2.5 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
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

                            <span
                              className="w-5 h-5 rounded-[2px] border flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: stateMeta?.bgTint ?? 'transparent',
                                borderColor: stateMeta?.borderTint ?? theme.border,
                                color: stateMeta?.accentColor ?? theme.textSecondary,
                              }}
                              title={stateMeta?.label}
                              dangerouslySetInnerHTML={{
                                __html: getCheckboxIconSvg(item.marker, 13),
                              }}
                            />

                            <button
                              type="button"
                              onClick={() => toggleItem(item.id)}
                              className="flex-1 min-w-0 text-left cursor-pointer"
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
                                {item.alreadyInTodo && (
                                  <span
                                    className="px-1.5 py-0.5 rounded-[2px] border text-[10px] font-medium shrink-0"
                                    style={{
                                      borderColor: theme.border,
                                      color: theme.textSecondary,
                                    }}
                                  >
                                    in {todoFileName}
                                  </span>
                                )}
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
                                  {parentTrail && <span className="truncate">{parentTrail}</span>}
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
                                className="w-8 h-8 rounded-[2px] flex items-center justify-center shrink-0 opacity-55 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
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

        {/* Sticky Bulk Action Footer */}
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

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { marker: 'x' as const, label: 'Done', enabled: hasSelectedNonScheduled },
                { marker: '/' as const, label: 'In Progress', enabled: hasSelectedNonScheduled },
                { marker: '-' as const, label: 'Cancelled', enabled: hasSelectedNonScheduled },
                { marker: ' ' as const, label: 'To Today', enabled: hasSelectedNonScheduled },
                { marker: '>' as const, label: 'Deferred', enabled: hasSelectedOpenBlank },
              ] as const
            ).map((action) => {
              const meta = STATE_BY_MARKER.get(action.marker);
              const disabled = selectedItems.length === 0 || !action.enabled;
              return (
                <button
                  key={action.marker}
                  type="button"
                  disabled={disabled}
                  onClick={() => runBatchStatus(action.marker)}
                  title={
                    action.marker === '>' && selectedItems.length > 0 && !hasSelectedOpenBlank
                      ? 'Only empty [ ] items can be marked deferred on past days'
                      : action.marker === '>'
                        ? 'Mark selected [ ] items [>] on past days only'
                        : `Mark selected as ${action.label} in Today`
                  }
                  className={`px-2 py-1.5 rounded-[2px] border text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    disabled
                      ? 'opacity-35 cursor-not-allowed'
                      : 'hover:brightness-110 cursor-pointer'
                  }`}
                  style={{
                    borderColor: disabled ? theme.border : (meta?.borderTint ?? theme.border),
                    backgroundColor: disabled ? 'transparent' : (meta?.bgTint ?? 'transparent'),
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

            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={runSendToTodo}
              title={`Open ${todoFileName} export dialog to schedule selected items`}
              className={`px-2.5 py-1.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                selectedItems.length === 0
                  ? 'opacity-35 cursor-not-allowed'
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
                color: selectedItems.length === 0 ? theme.textSecondary : theme.textPrimary,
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
          </div>
        </div>
      </div>
    </div>
  );
};
