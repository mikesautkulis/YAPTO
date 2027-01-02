import React from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  CheckSquare,
  Edit3,
  ExternalLink,
  Info,
  LayoutGrid,
  Plus,
  RotateCw,
  Smartphone,
} from 'lucide-react';
import { AppSettings, ThemeDefinition, ToastOptions } from '../../types';
import {
  pinCustomNativeLauncherShortcut,
  requestAddNativeQuickTile,
} from '../../services/yaptoNativeBridge';
import { isNotificationQuickAddSupported } from '../../utils/notificationQuickAdd';
import { PWAInstallButton } from '../PWAInstallButton';
import { SectionSubheader } from './SettingsPrimitives';

interface QuickAddAndTraySettingsPanelProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  isNativeApk: boolean;
  inEmbeddedFrame: boolean;
  standaloneUrl: string;
  notificationPermission: NotificationPermission | 'unsupported';
  inlineReplySupport: 'supported' | 'actions-only' | 'unsupported';
  isNotificationBusy: boolean;
  notificationError: string | null;
  onToggleNotificationQuickAdd: () => void;
  onRepinNotification: () => void;
  onRetryNotificationPin: () => void;
  onOpenNotificationQuickAdd?: () => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  noBorderTop?: boolean;
}

export const QuickAddAndTraySettingsPanel: React.FC<QuickAddAndTraySettingsPanelProps> = ({
  settings,
  theme,
  onUpdateSettings,
  isNativeApk,
  inEmbeddedFrame,
  standaloneUrl,
  notificationPermission,
  inlineReplySupport,
  isNotificationBusy,
  notificationError,
  onToggleNotificationQuickAdd,
  onRepinNotification,
  onRetryNotificationPin,
  onOpenNotificationQuickAdd,
  onNotify,
  isInstalled,
  isInstallable,
  isIOS,
  noBorderTop = false,
}) => {
  const permissionStatusText =
    notificationPermission === 'granted'
      ? 'Permission: Granted'
      : notificationPermission === 'denied'
        ? isNativeApk
          ? 'Permission: Blocked in Android Settings'
          : 'Permission: Blocked in Browser'
        : notificationPermission === 'default'
          ? 'Permission: Not requested'
          : 'Permission: Unsupported';

  const inlineReplyText =
    inlineReplySupport === 'supported'
      ? isNativeApk
        ? 'Inline Reply: Native Shade'
        : 'Inline Reply: Supported'
      : 'Inline Reply: Opens Compact Capture';

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <SectionSubheader
          noBorderTop={noBorderTop}
          title="Quick Add (+) Behavior"
          icon={<Plus size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <CheckSquare size={12} style={{ color: theme.accent }} />
              <span>todo.txt Position</span>
            </label>
            <div className="grid grid-cols-2 gap-1 text-xs font-semibold">
              {[
                { id: 'top' as const, label: 'Top' },
                { id: 'bottom' as const, label: 'Before done' },
              ].map((opt) => {
                const active = (settings.quickAddTodoPosition ?? 'top') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, quickAddTodoPosition: opt.id })}
                    aria-pressed={active}
                    className="min-h-[38px] px-2 py-1.5 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <Calendar size={12} style={{ color: theme.accent }} />
              <span>Daily Notes Position</span>
            </label>
            <div className="grid grid-cols-2 gap-1 text-xs font-semibold">
              {[
                { id: 'top' as const, label: 'Top' },
                { id: 'bottom' as const, label: 'End' },
              ].map((opt) => {
                const active = (settings.quickAddDailyNotesPosition ?? 'top') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, quickAddDailyNotesPosition: opt.id })
                    }
                    aria-pressed={active}
                    className="min-h-[38px] px-2 py-1.5 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold flex items-center gap-1"
              style={{ color: theme.textSecondary }}
            >
              <Edit3 size={12} style={{ color: theme.accent }} />
              <span>Other Markdown</span>
            </label>
            <div className="grid grid-cols-2 gap-1 text-xs font-semibold">
              {[
                { id: 'bottom' as const, label: 'Bottom' },
                { id: 'top' as const, label: 'Top' },
              ].map((opt) => {
                const active = (settings.quickAddMarkdownPosition ?? 'bottom') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, quickAddMarkdownPosition: opt.id })
                    }
                    aria-pressed={active}
                    className="min-h-[38px] px-2 py-1.5 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.label}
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
              After Submit
            </label>
            <div className="grid grid-cols-2 gap-1 text-xs font-semibold">
              {[
                { val: true, label: 'Auto-close' },
                { val: false, label: 'Keep open' },
              ].map((opt) => {
                const active = (settings.quickAddAutoClose ?? true) === opt.val;
                return (
                  <button
                    key={String(opt.val)}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, quickAddAutoClose: opt.val })}
                    aria-pressed={active}
                    className="min-h-[38px] px-2 py-1.5 rounded-[2px] text-center transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: active ? theme.accent : theme.textPrimary,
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

      <div className="space-y-2.5">
        <SectionSubheader
          title="Notification Tray Capture"
          icon={<Bell size={14} style={{ color: theme.accent }} />}
          rightMeta={
            notificationPermission === 'granted' && settings.notificationQuickAddEnabled
              ? 'Active'
              : undefined
          }
          theme={theme}
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
              Pin a persistent notification for single-line Note &amp; Inbox capture.
            </p>
            <div className="text-[11px]" style={{ color: theme.textSecondary }}>
              <span>{permissionStatusText}</span>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              <span>{inlineReplyText}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isNotificationBusy || !isNotificationQuickAddSupported()}
              onClick={onToggleNotificationQuickAdd}
              className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer disabled:opacity-45 whitespace-nowrap"
              style={
                settings.notificationQuickAddEnabled && notificationPermission === 'granted'
                  ? {
                      backgroundColor: theme.accent,
                      color: theme.accentForeground,
                    }
                  : {
                      backgroundColor: theme.bgSurfaceContainer,
                      color: theme.textPrimary,
                    }
              }
            >
              {settings.notificationQuickAddEnabled && notificationPermission === 'granted' ? (
                <>
                  <Bell size={13} />
                  <span>Pinned</span>
                </>
              ) : (
                <>
                  <BellOff size={13} />
                  <span>Pin Notification</span>
                </>
              )}
            </button>

            {settings.notificationQuickAddEnabled && notificationPermission === 'granted' && (
              <button
                type="button"
                disabled={isNotificationBusy}
                onClick={onRepinNotification}
                aria-label="Re-pin notification"
                title="Refresh tray notification"
                className="min-h-[38px] min-w-[38px] px-2 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                <RotateCw size={13} />
              </button>
            )}

            {onOpenNotificationQuickAdd && (
              <button
                type="button"
                onClick={onOpenNotificationQuickAdd}
                className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
              >
                <Plus size={13} />
                <span>Quick Capture</span>
              </button>
            )}
          </div>
        </div>

        {(notificationError || notificationPermission === 'denied') && (
          <div
            className="pt-2 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-amber-300"
            style={{ borderColor: theme.border }}
          >
            <div className="min-w-0 break-words">
              {notificationError ||
                (inEmbeddedFrame
                  ? 'Notifications are blocked inside embedded preview frames.'
                  : 'Notifications are blocked. Allow Notifications in settings, then tap Retry.')}
            </div>
            {isNotificationQuickAddSupported() &&
              (!inEmbeddedFrame || notificationPermission === 'granted') && (
                <button
                  type="button"
                  disabled={isNotificationBusy}
                  onClick={onRetryNotificationPin}
                  className="min-h-[36px] px-2.5 py-1 rounded-[2px] text-xs font-semibold bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RotateCw size={13} className={isNotificationBusy ? 'animate-spin' : ''} />
                  <span>{isNotificationBusy ? 'Retrying...' : 'Retry'}</span>
                </button>
              )}
          </div>
        )}

        {inEmbeddedFrame && notificationPermission !== 'granted' && (
          <div
            className="pt-2 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
            style={{ borderColor: theme.border, color: theme.textSecondary }}
          >
            <div className="flex items-start gap-2 min-w-0">
              <Info size={13} style={{ color: theme.accent }} className="shrink-0 mt-0.5" />
              <span>
                Browsers block notification prompts in preview frames. Open a standalone tab to pin.
              </span>
            </div>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentForeground,
              }}
            >
              <ExternalLink size={13} />
              <span>Open Standalone Tab</span>
            </a>
          </div>
        )}
      </div>

      {isNativeApk && (
        <div className="space-y-2.5">
          <SectionSubheader
            title="Android Tile & Home Shortcuts"
            icon={<LayoutGrid size={14} style={{ color: theme.accent }} />}
            theme={theme}
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
              Add the Quick Add tile to Quick Settings or pin a Daily Notes home shortcut.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void requestAddNativeQuickTile().then((res) => {
                    if (res.status === 'added') {
                      onNotify?.('Added Quick Add tile to Quick Settings.');
                    } else if (res.status === 'already-added') {
                      onNotify?.('Quick Add tile is already in Quick Settings.');
                    } else {
                      onNotify?.(res.error || 'Could not add Quick Settings tile.');
                    }
                  });
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.accent }}
              >
                <LayoutGrid size={13} />
                <span>Add Quick Settings Tile</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void pinCustomNativeLauncherShortcut({
                    shortcutType: 'daily-notes',
                    shortLabel: 'Daily Notes',
                    longLabel: 'Open Daily Notes',
                  }).then((res) => {
                    if (res.ok) {
                      onNotify?.('Pinned Daily Notes shortcut to home screen');
                    } else {
                      onNotify?.(res.error || 'Could not pin Daily Notes shortcut.');
                    }
                  });
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                <Calendar size={13} />
                <span>Pin Daily Notes Shortcut</span>
              </button>
            </div>
          </div>

          <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
            <strong style={{ color: theme.textPrimary }}>Manual setup:</strong> Swipe down twice,
            tap the pencil icon, and drag Quick Add into active tiles. Lock screen asks to unlock
            first.
          </p>
        </div>
      )}

      <div className="space-y-2.5">
        <SectionSubheader
          title="Install App (PWA)"
          icon={<Smartphone size={14} style={{ color: theme.accent }} />}
          rightMeta={isInstalled ? 'Installed' : undefined}
          theme={theme}
        />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
            {isInstalled
              ? 'Running in standalone app mode with offline cache.'
              : isInstallable || isIOS
                ? 'Install YAPTO to your home screen for offline use.'
                : 'Use your browser Install / Add to Home Screen menu.'}
          </p>
          <PWAInstallButton theme={theme} />
        </div>
      </div>
    </div>
  );
};
