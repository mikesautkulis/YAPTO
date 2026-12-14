import { App as CapacitorApp } from '@capacitor/app';
import { PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { NoteFile } from '../types';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import type {
  PendingQuickAddCapture,
  PendingReminderAction,
} from '../utils/notificationQuickAddCore';
import type { PendingWidgetAction, TodayWidgetSnapshot } from '../utils/todayWidget';
import { getErrorMessage } from '../utils/errorUtils';

export type YaptoShortcutAction = 'today' | 'quick-capture' | 'daily-notes' | 'todo' | 'search';

export function normalizeShortcutAction(raw?: string | null): YaptoShortcutAction | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'today' ||
    normalized === 'quick-capture' ||
    normalized === 'daily-notes' ||
    normalized === 'todo' ||
    normalized === 'search'
  ) {
    return normalized;
  }
  return null;
}

export interface NativeNotificationStatus {
  permission: 'granted' | 'denied' | 'default';
  inlineReplySupported: boolean;
  pinned: boolean;
}

export interface NativeSafFolderInfo {
  configured: boolean;
  accessible: boolean;
  treeUri?: string;
  folderLabel?: string;
}

export interface NativeSafNoteRecord {
  name: string;
  path: string;
  content: string;
  modifiedAt: number;
}

export interface HiddenWorkspaceFileEntry {
  name: string;
  size: number;
  modifiedAt: number;
}

export interface WorkspaceAssetRecord {
  name: string;
  path: string;
  size: number;
  mimeType: string;
  modifiedAt: number;
}

export interface NativeReminderSchedulePayload {
  enabled: boolean;
  snoozeMinutes: number;
  dailyNoteName: string;
  dailyNotePath: string;
  reminders: Array<{
    id: string;
    dedupeKey: string;
    lineIndex: number;
    targetDateIso: string;
    time24: string;
    displayTime: string;
    fireAtMs: number;
    title: string;
    admonitionSymbol?: string;
    hasExplicitDate?: boolean;
  }>;
}

export interface NativeExactAlarmStatus {
  canScheduleExactAlarms: boolean;
  requiresPermission: boolean;
}

export interface NativeCalendarPermissionStatus {
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
  granted: boolean;
}

export interface NativeDeviceCalendar {
  id: string;
  name: string;
  accountName: string;
  color: string;
  isPrimary: boolean;
}

export interface NativeCalendarEventRecord {
  id: string;
  eventId: string;
  calendarId: string;
  calendarName: string;
  calendarColor: string;
  title: string;
  startMs: number;
  endMs: number;
  isAllDay: boolean;
  location: string;
}

