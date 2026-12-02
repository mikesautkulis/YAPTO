import React, { useRef } from 'react';
import {
  AppWindow,
  Check,
  Clock,
  FilePlus,
  Folder,
  FolderSync,
  Link2,
  Paperclip,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { AppSettings, LaunchView, ThemeDefinition } from '../../types';
import { WorkspaceDirectoryState } from '../../services/directoryStorageService';
import {
  NEW_NOTE_FILENAME_FORMAT_OPTIONS,
  generateFormattedFilename,
} from '../../utils/filenameFormatter';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

interface WorkspaceSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  isNativeApk: boolean;
  directoryState?: WorkspaceDirectoryState;
  directoryBusy?: boolean;
  brokenLinkCount?: number;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onPickDirectory?: () => void;
  onGrantDirectoryPermission?: () => void;
  onReloadFromDirectory?: () => void;
  onWriteAllToDirectory?: () => void;
  onUnlinkDirectory?: () => void;
  onOpenVersionHistory?: () => void;
  onOpenLinkHealth?: () => void;
}

export const WorkspaceSettingsSection: React.FC<WorkspaceSettingsSectionProps> = ({
  settings,
  theme,
  isNativeApk,
  directoryState,
  directoryBusy = false,
  brokenLinkCount = 0,
  onUpdateSettings,
  onPickDirectory,
  onGrantDirectoryPermission,
  onReloadFromDirectory,
  onWriteAllToDirectory,
  onUnlinkDirectory,
  onOpenVersionHistory,
  onOpenLinkHealth,
}) => {
  const customPatternInputRef = useRef<HTMLInputElement>(null);
  const activeFormat = settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm';
  const activeExt = settings.newNoteFileExtension || '.md';
  const activeCreationMode = settings.newNoteCreationMode || 'dialog';
  const activeLaunchView: LaunchView = settings.defaultLaunchView || 'todo';

  const matchesFormatPreset = NEW_NOTE_FILENAME_FORMAT_OPTIONS.some(
    (opt) => opt.id === activeFormat
  );
  const formatSelectValue = matchesFormatPreset ? activeFormat : '__custom__';
  const formatSelectOptions = [
    ...NEW_NOTE_FILENAME_FORMAT_OPTIONS.map((opt) => ({
      value: opt.id,
      label: `${opt.label} (${opt.description})`,
    })),
    {
      value: '__custom__',
      label: matchesFormatPreset ? 'Custom Pattern...' : `Custom (${activeFormat})`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* 1. Local Notebook Folder (Zero AppData) */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <FolderSync size={14} style={{ color: theme.accent }} />
              <span>Notebook Folder (Local Disk)</span>
            </div>
            <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
              {isNativeApk
                ? 'Read and write plain .md and .txt files directly in an Android folder.'
                : 'Link a local folder to read and write plain .md and .txt files directly on disk.'}
            </p>
          </div>

          {onPickDirectory && (
            <button
              type="button"
              disabled={directoryBusy}
              onClick={onPickDirectory}
              className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              style={{
                backgroundColor: theme.accentTonal,
                color: theme.accent,
              }}
            >
              {directoryState?.folderLabel ? 'Change Folder' : 'Choose Folder'}
            </button>
          )}
        </div>

        {directoryState && (
          <div className="space-y-2">
            <div
              className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums py-2 border-y"
              style={{ borderColor: theme.border, color: theme.textSecondary }}
            >
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <Folder size={13} style={{ color: theme.accent }} className="shrink-0" />
                <span className="truncate font-semibold" style={{ color: theme.textPrimary }}>
                  {directoryState.folderLabel ||
                    settings.directoryStorage?.folderLabel ||
                    'No Folder Linked'}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  style={{
                    color:
                      directoryState.status === 'ready'
                        ? theme.accent
                        : directoryState.status === 'memory'
                          ? '#38bdf8'
                          : '#fbbf24',
                  }}
                >
                  {directoryState.status === 'ready'
                    ? 'Ready'
                    : directoryState.status === 'needs-permission'
                      ? 'Permission Needed'
                      : directoryState.status === 'memory'
                        ? 'Temporary Memory'
                        : directoryState.status === 'unsupported'
                          ? 'Picker Unavailable'
                          : 'Not Linked'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {directoryState.backend && (
                  <span className="uppercase tracking-wide">
                    {directoryState.backend === 'saf'
                      ? 'Android SAF'
                      : directoryState.backend === 'fsa'
                        ? 'Browser Folder'
                        : 'Memory'}
                  </span>
                )}
                {typeof settings.directoryStorage?.lastFileCount === 'number' && (
                  <>
                    {directoryState.backend && <span aria-hidden="true">·</span>}
                    <span>{settings.directoryStorage.lastFileCount} files</span>
                  </>
                )}
                {settings.directoryStorage?.lastSynced && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(settings.directoryStorage.lastSynced).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {directoryState.status === 'needs-permission' && onGrantDirectoryPermission && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={onGrantDirectoryPermission}
                  className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.type === 'dark' ? '#000000' : '#ffffff',
                  }}
                >
                  <Check size={14} />
                  <span>Grant Permission</span>
                </button>
              )}

              {directoryState.status === 'ready' && onReloadFromDirectory && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={onReloadFromDirectory}
                  className="min-h-[44px] px-3 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
                >
                  <RefreshCw size={14} className={directoryBusy ? 'animate-spin' : ''} />
                  <span>Reload</span>
                </button>
              )}

              {directoryState.status === 'ready' && onWriteAllToDirectory && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={onWriteAllToDirectory}
                  className="min-h-[44px] px-3 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
                >
                  <Upload size={14} />
                  <span>Write All</span>
                </button>
              )}

              {directoryState.status === 'ready' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      directoryStorage: {
                        enabled: true,
                        backend: directoryState.backend || undefined,
                        folderLabel:
                          directoryState.folderLabel ||
                          settings.directoryStorage?.folderLabel ||
                          'Notebook Folder',
                        autoSync: !(settings.directoryStorage?.autoSync ?? true),
                        lastSynced: settings.directoryStorage?.lastSynced,
                        lastFileCount: settings.directoryStorage?.lastFileCount,
                      },
                    })
                  }
                  className="min-h-[44px] px-3 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  style={{
                    backgroundColor:
                      (settings.directoryStorage?.autoSync ?? true)
                        ? theme.accentTonal
                        : theme.bgSurfaceContainer,
                    color:
                      (settings.directoryStorage?.autoSync ?? true)
                        ? theme.accent
                        : theme.textSecondary,
                  }}
                >
                  Auto-Write: {(settings.directoryStorage?.autoSync ?? true) ? 'On' : 'Off'}
                </button>
              )}

              {(directoryState.status === 'ready' ||
                directoryState.status === 'needs-permission' ||
                directoryState.status === 'memory') &&
                onUnlinkDirectory && (
                  <button
                    type="button"
                    disabled={directoryBusy}
                    onClick={onUnlinkDirectory}
                    className="min-h-[44px] px-3 py-2 rounded-[2px] text-xs font-semibold bg-red-500/12 text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    Unlink
                  </button>
                )}
            </div>
          </div>
        )}

        {directoryState?.error && (
          <div className="text-xs text-red-400 font-medium">{directoryState.error}</div>
        )}
      </div>

      {/* 2. Core Document Paths */}
      <div className="space-y-2.5">
        <SectionSubheader
          title="Core Document Paths"
          rightMeta="Relative to notebook folder"
          theme={theme}
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            {
              label: 'Tasks (todo.txt)',
              value: settings.todoFilePath ?? 'todo.txt',
              fallback: 'todo.txt',
              key: 'todoFilePath' as const,
            },
            {
              label: 'Archive (done.txt)',
              value: settings.doneFilePath ?? 'done.txt',
              fallback: 'done.txt',
              key: 'doneFilePath' as const,
            },
            {
              label: 'Daily Notes',
              value: settings.dailyNotesFileName || 'daily-notes.md',
              fallback: 'daily-notes.md',
              key: 'dailyNotesFileName' as const,
            },
          ].map((item) => (
            <div key={item.key} className="space-y-1">
              <label
                className="text-[11px] font-semibold block"
                style={{ color: theme.textSecondary }}
              >
                {item.label}
              </label>
              <input
                type="text"
                value={item.value}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    [item.key]: e.target.value.trim() || item.fallback,
                  })
                }
                placeholder={item.fallback}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-[2px] border text-xs outline-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 3. New Note Naming & Action */}
      <div className="space-y-3">
        <SectionSubheader
          title="New Note Creation (+)"
          icon={<FilePlus size={14} style={{ color: theme.accent }} />}
          rightMeta={generateFormattedFilename(activeFormat, activeExt)}
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
          <SettingNativeSelect
            label="Filename Pattern Preset"
            mutedLabel
            value={formatSelectValue}
            options={formatSelectOptions}
            onChange={(val) => {
              if (val === '__custom__') {
                customPatternInputRef.current?.focus();
                return;
              }
              onUpdateSettings({
                ...settings,
                newNoteFilenameFormat: val,
              });
            }}
            theme={theme}
          />

          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              Custom Pattern (YYYY, MM, DD, HH, mm, ss)
            </label>
            <input
              ref={customPatternInputRef}
              type="text"
              value={activeFormat}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  newNoteFilenameFormat: e.target.value,
                })
              }
              placeholder="YYYY-MM-DD_HH-mm"
              className="w-full min-h-[44px] px-3 py-1.5 rounded-[2px] border text-xs font-mono outline-none"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              File Extension
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                { id: '.md' as const, label: '.md (Markdown)' },
                { id: '.txt' as const, label: '.txt (Plain)' },
              ].map((ext) => {
                const isSelected = activeExt === ext.id;
                return (
                  <button
                    key={ext.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        newNoteFileExtension: ext.id,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[44px] px-2.5 py-2 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {ext.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              Creation Flow
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                {
                  id: 'dialog' as const,
                  label: 'Prompt Dialog',
                },
                {
                  id: 'instant' as const,
                  label: 'Instant 1-Click',
                },
              ].map((mode) => {
                const isSelected = activeCreationMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        newNoteCreationMode: mode.id,
                      })
                    }
                    aria-pressed={isSelected}
                    title={
                      mode.id === 'dialog'
                        ? 'Edit title & template before creating'
                        : 'Create file immediately and edit'
                    }
                    className="min-h-[44px] px-2.5 py-2 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Offline Templates, Assets & Version Snapshots */}
      <div className="pt-3.5 border-t space-y-3" style={{ borderColor: theme.border }}>
        <SectionSubheader
          title="Offline Templates, Assets & Snapshots"
          icon={<Clock size={14} style={{ color: theme.accent }} />}
          rightMeta=".yapto/snapshots"
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <Folder size={12} style={{ color: theme.accent }} />
              <span>Templates Folder</span>
            </label>
            <input
              type="text"
              value={settings.templatesFolderPath || '/Templates'}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  templatesFolderPath: e.target.value || '/Templates',
                })
              }
              placeholder="/Templates"
              className="w-full min-h-[42px] px-3 py-1.5 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <Paperclip size={12} style={{ color: theme.accent }} />
              <span>Local Assets Folder</span>
            </label>
            <input
              type="text"
              value={settings.assetsFolderPath || '/assets'}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  assetsFolderPath: e.target.value || '/assets',
                })
              }
              placeholder="/assets"
              className="w-full min-h-[42px] px-3 py-1.5 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>
        </div>

        <SettingSwitchRow
          label="Offline Local Version Snapshots"
          description="Save automatic & manual revision checkpoints inside .yapto/snapshots/ in your workspace folder."
          icon={<Clock size={15} style={{ color: theme.accent }} />}
          checked={settings.snapshotsEnabled !== false}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              snapshotsEnabled: settings.snapshotsEnabled === false,
            })
          }
          theme={theme}
        />

        {settings.snapshotsEnabled !== false && (
          <SettingNativeSelect
            layout="row"
            label="Max Snapshots Per Note"
            description="Older automatic snapshots prune automatically once this limit is reached."
            value={String(settings.maxSnapshotsPerNote ?? 25)}
            options={[
              { value: '10', label: '10 revisions' },
              { value: '25', label: '25 revisions (Default)' },
              { value: '50', label: '50 revisions' },
              { value: '100', label: '100 revisions' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                maxSnapshotsPerNote: Number.parseInt(val, 10) || 25,
              })
            }
            theme={theme}
          />
        )}

        {(onOpenVersionHistory || onOpenLinkHealth) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onOpenVersionHistory && (
              <button
                type="button"
                onClick={onOpenVersionHistory}
                className="min-h-[40px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.accent,
                }}
              >
                <Clock size={14} />
                <span>Open Version Snapshots</span>
              </button>
            )}
            {onOpenLinkHealth && (
              <button
                type="button"
                onClick={onOpenLinkHealth}
                className="min-h-[40px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer"
                style={{
                  backgroundColor:
                    brokenLinkCount > 0 ? 'rgba(245, 158, 11, 0.14)' : theme.bgSurfaceContainer,
                  color: brokenLinkCount > 0 ? '#f59e0b' : theme.textPrimary,
                }}
              >
                <Link2 size={14} />
                <span>
                  {brokenLinkCount > 0
                    ? `Link Integrity (${brokenLinkCount} broken)`
                    : 'Check Offline Link Integrity'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 5. Startup View */}
      <div className="pt-3.5 border-t" style={{ borderColor: theme.border }}>
        <SettingNativeSelect
          layout="row"
          label="Default Screen on Launch"
          description="Initial view opened when YAPTO starts."
          icon={<AppWindow size={14} style={{ color: theme.accent }} />}
          value={activeLaunchView}
          options={[
            { value: 'todo', label: 'todo.txt' },
            { value: 'daily-notes', label: 'Daily Notes' },
            { value: 'files', label: 'Files' },
            { value: 'last-opened', label: 'Last Opened' },
          ]}
          onChange={(val) =>
            onUpdateSettings({
              ...settings,
              defaultLaunchView: val as LaunchView,
            })
          }
          theme={theme}
        />
      </div>
    </div>
  );
};
