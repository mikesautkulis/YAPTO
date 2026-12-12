import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  CheckCircle,
  Clock,
  Hourglass,
  Repeat,
  Star,
  X,
} from 'lucide-react';
import { AppSettings, ThemeDefinition, TodoSortDirection, TodoSortFactor } from '../../types';
import {
  getDateProximityTier,
  getLocalDateOffsetString,
  getLocalTodayString,
} from '../../utils/dateFormatter';
import { RecurrenceUnit } from '../../utils/recurrence';
import { getTodoPriorityColor } from '../../utils/todoFilter';

const ALPHABET = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

const DATE_OFFSET_PRESETS = [
  { dueLabel: 'Due Today', thresholdLabel: 'Active Today', offset: 0 },
  { dueLabel: 'Due Tomorrow', thresholdLabel: 'Active Tomorrow', offset: 1 },
  { dueLabel: 'Due in 3 Days', thresholdLabel: 'Active in 3 Days', offset: 3 },
  { dueLabel: 'Due in 1 Week', thresholdLabel: 'Active in 1 Week', offset: 7 },
  { dueLabel: 'Due in 2 Weeks', thresholdLabel: 'Active in 2 Weeks', offset: 14 },
  { dueLabel: 'Due in 1 Month', thresholdLabel: 'Active in 1 Month', offset: 30 },
] as const;

interface TodoActionModalsProps {
  theme: ThemeDefinition;
  settings: AppSettings;
  noteContent: string;
  bulkCount?: number;
  showPriorityModal: boolean;
  showDueDateModal: boolean;
  showThresholdModal: boolean;
  showRecurrenceModal: boolean;
  showSortModal: boolean;
  showTagAutocomplete: 'project' | 'context' | null;
  onClosePriority: () => void;
  onCloseDueDate: () => void;
  onCloseThreshold: () => void;
  onCloseRecurrence: () => void;
  onCloseSort: () => void;
  onCloseTagAutocomplete: () => void;
  onSetPriority: (letter: string) => void;
  onSetDueDate: (dateVal: string) => void;
  onSetThreshold: (dateVal: string) => void;
  onSetRecurrence: (pattern: string) => void;
  onSortTasks: (factor: TodoSortFactor, direction: TodoSortDirection) => void;
  onInsertTag: (tagPrefix: '+' | '@', name?: string) => void;
}

