import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CornerDownRight,
  EyeOff,
  History,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import {
  DailyRolloverScope,
  ROLLOVER_LOOKBACK_PRESETS,
  RolloverCandidate,
  extractRolloverCandidates,
  formatRolloverOutcomeMessage,
  normalizeRolloverLookbackDays,
  rolloverSelectedDailyTasks,
} from '../utils/dailyNotes';
import {
  ROLLOVER_CONFIGURABLE_CHECKBOX_STATES,
  getCheckboxIconSvg,
  getCheckboxStateMeta,
  getEffectivePreservedRolloverMarkerSet,
  getEffectiveRolloverMarkerSet,
} from '../utils/markdownCheckboxes';

interface DailyRolloverModalProps {
  isOpen: boolean;
  onClose: () => void;
  content: string;
  todoFileName?: string;
  initialScope?: DailyRolloverScope | null;
  settings: AppSettings;
  theme: ThemeDefinition;
  onChangeContent: (newContent: string) => void;
  onMoveToTodo?: (selectedLineIndices: number[]) => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onScrollToToday?: (updatedContent: string) => void;
  onJumpToLine?: (lineIndex: number) => void;
  onOpenRolloverSettings?: () => void;
  onNotify?: (message: string) => void;
}

const EMPTY_IGNORED_TASKS: string[] = [];

interface RolloverCandidateRowProps {
  item: RolloverCandidate;
  theme: ThemeDefinition;
  markSourceDeferred?: boolean;
  isIgnoredView?: boolean;
  isChecked?: boolean;
  onToggleSelect?: () => void;
  onJump: () => void;
  onAction: () => void;
}

