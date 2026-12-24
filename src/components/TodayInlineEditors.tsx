import React, { useEffect, useState } from 'react';
import { ThemeDefinition } from '../types';
import {
  CHECKBOX_ADMONITIONS,
  CheckboxAdmonitionSymbol,
  MARKDOWN_CHECKBOX_STATES,
  MarkdownCheckboxMarker,
} from '../utils/markdownCheckboxes';
import {
  addDaysToIso,
  TodayDailyChecklistItem,
  TodayReminderAgendaItem,
  TodayTodoAgendaItem,
} from '../utils/todayAgenda';
import {
  DailyChecklistInlineEditDraft,
  normalizeTagInputList,
  ReminderInlineEditDraft,
  TodoInlineEditDraft,
} from '../utils/todayInlineEdit';

const PRIORITY_OPTIONS = [null, 'A', 'B', 'C', 'D', 'L', 'W', 'Z'] as const;
const REMINDER_OFFSET_PRESETS = ['-15m', '-30m', '-1h', '-1d', '-0m'] as const;

interface PanelFooterProps {
  theme: ThemeDefinition;
  error: string | null;
  saveLabel?: string;
  onCancel: () => void;
}

const InlineEditorFooter: React.FC<PanelFooterProps> = ({
  theme,
  error,
  saveLabel = 'Save',
  onCancel,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
    <span className="text-[11px] min-w-0" style={{ color: '#ef4444' }}>
      {error ?? ''}
    </span>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onCancel}
        className="min-h-[36px] px-3 rounded-[2px] border text-xs font-medium cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
        style={{ borderColor: theme.border, color: theme.textSecondary }}
      >
        Cancel
      </button>
      <button
        type="submit"
        className="min-h-[36px] px-3.5 rounded-[2px] text-xs font-semibold cursor-pointer hover:brightness-110 transition-all whitespace-nowrap"
        style={{
          backgroundColor: theme.accent,
          color: theme.accentForeground,
        }}
      >
        {saveLabel}
      </button>
    </div>
  </div>
);

interface QuickDateChipProps {
  label: string;
  active: boolean;
  theme: ThemeDefinition;
  onClick: () => void;
}