export const TodoActionModals: React.FC<TodoActionModalsProps> = ({
  theme,
  settings,
  noteContent,
  bulkCount,
  showPriorityModal,
  showDueDateModal,
  showThresholdModal,
  showRecurrenceModal,
  showSortModal,
  showTagAutocomplete,
  onClosePriority,
  onCloseDueDate,
  onCloseThreshold,
  onCloseRecurrence,
  onCloseSort,
  onCloseTagAutocomplete,
  onSetPriority,
  onSetDueDate,
  onSetThreshold,
  onSetRecurrence,
  onSortTasks,
  onInsertTag,
}) => {
  const [customDueInput, setCustomDueInput] = useState(() => getLocalTodayString());
  const [customThresholdInput, setCustomThresholdInput] = useState(() => getLocalTodayString());
  const [recStrict, setRecStrict] = useState(true);
  const [customRecAmount, setCustomRecAmount] = useState(1);
  const [customRecUnit, setCustomRecUnit] = useState<RecurrenceUnit>('w');
  const [sortDirection, setSortDirection] = useState<TodoSortDirection>('asc');
  const [customTagInput, setCustomTagInput] = useState('');

  const combinedProjects = useMemo(() => {
    const settingsProjects = settings.customProjects || ['workspace', 'notes', 'design'];
    const fileMatches = (noteContent || '').match(/\+[\w-]+/g) || [];
    const fileProjects = fileMatches.map((m) => m.substring(1));
    return Array.from(new Set([...settingsProjects, ...fileProjects])).sort();
  }, [settings.customProjects, noteContent]);

  const combinedContexts = useMemo(() => {
    const settingsContexts = settings.customContexts || [
      'office',
      'cloud',
      'tasks',
      'calls',
      'errands',
    ];
    const fileMatches = (noteContent || '').match(/@[\w-]+/g) || [];
    const fileContexts = fileMatches.map((m) => m.substring(1));
    return Array.from(new Set([...settingsContexts, ...fileContexts])).sort();
  }, [settings.customContexts, noteContent]);

  const quickPriorityLetters = useMemo(() => {
    const core = ['A', 'B', 'C', 'D', 'L', 'W', 'Z'];
    const seen = new Set(core);
    const extras: string[] = [];
    for (const line of (noteContent || '').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const leadMatch = trimmed.match(/^\(([A-Za-z])\)(?=\s|$)/);
      const priMatch = leadMatch || trimmed.match(/(?:^|\s)pri:([A-Za-z])(?=\s|$)/);
      if (priMatch) {
        const upper = priMatch[1].toUpperCase();
        if (!seen.has(upper)) {
          seen.add(upper);
          extras.push(upper);
        }
      }
    }
    extras.sort();
    return [...core, ...extras];
  }, [noteContent]);

  const getPriorityStyle = (letter: string) => getTodoPriorityColor(letter, theme.type === 'light');

  const handleCustomTagSubmit = () => {
    if (!showTagAutocomplete) return;
    const clean = customTagInput.trim().replace(/^[+@]/, '');
    if (clean) {
      onInsertTag(showTagAutocomplete === 'project' ? '+' : '@', clean);
      setCustomTagInput('');
    }
  };

  return (
    <>
      {/* PRIORITY MODAL: Full A-Z Alphabet + None */}
      {showPriorityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
          <div
            className="w-full max-w-sm rounded-[2px] p-4 border"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b mb-3"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold">
                {bulkCount && bulkCount > 0
                  ? `Select Priority (A–Z) · ${bulkCount} ${bulkCount === 1 ? 'task' : 'tasks'}`
                  : 'Select Priority (A–Z)'}
              </h3>
              <button
                onClick={onClosePriority}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="max-h-[340px] overflow-y-auto p-1 space-y-2.5">
              <button
                type="button"
                onClick={() => onSetPriority('')}
                className="w-full py-2 rounded-[2px] text-xs font-semibold text-center hover:brightness-110 transition-all cursor-pointer"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textSecondary,
                }}
              >
                None (Clear Priority)
              </button>

              <div className="space-y-1">
                <span
                  className="text-[10px] font-semibold uppercase tracking-wide opacity-65 block"
                  style={{ color: theme.textSecondary }}
                >
                  Quick
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {quickPriorityLetters.map((letter) => {
                    const style = getPriorityStyle(letter);
                    return (
                      <button
                        key={`quick-${letter}`}
                        type="button"
                        onClick={() => onSetPriority(letter)}
                        className="px-2.5 py-1.5 rounded-[2px] font-bold text-xs text-center hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                        style={{
                          color: style.color,
                          backgroundColor: style.bg,
                        }}
                      >
                        ({letter})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t" style={{ borderColor: theme.border }}>
                <span
                  className="text-[10px] font-semibold uppercase tracking-wide opacity-65 block"
                  style={{ color: theme.textSecondary }}
                >
                  All (A–Z)
                </span>
                <div className="grid grid-cols-6 gap-1.5">
                  {ALPHABET.map((letter) => {
                    const style = getPriorityStyle(letter);
                    return (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => onSetPriority(letter)}
                        className="py-2 rounded-[2px] font-bold text-xs text-center hover:brightness-110 transition-all cursor-pointer"
                        style={{
                          color: style.color,
                          backgroundColor: style.bg,
                        }}
                      >
                        ({letter})
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DUE DATE MODAL: due:YYYY-MM-DD */}
      {showDueDateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
          <div
            className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Clock size={16} className="text-amber-400" />
                <span>
                  {bulkCount && bulkCount > 0
                    ? `Set Due Date (due:) · ${bulkCount} ${bulkCount === 1 ? 'task' : 'tasks'}`
                    : 'Set Due Date (due:)'}
                </span>
              </h3>
              <button
                onClick={onCloseDueDate}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-1.5 text-xs font-semibold">
              {DATE_OFFSET_PRESETS.map(({ dueLabel, offset }) => {
                const targetDate = getLocalDateOffsetString(offset);
                const prox = getDateProximityTier(targetDate, theme.type === 'light');
                return (
                  <button
                    key={dueLabel}
                    type="button"
                    onClick={() => onSetDueDate(targetDate)}
                    className="w-full py-2 px-3 rounded-[2px] text-left flex items-center justify-between hover:brightness-110 transition-all cursor-pointer"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    <span style={{ color: prox.color }}>{dueLabel}</span>
                    <span
                      className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-[2px]"
                      style={{ color: prox.color, backgroundColor: prox.bg }}
                    >
                      {targetDate}
                    </span>
                  </button>
                );
              })}

              <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
                <label className="text-[11px] opacity-70 block select-none">Custom Due Date:</label>
                <input
                  type="date"
                  value={
                    /^\d{4}-\d{2}-\d{2}$/.test(customDueInput.trim()) ? customDueInput.trim() : ''
                  }
                  onClick={(e) => {
                    try {
                      if ('showPicker' in e.currentTarget) {
                        e.currentTarget.showPicker();
                      }
                    } catch {}
                  }}
                  onChange={(e) => {
                    if (e.target.value) {
                      setCustomDueInput(e.target.value);
                      onSetDueDate(e.target.value);
                    }
                  }}
                  className="w-full px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                    colorScheme: theme.type === 'dark' ? 'dark' : 'light',
                  }}
                />
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = customDueInput.trim();
                    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
                      onSetDueDate(trimmed);
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={customDueInput}
                    onChange={(e) => setCustomDueInput(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    aria-label="Enter due date YYYY-MM-DD"
                    className="flex-1 min-w-0 px-2 py-1 rounded-[2px] border text-xs outline-none"
                    style={{
                      backgroundColor: theme.bgCanvas,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!/^\d{4}-\d{2}-\d{2}$/.test(customDueInput.trim())}
                    className="px-2.5 py-1 rounded-[2px] text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentForeground,
                    }}
                  >
                    Apply
                  </button>
                </form>
              </div>

              <button
                onClick={() => onSetDueDate('')}
                className="w-full py-1.5 text-center text-red-400 text-xs hover:underline pt-1 cursor-pointer"
              >
                Clear Due Date
              </button>
            </div>
          </div>
        </div>
      )}

      {/* THRESHOLD MODAL: t:YYYY-MM-DD */}
      {showThresholdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
          <div
            className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Hourglass size={16} className="text-purple-400" />
                <span>
                  {bulkCount && bulkCount > 0
                    ? `Set Threshold (t:) · ${bulkCount} ${bulkCount === 1 ? 'task' : 'tasks'}`
                    : 'Set Threshold (t:)'}
                </span>
              </h3>
              <button
                onClick={onCloseThreshold}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-1.5 text-xs font-semibold">
              {DATE_OFFSET_PRESETS.map(({ thresholdLabel, offset }) => {
                const targetDate = getLocalDateOffsetString(offset);
                const prox = getDateProximityTier(targetDate, theme.type === 'light');
                return (
                  <button
                    key={thresholdLabel}
                    type="button"
                    onClick={() => onSetThreshold(targetDate)}
                    className="w-full py-2 px-3 rounded-[2px] text-left flex items-center justify-between hover:brightness-110 transition-all cursor-pointer"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    <span style={{ color: prox.color }}>{thresholdLabel}</span>
                    <span
                      className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-[2px]"
                      style={{ color: prox.color, backgroundColor: prox.bg }}
                    >
                      {targetDate}
                    </span>
                  </button>
                );
              })}

              <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
                <label className="text-[11px] opacity-70 block select-none">
                  Custom Threshold Date:
                </label>
                <input
                  type="date"
                  value={
                    /^\d{4}-\d{2}-\d{2}$/.test(customThresholdInput.trim())
                      ? customThresholdInput.trim()
                      : ''
                  }
                  onClick={(e) => {
                    try {
                      if ('showPicker' in e.currentTarget) {
                        e.currentTarget.showPicker();
                      }
                    } catch {}
                  }}
                  onChange={(e) => {
                    if (e.target.value) {
                      setCustomThresholdInput(e.target.value);
                      onSetThreshold(e.target.value);
                    }
                  }}
                  className="w-full px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                    colorScheme: theme.type === 'dark' ? 'dark' : 'light',
                  }}
                />
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = customThresholdInput.trim();
                    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
                      onSetThreshold(trimmed);
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={customThresholdInput}
                    onChange={(e) => setCustomThresholdInput(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    aria-label="Enter threshold date YYYY-MM-DD"
                    className="flex-1 min-w-0 px-2 py-1 rounded-[2px] border text-xs outline-none"
                    style={{
                      backgroundColor: theme.bgCanvas,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!/^\d{4}-\d{2}-\d{2}$/.test(customThresholdInput.trim())}
                    className="px-2.5 py-1 rounded-[2px] text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentForeground,
                    }}
                  >
                    Apply
                  </button>
                </form>
              </div>

              <button
                onClick={() => onSetThreshold('')}
                className="w-full py-1.5 text-center text-red-400 text-xs hover:underline pt-1 cursor-pointer"
              >
                Clear Threshold Date
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RECURRENCE MODAL: rec:[+]N[dbwmy] */}
      {showRecurrenceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
          <div
            className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Repeat size={16} className="text-indigo-400" />
                <span>Set Recurrence (rec:)</span>
              </h3>
              <button
                onClick={onCloseRecurrence}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Strict vs Relative Toggle */}
            <div className="space-y-1">
              <div
                className="flex items-center p-0.5 rounded-[2px] border gap-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <button
                  type="button"
                  onClick={() => setRecStrict(true)}
                  className={`flex-1 py-1.5 px-2 rounded-[2px] transition-colors cursor-pointer ${
                    recStrict ? 'font-bold' : 'opacity-60 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: recStrict ? theme.accentTonal : 'transparent',
                    color: recStrict ? theme.accent : theme.textPrimary,
                  }}
                >
                  Strict (rec:+)
                </button>
                <button
                  type="button"
                  onClick={() => setRecStrict(false)}
                  className={`flex-1 py-1.5 px-2 rounded-[2px] transition-colors cursor-pointer ${
                    !recStrict ? 'font-bold' : 'opacity-60 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: !recStrict ? theme.accentTonal : 'transparent',
                    color: !recStrict ? theme.accent : theme.textPrimary,
                  }}
                >
                  From Done (rec:)
                </button>
              </div>
              <p className="text-[10px] opacity-65 px-0.5 leading-snug">
                {recStrict
                  ? 'Strict (+) advances from the original due/threshold date without schedule drift.'
                  : 'Advances relative to the completion date when you check off the task.'}
              </p>
            </div>

            <div className="space-y-1.5 text-xs font-semibold">
              {[
                { label: 'Daily', code: '1d' },
                { label: 'Weekdays (Business Days)', code: '1b' },
                { label: 'Weekly', code: '1w' },
                { label: 'Bi-weekly (Every 2 Weeks)', code: '2w' },
                { label: 'Monthly', code: '1m' },
                { label: 'Quarterly (Every 3 Months)', code: '3m' },
                { label: 'Yearly', code: '1y' },
              ].map(({ label, code }) => {
                const pattern = `${recStrict ? '+' : ''}${code}`;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onSetRecurrence(pattern)}
                    className="w-full py-2 px-3 rounded-[2px] text-left flex items-center justify-between hover:brightness-110 transition-all cursor-pointer"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    <span>{label}</span>
                    <span
                      className="text-[11px] font-bold px-1.5 py-0.5 rounded-[2px]"
                      style={{
                        color: theme.type === 'light' ? '#4f46e5' : '#818cf8',
                        backgroundColor:
                          theme.type === 'light'
                            ? 'rgba(79, 70, 229, 0.12)'
                            : 'rgba(129, 140, 248, 0.16)',
                      }}
                    >
                      rec:{pattern}
                    </span>
                  </button>
                );
              })}

              {/* Custom interval builder */}
              <div className="pt-2 border-t space-y-1.5" style={{ borderColor: theme.border }}>
                <label className="text-[11px] opacity-70 block select-none">Custom Interval:</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={customRecAmount}
                    onChange={(e) =>
                      setCustomRecAmount(Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                    className="w-16 px-2 py-1.5 rounded-[2px] border text-xs tabular-nums outline-none"
                    style={{
                      backgroundColor: theme.bgSurfaceContainer,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }}
                  />
                  <select
                    value={customRecUnit}
                    onChange={(e) => setCustomRecUnit(e.target.value as RecurrenceUnit)}
                    className="flex-1 px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
                    style={{
                      backgroundColor: theme.bgSurfaceContainer,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }}
                  >
                    <option value="d">Days (d)</option>
                    <option value="b">Business Days (b)</option>
                    <option value="w">Weeks (w)</option>
                    <option value="m">Months (m)</option>
                    <option value="y">Years (y)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onSetRecurrence(`${recStrict ? '+' : ''}${customRecAmount}${customRecUnit}`)
                    }
                    className="px-3 py-1.5 rounded-[2px] text-xs font-bold cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentForeground,
                    }}
                  >
                    Set
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSetRecurrence('')}
                className="w-full py-1.5 text-center text-red-400 text-xs hover:underline pt-1 cursor-pointer"
              >
                Clear Recurrence
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SORT MODAL */}
      {showSortModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
          <div
            className="w-full max-w-xs rounded-[2px] p-4 border space-y-3"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <ArrowUpDown size={16} />
                <span>Sort Tasks</span>
              </h3>
              <button
                onClick={onCloseSort}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Direction Toggle: Ascending vs Descending */}
            <div
              className="flex items-center p-0.5 rounded-[2px] border gap-0.5 text-xs font-semibold"
              style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
            >
              <button
                type="button"
                onClick={() => setSortDirection('asc')}
                className={`flex-1 py-1.5 rounded-[2px] flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  sortDirection === 'asc' ? 'font-bold' : 'opacity-60 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: sortDirection === 'asc' ? theme.accentTonal : 'transparent',
                  color: sortDirection === 'asc' ? theme.accent : theme.textPrimary,
                }}
              >
                <ArrowUp size={13} />
                <span>Ascending (A → Z)</span>
              </button>
              <button
                type="button"
                onClick={() => setSortDirection('desc')}
                className={`flex-1 py-1.5 rounded-[2px] flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  sortDirection === 'desc' ? 'font-bold' : 'opacity-60 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: sortDirection === 'desc' ? theme.accentTonal : 'transparent',
                  color: sortDirection === 'desc' ? theme.accent : theme.textPrimary,
                }}
              >
                <ArrowDown size={13} />
                <span>Descending (Z → A)</span>
              </button>
            </div>

            {/* All Factors */}
            <div className="space-y-1.5 text-xs font-semibold max-h-[55vh] overflow-y-auto pr-0.5">
              <button
                onClick={() => onSortTasks('priority', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Priority (A → Z)</span>
                <Star size={14} className="text-amber-400 fill-amber-400/20" />
              </button>
              <button
                onClick={() => onSortTasks('creation', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Creation Date (Leading Date)</span>
                <Calendar size={14} className="text-blue-400" />
              </button>
              <button
                onClick={() => onSortTasks('completed', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Completed Date (x Date)</span>
                <CheckCircle size={14} className="text-emerald-400" />
              </button>
              <button
                onClick={() => onSortTasks('due', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Due Date (due:)</span>
                <Clock size={14} className="text-amber-400" />
              </button>
              <button
                onClick={() => onSortTasks('threshold', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Threshold Date (t:)</span>
                <Hourglass size={14} className="text-purple-400" />
              </button>
              <button
                onClick={() => onSortTasks('project', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Project (+project)</span>
                <span className="font-bold text-emerald-400 text-sm leading-none">+</span>
              </button>
              <button
                onClick={() => onSortTasks('context', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Context (@context)</span>
                <span className="font-bold text-sky-400 text-sm leading-none">@</span>
              </button>
              <button
                onClick={() => onSortTasks('alpha', sortDirection)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all flex items-center justify-between cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                <span>Alphabetical (Description)</span>
                <span className="text-[11px] opacity-60">Abc</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAG AUTOCOMPLETE MODAL (+project or @context) */}
      {showTagAutocomplete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none">
          <div
            className="w-full max-w-xs rounded-[2px] p-4 border space-y-2.5"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold">
                {bulkCount && bulkCount > 0
                  ? `Add ${showTagAutocomplete === 'project' ? '+Project' : '@Context'} (${bulkCount})`
                  : `Insert ${showTagAutocomplete === 'project' ? '+Project' : '@Context'}`}
              </h3>
              <button
                onClick={onCloseTagAutocomplete}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Custom Tag Input so user can add ANY tag not in the settings list */}
            <div className="flex items-center gap-1.5 pt-1">
              <input
                type="text"
                value={customTagInput}
                onChange={(e) => setCustomTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCustomTagSubmit();
                  }
                }}
                placeholder={
                  showTagAutocomplete === 'project'
                    ? 'Type custom +project...'
                    : 'Type custom @context...'
                }
                className="flex-1 px-2.5 py-1.5 rounded-[2px] border text-xs outline-none"
                style={{
                  backgroundColor: theme.bgCanvas,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
              <button
                type="button"
                disabled={!customTagInput.trim()}
                onClick={handleCustomTagSubmit}
                className="px-3 py-1.5 rounded-[2px] text-xs font-bold hover:brightness-110 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                Insert
              </button>
            </div>

            <div
              className="max-h-[200px] overflow-y-auto space-y-1 text-xs pt-1 border-t"
              style={{ borderColor: theme.border }}
            >
              {!(bulkCount && bulkCount > 0) && (
                <button
                  type="button"
                  onClick={() => onInsertTag(showTagAutocomplete === 'project' ? '+' : '@')}
                  className="w-full py-1.5 px-3 rounded-[2px] text-left font-bold hover:brightness-110 transition-all cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
                >
                  Insert raw &ldquo;{showTagAutocomplete === 'project' ? '+' : '@'}&rdquo; prefix
                </button>
              )}

              {(showTagAutocomplete === 'project' ? combinedProjects : combinedContexts).map(
                (tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onInsertTag(showTagAutocomplete === 'project' ? '+' : '@', tag)}
                    className="w-full py-1.5 px-3 rounded-[2px] text-left font-semibold hover:brightness-110 transition-all cursor-pointer"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    {showTagAutocomplete === 'project' ? `+${tag}` : `@${tag}`}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
