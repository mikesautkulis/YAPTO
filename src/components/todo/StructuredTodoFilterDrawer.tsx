import React from 'react';
import {
  X,
  SlidersHorizontal,
  RotateCcw,
  Search,
  ArrowUp,
  ArrowDown,
  Tag,
  AtSign,
} from 'lucide-react';
import {
  AppSettings,
  ThemeDefinition,
  TodoFilterState,
  TodoSortFactor,
  TodoSortDirection,
} from '../../types';
import { TodoFacets } from '../../utils/todoFilter';

interface StructuredTodoFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filter: TodoFilterState;
  onChangeFilter: (next: TodoFilterState) => void;
  sortFactor: TodoSortFactor;
  sortDirection: TodoSortDirection;
  onChangeSort: (factor: TodoSortFactor, direction: TodoSortDirection) => void;
  facets: TodoFacets;
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onResetFilters: () => void;
  theme: ThemeDefinition;
  matchedCount: number;
  totalCount: number;
}

export const StructuredTodoFilterDrawer: React.FC<StructuredTodoFilterDrawerProps> = ({
  isOpen,
  onClose,
  filter,
  onChangeFilter,
  sortFactor,
  sortDirection,
  onChangeSort,
  facets,
  settings,
  onUpdateSettings,
  onResetFilters,
  theme,
  matchedCount,
  totalCount,
}) => {
  if (!isOpen) return null;

  const isLight = theme.type === 'light';

  const chipStyle = (active: boolean) => ({
    backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
    color: active ? theme.accent : theme.textSecondary,
    border: `1px solid ${active ? theme.accent : theme.border}`,
  });

  const toggleProject = (name: string) => {
    const exists = filter.projects.includes(name);
    const nextProjects = exists
      ? filter.projects.filter((p) => p !== name)
      : [...filter.projects, name];
    onChangeFilter({ ...filter, projects: nextProjects });
  };

  const toggleContext = (name: string) => {
    const exists = filter.contexts.includes(name);
    const nextContexts = exists
      ? filter.contexts.filter((c) => c !== name)
      : [...filter.contexts, name];
    onChangeFilter({ ...filter, contexts: nextContexts });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 select-none">
      <div
        className="w-full max-w-sm h-full border-l flex flex-col shadow-2xl overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={16} style={{ color: theme.accent }} />
            <div>
              <h2 className="text-sm font-bold">Filter &amp; Sort Tasks</h2>
              <p className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
                Showing {matchedCount} of {totalCount} tasks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onResetFilters}
              className="px-2.5 py-1 rounded-[2px] text-xs font-semibold flex items-center gap-1 cursor-pointer hover:brightness-110"
              style={{ backgroundColor: theme.bgSurface, color: theme.accent }}
              title="Reset all filters"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* 1. Keyword Search */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold block" style={{ color: theme.textSecondary }}>
              Search &amp; Negation (-term)
            </span>
            <div
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-[2px] border"
              style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
            >
              <Search size={14} style={{ color: theme.textSecondary }} className="shrink-0" />
              <input
                type="text"
                value={filter.query}
                onChange={(e) => onChangeFilter({ ...filter, query: e.target.value })}
                placeholder="Search text or -exclude..."
                className="w-full bg-transparent outline-none text-xs"
                style={{ color: theme.textPrimary }}
              />
              {filter.query && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, query: '' })}
                  className="cursor-pointer"
                  style={{ color: theme.textSecondary }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* 2. Sort Factor & Direction */}
          <div className="space-y-2">
            <span className="text-xs font-semibold block" style={{ color: theme.textSecondary }}>
              Sort Order
            </span>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={sortFactor}
                onChange={(e) => onChangeSort(e.target.value as TodoSortFactor, sortDirection)}
                className="px-2 py-1.5 rounded-[2px] border text-xs outline-none cursor-pointer"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                <option value="priority">Priority (A–Z)</option>
                <option value="due">Due Date (due:)</option>
                <option value="threshold">Threshold (t:)</option>
                <option value="creation">Creation Date</option>
                <option value="project">Project (+proj)</option>
                <option value="context">Context (@ctx)</option>
                <option value="alpha">Alphabetical</option>
              </select>

              <button
                type="button"
                onClick={() => onChangeSort(sortFactor, sortDirection === 'asc' ? 'desc' : 'asc')}
                className="px-3 py-1.5 rounded-[2px] border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.accent,
                }}
              >
                {sortDirection === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                <span>{sortDirection === 'asc' ? 'Ascending' : 'Descending'}</span>
              </button>
            </div>
          </div>

          {/* 3. Status Filter */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold block" style={{ color: theme.textSecondary }}>
              Task Status
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${facets.totalTasks})` },
                  { id: 'active', label: `Active (${facets.activeCount})` },
                  { id: 'completed', label: `Completed (${facets.completedCount})` },
                  { id: 'cancelled', label: `Cancelled (${facets.cancelledCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, status: opt.id })}
                  className="px-2.5 py-1.5 rounded-[2px] text-xs font-medium text-left cursor-pointer transition-colors"
                  style={chipStyle(filter.status === opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Projects Filter (+project) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-semibold inline-flex items-center gap-1"
                style={{ color: theme.textSecondary }}
              >
                <Tag size={12} />
                <span>Projects (+project)</span>
              </span>
              {filter.projects.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, projects: [] })}
                  className="text-[11px] hover:underline cursor-pointer"
                  style={{ color: theme.accent }}
                >
                  Clear ({filter.projects.length})
                </button>
              )}
            </div>
            {facets.projects.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {facets.projects.map(({ name, count }) => {
                  const selected = filter.projects.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleProject(name)}
                      className="px-2 py-1 rounded-[2px] text-xs flex items-center gap-1 cursor-pointer transition-all"
                      style={chipStyle(selected)}
                    >
                      <span>+{name}</span>
                      <span className="tabular-nums text-[10px] opacity-70">({count})</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                No +projects found.
              </p>
            )}
          </div>

          {/* 5. Contexts Filter (@context) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-semibold inline-flex items-center gap-1"
                style={{ color: theme.textSecondary }}
              >
                <AtSign size={12} />
                <span>Contexts (@context)</span>
              </span>
              {filter.contexts.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, contexts: [] })}
                  className="text-[11px] hover:underline cursor-pointer"
                  style={{ color: theme.accent }}
                >
                  Clear ({filter.contexts.length})
                </button>
              )}
            </div>
            {facets.contexts.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {facets.contexts.map(({ name, count }) => {
                  const selected = filter.contexts.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleContext(name)}
                      className="px-2 py-1 rounded-[2px] text-xs flex items-center gap-1 cursor-pointer transition-all"
                      style={chipStyle(selected)}
                    >
                      <span>@{name}</span>
                      <span className="tabular-nums text-[10px] opacity-70">({count})</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                No @contexts found.
              </p>
            )}
          </div>

          {/* 6. Due & Threshold filters */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold block" style={{ color: theme.textSecondary }}>
              Due Date Filter (due:)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'overdue', label: 'Overdue' },
                  { id: 'today', label: 'Today' },
                  { id: 'week', label: 'Next 7d' },
                  { id: 'has', label: 'Has due:' },
                  { id: 'none', label: 'No due:' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeFilter({ ...filter, dueFilter: opt.id })}
                  className="px-2 py-1.5 rounded-[2px] text-xs text-center cursor-pointer transition-all"
                  style={chipStyle(filter.dueFilter === opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="p-3 border-t flex justify-end shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-[2px] text-xs font-bold cursor-pointer hover:brightness-110"
            style={{
              backgroundColor: theme.accent,
              color: isLight ? '#ffffff' : '#000000',
            }}
          >
            Apply Filters ({matchedCount})
          </button>
        </div>
      </div>
    </div>
  );
};