const QuickDateChip: React.FC<QuickDateChipProps> = ({ label, active, theme, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-[32px] px-2 rounded-[2px] border text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
    style={{
      borderColor: active ? theme.accent : theme.border,
      backgroundColor: active ? theme.accentTonal : theme.bgCanvas,
      color: active ? theme.accent : theme.textSecondary,
    }}
  >
    {label}
  </button>
);

function getInputStyle(theme: ThemeDefinition): React.CSSProperties {
  return {
    backgroundColor: theme.bgCanvas,
    borderColor: theme.border,
    color: theme.textPrimary,
  };
}

export interface TodoInlineEditorPanelProps {
  item: TodayTodoAgendaItem;
  realTodayIso: string;
  projectSuggestions?: string[];
  contextSuggestions?: string[];
  theme: ThemeDefinition;
  onCancel: () => void;
  onSave: (draft: TodoInlineEditDraft) => string | null;
}

export const TodoInlineEditorPanel: React.FC<TodoInlineEditorPanelProps> = ({
  item,
  realTodayIso,
  projectSuggestions = [],
  contextSuggestions = [],
  theme,
  onCancel,
  onSave,
}) => {
  const [title, setTitle] = useState(item.title);
  const [priority, setPriority] = useState<string | null>(item.priority);
  const [dueDate, setDueDate] = useState(item.dueDate ?? '');
  const [thresholdDate, setThresholdDate] = useState(item.thresholdDate ?? '');
  const [projectsText, setProjectsText] = useState(item.projects.map((p) => `+${p}`).join(' '));
  const [contextsText, setContextsText] = useState(item.contexts.map((c) => `@${c}`).join(' '));
  const [error, setError] = useState<string | null>(null);

  const tomorrowIso = addDaysToIso(realTodayIso, 1);
  const plus3Iso = addDaysToIso(realTodayIso, 3);
  const plus7Iso = addDaysToIso(realTodayIso, 7);

  const projectListId = `today-projects-${item.id}`;
  const contextListId = `today-contexts-${item.id}`;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onSave({
      title,
      priority,
      dueDate: dueDate.trim() || null,
      thresholdDate: thresholdDate.trim() || null,
      projects: normalizeTagInputList(projectsText, '+'),
      contexts: normalizeTagInputList(contextsText, '@'),
    });
    if (err) setError(err);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="px-3 py-3 border-b space-y-2.5"
      style={{
        backgroundColor: theme.bgSurfaceContainer,
        borderColor: theme.border,
      }}
    >
      <div>
        <label
          className="block text-[11px] font-semibold mb-1"
          style={{ color: theme.textSecondary }}
        >
          Task
        </label>
        <input
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (error) setError(null);
          }}
          autoFocus
          className="w-full min-h-[38px] px-2.5 rounded-[2px] border text-[13px] outline-none focus:ring-1"
          style={getInputStyle(theme)}
          aria-label="Task text"
        />
      </div>

      {/* Priority Strip */}
      <div className="space-y-1">
        <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
          Priority
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {PRIORITY_OPTIONS.map((opt) => {
            const active = priority === opt;
            return (
              <QuickDateChip
                key={opt ?? 'none'}
                label={opt ? `(${opt})` : 'None'}
                active={active}
                theme={theme}
                onClick={() => setPriority(opt)}
              />
            );
          })}
        </div>
      </div>

      {/* Due & Threshold Rescheduling */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
            Due date
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {[
              { label: 'Today', iso: realTodayIso },
              { label: 'Tmrw', iso: tomorrowIso },
              { label: '+3d', iso: plus3Iso },
              { label: '+7d', iso: plus7Iso },
            ].map((p) => (
              <QuickDateChip
                key={p.label}
                label={p.label}
                active={dueDate === p.iso}
                theme={theme}
                onClick={() => setDueDate(p.iso)}
              />
            ))}
            <QuickDateChip
              label="Clear"
              active={!dueDate}
              theme={theme}
              onClick={() => setDueDate('')}
            />
          </div>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            aria-label="Due date"
            className="w-full min-h-[36px] px-2 rounded-[2px] border text-xs tabular-nums outline-none"
            style={getInputStyle(theme)}
          />
        </div>

        <div className="space-y-1">
          <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
            Threshold (t:)
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {[
              { label: 'Today', iso: realTodayIso },
              { label: 'Tmrw', iso: tomorrowIso },
              { label: '+7d', iso: plus7Iso },
            ].map((p) => (
              <QuickDateChip
                key={p.label}
                label={p.label}
                active={thresholdDate === p.iso}
                theme={theme}
                onClick={() => setThresholdDate(p.iso)}
              />
            ))}
            <QuickDateChip
              label="Clear"
              active={!thresholdDate}
              theme={theme}
              onClick={() => setThresholdDate('')}
            />
          </div>
          <input
            type="date"
            value={thresholdDate}
            onChange={(e) => setThresholdDate(e.target.value)}
            aria-label="Threshold date"
            className="w-full min-h-[36px] px-2 rounded-[2px] border text-xs tabular-nums outline-none"
            style={getInputStyle(theme)}
          />
        </div>
      </div>

      {/* Projects & Contexts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label
            className="block text-[11px] font-semibold mb-1"
            style={{ color: theme.textSecondary }}
          >
            Projects (+project)
          </label>
          <input
            type="text"
            list={projectListId}
            value={projectsText}
            onChange={(e) => setProjectsText(e.target.value)}
            placeholder="+work +launch"
            aria-label="Projects"
            className="w-full min-h-[36px] px-2.5 rounded-[2px] border text-xs font-mono outline-none"
            style={getInputStyle(theme)}
          />
          {projectSuggestions.length > 0 && (
            <datalist id={projectListId}>
              {projectSuggestions.map((p) => (
                <option key={p} value={`+${p}`} />
              ))}
            </datalist>
          )}
        </div>
        <div>
          <label
            className="block text-[11px] font-semibold mb-1"
            style={{ color: theme.textSecondary }}
          >
            Contexts (@context)
          </label>
          <input
            type="text"
            list={contextListId}
            value={contextsText}
            onChange={(e) => setContextsText(e.target.value)}
            placeholder="@phone @office"
            aria-label="Contexts"
            className="w-full min-h-[36px] px-2.5 rounded-[2px] border text-xs font-mono outline-none"
            style={getInputStyle(theme)}
          />
          {contextSuggestions.length > 0 && (
            <datalist id={contextListId}>
              {contextSuggestions.map((c) => (
                <option key={c} value={`@${c}`} />
              ))}
            </datalist>
          )}
        </div>
      </div>

      {item.recurrence && (
        <p className="text-[11px]" style={{ color: theme.textSecondary }}>
          Recurrence <span className="font-mono">{item.recurrence}</span> will be preserved.
        </p>
      )}

      <InlineEditorFooter theme={theme} error={error} onCancel={onCancel} />
    </form>
  );
};

export interface ReminderInlineEditorPanelProps {
  item: TodayReminderAgendaItem;
  realTodayIso: string;
  theme: ThemeDefinition;
  onCancel: () => void;
  onSave: (draft: ReminderInlineEditDraft) => string | null;
}

export const ReminderInlineEditorPanel: React.FC<ReminderInlineEditorPanelProps> = ({
  item,
  realTodayIso,
  theme,
  onCancel,
  onSave,
}) => {
  const [title, setTitle] = useState(item.title);
  const [targetDateIso, setTargetDateIso] = useState(item.targetDateIso);
  const [startTime24, setStartTime24] = useState(item.time24);
  const [endTime24, setEndTime24] = useState(item.endTime24 ?? '');
  const [offsets, setOffsets] = useState<string[]>(item.offsetLabels);
  const [error, setError] = useState<string | null>(null);

  const tomorrowIso = addDaysToIso(realTodayIso, 1);
  const plus7Iso = addDaysToIso(realTodayIso, 7);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  const toggleOffset = (token: string) => {
    setOffsets((prev) =>
      prev.includes(token) ? prev.filter((o) => o !== token) : [...prev, token]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onSave({
      title,
      targetDateIso,
      startTime24,
      endTime24: endTime24.trim() || null,
      offsets,
    });
    if (err) setError(err);
  };

  const customOffsets = offsets.filter(
    (o) => !REMINDER_OFFSET_PRESETS.includes(o as (typeof REMINDER_OFFSET_PRESETS)[number])
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="px-3 py-3 border-b space-y-2.5"
      style={{
        backgroundColor: theme.bgSurfaceContainer,
        borderColor: theme.border,
      }}
    >
      <div>
        <label
          className="block text-[11px] font-semibold mb-1"
          style={{ color: theme.textSecondary }}
        >
          Reminder
        </label>
        <input
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (error) setError(null);
          }}
          autoFocus
          className="w-full min-h-[38px] px-2.5 rounded-[2px] border text-[13px] outline-none focus:ring-1"
          style={getInputStyle(theme)}
          aria-label="Reminder text"
        />
      </div>

      {/* Date */}
      <div className="space-y-1">
        <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
          Date
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {[
            { label: 'Today', iso: realTodayIso },
            { label: 'Tmrw', iso: tomorrowIso },
            { label: '+7d', iso: plus7Iso },
          ].map((p) => (
            <QuickDateChip
              key={p.label}
              label={p.label}
              active={targetDateIso === p.iso}
              theme={theme}
              onClick={() => setTargetDateIso(p.iso)}
            />
          ))}
          <input
            type="date"
            value={targetDateIso}
            onChange={(e) => {
              setTargetDateIso(e.target.value);
              if (error) setError(null);
            }}
            aria-label="Reminder date"
            className="flex-1 min-w-[140px] min-h-[32px] px-2 rounded-[2px] border text-xs tabular-nums outline-none"
            style={getInputStyle(theme)}
          />
        </div>
      </div>

      {/* Start & End Time */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label
            className="block text-[11px] font-semibold mb-1"
            style={{ color: theme.textSecondary }}
          >
            Start time
          </label>
          <input
            type="time"
            value={startTime24}
            onChange={(e) => {
              setStartTime24(e.target.value);
              if (error) setError(null);
            }}
            aria-label="Start time"
            className="w-full min-h-[36px] px-2 rounded-[2px] border text-xs tabular-nums outline-none"
            style={getInputStyle(theme)}
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
              End time (optional)
            </label>
            {endTime24 && (
              <button
                type="button"
                onClick={() => setEndTime24('')}
                className="text-[10px] hover:underline cursor-pointer"
                style={{ color: theme.accent }}
              >
                Clear
              </button>
            )}
          </div>
          <input
            type="time"
            value={endTime24}
            onChange={(e) => {
              setEndTime24(e.target.value);
              if (error) setError(null);
            }}
            aria-label="End time"
            className="w-full min-h-[36px] px-2 rounded-[2px] border text-xs tabular-nums outline-none"
            style={getInputStyle(theme)}
          />
        </div>
      </div>

      {/* Signed reminder offsets */}
      <div className="space-y-1">
        <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
          Reminder offsets
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {REMINDER_OFFSET_PRESETS.map((tok) => (
            <QuickDateChip
              key={tok}
              label={tok}
              active={offsets.includes(tok)}
              theme={theme}
              onClick={() => toggleOffset(tok)}
            />
          ))}
          {customOffsets.map((tok) => (
            <QuickDateChip
              key={tok}
              label={tok}
              active
              theme={theme}
              onClick={() => toggleOffset(tok)}
            />
          ))}
        </div>
      </div>

      <InlineEditorFooter theme={theme} error={error} onCancel={onCancel} />
    </form>
  );
};

