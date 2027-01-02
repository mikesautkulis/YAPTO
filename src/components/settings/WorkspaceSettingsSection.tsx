import React, { useRef } from 'react';
import {
  AppWindow,
  Check,
  Clock,
  FilePlus,
  Folder,
  FolderSync,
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
import { normalizeNewNoteFileExtension } from '../../utils/filePaths';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';

interface WorkspaceSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  isNativeApk: boolean;
  directoryState?: WorkspaceDirectoryState;
  directoryBusy?: boolean;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onPickDirectory?: () => void;
  onGrantDirectoryPermission?: () => void;
  onReloadFromDirectory?: () => void;
  onWriteAllToDirectory?: () => void;
  onUnlinkDirectory?: () => void;
  onOpenVersionHistory?: () => void;
}

export const WorkspaceSettingsSection: React.FC<WorkspaceSettingsSectionProps> = ({
  settings,
  theme,
  isNativeApk,
  directoryState,
  directoryBusy = false,
  onUpdateSettings,
  onPickDirectory,
  onGrantDirectoryPermission,
  onReloadFromDirectory,
  onWriteAllToDirectory,
  onUnlinkDirectory,
  onOpenVersionHistory,
}) => {
  const customPatternInputRef = useRef<HTMLInputElement>(null);
  const activeFormat = settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm';
  const activeExt = normalizeNewNoteFileExtension(settings.newNoteFileExtension);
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
      {/* 1. Notebook Folder (Local Disk) */}
      <div className="space-y-2">
        <SectionSubheader
          noBorderTop
          title="Notebook Folder (Local Disk)"
          icon={<FolderSync size={14} style={{ color: theme.accent }} />}
          rightMeta={
            directoryState?.folderLabel || settings.directoryStorage?.folderLabel || 'Not linked'
          }
          theme={theme}
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
            {isNativeApk
              ? 'Read and write plain .md and .txt files directly in an Android folder.'
              : 'Link a local folder to read and write plain .md and .txt files on disk.'}
          </p>

          {onPickDirectory && (
            <button
              type="button"
              disabled={directoryBusy}
              onClick={onPickDirectory}
              className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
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
              className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums py-1.5 border-y"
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

            <div className="flex flex-wrap items-center gap-1.5">
              {directoryState.status === 'needs-permission' && onGrantDirectoryPermission && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={onGrantDirectoryPermission}
                  className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentForeground,
                  }}
                >
                  <Check size={13} />
                  <span>Grant Permission</span>
                </button>
              )}

              {directoryState.status === 'ready' && onReloadFromDirectory && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={onReloadFromDirectory}
                  className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
                >
                  <RefreshCw size={13} className={directoryBusy ? 'animate-spin' : ''} />
                  <span>Reload</span>
                </button>
              )}

              {directoryState.status === 'ready' && onWriteAllToDirectory && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={onWriteAllToDirectory}
                  className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
                >
                  <Upload size={13} />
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
                  className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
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
                    className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold bg-red-500/12 text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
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
      <div className="space-y-2">
        <SectionSubheader
          title="Core Document Paths"
          rightMeta="Relative to notebook folder"
          theme={theme}
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                className="w-full min-h-[38px] px-2.5 py-1 rounded-[2px] border text-xs outline-none"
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

      {/* 3. New Note Creation (+) */}
      <div className="space-y-2">
        <SectionSubheader
          title="New Note Creation (+)"
          icon={<FilePlus size={14} style={{ color: theme.accent }} />}
          rightMeta={generateFormattedFilename(activeFormat, activeExt)}
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
          <SettingNativeSelect
            label="Filename Preset"
            mutedLabel
            compact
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
              className="text-[11px] font-semibold block truncate"
              style={{ color: theme.textSecondary }}
            >
              Custom Pattern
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
              className="w-full min-h-[36px] px-2.5 py-1 rounded-[2px] border text-xs font-mono outline-none"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              Extension
            </label>
            <div className="grid grid-cols-2 gap-1 text-xs font-semibold">
              {[
                { id: '.md' as const, label: '.md', desc: 'Markdown note' },
                { id: '.txt' as const, label: '.txt', desc: 'Plain text note' },
              ].map((ext) => {
                const isSelected = activeExt === ext.id;
                return (
                  <button
                    key={ext.id}
                    type="button"
                    title={ext.desc}
                    aria-label={`${ext.label} (${ext.desc})`}
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        newNoteFileExtension: ext.id,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[36px] px-2 py-1 rounded-[2px] text-center font-mono transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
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
            <div className="grid grid-cols-2 gap-1 text-xs font-semibold">
              {[
                {
                  id: 'dialog' as const,
                  label: 'Dialog',
                },
                {
                  id: 'instant' as const,
                  label: 'Instant',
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
                    className="min-h-[36px] px-2 py-1 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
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

      {/* 4. Offline Templates, Assets & Snapshots */}
      <div className="space-y-2.5">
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
              className="w-full min-h-[38px] px-2.5 py-1 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
            <p className="text-[10px]" style={{ color: theme.textSecondary }}>
              Store New Note templates here or under <code>Snippets</code> for cursor inserts.
            </p>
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
              className="w-full min-h-[38px] px-2.5 py-1 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-5 gap-y-2 items-center">
          <SettingSwitchRow
            noBorderTop
            label="Offline Local Version Snapshots"
            description="Save local revision checkpoints in .yapto/snapshots/."
            icon={<Clock size={14} style={{ color: theme.accent }} />}
            checked={settings.snapshotsEnabled !== false}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                snapshotsEnabled: settings.snapshotsEnabled === false,
              })
            }
            theme={theme}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {settings.snapshotsEnabled !== false && (
              <SettingNativeSelect
                layout="row"
                compact
                label="Max Snapshots"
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
                selectWidthClass="w-36 shrink-0"
                className="flex-1 min-w-[200px]"
              />
            )}

            {onOpenVersionHistory && (
              <button
                type="button"
                onClick={onOpenVersionHistory}
                className="min-h-[36px] px-3 py-1 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.accent,
                }}
              >
                <Clock size={13} />
                <span>Version Snapshots</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 5. Startup Launch Screen */}
      <div className="space-y-2">
        <SectionSubheader
          title="Startup Launch Screen"
          icon={<AppWindow size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />
        <SettingNativeSelect
          layout="row"
          compact
          label="Default Screen on Launch"
          description="Initial workspace screen opened when YAPTO starts."
          value={activeLaunchView}
          options={[
            { value: 'today', label: 'Today' },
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
