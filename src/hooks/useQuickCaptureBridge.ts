import { useEffect, MutableRefObject } from 'react';
import { AppSettings } from '../types';
import {
  PendingQuickAddCapture,
  PendingReminderAction,
  drainPendingReminderActions,
  drainQuickAddCaptures,
  ensureQuickAddNotificationPinnedIfMissing,
  subscribeToDailyReminderEvents,
  subscribeToNotesUpdatedBroadcast,
  subscribeToQuickAddCaptureEvents,
} from '../utils/notificationQuickAdd';
import {
  consumeNativeLaunchCapture,
  drainPendingNativeWidgetActions,
  NativeWidgetOpenItemPayload,
  subscribeNativeQuickAddEvents,
  YaptoShortcutLaunch,
} from '../services/yaptoNativeBridge';
import type { PendingWidgetAction } from '../utils/todayWidget';
import {
  IncomingSharePayload,
  parseShareTargetSearchParams,
  stripShareTargetSearchParams,
} from '../utils/shareCapture';

interface UseQuickCaptureBridgeOptions {
  directoryStatus: string;
  directoryStatusRef: MutableRefObject<string>;
  settingsRef: MutableRefObject<AppSettings>;
  notificationQuickAddEnabled?: boolean;
  pendingLaunchReminderLineRef: MutableRefObject<number | null>;
  pendingLaunchShortcutActionRef: MutableRefObject<YaptoShortcutLaunch | null>;
  pendingLaunchWidgetItemRef?: MutableRefObject<NativeWidgetOpenItemPayload | null>;
  applyQuickAddCaptures: (captures: PendingQuickAddCapture[]) => void;
  applyPendingReminderActions: (actions: PendingReminderAction[]) => void;
  applyPendingWidgetActions?: (actions: PendingWidgetAction[]) => void;
  openDailyNotesAtLine: (lineIndex: number) => void;
  openWidgetItem?: (payload: NativeWidgetOpenItemPayload) => void;
  executeShortcutAction: (launch: YaptoShortcutLaunch) => void;
  refreshDirectorySilently: () => Promise<void>;
  openQuickCaptureModal: (initialText: string) => void;
  openShareCaptureModal: (payload: IncomingSharePayload) => void;
}

