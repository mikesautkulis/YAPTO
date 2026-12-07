import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FolderCheck,
  FolderOpen,
  HardDrive,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { WorkspaceDirectoryState } from '../services/directoryStorageService';
import { ThemeDefinition } from '../types';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { isEmbeddedPreviewFrame } from '../utils/notificationQuickAdd';
import { BrandMark } from './BrandMark';

interface DirectorySetupPromptProps {
  directoryState: WorkspaceDirectoryState;
  theme: ThemeDefinition;
  busy?: boolean;
  onPickFolder: () => void;
  onGrantStoredPermission: () => void;
  onRetryCheck?: () => void;
  onUnlinkStoredFolder?: () => void;
  onUseMemorySession?: () => void;
  onOpenSettings?: () => void;
}

export const DirectorySetupPrompt: React.FC<DirectorySetupPromptProps> = ({
  directoryState,
  theme,
  busy = false,
  onPickFolder,
  onGrantStoredPermission,
  onRetryCheck,
  onUnlinkStoredFolder,
  onUseMemorySession,
  onOpenSettings,
}) => {
  const isNative = isNativeAndroidApp();
  const embeddedFrame = !isNative && isEmbeddedPreviewFrame();
  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  const isChecking = directoryState.status === 'checking';
  const isNeedsPermission = directoryState.status === 'needs-permission';
  const isUnsupported = directoryState.status === 'unsupported';

  const [showCheckingCard, setShowCheckingCard] = useState(false);
  const [showSlowRetry, setShowSlowRetry] = useState(false);

  useEffect(() => {
    if (!isChecking) {
      setShowCheckingCard(false);
      setShowSlowRetry(false);
      return;
    }
    const cardTimer = setTimeout(() => setShowCheckingCard(true), 250);
    const retryTimer = setTimeout(() => setShowSlowRetry(true), 2000);
    return () => {
      clearTimeout(cardTimer);
      clearTimeout(retryTimer);
    };
  }, [isChecking]);

  if (isChecking && !showCheckingCard) {
    return (
      <div
        className="flex-1 flex flex-col overflow-hidden"
        style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
      />
    );
  }

  return (
    <div
      className="flex-1 flex flex-col items-center justify-center px-5 py-8 overflow-y-auto select-none"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      <div
        className="w-full max-w-lg rounded-[2px] p-5 sm:p-6 border space-y-4"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <div className="flex items-start gap-3.5">
          <div
            className="w-11 h-11 rounded-[2px] border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            {isChecking ? (
              <RefreshCw size={20} className="animate-spin" style={{ color: theme.accent }} />
            ) : isNeedsPermission ? (
              <FolderCheck size={20} style={{ color: theme.accent }} />
            ) : (
              <BrandMark size={26} accentColor={theme.accent} />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-base font-bold tracking-tight leading-snug">
              {isChecking
                ? 'Checking notebook folder...'
                : isNeedsPermission
                  ? 'Grant Folder Access'
                  : isUnsupported
                    ? 'Browser Folder Picker Unavailable'
                    : 'Choose Your Notebook Folder'}
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
              {isChecking
                ? 'Verifying access to your user-chosen plain-text directory.'
                : isNeedsPermission
                  ? `${isNative ? 'Android' : 'Your browser'} requires permission confirmation to read and write "${directoryState.folderLabel || 'your notebook folder'}".`
                  : isUnsupported
                    ? 'This browser does not expose local folder access (File System Access API). Use a Chromium browser in a standalone tab, or work in temporary memory without saving to AppData.'
                    : isNative
                      ? 'YAPTO stores zero notes in hidden AppData. Pick a real folder on your phone (e.g. Documents/YAPTO or a Syncthing folder) to read and write .md and .txt files directly.'
                      : 'YAPTO stores zero notes in hidden browser AppData. Pick a real folder on your device to read and write .md and .txt files directly.'}
            </p>
          </div>
        </div>

        <div
          className="px-3 py-2 rounded-[2px] border flex items-center gap-2.5 text-xs"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
            color: theme.textSecondary,
          }}
        >
          <ShieldCheck size={15} className="text-emerald-400 shrink-0" />
          <span>
            Zero AppData file storage: files remain standard plain text directly inside your chosen
            directory and stay accessible to other apps and Syncthing.
          </span>
        </div>

        {directoryState.error && (
          <div className="p-3 rounded-[2px] border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300 flex items-start gap-2 leading-relaxed">
            <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
            <span>{directoryState.error}</span>
          </div>
        )}

        {embeddedFrame && (
          <div
            className="p-3.5 rounded-[2px] border space-y-2.5"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.accent,
            }}
          >
            <div className="text-xs font-semibold">Embedded Preview Frame Detected</div>
            <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
              Browsers restrict <code className="font-mono">showDirectoryPicker</code> inside
              cross-origin iframes. Open YAPTO in a standalone tab to pick a real folder on disk, or
              start a temporary in-memory session below.
            </p>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-4 py-2 rounded-[2px] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentForeground,
              }}
            >
              <ExternalLink size={14} />
              <span>Open in Standalone Tab</span>
            </a>
          </div>
        )}

        {isChecking && showSlowRetry && onRetryCheck && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onRetryCheck}
              className="min-h-[40px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              <RefreshCw size={14} />
              <span>Retry Folder Check</span>
            </button>
          </div>
        )}

        {!isChecking && (
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 pt-1">
            {isNeedsPermission && (
              <button
                type="button"
                disabled={busy}
                onClick={onGrantStoredPermission}
                className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                <FolderCheck size={15} />
                <span>Grant Access to {directoryState.folderLabel || 'Folder'}</span>
              </button>
            )}

            {!isUnsupported && (
              <button
                type="button"
                disabled={busy}
                onClick={onPickFolder}
                className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                style={
                  isNeedsPermission
                    ? {
                        backgroundColor: theme.bgSurfaceContainer,
                        color: theme.textPrimary,
                      }
                    : {
                        backgroundColor: theme.accent,
                        color: theme.accentForeground,
                      }
                }
              >
                <FolderOpen size={15} />
                <span>
                  {busy
                    ? 'Opening...'
                    : isNeedsPermission
                      ? 'Choose Different Folder'
                      : isNative
                        ? 'Choose Device Folder'
                        : 'Choose Notebook Folder'}
                </span>
              </button>
            )}

            {!isNative && onUseMemorySession && (
              <button
                type="button"
                disabled={busy}
                onClick={onUseMemorySession}
                className="min-h-[44px] px-4 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer"
                style={{
                  backgroundColor: isUnsupported ? theme.accent : theme.bgSurfaceContainer,
                  color: isUnsupported ? theme.accentForeground : theme.textPrimary,
                }}
              >
                <HardDrive size={14} />
                <span>Use Temporary Memory (Zero AppData)</span>
              </button>
            )}

            {isNeedsPermission && onUnlinkStoredFolder && (
              <button
                type="button"
                disabled={busy}
                onClick={onUnlinkStoredFolder}
                className="min-h-[40px] px-3 py-2 rounded-[2px] text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
              >
                Unlink Folder
              </button>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[40px] px-3 py-2 rounded-[2px] text-xs font-medium hover:underline cursor-pointer sm:ml-auto"
                style={{ color: theme.textSecondary }}
              >
                Settings
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