interface YaptoNativePluginInterface {
  getNotificationStatus(): Promise<NativeNotificationStatus>;
  requestAndPinQuickAddNotification(options?: { statusMessage?: string }): Promise<{
    ok: boolean;
    permission: 'granted' | 'denied' | 'default';
    error?: string;
  }>;
  pinQuickAddNotification(options?: { statusMessage?: string }): Promise<{
    ok: boolean;
    error?: string;
  }>;
  ensureQuickAddNotificationPinned(): Promise<void>;
  dismissQuickAddNotification(): Promise<void>;
  drainNativeQuickAddCaptures(): Promise<{ captures: PendingQuickAddCapture[] }>;
  consumePendingLaunchCapture(): Promise<{
    shareTitle?: string;
    shareText?: string;
    openQuickCapture?: boolean;
    openDailyLine?: number;
    openDailyReminderId?: string;
    shortcutAction?: string;
  }>;
  syncDailyReminders(options: NativeReminderSchedulePayload): Promise<{
    ok: boolean;
    scheduledCount: number;
  }>;
  drainPendingReminderActions(): Promise<{ actions: PendingReminderAction[] }>;
  checkExactAlarmPermission(): Promise<NativeExactAlarmStatus>;
  openExactAlarmSettings(): Promise<{ ok: boolean }>;
  requestNotificationPermission(): Promise<{
    ok: boolean;
    permission: 'granted' | 'denied' | 'default';
  }>;
  pickStorageFolder(): Promise<{
    ok: boolean;
    cancelled?: boolean;
    treeUri?: string;
    folderLabel?: string;
  }>;
  getStorageFolderInfo(): Promise<NativeSafFolderInfo>;
  loadWorkspaceFromFolder(): Promise<{
    configured: boolean;
    accessible: boolean;
    treeUri?: string;
    folderLabel?: string;
    files: NativeSafNoteRecord[];
    assets: WorkspaceAssetRecord[];
    count?: number;
  }>;
  clearStorageFolder(): Promise<void>;
  pullNotesFromFolder(): Promise<{
    files: NativeSafNoteRecord[];
    count: number;
    folderLabel?: string;
  }>;
  pushNotesToFolder(options: {
    files: Array<{ name: string; path: string; content: string }>;
  }): Promise<{
    writtenCount: number;
    folderLabel?: string;
  }>;
  writeSingleNoteToFolder(options: {
    name: string;
    path: string;
    content: string;
  }): Promise<{ ok: boolean; error?: string }>;
  deleteNoteFromFolder(options: {
    name: string;
    path: string;
  }): Promise<{ ok: boolean; error?: string }>;
  moveOrRenameNoteInFolder(options: {
    oldName: string;
    oldPath: string;
    newName: string;
    newPath: string;
    content: string;
  }): Promise<{ ok: boolean; error?: string }>;
  writeHiddenWorkspaceFile(options: {
    subPath: string;
    name: string;
    content: string;
  }): Promise<{ ok: boolean }>;
  readHiddenWorkspaceFile(options: {
    subPath: string;
    name: string;
  }): Promise<{ found: boolean; content?: string; modifiedAt?: number }>;
  listHiddenWorkspaceFiles(options: {
    subPath: string;
  }): Promise<{ files: HiddenWorkspaceFileEntry[] }>;
  deleteHiddenWorkspaceFile(options: { subPath: string; name: string }): Promise<{ ok: boolean }>;
  listWorkspaceAssetFiles(): Promise<{ assets: WorkspaceAssetRecord[] }>;
  readWorkspaceAssetBase64(options: {
    path: string;
    name: string;
  }): Promise<{ found: boolean; base64?: string; mimeType?: string }>;
  writeWorkspaceAssetBase64(options: {
    path: string;
    name: string;
    base64: string;
    mimeType: string;
  }): Promise<{ ok: boolean }>;
  getAppSigningSha1(): Promise<{
    packageName: string;
    sha1: string;
    sha256?: string;
    versionName?: string;
    versionCode?: number;
  }>;
  startGitHubDeviceFlow(options: { clientId: string; scope?: string }): Promise<{
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    expires_in?: number;
    interval?: number;
    error?: string;
    error_description?: string;
  }>;
  pollGitHubDeviceToken(options: { clientId: string; deviceCode: string }): Promise<{
    access_token?: string;
    token_type?: string;
    scope?: string;
    interval?: number;
    error?: string;
    error_description?: string;
  }>;
  syncTodayWidgetSnapshot(options: {
    snapshot: TodayWidgetSnapshot;
  }): Promise<{ ok: boolean; error?: string }>;
  drainPendingWidgetActions(): Promise<{ actions: PendingWidgetAction[] }>;
  isPinWidgetSupported(): Promise<{ supported: boolean }>;
  requestPinTodayWidget(): Promise<{ ok: boolean; error?: string }>;
  addListener(
    eventName: 'nativeQueueUpdated',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'shareCaptureReceived',
    listenerFunc: (data: { title?: string; text?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'quickCaptureRequested',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  setSystemBarStyle(options: { backgroundColor: string; isLight: boolean }): Promise<void>;
  setPredictiveBackState(options: { canHandleBack: boolean }): Promise<void>;
  checkCalendarPermission(): Promise<{
    permission: 'granted' | 'denied' | 'default';
    granted: boolean;
  }>;
  requestCalendarPermission(): Promise<{
    ok: boolean;
    permission: 'granted' | 'denied' | 'default';
  }>;
  openAppSettings(): Promise<{ ok: boolean }>;
  getLauncherIcon(): Promise<{ supported?: boolean; iconId?: string }>;
  setLauncherIcon(options: { iconId: string }): Promise<{
    ok: boolean;
    iconId?: string;
    error?: string;
  }>;
  isPinShortcutSupported(): Promise<{ supported?: boolean }>;
  pinLauncherShortcut(options: { iconId: string }): Promise<{
    ok: boolean;
    error?: string;
  }>;
  listDeviceCalendars(): Promise<{
    permissionDenied?: boolean;
    calendars: NativeDeviceCalendar[];
  }>;
  getCalendarEventsForRange(options: {
    startMs: number;
    endMs: number;
    targetIsoDate?: string;
  }): Promise<{
    permissionDenied?: boolean;
    events: NativeCalendarEventRecord[];
  }>;
  insertCalendarEvent(options: {
    title: string;
    description?: string;
    location?: string;
    startMs: number;
    endMs: number;
    isAllDay: boolean;
  }): Promise<{
    ok: boolean;
    noCalendarApp?: boolean;
    error?: string;
  }>;
  addListener(
    eventName: 'dailyReminderOpenRequested',
    listenerFunc: (data: { lineIndex?: number; reminderId?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'shortcutActionRequested',
    listenerFunc: (data: { action?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'nativeBackPressed',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

const YaptoNative = registerPlugin<YaptoNativePluginInterface>('YaptoNative');

export function isNativeAndroidRuntime(): boolean {
  return isNativeAndroidApp();
}

export async function getNativeNotificationStatus(): Promise<NativeNotificationStatus | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    return await YaptoNative.getNotificationStatus();
  } catch {
    return null;
  }
}

export async function requestAndPinNativeQuickAddNotification(statusMessage?: string): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      permission: 'unsupported',
      error: 'Native Android notifications are only available inside the Android APK.',
    };
  }
  try {
    const res = await YaptoNative.requestAndPinQuickAddNotification(
      statusMessage ? { statusMessage } : undefined
    );
    return {
      ok: Boolean(res.ok),
      permission: res.permission || 'default',
      error: res.error,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      permission: 'default',
      error: getErrorMessage(err, 'Unable to enable native Android notification.'),
    };
  }
}

export async function pinNativeQuickAddNotification(
  statusMessage?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isNativeAndroidApp()) {
    return { ok: false, error: 'Not running inside Android APK.' };
  }
  try {
    return await YaptoNative.pinQuickAddNotification(statusMessage ? { statusMessage } : undefined);
  } catch (err: unknown) {
    return {
      ok: false,
      error: getErrorMessage(err, 'Failed to update native Android notification.'),
    };
  }
}

export async function ensureNativeQuickAddNotificationPinned(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await YaptoNative.ensureQuickAddNotificationPinned();
  } catch {
    // Ignore native pin errors when ungranted
  }
}

export async function dismissNativeQuickAddNotification(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await YaptoNative.dismissQuickAddNotification();
  } catch {
    // Ignore dismiss errors
  }
}

export async function drainNativeQuickAddCaptures(): Promise<PendingQuickAddCapture[]> {
  if (!isNativeAndroidApp()) return [];
  try {
    const res = await YaptoNative.drainNativeQuickAddCaptures();
    return Array.isArray(res?.captures) ? res.captures : [];
  } catch {
    return [];
  }
}

export async function drainNativeReminderActions(): Promise<PendingReminderAction[]> {
  if (!isNativeAndroidApp()) return [];
  try {
    const res = await YaptoNative.drainPendingReminderActions();
    return Array.isArray(res?.actions) ? res.actions : [];
  } catch {
    return [];
  }
}

export async function syncNativeDailyReminders(
  payload: NativeReminderSchedulePayload
): Promise<{ ok: boolean; scheduledCount: number }> {
  if (!isNativeAndroidApp()) {
    return { ok: false, scheduledCount: 0 };
  }
  try {
    return await YaptoNative.syncDailyReminders(payload);
  } catch {
    return { ok: false, scheduledCount: 0 };
  }
}

export async function getNativeExactAlarmStatus(): Promise<NativeExactAlarmStatus> {
  if (!isNativeAndroidApp()) {
    return { canScheduleExactAlarms: true, requiresPermission: false };
  }
  try {
    return await YaptoNative.checkExactAlarmPermission();
  } catch {
    return { canScheduleExactAlarms: true, requiresPermission: false };
  }
}

export async function openNativeExactAlarmSettings(): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.openExactAlarmSettings();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function requestNativeNotificationPermission(): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
}> {
  if (!isNativeAndroidApp()) {
    return { ok: false, permission: 'unsupported' };
  }
  try {
    const res = await YaptoNative.requestNotificationPermission();
    return {
      ok: Boolean(res?.ok),
      permission: res?.permission || 'default',
    };
  } catch {
    return { ok: false, permission: 'default' };
  }
}