const RolloverCandidateRow: React.FC<RolloverCandidateRowProps> = ({
  item,
  theme,
  markSourceDeferred = false,
  isIgnoredView = false,
  isChecked = false,
  onToggleSelect,
  onJump,
  onAction,
}) => {
  const stateMeta = item.marker !== ' ' ? getCheckboxStateMeta(item.marker) : null;
  const visualIndentPx =
    !isIgnoredView && item.indentLevel > 0 ? Math.min(item.indentLevel, 4) * 14 : 0;
  const previewLines = !isIgnoredView ? item.attachedSubtreeLines.slice(0, 3) : [];
  const hiddenSubtreeCount = !isIgnoredView
    ? Math.max(0, item.attachedSubtreeLines.length - previewLines.length)
    : 0;

  return (
    <div
      className={`flex items-start gap-2.5 px-3 rounded-[2px] border transition-colors ${
        isIgnoredView ? 'py-1.5 text-xs opacity-75 items-center' : 'py-2'
      }`}
      style={{
        marginLeft: visualIndentPx > 0 ? `${visualIndentPx}px` : undefined,
        borderLeftWidth: visualIndentPx > 0 ? '2px' : undefined,
        borderLeftColor: visualIndentPx > 0 ? (isChecked ? theme.accent : theme.border) : undefined,
        backgroundColor: !isIgnoredView && isChecked ? theme.accentTonal : theme.bgCanvas,
        borderColor: !isIgnoredView && isChecked ? theme.accent : theme.border,
      }}
    >
      {!isIgnoredView && onToggleSelect && (
        <button
          type="button"
          onClick={onToggleSelect}
          className="mt-0.5 w-4 h-4 rounded-[2px] flex items-center justify-center shrink-0 cursor-pointer hover:brightness-110 transition-all"
          style={{
            backgroundColor: isChecked ? theme.accent : theme.bgSurfaceContainer,
            color: theme.accentForeground,
          }}
          aria-label={`Select ${item.displayText}`}
        >
          {isChecked && <Check size={11} strokeWidth={3} />}
        </button>
      )}

      <button
        type="button"
        onClick={onJump}
        className="flex-1 min-w-0 text-left cursor-pointer group"
        title="Jump to this task in Daily Notes"
      >
        <p
          className={
            isIgnoredView
              ? 'truncate group-hover:underline'
              : 'text-xs font-medium leading-snug break-words group-hover:underline'
          }
        >
          {item.displayText}
        </p>
        {previewLines.length > 0 && (
          <div
            className="mt-1 space-y-0.5 pl-2 border-l text-[10px] leading-snug opacity-80"
            style={{ borderColor: theme.border, color: theme.textSecondary }}
          >
            {previewLines.map((sub) => {
              const subMeta = sub.marker ? getCheckboxStateMeta(sub.marker) : null;
              return (
                <div
                  key={sub.lineIndex}
                  className="flex items-center gap-1 min-w-0 truncate"
                  style={{
                    paddingLeft:
                      sub.relativeIndentLevel > 1
                        ? `${Math.min(sub.relativeIndentLevel - 1, 3) * 10}px`
                        : undefined,
                  }}
                >
                  {subMeta ? (
                    <span
                      className="inline-flex items-center justify-center shrink-0"
                      style={{ color: subMeta.accentColor }}
                      dangerouslySetInnerHTML={{
                        __html: getCheckboxIconSvg(subMeta.marker, 9),
                      }}
                    />
                  ) : (
                    <span className="shrink-0 opacity-70">•</span>
                  )}
                  <span className="truncate">{sub.displayText}</span>
                </div>
              );
            })}
            {hiddenSubtreeCount > 0 && (
              <div className="text-[10px] opacity-70">
                +{hiddenSubtreeCount} more nested item{hiddenSubtreeCount === 1 ? '' : 's'}
              </div>
            )}
          </div>
        )}
        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
          <span
            className="text-[10px] tabular-nums opacity-65"
            style={{ color: theme.textSecondary }}
          >
            {isIgnoredView
              ? item.sourceIsoDate || item.sourceHeadingTitle
              : `From ${item.sourceIsoDate || item.sourceHeadingTitle}`}
          </span>
          {stateMeta && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-semibold"
              style={{ color: stateMeta.accentColor }}
            >
              <span
                className="inline-flex items-center justify-center"
                dangerouslySetInnerHTML={{
                  __html: getCheckboxIconSvg(stateMeta.marker, 10),
                }}
              />
              <span>
                {stateMeta.label} {stateMeta.token}
              </span>
            </span>
          )}
          {!isIgnoredView && (
            <span className="text-[10px] opacity-75" style={{ color: theme.textSecondary }}>
              {item.preservesPastRecord
                ? '· Kept unchanged (in Settings)'
                : markSourceDeferred && item.marker !== '>'
                  ? '· Marks [&gt;] on past day'
                  : markSourceDeferred
                    ? '· Stays [&gt;] on past day'
                    : '· Removes from past day'}
            </span>
          )}
        </div>
      </button>

      {isIgnoredView ? (
        <button
          type="button"
          onClick={onAction}
          className="px-2 py-1 rounded-[2px] text-[10px] font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer shrink-0 whitespace-nowrap"
          style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
        >
          <RotateCcw size={10} />
          <span>Un-ignore</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onAction}
          className="px-2 py-1 rounded-[2px] text-[10px] font-semibold opacity-85 hover:opacity-100 hover:brightness-110 transition-all cursor-pointer shrink-0 whitespace-nowrap"
          style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
          title="Ignore this task so it stops appearing in Roll Over"
        >
          Ignore
        </button>
      )}
    </div>
  );
};

