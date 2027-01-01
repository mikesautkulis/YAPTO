import React from 'react';
import { Archive, Cloud, Download, Upload } from 'lucide-react';
import { NoteFile, ThemeDefinition } from '../../types';
import { StorageService } from '../../services/storageService';
import { exportAllNotesZip } from '../../utils/exportUtils';
import { SectionSubheader } from './SettingsPrimitives';

interface SyncAndBackupSettingsSectionProps {
  theme: ThemeDefinition;
  notes: NoteFile[];
  syncStatusText?: string;
  onOpenCloudModal: () => void;
  onOpenSetupGuide?: () => void;
  onRestoreNotes?: (nextNotes: NoteFile[], summaryText: string) => void;
  restoreInputRef: React.RefObject<HTMLInputElement | null>;
  isParsingRestore: boolean;
  restoreError: string | null;
  onBackupFileSelected: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const SyncAndBackupSettingsSection: React.FC<SyncAndBackupSettingsSectionProps> = ({
  theme,
  notes,
  syncStatusText,
  onOpenCloudModal,
  onOpenSetupGuide,
  onRestoreNotes,
  restoreInputRef,
  isParsingRestore,
  restoreError,
  onBackupFileSelected,
}) => {
  return (
    <div className="space-y-6">
      {/* GitHub Sync */}
      <div className="space-y-2.5">
        <SectionSubheader
          noBorderTop
          title="GitHub Repository Sync"
          icon={<Cloud size={14} style={{ color: theme.accent }} />}
          rightMeta={syncStatusText}
          theme={theme}
        />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
            Sync your plain-text workspace with a GitHub repository, including conflict handling.
          </p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenSetupGuide && (
              <button
                type="button"
                onClick={onOpenSetupGuide}
                className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                Publish Guide
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCloudModal}
              className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 hover:brightness-110"
              style={{
                backgroundColor: theme.accentTonal,
                color: theme.accent,
              }}
            >
              Configure GitHub Sync
            </button>
          </div>
        </div>
      </div>

      {/* Backup, Export & Restore */}
      <div className="space-y-2.5">
        <SectionSubheader
          title="Local Export & Restore"
          icon={<Download size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />
        <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
          Download a portable <span className="font-semibold">.zip</span> folder archive or{' '}
          <span className="font-semibold">.json</span> snapshot, or restore from a previous backup.
        </p>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          onChange={onBackupFileSelected}
          className="hidden"
        />

        <div className="flex flex-col sm:flex-row flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportAllNotesZip(notes)}
            className="min-h-[44px] flex-1 min-w-[160px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: theme.accentTonal,
              color: theme.accent,
            }}
          >
            <Archive size={15} />
            <span>Export Archive (.zip)</span>
          </button>

          <button
            type="button"
            onClick={() => StorageService.exportAllNotesJson(notes)}
            className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer hover:brightness-110 whitespace-nowrap"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
          >
            <Download size={15} />
            <span>Export Snapshot (.json)</span>
          </button>

          {onRestoreNotes && (
            <button
              type="button"
              disabled={isParsingRestore}
              onClick={() => restoreInputRef.current?.click()}
              className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
              style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
            >
              <Upload size={15} />
              <span>{isParsingRestore ? 'Reading...' : 'Import (.zip / .json)'}</span>
            </button>
          )}
        </div>

        {restoreError && (
          <div className="pt-1 text-xs text-red-400 font-medium">{restoreError}</div>
        )}
      </div>
    </div>
  );
};
