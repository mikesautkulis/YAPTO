import React from 'react';
import {
  Clock,
  FileDown,
  FolderOpen,
  HardDrive,
  Info,
  Keyboard,
  Layers,
  Maximize2,
  Minimize2,
  Monitor,
  Settings,
  Smartphone,
} from 'lucide-react';
import { AppTab, ThemeDefinition } from '../../types';
import { getPrimaryShortcutDisplay } from '../../utils/keyboardShortcuts';

interface WorkspaceOverflowMenuProps {
  variant: 'desktop' | 'mobile';
  theme: ThemeDefinition;
  currentNoteId: string;
  isPhoneFrame?: boolean;
  onClose: () => void;
  onOpenFileInfo: () => void;
  onOpenExport: () => void;
  onOpenDiskFile: () => void;
  onTabChange: (tab: AppTab) => void;
  onOpenVersionHistory?: (noteId?: string) => void;
  onOpenQuickSwitcher?: () => void;
  onSwitchMode?: () => void;
  onTogglePhoneFrame?: () => void;
  onOpenKeyboardShortcuts?: () => void;
}

export const WorkspaceOverflowMenu: React.FC<WorkspaceOverflowMenuProps> = ({
  variant,
  theme,
  currentNoteId,
  isPhoneFrame = false,
  onClose,
  onOpenFileInfo,
  onOpenExport,
  onOpenDiskFile,
  onTabChange,
  onOpenVersionHistory,
  onOpenQuickSwitcher,
  onSwitchMode,
  onTogglePhoneFrame,
  onOpenKeyboardShortcuts,
}) => {
  const isDesktop = variant === 'desktop';
  const itemClass = isDesktop
    ? 'w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer'
    : 'w-full text-left px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2 cursor-pointer';

  return (
    <div
      className={
        isDesktop
          ? 'absolute right-0 top-8 w-52 rounded-[2px] py-1 border z-50 text-xs font-medium'
          : 'absolute right-0 top-10 w-48 rounded-[2px] p-1 border z-50 text-xs font-medium space-y-0.5'
      }
      style={{
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
    >
      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenFileInfo();
        }}
        className={itemClass}
      >
        <Info size={14} />
        <span>File Info</span>
      </button>

      {onOpenVersionHistory && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenVersionHistory(currentNoteId);
          }}
          className={itemClass}
        >
          <Clock size={14} />
          <span>Version Snapshots</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenExport();
        }}
        className={itemClass}
      >
        <FileDown size={14} />
        <span>Export (HTML / PDF)</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenDiskFile();
        }}
        className={itemClass}
      >
        {isDesktop ? <FolderOpen size={14} /> : <HardDrive size={14} />}
        <span>{isDesktop ? 'Open from Local Disk' : 'Open from Disk'}</span>
      </button>

      {!isDesktop && onOpenQuickSwitcher && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenQuickSwitcher();
          }}
          className={itemClass}
        >
          <Layers size={14} />
          <span>Fast Switcher</span>
        </button>
      )}

      {onSwitchMode && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onSwitchMode();
          }}
          className={itemClass}
        >
          {isDesktop ? <Smartphone size={14} /> : <Monitor size={14} />}
          <span>{isDesktop ? 'Android View' : 'Desktop View'}</span>
        </button>
      )}

      {!isDesktop && onTogglePhoneFrame && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onTogglePhoneFrame();
          }}
          className={itemClass}
        >
          {isPhoneFrame ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
          <span>{isPhoneFrame ? 'Expand Screen' : 'Phone Frame'}</span>
        </button>
      )}

      {isDesktop && onOpenKeyboardShortcuts && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenKeyboardShortcuts();
          }}
          className="w-full text-left px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Keyboard size={14} />
            <span>Keyboard Shortcuts</span>
          </span>
          <span className="text-[10px] opacity-60 font-mono">
            {getPrimaryShortcutDisplay('keyboardShortcuts')}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onClose();
          onTabChange('settings');
        }}
        className={itemClass}
      >
        <Settings size={14} />
        <span>{isDesktop ? 'Settings & Preferences' : 'Settings'}</span>
      </button>
    </div>
  );
};