export async function consumeNativeLaunchCapture(): Promise<{
  sharePayload: { title?: string; text?: string } | null;
  openQuickCapture: boolean;
  openDailyLine: number | null;
  openDailyReminderId?: string;
  shortcutAction: YaptoShortcutAction | null;
}> {
  if (!isNativeAndroidApp()) {
    return {
      sharePayload: null,
      openQuickCapture: false,
      openDailyLine: null,
      shortcutAction: null,
    };
  }
  try {
    const res = await YaptoNative.consumePendingLaunchCapture();
    const rawLine = res?.openDailyLine;
    const shareTitle = typeof res?.shareTitle === 'string' ? res.shareTitle.trim() : '';
    const shareText = typeof res?.shareText === 'string' ? res.shareText.trim() : '';
    const sharePayload =
      shareTitle || shareText
        ? {
            ...(shareTitle ? { title: shareTitle } : {}),
            ...(shareText ? { text: shareText } : {}),
          }
        : null;
    return {
      sharePayload,
      openQuickCapture: Boolean(res?.openQuickCapture),
      openDailyLine: typeof rawLine === 'number' && rawLine >= 0 ? rawLine : null,
      openDailyReminderId:
        typeof res?.openDailyReminderId === 'string' ? res.openDailyReminderId : undefined,
      shortcutAction: normalizeShortcutAction(res?.shortcutAction),
    };
  } catch {
    return {
      sharePayload: null,
      openQuickCapture: false,
      openDailyLine: null,
      shortcutAction: null,
    };
  }
}

