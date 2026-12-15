import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, X, Search, RotateCcw, Bookmark, Plus, Pin } from 'lucide-react';
import {
  AppSettings,
  SavedTodoFilterPreset,
  ThemeDefinition,
  ToastOptions,
  TodoFilterState,
} from '../types';
import {
  QUICK_VIEW_PRESETS,
  countActiveTodoFilters,
  countMatchingTodoLines,
  createDefaultTodoFilter,
  doesSavedFilterMatch,
  extractTodoFacets,
  getTodoPriorityColor,
} from '../utils/todoFilter';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { pinCustomNativeLauncherShortcut } from '../services/yaptoNativeBridge';

interface TodoFilterDropdownProps {
  content: string;
  filter: TodoFilterState;
  settings: AppSettings;
  theme: ThemeDefinition;
  isOpen: boolean;
  onClose: () => void;
  onChangeFilter: (next: TodoFilterState) => void;
  onUpdateSettings: (next: AppSettings) => void;
  topClassName?: string;
  onNotify?: (msg: string, options?: ToastOptions) => void;
}

export const TodoFilterDropdown: React.FC<TodoFilterDropdownProps> = ({
  content,
  filter,
  settings,
  theme,
  isOpen,
  onClose,
  onChangeFilter,
  onUpdateSettings,
  topClassName = 'top-11',
  onNotify,
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const saveInputRef = useRef<HTMLInputElement>(null);
  const [isAddingSavedView, setIsAddingSavedView] = useState(false);
  const [newSavedViewName, setNewSavedViewName] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const facets = useMemo(
    () => extractTodoFacets(content, settings.customProjects || [], settings.customContexts || []),
    [content, settings.customProjects, settings.customContexts]
  );

  const { matchedCount, totalCount } = useMemo(
    () =>
      countMatchingTodoLines(
        content,
        filter,
        Boolean(settings.hideFutureThresholdTasks),
        Boolean(settings.hideSomedayZTasks)
      ),
    [content, filter, settings.hideFutureThresholdTasks, settings.hideSomedayZTasks]
  );

  const activeCount = useMemo(
    () => countActiveTodoFilters(filter, Boolean(settings.showHiddenTasks)),
    [filter, settings.showHiddenTasks]
  );

  const quickViewCounts = useMemo(() => {
    const showHidden = Boolean(settings.showHiddenTasks);
    const hideFutureT = Boolean(settings.hideFutureThresholdTasks);
    const hideZ = Boolean(settings.hideSomedayZTasks);
    const counts: Record<string, number> = {};
    for (const preset of QUICK_VIEW_PRESETS) {
      counts[preset.id] = countMatchingTodoLines(
        content,
        preset.build(showHidden),
        hideFutureT,
        hideZ
      ).matchedCount;
    }
    return counts;
  }, [
    content,
    settings.showHiddenTasks,
    settings.hideFutureThresholdTasks,
    settings.hideSomedayZTasks,
  ]);

  if (!isOpen) return null;

  const chipStyle = (selected: boolean) => ({
    backgroundColor: selected ? theme.accentTonal : theme.bgSurfaceContainer,
    color: selected ? theme.accent : theme.textSecondary,
    fontWeight: selected ? 600 : 500,
  });

  const handleResetAll = () => {
    const defaults = createDefaultTodoFilter(false);
    onChangeFilter(defaults);
    if (
      settings.showHiddenTasks ||
      settings.hideFutureThresholdTasks ||
      settings.hideSomedayZTasks
    ) {
      onUpdateSettings({
        ...settings,
        showHiddenTasks: false,
        hideFutureThresholdTasks: false,
        hideSomedayZTasks: false,
      });
    }
  };

  const togglePriorityLetter = (letter: string) => {
    const exists = filter.priorities.includes(letter);
    const nextLetters = exists
      ? filter.priorities.filter((l) => l !== letter)
      : [...filter.priorities, letter];
    onChangeFilter({
      ...filter,
      priorityMode: nextLetters.length > 0 ? 'specific' : 'all',
      priorities: nextLetters,
    });
  };

  const toggleProject = (name: string) => {
    const exists = filter.projects.includes(name);
    const next = exists ? filter.projects.filter((p) => p !== name) : [...filter.projects, name];
    onChangeFilter({
      ...filter,
      projectMode: filter.projectMode === 'none' ? 'any' : filter.projectMode,
      projects: next,
    });
  };

  const toggleContext = (name: string) => {
    const exists = filter.contexts.includes(name);
    const next = exists ? filter.contexts.filter((c) => c !== name) : [...filter.contexts, name];
    onChangeFilter({
      ...filter,
      contextMode: filter.contextMode === 'none' ? 'any' : filter.contextMode,
      contexts: next,
    });
  };

  const savedViews = settings.savedTodoFilters || [];

  const handleSaveCurrentView = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newSavedViewName.trim() || `View ${savedViews.length + 1}`;
    const newPreset: SavedTodoFilterPreset = {
      id: `view-${Date.now()}`,
      name: trimmedName,
      filter: {
        ...filter,
        priorities: [...filter.priorities],
        projects: [...filter.projects],
        contexts: [...filter.contexts],
      },
    };
    onUpdateSettings({
      ...settings,
      savedTodoFilters: [...savedViews, newPreset],
    });
    setNewSavedViewName('');
    setIsAddingSavedView(false);
  };

  const handleDeleteSavedView = (id: string) => {
    onUpdateSettings({
      ...settings,
      savedTodoFilters: savedViews.filter((v) => v.id !== id),
    });
  };

  const handleHiddenFilterSelect = (mode: TodoFilterState['hiddenFilter']) => {
    onChangeFilter({ ...filter, hiddenFilter: mode });
    if (mode === 'exclude' && settings.showHiddenTasks) {
      onUpdateSettings({ ...settings, showHiddenTasks: false });
    } else if (mode === 'include' && !settings.showHiddenTasks) {
      onUpdateSettings({ ...settings, showHiddenTasks: true });
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-40 bg-black/45" onClick={onClose} />

      {/* Flat Dropdown Sheet */}
      <div
        className={`fixed ${topClassName} left-3 right-3 sm:left-12 sm:right-auto sm:w-[440px] z-50 rounded-[2px] border overflow-hidden flex flex-col max-h-[82vh]`}
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between shrink-0 select-none gap-2"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal size={15} style={{ color: theme.accent }} className="shrink-0" />
            <span className="text-xs font-bold truncate">Filter todo.txt</span>
            <span
              className="text-[11px] tabular-nums opacity-75 whitespace-nowrap"
              style={{ color: theme.textSecondary }}
            >
              · {matchedCount}/{totalCount}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(activeCount > 0 ||
              settings.hideFutureThresholdTasks ||
              settings.hideSomedayZTasks) && (
              <button
                type="button"
                onClick={handleResetAll}
                className="px-2 py-1 rounded-[2px] text-[11px] font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: theme.bgSurface, color: theme.accent }}
                title="Reset all filters"
              >
                <RotateCcw size={11} />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-[2px] opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
              title="Close filter menu"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable Filter Sections */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs select-none">
          {/* 0. Quick Views & Saved Views */}
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold opacity-75 block">Quick Views</span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_VIEW_PRESETS.map((preset) => {
                  const isActive = preset.matches(filter);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.title}
                      onClick={() =>
                        onChangeFilter(
                          isActive
                            ? createDefaultTodoFilter(Boolean(settings.showHiddenTasks))
                            : preset.build(Boolean(settings.showHiddenTasks))
                        )
                      }
                      className="px-2.5 py-1.5 rounded-[2px] text-xs flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
                      style={chipStyle(isActive)}
                    >
                      <span>{preset.label}</span>
                      <span className="tabular-nums text-[10px] opacity-75">
                        {quickViewCounts[preset.id] ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold opacity-75 flex items-center gap-1">
                  <Bookmark size={11} className="opacity-80" />
                  <span>Saved Views</span>
                </span>
                {!isAddingSavedView && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingSavedView(true);
                      setTimeout(() => saveInputRef.current?.focus(), 20);
                    }}
                    className="px-2 py-0.5 rounded-[2px] text-[11px] font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
                    title="Save current filter configuration as a reusable view chip"
                  >
                    <Plus size={11} />
                    <span>Save Current</span>
                  </button>
                )}
              </div>

              {isAddingSavedView && (
                <form onSubmit={handleSaveCurrentView} className="flex items-center gap-1.5">
                  <input
                    ref={saveInputRef}
                    type="text"
                    value={newSavedViewName}
                    onChange={(e) => setNewSavedViewName(e.target.value)}
                    placeholder="View name (e.g. Work Next)"
                    maxLength={32}
                    className="flex-1 px-2.5 py-1 rounded-[2px] border text-xs outline-none"
                    style={{
                      backgroundColor: theme.bgCanvas,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }}
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-[2px] text-xs font-semibold hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: theme.accent, color: theme.accentForeground }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingSavedView(false);
                      setNewSavedViewName('');
                    }}
                    className="px-2 py-1 rounded-[2px] text-xs opacity-75 hover:opacity-100 cursor-pointer"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    Cancel
                  </button>
                </form>
              )}

              {savedViews.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {savedViews.map((preset) => {
                    const isActive = doesSavedFilterMatch(filter, preset.filter);
                    return (
                      <div
                        key={preset.id}
                        className="inline-flex items-center rounded-[2px] overflow-hidden"
                        style={chipStyle(isActive)}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onChangeFilter(
                              isActive
                                ? createDefaultTodoFilter(Boolean(settings.showHiddenTasks))
                                : {
                                    ...preset.filter,
                                    priorities: [...preset.filter.priorities],
                                    projects: [...preset.filter.projects],
                                    contexts: [...preset.filter.contexts],
                                  }
                            )
                          }
                          className="pl-2.5 pr-1.5 py-1 text-xs flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                          title={`Apply saved view: ${preset.name}`}
                        >
                          <Bookmark size={10} className="opacity-75 shrink-0" />
                          <span>{preset.name}</span>
                        </button>
                        {isNativeAndroidApp() && (
                          <button
                            type="button"
                            onClick={() => {
                              void pinCustomNativeLauncherShortcut({
                                shortcutType: 'saved_filter',
                                presetId: preset.id,
                                shortLabel: preset.name.slice(0, 20),
                                longLabel: `Todo: ${preset.name}`,
                              }).then((res) => {
                                onNotify?.(
                                  res.ok
                                    ? `Pinned "${preset.name}" shortcut to home screen`
                                    : res.error || 'Could not pin filter shortcut.'
                                );
                              });
                            }}
                            className="px-1 py-1 opacity-60 hover:opacity-100 cursor-pointer"
                            title={`Pin "${preset.name}" to home screen`}
                            aria-label={`Pin saved view ${preset.name}`}
                          >
                            <Pin size={10} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedView(preset.id)}
                          className="pr-2 pl-0.5 py-1 opacity-60 hover:opacity-100 cursor-pointer"
                          title={`Remove saved view "${preset.name}"`}
                          aria-label={`Remove saved view ${preset.name}`}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                !isAddingSavedView && (
                  <p className="text-[11px] opacity-55">
                    Save any active filter combo for one-tap access above your tasks.
                  </p>
                )
              )}
            </div>
          </div>

          {/* 1. Keyword / Exclusion Search */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold opacity-75">Search & Negation</span>
              <span className="text-[10px] opacity-55">supports -exclude</span>
            </div>
            <div
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-[2px] border"
              style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
            >
              <Search size={13} className="opacity-55 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={filter.query}
                onChange={(e) => onChangeFilter({ ...filter, query: e.target.value })}
                placeholder="Filter by keyword or -term..."
                className="w-full bg-transparent outline-none text-xs"
              />
              {filter.query && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, query: '' })}
                  className="opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label="Clear search query"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* 2. Completion Status */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold opacity-75 block">Status</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All', count: facets.totalTasks },
                  { id: 'active', label: 'Active', count: facets.activeCount },
                  { id: 'completed', label: 'Completed', count: facets.completedCount },
                  { id: 'cancelled', label: 'Cancelled', count: facets.cancelledCount },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, status: opt.id })}
                  className="px-2.5 py-1.5 rounded-[2px] text-xs flex items-center justify-between hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={chipStyle(filter.status === opt.id)}
                >
                  <span>{opt.label}</span>
                  <span className="tabular-nums text-[10px] opacity-75">{opt.count}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 3. Priority */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold opacity-75">Priority</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    hideSomedayZTasks: !settings.hideSomedayZTasks,
                  })
                }
                className="text-[11px] flex items-center gap-1.5 cursor-pointer hover:opacity-100 opacity-85"
                style={{
                  color: settings.hideSomedayZTasks ? theme.accent : theme.textSecondary,
                }}
                title="Hide (Z) Someday/Maybe tasks unless explicitly filtering for (Z) or closed items"
              >
                <input
                  type="checkbox"
                  checked={Boolean(settings.hideSomedayZTasks)}
                  onChange={() => {}}
                  className="accent-current pointer-events-none"
                />
                <span>Hide (Z) by default</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'has', label: 'Has Priority' },
                  { id: 'none', label: 'No Priority' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onChangeFilter({
                      ...filter,
                      priorityMode: opt.id,
                      priorities: [],
                    })
                  }
                  className="px-2.5 py-1.5 rounded-[2px] text-xs text-center hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={chipStyle(filter.priorityMode === opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {facets.priorities.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {facets.priorities.map(({ letter, count }) => {
                  const isSelected =
                    filter.priorityMode === 'specific' && filter.priorities.includes(letter);
                  const priColor = getTodoPriorityColor(letter, theme.type === 'light');
                  return (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => togglePriorityLetter(letter)}
                      className="px-2 py-1 rounded-[2px] text-xs flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                      style={{
                        backgroundColor: isSelected ? priColor.bg : theme.bgSurfaceContainer,
                        color: isSelected ? priColor.color : theme.textSecondary,
                        fontWeight: isSelected ? 700 : 500,
                      }}
                    >
                      <span style={{ color: priColor.color }}>({letter})</span>
                      <span className="tabular-nums text-[10px] opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Due Date (due:) */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold opacity-75 block">Due Date (due:)</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'overdue', label: 'Overdue', count: facets.overdueCount },
                  { id: 'today', label: 'Today', count: facets.dueTodayCount },
                  { id: 'week', label: 'Next 7d', count: facets.dueWeekCount },
                  { id: 'future', label: 'Future' },
                  { id: 'has', label: 'Has Due' },
                  { id: 'none', label: 'No Due' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, dueFilter: opt.id })}
                  className="px-2.5 py-1 rounded-[2px] text-xs flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={chipStyle(filter.dueFilter === opt.id)}
                >
                  <span>{opt.label}</span>
                  {'count' in opt && opt.count > 0 && (
                    <span className="tabular-nums text-[10px] opacity-80">({opt.count})</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Threshold Date (t:) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold opacity-75">Threshold (t:)</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    hideFutureThresholdTasks: !settings.hideFutureThresholdTasks,
                  })
                }
                className="text-[11px] flex items-center gap-1.5 cursor-pointer hover:opacity-100 opacity-85"
                style={{
                  color: settings.hideFutureThresholdTasks ? theme.accent : theme.textSecondary,
                }}
                title="Hide tasks whose threshold date (t:) is in the future"
              >
                <input
                  type="checkbox"
                  checked={Boolean(settings.hideFutureThresholdTasks)}
                  onChange={() => {}}
                  className="accent-current pointer-events-none"
                />
                <span>Hide future t: by default</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'actionable', label: 'Actionable' },
                  {
                    id: 'future',
                    label:
                      facets.futureThresholdCount > 0
                        ? `Future (${facets.futureThresholdCount})`
                        : 'Future',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, thresholdFilter: opt.id })}
                  className="px-2.5 py-1.5 rounded-[2px] text-xs text-center hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={chipStyle(filter.thresholdFilter === opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 6. Projects (+project) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold opacity-75">Projects (+project)</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'any', label: 'Any' },
                    { id: 'all', label: 'All' },
                    { id: 'none', label: 'Untagged' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      onChangeFilter({
                        ...filter,
                        projectMode: mode.id,
                        projects: mode.id === 'none' ? [] : filter.projects,
                      })
                    }
                    className="px-2 py-0.5 rounded-[2px] text-[10px] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                    style={chipStyle(filter.projectMode === mode.id)}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
            {facets.projects.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {facets.projects.map(({ name, count }) => {
                  const selected = filter.projectMode !== 'none' && filter.projects.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleProject(name)}
                      className="px-2 py-1 rounded-[2px] text-xs flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                      style={chipStyle(selected)}
                    >
                      <span style={{ color: selected ? theme.accent : '#10b981' }}>+{name}</span>
                      <span className="tabular-nums text-[10px] opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] opacity-55">No +projects found.</p>
            )}
          </div>

          {/* 7. Contexts (@context) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold opacity-75">Contexts (@context)</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'any', label: 'Any' },
                    { id: 'all', label: 'All' },
                    { id: 'none', label: 'Untagged' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      onChangeFilter({
                        ...filter,
                        contextMode: mode.id,
                        contexts: mode.id === 'none' ? [] : filter.contexts,
                      })
                    }
                    className="px-2 py-0.5 rounded-[2px] text-[10px] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                    style={chipStyle(filter.contextMode === mode.id)}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
            {facets.contexts.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {facets.contexts.map(({ name, count }) => {
                  const selected = filter.contextMode !== 'none' && filter.contexts.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleContext(name)}
                      className="px-2 py-1 rounded-[2px] text-xs flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                      style={chipStyle(selected)}
                    >
                      <span style={{ color: selected ? theme.accent : '#38bdf8' }}>@{name}</span>
                      <span className="tabular-nums text-[10px] opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] opacity-55">No @contexts found.</p>
            )}
          </div>

          {/* 8. Recurrence (rec:) & Hidden (h:1) */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t"
            style={{ borderColor: theme.border }}
          >
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold opacity-75 block">Recurrence (rec:)</span>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    {
                      id: 'recurring',
                      label:
                        facets.recurringCount > 0
                          ? `Recurring (${facets.recurringCount})`
                          : 'Recurring',
                    },
                    { id: 'non-recurring', label: 'One-Time' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeFilter({ ...filter, recurrenceFilter: opt.id })}
                    className="px-2 py-1 rounded-[2px] text-[11px] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                    style={chipStyle(filter.recurrenceFilter === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold opacity-75 block">
                Hidden (h:1{facets.hiddenCount > 0 ? ` · ${facets.hiddenCount}` : ''})
              </span>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'exclude', label: 'Hide' },
                    { id: 'include', label: 'Include' },
                    { id: 'only', label: 'Only h:1' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleHiddenFilterSelect(opt.id)}
                    className="px-2 py-1 rounded-[2px] text-[11px] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                    style={chipStyle(filter.hiddenFilter === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 9. Creation Date */}
          <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: theme.border }}>
            <span className="text-[11px] font-semibold opacity-75 block">Creation Date</span>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'today', label: 'Today' },
                  { id: 'week', label: 'Last 7d' },
                  { id: 'undated', label: 'No Date' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, creationFilter: opt.id })}
                  className="px-2 py-1 rounded-[2px] text-[11px] text-center hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  style={chipStyle(filter.creationFilter === opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