export const DailyRolloverModal: React.FC<DailyRolloverModalProps> = ({
  isOpen,
  onClose,
  content,
  todoFileName = 'todo.txt',
  initialScope = null,
  settings,
  theme,
  onChangeContent,
  onMoveToTodo,
  onUpdateSettings,
  onScrollToToday,
  onJumpToLine,
  onOpenRolloverSettings,
  onNotify,
}) => {
  const ignoredList = settings.ignoredRolloverTasks ?? EMPTY_IGNORED_TASKS;
  const enabledMarkers = useMemo(() => getEffectiveRolloverMarkerSet(settings), [settings]);
  const preservedMarkers = useMemo(
    () => getEffectivePreservedRolloverMarkerSet(settings),
    [settings]
  );
  const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';
  const markSourceDeferred = Boolean(settings.rolloverMarkSourceDeferred);
  const lookbackDays = normalizeRolloverLookbackDays(settings.rolloverLookbackDays);
  const lookbackSelectValue = lookbackDays === null ? 'all' : String(lookbackDays);
  const lookbackOptions = useMemo(
    () => [
      ...ROLLOVER_LOOKBACK_PRESETS.map((p) => ({ value: p.value, label: p.label })),
      ...(lookbackDays !== null && !ROLLOVER_LOOKBACK_PRESETS.some((p) => p.days === lookbackDays)
        ? [{ value: String(lookbackDays), label: `${lookbackDays} days` }]
        : []),
    ],
    [lookbackDays]
  );

  const preservedSubtitleNote = useMemo(() => {
    const tokens = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter(
      (s) => enabledMarkers.has(s.marker) && preservedMarkers.has(s.marker)
    ).map((s) => `${s.label} (${s.token})`);
    if (tokens.length === 0) return '';
    if (tokens.length === 1) return ` ${tokens[0]} items stay recorded on their original day.`;
    if (tokens.length === 2) {
      return ` ${tokens[0]} and ${tokens[1]} items stay recorded on their original day.`;
    }
    return ` ${tokens.slice(0, -1).join(', ')}, and ${tokens[tokens.length - 1]} items stay recorded on their original day.`;
  }, [enabledMarkers, preservedMarkers]);

  const [scopeCleared, setScopeCleared] = useState(false);
  const effectiveScope = scopeCleared ? null : initialScope;

  const allUnscopedCandidates = useMemo(
    () => (isOpen ? extractRolloverCandidates(content, settings, ignoredList) : []),
    [isOpen, content, settings, ignoredList]
  );

  const matchesScope = (c: RolloverCandidate, scope: DailyRolloverScope | null) => {
    if (!scope) return true;
    if (scope.isoDate && c.sourceIsoDate) {
      return c.sourceIsoDate === scope.isoDate;
    }
    return c.sourceHeadingTitle === scope.headingTitle;
  };

  const allUnscopedActiveCount = useMemo(
    () => allUnscopedCandidates.filter((c) => !c.isIgnored).length,
    [allUnscopedCandidates]
  );

  const allCandidates = useMemo(
    () =>
      effectiveScope
        ? allUnscopedCandidates.filter((c) => matchesScope(c, effectiveScope))
        : allUnscopedCandidates,
    [allUnscopedCandidates, effectiveScope]
  );

  const activeCandidates = useMemo(
    () => allCandidates.filter((c) => !c.isIgnored),
    [allCandidates]
  );

  const ignoredCandidates = useMemo(
    () => allCandidates.filter((c) => c.isIgnored),
    [allCandidates]
  );

  const hasOlderOutsideWindow = useMemo(() => {
    if (!isOpen || lookbackDays === null || activeCandidates.length > 0 || effectiveScope) {
      return false;
    }
    return extractRolloverCandidates(
      content,
      { ...settings, rolloverLookbackDays: null },
      ignoredList
    ).some((c) => !c.isIgnored);
  }, [
    isOpen,
    lookbackDays,
    activeCandidates.length,
    effectiveScope,
    content,
    settings,
    ignoredList,
  ]);

  const [selectedLineIndices, setSelectedLineIndices] = useState<number[]>([]);
  const [showIgnored, setShowIgnored] = useState(false);
  const [destination, setDestination] = useState<'today' | 'todo'>('today');
  const prevActiveLineSetRef = useRef<Set<number>>(new Set());

  // Initialize selection, scope, and default destination when modal opens
  useEffect(() => {
    if (isOpen) {
      setScopeCleared(false);
      const scopedActive = initialScope
        ? allUnscopedCandidates.filter((c) => !c.isIgnored && matchesScope(c, initialScope))
        : allUnscopedCandidates.filter((c) => !c.isIgnored);
      const initialLines = scopedActive.map((c) => c.lineIndex);
      prevActiveLineSetRef.current = new Set(initialLines);
      setSelectedLineIndices(initialLines);
      setShowIgnored(false);
      setDestination('today');
    } else {
      prevActiveLineSetRef.current = new Set();
      setScopeCleared(false);
    }
  }, [isOpen, initialScope?.isoDate, initialScope?.headingTitle]);

  // Keep selectedLineIndices valid if candidates shrink (Ignore / stricter lookback) or widen (larger lookback)
  useEffect(() => {
    if (!isOpen) return;
    const prevKnown = prevActiveLineSetRef.current;
    const activeLineSet = new Set(activeCandidates.map((c) => c.lineIndex));
    const newlyAppeared = activeCandidates
      .map((c) => c.lineIndex)
      .filter((idx) => !prevKnown.has(idx));
    prevActiveLineSetRef.current = activeLineSet;

    setSelectedLineIndices((prev) => {
      const filtered = prev.filter((idx) => activeLineSet.has(idx));
      if (newlyAppeared.length === 0) {
        return filtered.length === prev.length ? prev : filtered;
      }
      const nextSet = new Set(filtered);
      for (const idx of newlyAppeared) {
        nextSet.add(idx);
      }
      return Array.from(nextSet);
    });
  }, [isOpen, activeCandidates]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const descendantLineMap = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const c of activeCandidates) {
      if (c.parentCandidateLineIndex !== null) {
        let curParent: number | null = c.parentCandidateLineIndex;
        const visited = new Set<number>();
        while (curParent !== null && !visited.has(curParent)) {
          visited.add(curParent);
          if (!map.has(curParent)) map.set(curParent, []);
          map.get(curParent)!.push(c.lineIndex);
          const parentObj = activeCandidates.find((p) => p.lineIndex === curParent);
          curParent = parentObj ? parentObj.parentCandidateLineIndex : null;
        }
      }
    }
    return map;
  }, [activeCandidates]);

  const activeCandidateLineSet = useMemo(
    () => new Set(activeCandidates.map((c) => c.lineIndex)),
    [activeCandidates]
  );

  if (!isOpen) return null;

  const selectedSet = new Set(selectedLineIndices);

  const toggleSelect = (lineIndex: number) => {
    setSelectedLineIndices((prev) => {
      const next = new Set(prev);
      const willSelect = !next.has(lineIndex);
      const descendants = descendantLineMap.get(lineIndex) || [];
      if (willSelect) {
        next.add(lineIndex);
        for (const d of descendants) next.add(d);
      } else {
        next.delete(lineIndex);
        for (const d of descendants) next.delete(d);
      }
      return Array.from(next);
    });
  };

  const handleToggleSelectAll = () => {
    if (selectedLineIndices.length === activeCandidates.length) {
      setSelectedLineIndices([]);
    } else {
      setSelectedLineIndices(activeCandidates.map((c) => c.lineIndex));
    }
  };

  const handleIgnoreTask = (signature: string) => {
    const nextIgnored = Array.from(new Set([...ignoredList, signature]));
    onUpdateSettings({
      ...settings,
      ignoredRolloverTasks: nextIgnored,
    });
  };

  const handleIgnoreAllActive = () => {
    const nextIgnored = Array.from(
      new Set([...ignoredList, ...activeCandidates.map((c) => c.signature)])
    );
    onUpdateSettings({
      ...settings,
      ignoredRolloverTasks: nextIgnored,
    });
  };

  const handleUnignoreTask = (signatures: string[]) => {
    const removeSet = new Set(signatures.map((s) => s.toLowerCase()).filter(Boolean));
    const nextIgnored = ignoredList.filter((s) => !removeSet.has(s.toLowerCase()));
    onUpdateSettings({
      ...settings,
      ignoredRolloverTasks: nextIgnored,
    });
  };

  const handleClearAllIgnored = () => {
    onUpdateSettings({
      ...settings,
      ignoredRolloverTasks: [],
    });
  };

  const handleMoveSelected = () => {
    if (selectedLineIndices.length === 0) return;
    if (destination === 'todo' && onMoveToTodo) {
      onMoveToTodo(selectedLineIndices);
      onClose();
      return;
    }
    const result = rolloverSelectedDailyTasks(content, settings, selectedLineIndices);
    onNotify?.(formatRolloverOutcomeMessage('Today', result));
    if (result.movedCount > 0) {
      onChangeContent(result.updatedContent);
      onScrollToToday?.(result.updatedContent);
      onClose();
    }
  };

  const selectedCandidates = activeCandidates.filter((c) => selectedSet.has(c.lineIndex));
  const conflictingPreservedStates = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter((s) =>
    selectedCandidates.some((c) => c.preservesPastRecord && c.marker === s.marker)
  );
  const handleApplyPastDayToAllSelected = () => {
    const conflictMarkerSet = new Set(conflictingPreservedStates.map((s) => s.marker));
    const nextPreserved = ROLLOVER_CONFIGURABLE_CHECKBOX_STATES.filter(
      (s) => preservedMarkers.has(s.marker) && !conflictMarkerSet.has(s.marker)
    ).map((s) => s.marker);
    onUpdateSettings({
      ...settings,
      rolloverPreserveStates: nextPreserved,
    });
  };
  const removedSelectionCount = selectedCandidates.filter(
    (c) => !c.preservesPastRecord && !markSourceDeferred
  ).length;
  const keptOrDeferredCount = selectedCandidates.length - removedSelectionCount;
  const actionVerb =
    selectedCandidates.length === 0
      ? markSourceDeferred
        ? 'Copy to'
        : 'Move to'
      : keptOrDeferredCount === 0
        ? 'Move to'
        : removedSelectionCount === 0
          ? 'Copy to'
          : 'Roll to';
  const destLabel = destination === 'todo' ? todoFileName : 'Today';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/65 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[2px] p-5 border animate-in fade-in zoom-in-95 flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))]"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="pb-3 border-b shrink-0 space-y-2.5" style={{ borderColor: theme.border }}>
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <CornerDownRight size={16} style={{ color: theme.accent }} />
                <span>Roll Over Unfinished Tasks</span>
              </h3>
              <p className="text-[11px] opacity-70" style={{ color: theme.textSecondary }}>
                {markSourceDeferred
                  ? `Copy open tasks from past days to Today or ${todoFileName}, marking non-preserved originals [>] deferred.`
                  : `Move open tasks from past days to Today or ${todoFileName}.${preservedSubtitleNote}`}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onOpenRolloverSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRolloverSettings();
                  }}
                  className="px-2 py-1 rounded-[2px] text-[11px] font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
                  title="Customize rollover checkbox states in Daily Notes Settings"
                >
                  <SlidersHorizontal size={12} style={{ color: theme.accent }} />
                  <span>States</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="rollover-modal-lookback"
              className="text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap"
              style={{ color: theme.textSecondary }}
            >
              <History size={12} style={{ color: theme.accent }} />
              <span>Lookback</span>
            </label>
            <div className="relative flex items-center">
              <select
                id="rollover-modal-lookback"
                aria-label="Rollover lookback window"
                value={lookbackSelectValue}
                onChange={(e) => {
                  const val = e.target.value;
                  const parsedDays = val === 'all' ? null : Number.parseInt(val, 10);
                  onUpdateSettings({
                    ...settings,
                    rolloverLookbackDays:
                      parsedDays !== null && Number.isFinite(parsedDays) && parsedDays >= 1
                        ? parsedDays
                        : null,
                  });
                }}
                className="min-h-[34px] pl-2.5 pr-7 py-1 rounded-[2px] text-[11px] font-semibold appearance-none outline-none cursor-pointer hover:brightness-110 transition-all"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textPrimary,
                  colorScheme: theme.type,
                }}
                title="Choose how many calendar days back to scan for unfinished tasks"
              >
                {lookbackOptions.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    style={{
                      backgroundColor: theme.bgSurface,
                      color: theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={12}
                className="absolute right-2 pointer-events-none shrink-0"
                style={{ color: theme.textSecondary }}
              />
            </div>
          </div>

          {effectiveScope && (
            <div
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] border text-[11px]"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textSecondary,
              }}
            >
              <span className="truncate min-w-0">
                Day:{' '}
                <strong style={{ color: theme.textPrimary }}>
                  {effectiveScope.headingTitle || effectiveScope.isoDate}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setScopeCleared(true)}
                className="font-semibold hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                style={{ color: theme.accent }}
              >
                Show all days
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto py-3 space-y-3 min-h-[140px]">
          {activeCandidates.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs font-semibold">
                {effectiveScope
                  ? `No unfinished tasks left in ${effectiveScope.headingTitle || effectiveScope.isoDate}`
                  : hasOlderOutsideWindow && lookbackDays !== null
                    ? `No unfinished tasks in the last ${lookbackDays} ${lookbackDays === 1 ? 'day' : 'days'}`
                    : 'No unfinished tasks to roll over'}
              </p>
              <p className="text-[11px] opacity-65" style={{ color: theme.textSecondary }}>
                {enabledMarkers.size === 0
                  ? 'All rollover checkbox states are currently disabled in Daily Notes Settings.'
                  : effectiveScope && allUnscopedActiveCount > 0
                    ? `${allUnscopedActiveCount} unfinished ${allUnscopedActiveCount === 1 ? 'task remains' : 'tasks remain'} in other past days.`
                    : hasOlderOutsideWindow
                      ? 'Older unfinished tasks exist outside the current lookback window.'
                      : ignoredCandidates.length > 0 || ignoredList.length > 0
                        ? 'All matching tasks from earlier days are currently ignored.'
                        : 'All matching checklist items from earlier days are already completed or moved.'}
              </p>
              {effectiveScope && allUnscopedActiveCount > 0 && (
                <button
                  type="button"
                  onClick={() => setScopeCleared(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] text-[11px] font-semibold hover:brightness-110 transition-all cursor-pointer"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    color: theme.accent,
                  }}
                >
                  <span>Show all days ({allUnscopedActiveCount})</span>
                </button>
              )}
              {hasOlderOutsideWindow && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      rolloverLookbackDays: null,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] text-[11px] font-semibold hover:brightness-110 transition-all cursor-pointer"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    color: theme.accent,
                  }}
                >
                  <History size={12} />
                  <span>Show All History</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1 text-[11px]">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  className="font-semibold hover:underline cursor-pointer"
                  style={{ color: theme.accent }}
                >
                  {selectedLineIndices.length === activeCandidates.length
                    ? 'Deselect all'
                    : `Select all (${activeCandidates.length})`}
                </button>
                <button
                  type="button"
                  onClick={handleIgnoreAllActive}
                  className="opacity-70 hover:opacity-100 font-medium flex items-center gap-1 cursor-pointer"
                  style={{ color: theme.textSecondary }}
                >
                  <EyeOff size={12} />
                  <span>Ignore all</span>
                </button>
              </div>

              {(() => {
                let lastSectionSubKey: string | null = null;
                let lastNonCandidateAncestors: number[] = [];

                return activeCandidates.map((item) => {
                  const sectionSubKey = item.subheadingTitle
                    ? `${item.sourceHeadingTitle}::${item.subheadingTitle}`
                    : null;
                  const showSubheadingHeader =
                    Boolean(item.subheadingTitle) && sectionSubKey !== lastSectionSubKey;
                  lastSectionSubKey = sectionSubKey;

                  // Determine ancestor headers not already displayed as active candidate rows
                  const contextAncestors = item.ancestorHeaders.filter(
                    (anc) => !activeCandidateLineSet.has(anc.lineIndex)
                  );
                  let commonPrefix = 0;
                  while (
                    commonPrefix < contextAncestors.length &&
                    commonPrefix < lastNonCandidateAncestors.length &&
                    contextAncestors[commonPrefix].lineIndex ===
                      lastNonCandidateAncestors[commonPrefix]
                  ) {
                    commonPrefix++;
                  }
                  const headersToRender = showSubheadingHeader
                    ? contextAncestors
                    : contextAncestors.slice(commonPrefix);
                  lastNonCandidateAncestors = contextAncestors.map((a) => a.lineIndex);

                  return (
                    <React.Fragment key={item.id}>
                      {showSubheadingHeader && item.subheadingTitle && (
                        <div
                          className="pt-1.5 pb-0.5 px-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-75"
                          style={{ color: theme.textSecondary }}
                        >
                          <span style={{ color: theme.accent }}>###</span>
                          <span className="truncate">{item.subheadingTitle}</span>
                        </div>
                      )}
                      {headersToRender.map((anc) => {
                        const ancMeta = anc.marker ? getCheckboxStateMeta(anc.marker) : null;
                        const ancIndent =
                          anc.indentLevel > 0 ? Math.min(anc.indentLevel, 3) * 14 : 0;
                        return (
                          <div
                            key={`ctx-${anc.lineIndex}`}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] text-[11px] opacity-80 border border-dashed"
                            style={{
                              marginLeft: ancIndent > 0 ? `${ancIndent}px` : undefined,
                              backgroundColor: theme.bgSurfaceContainer,
                              borderColor: theme.border,
                              color: theme.textSecondary,
                            }}
                          >
                            {ancMeta ? (
                              <span
                                className="inline-flex items-center justify-center shrink-0"
                                style={{ color: ancMeta.accentColor }}
                                dangerouslySetInnerHTML={{
                                  __html: getCheckboxIconSvg(ancMeta.marker, 10),
                                }}
                              />
                            ) : (
                              <span className="shrink-0 font-bold opacity-75">•</span>
                            )}
                            <span className="truncate font-medium">{anc.displayText}</span>
                          </div>
                        );
                      })}
                      <RolloverCandidateRow
                        item={item}
                        theme={theme}
                        markSourceDeferred={markSourceDeferred}
                        isChecked={selectedSet.has(item.lineIndex)}
                        onToggleSelect={() => toggleSelect(item.lineIndex)}
                        onJump={() => {
                          onClose();
                          onJumpToLine?.(item.lineIndex);
                        }}
                        onAction={() => handleIgnoreTask(item.signature)}
                      />
                    </React.Fragment>
                  );
                });
              })()}
            </div>
          )}

          {/* Ignored Section */}
          {(ignoredCandidates.length > 0 || ignoredList.length > 0) && (
            <div className="pt-2 border-t space-y-2" style={{ borderColor: theme.border }}>
              <div className="flex items-center justify-between text-[11px] px-1">
                <button
                  type="button"
                  onClick={() => setShowIgnored((v) => !v)}
                  className="font-semibold opacity-75 hover:opacity-100 flex items-center gap-1 cursor-pointer"
                  style={{ color: theme.textSecondary }}
                >
                  <EyeOff size={12} />
                  <span>
                    {showIgnored ? 'Hide' : 'Show'} ignored (
                    {ignoredCandidates.length || ignoredList.length})
                  </span>
                </button>
                {showIgnored && ignoredList.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllIgnored}
                    className="text-[11px] font-semibold hover:underline cursor-pointer"
                    style={{ color: theme.accent }}
                  >
                    Clear ignored
                  </button>
                )}
              </div>

              {showIgnored && (
                <div className="space-y-1">
                  {ignoredCandidates.length > 0
                    ? ignoredCandidates.map((item) => (
                        <RolloverCandidateRow
                          key={`ign-${item.id}`}
                          item={item}
                          theme={theme}
                          isIgnoredView={true}
                          onJump={() => {
                            onClose();
                            onJumpToLine?.(item.lineIndex);
                          }}
                          onAction={() => handleUnignoreTask([item.signature, item.flatSignature])}
                        />
                      ))
                    : ignoredList.map((sig) => (
                        <div
                          key={`ign-sig-${sig}`}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-[2px] border text-xs opacity-75"
                          style={{
                            backgroundColor: theme.bgCanvas,
                            borderColor: theme.border,
                          }}
                        >
                          <span className="truncate flex-1">{sig}</span>
                          <button
                            type="button"
                            onClick={() => handleUnignoreTask([sig])}
                            className="px-2 py-1 rounded-[2px] text-[10px] font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer shrink-0 whitespace-nowrap"
                            style={{
                              backgroundColor: theme.bgSurfaceContainer,
                              color: theme.textPrimary,
                            }}
                          >
                            <RotateCcw size={10} />
                            <span>Un-ignore</span>
                          </button>
                        </div>
                      ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Rollover Options & Destination Selector */}
        <div
          className="pt-2.5 pb-1.5 border-t space-y-2 shrink-0"
          style={{ borderColor: theme.border }}
        >
          {destination === 'today' && (
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold whitespace-nowrap"
                style={{ color: theme.textSecondary }}
              >
                Moved State
              </span>
              <div
                className="flex items-center gap-1 p-1 rounded-[2px] border"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                }}
                role="group"
                aria-label="Rolled-over task state"
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      rolloverTargetStateMode: 'unchecked',
                    })
                  }
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110"
                  style={{
                    backgroundColor: targetMode === 'unchecked' ? theme.bgSurface : 'transparent',
                    color: targetMode === 'unchecked' ? theme.accent : theme.textSecondary,
                  }}
                >
                  Reset to [ ]
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      rolloverTargetStateMode: 'unchanged',
                    })
                  }
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110"
                  style={{
                    backgroundColor: targetMode === 'unchanged' ? theme.bgSurface : 'transparent',
                    color: targetMode === 'unchanged' ? theme.accent : theme.textSecondary,
                  }}
                >
                  Keep unchanged
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold whitespace-nowrap"
              style={{ color: theme.textSecondary }}
            >
              Past Day
            </span>
            <div
              className="flex items-center gap-1 p-1 rounded-[2px] border"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
              role="group"
              aria-label="Past day rollover behavior"
            >
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    rolloverMarkSourceDeferred: false,
                  })
                }
                className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110"
                style={{
                  backgroundColor: !markSourceDeferred ? theme.bgSurface : 'transparent',
                  color: !markSourceDeferred ? theme.accent : theme.textSecondary,
                }}
              >
                Move (remove)
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    rolloverMarkSourceDeferred: true,
                  })
                }
                className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110"
                style={{
                  backgroundColor: markSourceDeferred ? theme.bgSurface : 'transparent',
                  color: markSourceDeferred ? theme.accent : theme.textSecondary,
                }}
              >
                Mark [&gt;] deferred
              </button>
            </div>
          </div>

          {conflictingPreservedStates.length > 0 && (
            <div
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] border text-[11px]"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textSecondary,
              }}
            >
              <span className="min-w-0 leading-snug">
                Kept unchanged on past day:{' '}
                <strong style={{ color: theme.textPrimary }}>
                  {conflictingPreservedStates.map((s) => `${s.token} ${s.label}`).join(', ')}
                </strong>
              </span>
              <button
                type="button"
                onClick={handleApplyPastDayToAllSelected}
                className="px-2 py-1 rounded-[2px] text-[10px] font-semibold shrink-0 whitespace-nowrap cursor-pointer hover:brightness-110 transition-all"
                style={{
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
              >
                Apply to all
              </button>
            </div>
          )}

          {onMoveToTodo && (
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold whitespace-nowrap"
                style={{ color: theme.textSecondary }}
              >
                Destination
              </span>
              <div
                className="flex items-center gap-1 p-1 rounded-[2px] border"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                }}
                role="group"
                aria-label="Rollover destination"
              >
                <button
                  type="button"
                  onClick={() => setDestination('today')}
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110"
                  style={{
                    backgroundColor: destination === 'today' ? theme.bgSurface : 'transparent',
                    color: destination === 'today' ? theme.accent : theme.textSecondary,
                  }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setDestination('todo')}
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110"
                  style={{
                    backgroundColor: destination === 'todo' ? theme.bgSurface : 'transparent',
                    color: destination === 'todo' ? theme.accent : theme.textSecondary,
                  }}
                >
                  {todoFileName}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="pt-3 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: theme.border }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleMoveSelected}
            disabled={selectedLineIndices.length === 0}
            className="px-4 py-2 rounded-[2px] text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
          >
            {actionVerb} {destLabel} ({selectedLineIndices.length})
          </button>
        </div>
      </div>
    </div>
  );
};
