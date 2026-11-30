import React from 'react';
import { AppWindow, Check, FilePlus, Folder, FolderSync, RefreshCw, Upload } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../../types';
import { WorkspaceDirectoryState } from '../../services/directoryStorageService';
import {
  NEW_NOTE_FILENAME_FORMAT_OPTIONS,
  generateFormattedFilename,
} from '../../utils/filenameFormatter';
import { SectionSubheader } from './SettingsPrimitives';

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
}) => {
  const activeFormat = settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm';
  const activeExt = settings.newNoteFileExtension || '.md';
  const activeCreationMode = settings.newNoteCreationMode || 'dialog';
  const activeLaunchView = settings.defaultLaunchView || 'todo';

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
              className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border hover:opacity-90 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              style={{
                borderColor: theme.accent,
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
              className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums py-2 border-y"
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
                    <span>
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
                  className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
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
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{ borderColor: theme.border, color: theme.textPrimary }}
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
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{ borderColor: theme.border, color: theme.accent }}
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
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  style={{
                    borderColor:
                      (settings.directoryStorage?.autoSync ?? true) ? theme.accent : theme.border,
                    backgroundColor:
                      (settings.directoryStorage?.autoSync ?? true)
                        ? theme.accentTonal
                        : 'transparent',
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
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border border-red-500/35 text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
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
              <label className="text-[11px] font-semibold block" style={{ color: theme.textSecondary }}>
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
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border text-xs outline-none font-mono"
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

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
          {NEW_NOTE_FILENAME_FORMAT_OPTIONS.map((opt) => {
            const isSelected = activeFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    newNoteFilenameFormat: opt.id,
                  })
                }
                aria-pressed={isSelected}
                className="min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer"
                style={{
                  backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: isSelected ? theme.accent : theme.border,
                  color: isSelected ? theme.accent : theme.textPrimary,
                }}
              >
                <div className="font-semibold truncate">{opt.label}</div>
                <div className="text-[10px] font-mono opacity-75 truncate mt-0.5">
                  {opt.description}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold block" style={{ color: theme.textSecondary }}>
              Custom Pattern (YYYY, MM, DD, HH, mm, ss)
            </label>
            <input
              type="text"
              value={activeFormat}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  newNoteFilenameFormat: e.target.value,
                })
              }
              placeholder="YYYY-MM-DD_HH-mm"
              className="w-full min-h-[44px] px-3 py-1.5 rounded-xl border text-xs outline-none font-mono"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold block" style={{ color: theme.textSecondary }}>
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
                    className="min-h-[44px] px-2.5 py-2 rounded-xl border text-center transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      borderColor: isSelected ? theme.accent : theme.border,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {ext.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
          {[
            {
              id: 'dialog' as const,
              label: 'Prompt with Dialog',
              desc: 'Edit title & template before creating',
            },
            {
              id: 'instant' as const,
              label: 'Instant 1-Click Note',
              desc: 'Create file immediately and edit',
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
                className="min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer"
                style={{
                  backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: isSelected ? theme.accent : theme.border,
                  color: isSelected ? theme.accent : theme.textPrimary,
                }}
              >
                <div className="truncate">{mode.label}</div>
                <div className="text-[10px] opacity-75 font-normal truncate mt-0.5">
                  {mode.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Startup View */}
      <div className="space-y-2">
        <SectionSubheader
          title="Default Screen on Launch"
          icon={<AppWindow size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs font-semibold">
          {[
            { id: 'todo' as const, label: 'todo.txt' },
            { id: 'daily-notes' as const, label: 'Daily Notes' },
            { id: 'files' as const, label: 'Files' },
            { id: 'last-opened' as const, label: 'Last Opened' },
          ].map((opt) => {
            const isSelected = activeLaunchView === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    defaultLaunchView: opt.id,
                  })
                }
                aria-pressed={isSelected}
                className="min-h-[44px] px-2.5 py-2 rounded-xl border text-center transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                  borderColor: isSelected ? theme.accent : theme.border,
                  color: isSelected ? theme.accent : theme.textPrimary,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