export interface ChecklistInlineEditorPanelProps {
  item: TodayDailyChecklistItem;
  realTodayIso: string;
  theme: ThemeDefinition;
  onCancel: () => void;
  onSave: (draft: DailyChecklistInlineEditDraft) => string | null;
}

export const ChecklistInlineEditorPanel: React.FC<ChecklistInlineEditorPanelProps> = ({
  item,
  realTodayIso,
  theme,
  onCancel,
  onSave,
}) => {
  const [body, setBody] = useState(item.body);
  const [marker, setMarker] = useState<MarkdownCheckboxMarker>(item.marker);
  const [admonitionSymbol, setAdmonitionSymbol] = useState<CheckboxAdmonitionSymbol | null>(
    item.admonitionSymbol ?? null
  );
  const [targetIsoDate, setTargetIsoDate] = useState(item.dayIsoDate);
  const [error, setError] = useState<string | null>(null);

  const tomorrowIso = addDaysToIso(realTodayIso, 1);
  const plus7Iso = addDaysToIso(realTodayIso, 7);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onSave({
      body,
      marker,
      admonitionSymbol,
      targetIsoDate,
    });
    if (err) setError(err);
  };

  const isMovingDate = targetIsoDate !== item.dayIsoDate;

  return (
    <form
      onSubmit={handleSubmit}
      className="px-3 py-3 border-b space-y-2.5"
      style={{
        backgroundColor: theme.bgSurfaceContainer,
        borderColor: theme.border,
      }}
    >
      <div>
        <label
          className="block text-[11px] font-semibold mb-1"
          style={{ color: theme.textSecondary }}
        >
          Checklist item
        </label>
        <input
          type="text"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            if (error) setError(null);
          }}
          autoFocus
          className="w-full min-h-[38px] px-2.5 rounded-[2px] border text-[13px] outline-none focus:ring-1"
          style={getInputStyle(theme)}
          aria-label="Checklist item text"
        />
      </div>

      {/* Status & Admonition */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
            State
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {MARKDOWN_CHECKBOX_STATES.map((st) => (
              <QuickDateChip
                key={st.marker}
                label={st.token}
                active={marker === st.marker}
                theme={theme}
                onClick={() => setMarker(st.marker)}
              />
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
            Marker
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <QuickDateChip
              label="None"
              active={admonitionSymbol === null}
              theme={theme}
              onClick={() => setAdmonitionSymbol(null)}
            />
            {CHECKBOX_ADMONITIONS.map((adm) => (
              <QuickDateChip
                key={adm.symbol}
                label={`${adm.symbol} ${adm.label}`}
                active={admonitionSymbol === adm.symbol}
                theme={theme}
                onClick={() => setAdmonitionSymbol(adm.symbol)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Move to Another Day */}
      <div className="space-y-1">
        <span className="block text-[11px] font-semibold" style={{ color: theme.textSecondary }}>
          Move to date
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {[
            { label: 'Today', iso: realTodayIso },
            { label: 'Tmrw', iso: tomorrowIso },
            { label: '+7d', iso: plus7Iso },
          ].map((p) => (
            <QuickDateChip
              key={p.label}
              label={p.label}
              active={targetIsoDate === p.iso}
              theme={theme}
              onClick={() => setTargetIsoDate(p.iso)}
            />
          ))}
          <input
            type="date"
            value={targetIsoDate}
            onChange={(e) => {
              setTargetIsoDate(e.target.value);
              if (error) setError(null);
            }}
            aria-label="Target Daily Note date"
            className="flex-1 min-w-[140px] min-h-[32px] px-2 rounded-[2px] border text-xs tabular-nums outline-none"
            style={getInputStyle(theme)}
          />
        </div>
        {isMovingDate && (
          <p className="text-[11px]" style={{ color: theme.textSecondary }}>
            {item.subheading
              ? `Moves under ${targetIsoDate} › ${item.subheading} in Daily Notes.`
              : `Moves under ${targetIsoDate} in Daily Notes.`}
          </p>
        )}
      </div>

      <InlineEditorFooter
        theme={theme}
        error={error}
        saveLabel={isMovingDate ? 'Save & Move' : 'Save'}
        onCancel={onCancel}
      />
    </form>
  );
};