export function subscribeNativeQuickAddEvents(callbacks: {
  onQueueUpdated: () => void;
  onShareCapture: (payload: { title?: string; text?: string }) => void;
  onOpenQuickCapture: () => void;
  onOpenDailyReminder?: (payload: { lineIndex: number; reminderId?: string }) => void;
  onShortcutAction?: (action: YaptoShortcutAction) => void;
  onAppForeground?: () => void;
}): () => void {
  if (!isNativeAndroidApp()) return () => {};

  let cancelled = false;
  const handles: PluginListenerHandle[] = [];

  const register = (promise: Promise<PluginListenerHandle>) => {
    void promise
      .then((handle) => {
        if (cancelled) {
          void handle.remove();
        } else {
          handles.push(handle);
        }
      })
      .catch(() => {});
  };

  register(YaptoNative.addListener('nativeQueueUpdated', () => callbacks.onQueueUpdated()));
  register(
    YaptoNative.addListener('shareCaptureReceived', (data) => {
      const title = typeof data?.title === 'string' ? data.title.trim() : '';
      const text = typeof data?.text === 'string' ? data.text.trim() : '';
      if (title || text) {
        callbacks.onShareCapture({
          ...(title ? { title } : {}),
          ...(text ? { text } : {}),
        });
      }
    })
  );
  register(YaptoNative.addListener('quickCaptureRequested', () => callbacks.onOpenQuickCapture()));
  register(
    YaptoNative.addListener('dailyReminderOpenRequested', (data) => {
      if (typeof data?.lineIndex === 'number' && data.lineIndex >= 0) {
        callbacks.onOpenDailyReminder?.({
          lineIndex: data.lineIndex,
          reminderId: data.reminderId,
        });
      }
    })
  );
  register(
    YaptoNative.addListener('shortcutActionRequested', (data) => {
      const action = normalizeShortcutAction(data?.action);
      if (action) {
        callbacks.onShortcutAction?.(action);
      }
    })
  );
  register(
    CapacitorApp.addListener('appStateChange', (state) => {
      if (state.isActive) {
        callbacks.onQueueUpdated();
        callbacks.onAppForeground?.();
      }
    })
  );

  return () => {
    cancelled = true;
    handles.forEach((h) => {
      void h.remove();
    });
  };
}

export async function pickNativeSafFolder(): Promise<{
  ok: boolean;
  cancelled?: boolean;
  treeUri?: string;
  folderLabel?: string;
}> {
  if (!isNativeAndroidApp()) {
    throw new Error('Android folder selection requires the Android APK.');
  }
  return YaptoNative.pickStorageFolder();
}

