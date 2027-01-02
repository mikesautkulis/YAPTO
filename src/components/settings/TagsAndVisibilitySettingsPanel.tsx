import React, { useState } from 'react';
import { Archive, CheckSquare, EyeOff, Hourglass, Sliders, X } from 'lucide-react';
import { AppSettings, ThemeDefinition, TodoCompletionBehavior } from '../../types';
import { SectionSubheader, SettingSwitchRow } from './SettingsPrimitives';

interface TagsAndVisibilitySettingsPanelProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  noBorderTop?: boolean;
}

export const TagsAndVisibilitySettingsPanel: React.FC<TagsAndVisibilitySettingsPanelProps> = ({
  settings,
  theme,
  onUpdateSettings,
  noBorderTop = false,
}) => {
  const [newProjectInput, setNewProjectInput] = useState('');
  const [newContextInput, setNewContextInput] = useState('');

  const currentProjects = settings.customProjects || ['workspace', 'notes', 'design'];
  const currentContexts = settings.customContexts || [
    'office',
    'cloud',
    'tasks',
    'calls',
    'errands',
  ];

  const handleAddProject = () => {
    const clean = newProjectInput.trim().replace(/^\++/, '').trim();
    if (!clean) return;
    if (!currentProjects.includes(clean)) {
      onUpdateSettings({ ...settings, customProjects: [...currentProjects, clean] });
    }
    setNewProjectInput('');
  };

  const handleAddContext = () => {
    const clean = newContextInput.trim().replace(/^@+/, '').trim();
    if (!clean) return;
    if (!currentContexts.includes(clean)) {
      onUpdateSettings({ ...settings, customContexts: [...currentContexts, clean] });
    }
    setNewContextInput('');
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <SectionSubheader
          noBorderTop={noBorderTop}
          title="Tags (+Projects & @Contexts)"
          icon={<CheckSquare size={14} style={{ color: theme.accent }} />}
          rightMeta={
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  customProjects: ['workspace', 'notes', 'design'],
                  customContexts: ['office', 'cloud', 'tasks', 'calls', 'errands'],
                })
              }
              className="text-[11px] font-semibold hover:underline cursor-pointer"
              style={{ color: theme.accent }}
            >
              Reset tags
            </button>
          }
          theme={theme}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-400">+ Projects</span>
              <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
                {currentProjects.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div
                className="flex-1 min-h-[36px] flex items-center gap-1.5 px-2.5 rounded-[2px] border text-xs"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <span className="font-bold text-emerald-400">+</span>
                <input
                  type="text"
                  value={newProjectInput}
                  onChange={(e) => setNewProjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddProject();
                    }
                  }}
                  placeholder="Add project..."
                  className="w-full bg-transparent outline-none font-medium"
                  style={{ color: theme.textPrimary }}
                />
              </div>
              <button
                type="button"
                onClick={handleAddProject}
                disabled={!newProjectInput.trim()}
                className="min-h-[36px] px-3 rounded-[2px] text-xs font-semibold transition-opacity disabled:opacity-40 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                Add
              </button>
            </div>

            <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto no-scrollbar">
              {currentProjects.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border text-xs font-medium"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurfaceContainer,
                    color: '#10b981',
                  }}
                >
                  <span>+{p}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        customProjects: currentProjects.filter((item) => item !== p),
                      })
                    }
                    className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label={`Remove +${p}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {currentProjects.length === 0 && (
                <span className="text-[11px] opacity-60 italic">No custom projects</span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-sky-400">@ Contexts</span>
              <span className="text-[11px] tabular-nums" style={{ color: theme.textSecondary }}>
                {currentContexts.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div
                className="flex-1 min-h-[36px] flex items-center gap-1.5 px-2.5 rounded-[2px] border text-xs"
                style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
              >
                <span className="font-bold text-sky-400">@</span>
                <input
                  type="text"
                  value={newContextInput}
                  onChange={(e) => setNewContextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddContext();
                    }
                  }}
                  placeholder="Add context..."
                  className="w-full bg-transparent outline-none font-medium"
                  style={{ color: theme.textPrimary }}
                />
              </div>
              <button
                type="button"
                onClick={handleAddContext}
                disabled={!newContextInput.trim()}
                className="min-h-[36px] px-3 rounded-[2px] text-xs font-semibold transition-opacity disabled:opacity-40 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                Add
              </button>
            </div>

            <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto no-scrollbar">
              {currentContexts.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border text-xs font-medium"
                  style={{
                    borderColor: theme.border,
                    backgroundColor: theme.bgSurfaceContainer,
                    color: '#38bdf8',
                  }}
                >
                  <span>@{c}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        customContexts: currentContexts.filter((item) => item !== c),
                      })
                    }
                    className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label={`Remove @${c}`}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {currentContexts.length === 0 && (
                <span className="text-[11px] opacity-60 italic">No custom contexts</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <SectionSubheader
          title="Default List Visibility"
          icon={<Sliders size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-5 gap-y-1">
          <SettingSwitchRow
            borderBottom
            label="Show Hidden Tasks (h:1)"
            description="Include tasks tagged h:1 in todo.txt by default."
            icon={<EyeOff size={14} style={{ color: theme.accent }} />}
            checked={Boolean(settings.showHiddenTasks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                showHiddenTasks: !settings.showHiddenTasks,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Hide Future Threshold Tasks (t:)"
            description="Hide tasks whose t:YYYY-MM-DD start date is in the future."
            icon={<Hourglass size={14} style={{ color: theme.accent }} />}
            checked={Boolean(settings.hideFutureThresholdTasks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                hideFutureThresholdTasks: !settings.hideFutureThresholdTasks,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            borderBottom
            label="Hide Someday/Maybe Tasks (Z)"
            description="Hide (Z) tasks unless filtering for (Z) or closed items."
            icon={<Archive size={14} style={{ color: theme.accent }} />}
            checked={Boolean(settings.hideSomedayZTasks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                hideSomedayZTasks: !settings.hideSomedayZTasks,
              })
            }
            theme={theme}
          />
        </div>
      </div>

      <div className="space-y-2.5">
        <SectionSubheader
          title="Completion & Display Mode"
          icon={<CheckSquare size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
              Task Checkbox Completion
            </div>
            <div className="text-[11px]" style={{ color: theme.textSecondary }}>
              Choose what happens when tapping a checkbox in todo.txt.
            </div>
            <div
              className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-[2px]"
              style={{ backgroundColor: theme.bgSurfaceContainer }}
            >
              {(
                [
                  { id: 'in-place', label: 'Keep in place' },
                  { id: 'move-to-bottom', label: 'Move to bottom' },
                  { id: 'auto-archive', label: 'Auto-archive' },
                ] as const
              ).map((opt) => {
                const active = (settings.todoCompletionBehavior ?? 'in-place') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        todoCompletionBehavior: opt.id as TodoCompletionBehavior,
                      })
                    }
                    className="min-h-[34px] px-2.5 rounded-[2px] text-xs font-semibold cursor-pointer transition-all whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.bgSurface : 'transparent',
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
              Todo Display Mode
            </div>
            <div className="text-[11px]" style={{ color: theme.textSecondary }}>
              Switch between structured task rows and raw text editing.
            </div>
            <div
              className="inline-flex items-center gap-1 p-0.5 rounded-[2px]"
              style={{ backgroundColor: theme.bgSurfaceContainer }}
            >
              {[
                { id: 'list', label: 'Structured List' },
                { id: 'editor', label: 'Raw Editor' },
              ].map((opt) => {
                const active = (settings.todoDisplayMode ?? 'list') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        todoDisplayMode: opt.id as 'list' | 'editor',
                      })
                    }
                    className="min-h-[34px] px-2.5 rounded-[2px] text-xs font-semibold cursor-pointer transition-all whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.bgSurface : 'transparent',
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
