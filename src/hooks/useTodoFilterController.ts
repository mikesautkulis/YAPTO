import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppSettings, SavedTodoFilterPreset, TodoFilterState } from '../types';
import { StorageService } from '../services/storageService';
import { countActiveTodoFilters, createDefaultTodoFilter } from '../utils/todoFilter';

export function useTodoFilterController(
  settings: AppSettings,
  onUpdateSettings: (next: AppSettings) => void
) {
  const [todoFilter, setTodoFilter] = useState<TodoFilterState>(() =>
    StorageService.getTodoFilter(Boolean(settings.showHiddenTasks))
  );

  useEffect(() => {
    setTodoFilter((prev) => {
      if (prev.hiddenFilter === 'only') return prev;
      const expected = settings.showHiddenTasks ? 'include' : 'exclude';
      return prev.hiddenFilter === expected ? prev : { ...prev, hiddenFilter: expected };
    });
  }, [settings.showHiddenTasks]);

  useEffect(() => {
    StorageService.saveTodoFilter(todoFilter);
  }, [todoFilter]);

  const activeTodoFilterCount = useMemo(
    () => countActiveTodoFilters(todoFilter, Boolean(settings.showHiddenTasks)),
    [todoFilter, settings.showHiddenTasks]
  );

  const handleToggleShowHidden = useCallback(() => {
    const nextShowHidden = !settings.showHiddenTasks;
    onUpdateSettings({
      ...settings,
      showHiddenTasks: nextShowHidden,
    });
    setTodoFilter((prev) => ({
      ...prev,
      hiddenFilter: nextShowHidden ? 'include' : 'exclude',
    }));
  }, [settings, onUpdateSettings]);

  const resetTodoFilter = useCallback(() => {
    setTodoFilter(createDefaultTodoFilter(Boolean(settings.showHiddenTasks)));
  }, [settings.showHiddenTasks]);

  const applySavedPresetById = useCallback(
    (presetId: string): SavedTodoFilterPreset | null => {
      const preset = (settings.savedTodoFilters || []).find((p) => p.id === presetId);
      if (!preset) return null;
      setTodoFilter({
        ...preset.filter,
        priorities: [...preset.filter.priorities],
        projects: [...preset.filter.projects],
        contexts: [...preset.filter.contexts],
      });
      return preset;
    },
    [settings.savedTodoFilters]
  );

  return {
    todoFilter,
    setTodoFilter,
    activeTodoFilterCount,
    handleToggleShowHidden,
    resetTodoFilter,
    applySavedPresetById,
  };
}