export async function getNativeSafFolderInfo(): Promise<NativeSafFolderInfo> {
  if (!isNativeAndroidApp()) {
    return { configured: false, accessible: false };
  }
  try {
    return await YaptoNative.getStorageFolderInfo();
  } catch {
    return { configured: false, accessible: false };
  }
}

export async function clearNativeSafFolder(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await YaptoNative.clearStorageFolder();
  } catch {
    // Ignore cleanup errors
  }
}

export async function loadWorkspaceFromNativeSafFolder(): Promise<{
  configured: boolean;
  accessible: boolean;
  treeUri?: string;
  folderLabel?: string;
  files: NativeSafNoteRecord[];
  assets: WorkspaceAssetRecord[];
}> {
  if (!isNativeAndroidApp()) {
    return { configured: false, accessible: false, files: [], assets: [] };
  }
  return YaptoNative.loadWorkspaceFromFolder();
}

export async function pullNotesFromNativeSafFolder(): Promise<{
  files: NativeSafNoteRecord[];
  count: number;
  folderLabel?: string;
}> {
  if (!isNativeAndroidApp()) {
    throw new Error('Android folder sync requires the Android APK.');
  }
  return YaptoNative.pullNotesFromFolder();
}

export async function pushNotesToNativeSafFolder(
  notes: NoteFile[]
): Promise<{ writtenCount: number; folderLabel?: string }> {
  if (!isNativeAndroidApp()) {
    throw new Error('Android folder sync requires the Android APK.');
  }
  return YaptoNative.pushNotesToFolder({
    files: notes.map((n) => ({
      name: n.name,
      path: n.path || '/',
      content: n.content,
    })),
  });
}

export async function writeSingleNoteToNativeSafFolder(note: NoteFile): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.writeSingleNoteToFolder({
      name: note.name,
      path: note.path || '/',
      content: note.content,
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function deleteNoteFromNativeSafFolder(
  note: Pick<NoteFile, 'name' | 'path'>
): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.deleteNoteFromFolder({
      name: note.name,
      path: note.path || '/',
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function moveOrRenameNoteInNativeSafFolder(
  oldNote: Pick<NoteFile, 'name' | 'path'>,
  newNote: Pick<NoteFile, 'name' | 'path' | 'content'>
): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.moveOrRenameNoteInFolder({
      oldName: oldNote.name,
      oldPath: oldNote.path || '/',
      newName: newNote.name,
      newPath: newNote.path || '/',
      content: newNote.content,
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function writeNativeHiddenFile(
  subPath: string,
  name: string,
  content: string
): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.writeHiddenWorkspaceFile({ subPath, name, content });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function readNativeHiddenFile(subPath: string, name: string): Promise<string | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    const res = await YaptoNative.readHiddenWorkspaceFile({ subPath, name });
    return res?.found && typeof res.content === 'string' ? res.content : null;
  } catch {
    return null;
  }
}

export async function listNativeHiddenFiles(subPath: string): Promise<HiddenWorkspaceFileEntry[]> {
  if (!isNativeAndroidApp()) return [];
  try {
    const res = await YaptoNative.listHiddenWorkspaceFiles({ subPath });
    return Array.isArray(res?.files) ? res.files : [];
  } catch {
    return [];
  }
}

export async function deleteNativeHiddenFile(subPath: string, name: string): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.deleteHiddenWorkspaceFile({ subPath, name });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function listNativeWorkspaceAssets(): Promise<WorkspaceAssetRecord[]> {
  if (!isNativeAndroidApp()) return [];
  try {
    const res = await YaptoNative.listWorkspaceAssetFiles();
    return Array.isArray(res?.assets) ? res.assets : [];
  } catch {
    return [];
  }
}

export async function readNativeWorkspaceAssetBase64(
  path: string,
  name: string
): Promise<{ base64: string; mimeType: string } | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    const res = await YaptoNative.readWorkspaceAssetBase64({ path: path || '/', name });
    if (res?.found && typeof res.base64 === 'string') {
      return {
        base64: res.base64,
        mimeType: res.mimeType || 'application/octet-stream',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function writeNativeWorkspaceAssetBase64(options: {
  path: string;
  name: string;
  base64: string;
  mimeType: string;
}): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.writeWorkspaceAssetBase64(options);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function getNativeAppSigningInfo(): Promise<{
  packageName: string;
  sha1: string;
  sha256?: string;
  versionName?: string;
  versionCode?: number;
} | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    return await YaptoNative.getAppSigningSha1();
  } catch {
    return null;
  }
}

export async function startNativeGitHubDeviceFlow(
  clientId: string,
  scope: string = 'repo read:user user:email'
) {
  if (!isNativeAndroidApp()) {
    throw new Error('Native GitHub Device Flow is only available in the Android APK.');
  }
  return YaptoNative.startGitHubDeviceFlow({ clientId, scope });
}

export async function pollNativeGitHubDeviceToken(clientId: string, deviceCode: string) {
  if (!isNativeAndroidApp()) {
    throw new Error('Native GitHub Device Flow polling is only available in the Android APK.');
  }
  return YaptoNative.pollGitHubDeviceToken({ clientId, deviceCode });
}

export async function syncNativeSystemBars(
  backgroundColor: string,
  isLight: boolean
): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await YaptoNative.setSystemBarStyle({ backgroundColor, isLight });
  } catch {
    // Ignore on non-native / legacy runtimes
  }
}

export async function setNativeCanHandleBack(canHandleBack: boolean): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await YaptoNative.setPredictiveBackState({ canHandleBack });
  } catch {
    // Ignore on non-native / legacy runtimes
  }
}

