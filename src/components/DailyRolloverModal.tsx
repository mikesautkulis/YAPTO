import React, { useEffect, useMemo, useState } from 'react';
import { Check, CornerDownRight, EyeOff, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import { extractRolloverCandidates, rolloverSelectedDailyTasks } from '../utils/dailyNotes';
import {
  getCheckboxIconSvg,
  getCheckboxStateMeta,
  getEffectiveRolloverMarkerSet,
} from '../utils/markdownCheckboxes';

interface DailyRolloverModalProps {
  isOpen: boolean;
  onClose: () => void;
  content: string;
  todoFileName?: string;
  settings: AppSettings;
  theme: ThemeDefinition;
  onChangeContent: (newContent: string) => void;
  onMoveToTodo?: (selectedLineIndices: number[]) => void;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onScrollToToday?: (updatedContent: string) => void;
  onJumpToLine?: (lineIndex: number) => void;
  onOpenRolloverSettings?: () => void;
}

const EMPTY_IGNORED_TASKS: string[] = [];

export const DailyRolloverModal: React.FC<DailyRolloverModalProps> = ({
  isOpen,
  onClose,
  content,
  todoFileName = 'todo.txt',
  settings,
  theme,
  onChangeContent,
  onMoveToTodo,
  onUpdateSettings,
  onScrollToToday,
  onJumpToLine,
  onOpenRolloverSettings,
}) => {
  const ignoredList = settings.ignoredRolloverTasks ?? EMPTY_IGNORED_TASKS;
  const enabledMarkers = useMemo(() => getEffectiveRolloverMarkerSet(settings), [settings]);
  const targetMode = settings.rolloverTargetStateMode ?? 'unchecked';

  const allCandidates = useMemo(
    () => (isOpen ? extractRolloverCandidates(content, settings, ignoredList) : []),
    [isOpen, content, settings, ignoredList]
  );

  const activeCandidates = useMemo(
    () => allCandidates.filter((c) => !c.isIgnored),
    [allCandidates]
  );

  const ignoredCandidates = useMemo(
    () => allCandidates.filter((c) => c.isIgnored),
    [allCandidates]
  );

  const [selectedLineIndices, setSelectedLineIndices] = useState<number[]>([]);
  const [showIgnored, setShowIgnored] = useState(false);
  const [destination, setDestination] = useState<'today' | 'todo'>('today');

  // Initialize selection and default destination when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedLineIndices(activeCandidates.map((c) => c.lineIndex));
      setShowIgnored(false);
      setDestination('today');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Keep selectedLineIndices valid if candidates change due to Ignore action
  useEffect(() => {
    if (!isOpen) return;
    const activeLineSet = new Set(activeCandidates.map((c) => c.lineIndex));
    setSelectedLineIndices((prev) => {
      const filtered = prev.filter((idx) => activeLineSet.has(idx));
      return filtered.length === prev.length ? prev : filtered;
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

  if (!isOpen) return null;

  const selectedSet = new Set(selectedLineIndices);

  const toggleSelect = (lineIndex: number) => {
    setSelectedLineIndices((prev) =>
      prev.includes(lineIndex) ? prev.filter((i) => i !== lineIndex) : [...prev, lineIndex]
    );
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

  const handleUnignoreTask = (signature: string) => {
    const nextIgnored = ignoredList.filter((s) => s.toLowerCase() !== signature.toLowerCase());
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
    if (result.movedCount > 0) {
      onChangeContent(result.updatedContent);
      onScrollToToday?.(result.updatedContent);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl p-5 border shadow-2xl animate-in fade-in zoom-in-95 flex flex-col max-h-[82vh]"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between gap-2 pb-3 border-b shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <CornerDownRight size={16} style={{ color: theme.accent }} />
              <span>Roll Over Unfinished Tasks</span>
            </h3>
            <p className="text-[11px] opacity-70" style={{ color: theme.textSecondary }}>
              Move open tasks from past days to Today or {todoFileName}. In-progress ([/]) items
              stay recorded on their original day.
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
                className="px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto py-3 space-y-3 min-h-[140px]">
          {activeCandidates.length === 0 ? (
            <div className="py-6 text-center space-y-1.5">
              <p className="text-xs font-semibold">No unfinished tasks to roll over</p>
              <p className="text-[11px] opacity-65" style={{ color: theme.textSecondary }}>
                {enabledMarkers.size === 0
                  ? 'All rollover checkbox states are currently disabled in Daily Notes Settings.'
                  : ignoredCandidates.length > 0 || ignoredList.length > 0
                    ? 'All matching tasks from earlier days are currently ignored.'
                    : 'All matching checklist items from earlier days are already completed or moved.'}
              </p>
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

              {activeCandidates.map((item) => {
                const isChecked = selectedSet.has(item.lineIndex);
                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-2.5 px-3 py-2 rounded-xl border transition-colors"
                    style={{
                      backgroundColor: isChecked ? theme.accentTonal : theme.bgCanvas,
                      borderColor: isChecked ? theme.accent : theme.border,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSelect(item.lineIndex)}
                      className="mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer"
                      style={{
                        backgroundColor: isChecked ? theme.accent : 'transparent',
                        borderColor: isChecked ? theme.accent : theme.border,
                        color: theme.type === 'dark' ? '#000000' : '#ffffff',
                      }}
                      aria-label={`Select ${item.displayText}`}
                    >
                      {isChecked && <Check size={11} strokeWidth={3} />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onJumpToLine?.(item.lineIndex);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer group"
                      title="Jump to this task in Daily Notes"
                    >
                      <p className="text-xs font-medium leading-snug break-words group-hover:underline">
                        {item.displayText}
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span
                          className="text-[10px] font-mono tabular-nums opacity-65"
                          style={{ color: theme.textSecondary }}
                        >
                          From {item.sourceIsoDate || item.sourceHeadingTitle}
                        </span>
                        {item.marker !== ' ' &&
                          (() => {
                            const meta = getCheckboxStateMeta(item.marker);
                            return (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold font-mono border"
                                style={{
                                  backgroundColor: meta.bgTint,
                                  borderColor: meta.borderTint,
                                  color: meta.accentColor,
                                }}
                              >
                                <span
                                  className="inline-flex items-center justify-center"
                                  dangerouslySetInnerHTML={{
                                    __html: getCheckboxIconSvg(meta.marker, 10),
                                  }}
                                />
                                <span>
                                  {meta.label} {meta.token}
                                </span>
                              </span>
                            );
                          })()}
                        {item.isInProgress && (
                          <span
                            className="text-[10px] opacity-70"
                            style={{ color: theme.textSecondary }}
                          >
                            · Keeps record on past day
                          </span>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleIgnoreTask(item.signature)}
                      className="px-2 py-1 rounded-lg border text-[10px] font-semibold opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 transition-all cursor-pointer shrink-0 whitespace-nowrap"
                      style={{ borderColor: theme.border, color: theme.textSecondary }}
                      title="Ignore this task so it stops appearing in Roll Over"
                    >
                      Ignore
                    </button>
                  </div>
                );
              })}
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
                        <div
                          key={`ign-${item.id}`}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-xs opacity-75"
                          style={{
                            backgroundColor: theme.bgCanvas,
                            borderColor: theme.border,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJumpToLine?.(item.lineIndex);
                            }}
                            className="min-w-0 flex-1 text-left cursor-pointer group"
                            title="Jump to this task in Daily Notes"
                          >
                            <p className="truncate group-hover:underline">{item.displayText}</p>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-mono tabular-nums opacity-65">
                                {item.sourceIsoDate || item.sourceHeadingTitle}
                              </span>
                              {item.marker !== ' ' &&
                                (() => {
                                  const meta = getCheckboxStateMeta(item.marker);
                                  return (
                                    <span
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold font-mono border"
                                      style={{
                                        backgroundColor: meta.bgTint,
                                        borderColor: meta.borderTint,
                                        color: meta.accentColor,
                                      }}
                                    >
                                      <span
                                        className="inline-flex items-center justify-center"
                                        dangerouslySetInnerHTML={{
                                          __html: getCheckboxIconSvg(meta.marker, 10),
                                        }}
                                      />
                                      <span>
                                        {meta.label} {meta.token}
                                      </span>
                                    </span>
                                  );
                                })()}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnignoreTask(item.signature)}
                            className="px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                            style={{ borderColor: theme.border }}
                          >
                            <RotateCcw size={10} />
                            <span>Un-ignore</span>
                          </button>
                        </div>
                      ))
                    : ignoredList.map((sig) => (
                        <div
                          key={`ign-sig-${sig}`}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-xs opacity-75"
                          style={{
                            backgroundColor: theme.bgCanvas,
                            borderColor: theme.border,
                          }}
                        >
                          <span className="truncate flex-1">{sig}</span>
                          <button
                            type="button"
                            onClick={() => handleUnignoreTask(sig)}
                            className="px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                            style={{ borderColor: theme.border }}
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
                className="flex items-center gap-1 p-1 rounded-xl border"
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
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: targetMode === 'unchecked' ? theme.bgSurface : 'transparent',
                    color: targetMode === 'unchecked' ? theme.accent : theme.textSecondary,
                    boxShadow: targetMode === 'unchecked' ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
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
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: targetMode === 'unchanged' ? theme.bgSurface : 'transparent',
                    color: targetMode === 'unchanged' ? theme.accent : theme.textSecondary,
                    boxShadow: targetMode === 'unchanged' ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
                  }}
                >
                  Keep unchanged
                </button>
              </div>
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
                className="flex items-center gap-1 p-1 rounded-xl border"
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
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: destination === 'today' ? theme.bgSurface : 'transparent',
                    color: destination === 'today' ? theme.accent : theme.textSecondary,
                    boxShadow: destination === 'today' ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
                  }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setDestination('todo')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: destination === 'todo' ? theme.bgSurface : 'transparent',
                    color: destination === 'todo' ? theme.accent : theme.textSecondary,
                    boxShadow: destination === 'todo' ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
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
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ borderColor: theme.border }}
          >
            Cancel
          </button>
          {(() => {
            const selectedCandidates = activeCandidates.filter((c) => selectedSet.has(c.lineIndex));
            const allSelectedInProgress =
              selectedCandidates.length > 0 && selectedCandidates.every((c) => c.isInProgress);
            const actionVerb = allSelectedInProgress ? 'Copy to' : 'Move to';
            const destLabel = destination === 'todo' ? todoFileName : 'Today';
            return (
              <button
                type="button"
                onClick={handleMoveSelected}
                disabled={selectedLineIndices.length === 0}
                className="px-4 py-2 rounded-xl text-xs font-semibold transition-transform active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.type === 'dark' ? '#000000' : '#ffffff',
                }}
              >
                {actionVerb} {destLabel} ({selectedLineIndices.length})
              </button>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