export function useQuickCaptureBridge({
  directoryStatus,
  directoryStatusRef,
  settingsRef,
  notificationQuickAddEnabled,
  pendingLaunchReminderLineRef,
  pendingLaunchShortcutActionRef,
  pendingLaunchWidgetItemRef,
  applyQuickAddCaptures,
  applyPendingReminderActions,
  applyPendingWidgetActions,
  openDailyNotesAtLine,
  openWidgetItem,
  executeShortcutAction,
  refreshDirectorySilently,
  openQuickCaptureModal,
  openShareCaptureModal,
}: UseQuickCaptureBridgeOptions) {
  const syncPendingCaptures = async () => {
    const status = directoryStatusRef.current;
    if (status !== 'ready' && status !== 'memory') return;
    try {
      const queued = await drainQuickAddCaptures();
      if (queued.length > 0) {
        applyQuickAddCaptures(queued);
      }
    } catch {
      // Ignore IndexedDB unavailability
    }
  };

  const syncPendingReminderActions = async () => {
    const status = directoryStatusRef.current;
    if (status !== 'ready' && status !== 'memory') return;
    try {
      const actions = await drainPendingReminderActions();
      if (actions.length > 0) {
        applyPendingReminderActions(actions);
      }
    } catch {
      // Ignore IndexedDB unavailability
    }
  };

  const syncPendingWidgetActions = async () => {
    if (!applyPendingWidgetActions) return;
    const status = directoryStatusRef.current;
    if (status !== 'ready' && status !== 'memory') return;
    try {
      const actions = await drainPendingNativeWidgetActions();
      if (actions.length > 0) {
        applyPendingWidgetActions(actions);
      }
    } catch {
      // Ignore bridge errors
    }
  };

  useEffect(() => {
    if (directoryStatus === 'ready' || directoryStatus === 'memory') {
      void syncPendingCaptures();
      void syncPendingReminderActions();
      void syncPendingWidgetActions();
    }
  }, [directoryStatus]);

  useEffect(() => {
    let active = true;
    void syncPendingCaptures();
    void syncPendingReminderActions();
    void syncPendingWidgetActions();

    const unsubscribe = subscribeToQuickAddCaptureEvents(
      () => {
        void syncPendingCaptures();
      },
      () => {
        openQuickCaptureModal('');
      }
    );

    const unsubscribeReminders = subscribeToDailyReminderEvents(
      () => {
        void syncPendingReminderActions();
      },
      (payload) => {
        openDailyNotesAtLine(payload.lineIndex);
      }
    );

    const unsubscribeNotesSync = subscribeToNotesUpdatedBroadcast(() => {
      if (active) {
        void refreshDirectorySilently();
      }
    });

    if (typeof window !== 'undefined' && window.location.search) {
      const pwaShare = parseShareTargetSearchParams(window.location.search);
      if (pwaShare) {
        openShareCaptureModal(pwaShare);
      }
      const params = new URLSearchParams(stripShareTargetSearchParams(window.location.search));
      if (params.has('action') || params.has('quick-add') || pwaShare) {
        params.delete('action');
        params.delete('quick-add');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }

    const unsubscribeNative = subscribeNativeQuickAddEvents({
      onQueueUpdated: () => {
        void syncPendingCaptures();
        void syncPendingReminderActions();
        void syncPendingWidgetActions();
      },
      onShareCapture: (payload) => {
        openShareCaptureModal(payload);
      },
      onOpenQuickCapture: () => {
        openQuickCaptureModal('');
      },
      onOpenDailyReminder: (payload) => {
        if (directoryStatusRef.current === 'ready' || directoryStatusRef.current === 'memory') {
          openDailyNotesAtLine(payload.lineIndex);
        } else {
          pendingLaunchReminderLineRef.current = payload.lineIndex;
        }
      },
      onOpenWidgetItem: (payload) => {
        if (!openWidgetItem) return;
        if (directoryStatusRef.current === 'ready' || directoryStatusRef.current === 'memory') {
          openWidgetItem(payload);
        } else if (pendingLaunchWidgetItemRef) {
          pendingLaunchWidgetItemRef.current = payload;
        }
      },
      onShortcutAction: (launch) => {
        if (directoryStatusRef.current === 'ready' || directoryStatusRef.current === 'memory') {
          executeShortcutAction(launch);
        } else {
          pendingLaunchShortcutActionRef.current = launch;
        }
      },
      onAppForeground: () => {
        void refreshDirectorySilently();
        if (settingsRef.current.notificationQuickAddEnabled) {
          void ensureQuickAddNotificationPinnedIfMissing();
        }
      },
    });

    void consumeNativeLaunchCapture().then((launch) => {
      if (!active) return;
      if (launch.sharePayload) {
        openShareCaptureModal(launch.sharePayload);
      } else if (launch.openQuickCapture) {
        openQuickCaptureModal('');
      } else if (launch.widgetItemOpen && openWidgetItem) {
        if (directoryStatusRef.current === 'ready' || directoryStatusRef.current === 'memory') {
          openWidgetItem(launch.widgetItemOpen);
        } else if (pendingLaunchWidgetItemRef) {
          pendingLaunchWidgetItemRef.current = launch.widgetItemOpen;
        }
      } else if (launch.openDailyLine !== null) {
        if (directoryStatusRef.current === 'ready' || directoryStatusRef.current === 'memory') {
          openDailyNotesAtLine(launch.openDailyLine);
        } else {
          pendingLaunchReminderLineRef.current = launch.openDailyLine;
        }
      } else if (launch.shortcutLaunch) {
        if (directoryStatusRef.current === 'ready' || directoryStatusRef.current === 'memory') {
          executeShortcutAction(launch.shortcutLaunch);
        } else {
          pendingLaunchShortcutActionRef.current = launch.shortcutLaunch;
        }
      }
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncPendingCaptures();
        void syncPendingReminderActions();
        void syncPendingWidgetActions();
        void refreshDirectorySilently();
        if (settingsRef.current.notificationQuickAddEnabled) {
          void ensureQuickAddNotificationPinnedIfMissing();
        }
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      active = false;
      unsubscribe();
      unsubscribeReminders();
      unsubscribeNotesSync();
      unsubscribeNative();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    if (notificationQuickAddEnabled) {
      void ensureQuickAddNotificationPinnedIfMissing();
    }
  }, [notificationQuickAddEnabled]);
}