export function subscribeNativeBackPressed(onBack: () => void): () => void {
  if (!isNativeAndroidApp()) return () => {};
  let cancelled = false;
  let pluginHandle: PluginListenerHandle | null = null;
  let capHandle: PluginListenerHandle | null = null;

  void YaptoNative.addListener('nativeBackPressed', onBack)
    .then((h) => {
      if (cancelled) void h.remove();
      else pluginHandle = h;
    })
    .catch(() => {});

  void CapacitorApp.addListener('backButton', () => {
    onBack();
  })
    .then((h) => {
      if (cancelled) void h.remove();
      else capHandle = h;
    })
    .catch(() => {});

  return () => {
    cancelled = true;
    if (pluginHandle) void pluginHandle.remove();
    if (capHandle) void capHandle.remove();
  };
}

export async function getNativeCalendarPermissionStatus(): Promise<NativeCalendarPermissionStatus> {
  if (!isNativeAndroidApp()) {
    return { permission: 'unsupported', granted: false };
  }
  try {
    const res = await YaptoNative.checkCalendarPermission();
    return {
      permission: res?.permission || 'default',
      granted: Boolean(res?.granted),
    };
  } catch {
    return { permission: 'default', granted: false };
  }
}

export async function requestNativeCalendarPermission(): Promise<{
  ok: boolean;
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
}> {
  if (!isNativeAndroidApp()) {
    return { ok: false, permission: 'unsupported' };
  }
  try {
    const res = await YaptoNative.requestCalendarPermission();
    return {
      ok: Boolean(res?.ok),
      permission: res?.permission || 'default',
    };
  } catch {
    return { ok: false, permission: 'default' };
  }
}

export async function openNativeAppSettings(): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await YaptoNative.openAppSettings();
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function listNativeDeviceCalendars(): Promise<{
  permissionDenied: boolean;
  calendars: NativeDeviceCalendar[];
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return { permissionDenied: false, calendars: [] };
  }
  try {
    const res = await YaptoNative.listDeviceCalendars();
    return {
      permissionDenied: Boolean(res?.permissionDenied),
      calendars: Array.isArray(res?.calendars) ? res.calendars : [],
    };
  } catch (err: unknown) {
    return {
      permissionDenied: false,
      calendars: [],
      error: getErrorMessage(err, 'Unable to read device calendars.'),
    };
  }
}

export async function getNativeCalendarEventsForDay(targetIsoDate: string): Promise<{
  permissionDenied: boolean;
  events: NativeCalendarEventRecord[];
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return { permissionDenied: false, events: [] };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetIsoDate.trim());
  if (!match) {
    return { permissionDenied: false, events: [] };
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  const startMs = new Date(year, month, day, 0, 0, 0, 0).getTime();
  const endMs = new Date(year, month, day + 1, 0, 0, 0, 0).getTime();
  try {
    const res = await YaptoNative.getCalendarEventsForRange({
      startMs,
      endMs,
      targetIsoDate: targetIsoDate.trim(),
    });
    return {
      permissionDenied: Boolean(res?.permissionDenied),
      events: Array.isArray(res?.events) ? res.events : [],
    };
  } catch (err: unknown) {
    return {
      permissionDenied: false,
      events: [],
      error: getErrorMessage(err, 'Unable to read device calendar events.'),
    };
  }
}

export interface NativeInsertCalendarEventInput {
  title: string;
  description?: string;
  location?: string;
  startMs: number;
  endMs: number;
  isAllDay: boolean;
}

export async function insertNativeCalendarEvent(input: NativeInsertCalendarEventInput): Promise<{
  ok: boolean;
  noCalendarApp?: boolean;
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      error: 'Opening the device calendar app requires the Android APK.',
    };
  }
  try {
    const res = await YaptoNative.insertCalendarEvent(input);
    return {
      ok: Boolean(res?.ok),
      noCalendarApp: Boolean(res?.noCalendarApp),
      error: res?.error,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: getErrorMessage(err, 'Unable to open device calendar app.'),
    };
  }
}

export type AndroidLauncherIconId = 'default' | 'line-auto' | 'line-light' | 'line-dark';

function normalizeLauncherIconId(raw?: string | null): AndroidLauncherIconId {
  if (raw === 'line-auto' || raw === 'line-light' || raw === 'line-dark') {
    return raw;
  }
  return 'default';
}

export async function getNativeLauncherIcon(): Promise<{
  supported: boolean;
  iconId: AndroidLauncherIconId;
}> {
  if (!isNativeAndroidApp()) {
    return { supported: false, iconId: 'default' };
  }
  try {
    const res = await YaptoNative.getLauncherIcon();
    return {
      supported: res?.supported !== false,
      iconId: normalizeLauncherIconId(res?.iconId),
    };
  } catch {
    return { supported: false, iconId: 'default' };
  }
}

export async function setNativeLauncherIcon(iconId: AndroidLauncherIconId): Promise<{
  ok: boolean;
  iconId: AndroidLauncherIconId;
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      iconId: 'default',
      error: 'Changing the launcher icon requires the Android app.',
    };
  }
  try {
    const res = await YaptoNative.setLauncherIcon({ iconId });
    return {
      ok: Boolean(res?.ok),
      iconId: normalizeLauncherIconId(res?.iconId || iconId),
      error: res?.error,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      iconId,
      error: getErrorMessage(err, 'Unable to update launcher icon.'),
    };
  }
}

export async function isNativePinShortcutSupported(): Promise<boolean> {
  if (!isNativeAndroidApp()) {
    return false;
  }
  try {
    const res = await YaptoNative.isPinShortcutSupported();
    return Boolean(res?.supported);
  } catch {
    return false;
  }
}

export async function pinNativeLauncherShortcut(iconId: AndroidLauncherIconId): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      error: 'Pinning a home screen shortcut requires the Android app.',
    };
  }
  try {
    const res = await YaptoNative.pinLauncherShortcut({ iconId });
    return {
      ok: Boolean(res?.ok),
      error: res?.error,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: getErrorMessage(err, 'Unable to pin home screen shortcut.'),
    };
  }
}

export async function syncNativeTodayWidget(snapshot: TodayWidgetSnapshot): Promise<boolean> {
  if (!isNativeAndroidApp()) {
    return false;
  }
  try {
    const res = await YaptoNative.syncTodayWidgetSnapshot({ snapshot });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function drainPendingNativeWidgetActions(): Promise<PendingWidgetAction[]> {
  if (!isNativeAndroidApp()) {
    return [];
  }
  try {
    const res = await YaptoNative.drainPendingWidgetActions();
    return Array.isArray(res?.actions) ? res.actions : [];
  } catch {
    return [];
  }
}

export async function isNativePinWidgetSupported(): Promise<boolean> {
  if (!isNativeAndroidApp()) {
    return false;
  }
  try {
    const res = await YaptoNative.isPinWidgetSupported();
    return Boolean(res?.supported);
  } catch {
    return false;
  }
}

export async function pinNativeTodayWidget(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      error: 'Adding the Today widget requires the Android app.',
    };
  }
  try {
    const res = await YaptoNative.requestPinTodayWidget();
    return {
      ok: Boolean(res?.ok),
      error: res?.error,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: getErrorMessage(err, 'Unable to request home screen widget.'),
    };
  }
}
