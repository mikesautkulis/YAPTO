import { App as CapacitorApp } from '@capacitor/app';
import { PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { NoteFile } from '../types';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { PendingQuickAddCapture } from '../utils/notificationQuickAdd';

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
    shareText?: string;
    openQuickCapture?: boolean;
  }>;
  pickStorageFolder(): Promise<{
    ok: boolean;
    cancelled?: boolean;
    treeUri?: string;
    folderLabel?: string;
  }>;
  getStorageFolderInfo(): Promise<NativeSafFolderInfo>;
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
  getAppSigningSha1(): Promise<{
    packageName: string;
    sha1: string;
    versionName?: string;
    versionCode?: number;
  }>;
  authorizeGoogleDrive(): Promise<{
    ok: boolean;
    cancelled?: boolean;
    accessToken?: string;
    errorCode?: string;
    statusCode?: number;
    resultCode?: number;
    packageName?: string;
    sha1?: string;
    error?: string;
  }>;
  startLoopbackOAuthServer(): Promise<{
    ok: boolean;
    port: number;
    redirectUri: string;
  }>;
  waitForLoopbackOAuthCallback(): Promise<{
    ok: boolean;
    cancelled?: boolean;
    redirectUri?: string;
    code?: string;
    state?: string;
    error?: string;
    errorDescription?: string;
  }>;
  stopLoopbackOAuthServer(): Promise<void>;
  exchangeGoogleOAuthCode(options: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    clientId: string;
    clientSecret?: string;
  }): Promise<{
    access_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    error?: string;
    error_description?: string;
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
  addListener(
    eventName: 'nativeQueueUpdated',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'shareCaptureReceived',
    listenerFunc: (data: { text?: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'quickCaptureRequested',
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
  } catch (err: any) {
    return {
      ok: false,
      permission: 'default',
      error: err?.message || 'Unable to enable native Android notification.',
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
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to update native Android notification.' };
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

export async function consumeNativeLaunchCapture(): Promise<{
  shareText: string;
  openQuickCapture: boolean;
}> {
  if (!isNativeAndroidApp()) {
    return { shareText: '', openQuickCapture: false };
  }
  try {
    const res = await YaptoNative.consumePendingLaunchCapture();
    return {
      shareText: typeof res?.shareText === 'string' ? res.shareText.trim() : '',
      openQuickCapture: Boolean(res?.openQuickCapture),
    };
  } catch {
    return { shareText: '', openQuickCapture: false };
  }
}

export function subscribeNativeQuickAddEvents(callbacks: {
  onQueueUpdated: () => void;
  onShareCapture: (text: string) => void;
  onOpenQuickCapture: () => void;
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
      const clean = typeof data?.text === 'string' ? data.text.trim() : '';
      if (clean) {
        callbacks.onShareCapture(clean);
      }
    })
  );
  register(YaptoNative.addListener('quickCaptureRequested', () => callbacks.onOpenQuickCapture()));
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

function normalizeRelativeKey(path: string, name: string): string {
  const cleanPath = (path || '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  const cleanName = name.trim().toLowerCase();
  return cleanPath ? `${cleanPath}/${cleanName}` : cleanName;
}

export function mergeSafFolderNotes(
  localNotes: NoteFile[],
  safFiles: NativeSafNoteRecord[]
): {
  mergedNotes: NoteFile[];
  updatedCount: number;
  importedCount: number;
} {
  const byKey = new Map<string, NoteFile>();
  const result = localNotes.map((n) => {
    const copy = { ...n };
    byKey.set(normalizeRelativeKey(copy.path, copy.name), copy);
    return copy;
  });

  let updatedCount = 0;
  let importedCount = 0;

  for (const file of safFiles) {
    const key = normalizeRelativeKey(file.path, file.name);
    const existing = byKey.get(key);
    if (existing) {
      if (existing.content !== file.content && file.modifiedAt >= existing.modifiedAt) {
        existing.content = file.content;
        existing.modifiedAt = file.modifiedAt;
        existing.isDiskFile = true;
        existing.syncStatus = 'synced';
        updatedCount++;
      }
    } else {
      const lowerName = file.name.toLowerCase();
      const newNote: NoteFile = {
        id: `saf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        path: file.path || '/',
        content: file.content,
        createdAt: file.modifiedAt || Date.now(),
        modifiedAt: file.modifiedAt || Date.now(),
        isTodo: lowerName === 'todo.txt',
        isQuickNote: lowerName === 'daily-notes.md',
        isDiskFile: true,
        syncStatus: 'synced',
      };
      result.push(newNote);
      byKey.set(key, newNote);
      importedCount++;
    }
  }

  return {
    mergedNotes: result,
    updatedCount,
    importedCount,
  };
}

export async function getNativeAppSigningInfo(): Promise<{
  packageName: string;
  sha1: string;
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

export async function authorizeNativeGoogleDrive(): Promise<{
  ok: boolean;
  cancelled?: boolean;
  accessToken?: string;
  errorCode?: string;
  statusCode?: number;
  resultCode?: number;
  packageName?: string;
  sha1?: string;
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      errorCode: 'NOT_NATIVE_ANDROID',
      error: 'Native Google authorization is only available in the Android APK.',
    };
  }
  return YaptoNative.authorizeGoogleDrive();
}

export async function startNativeLoopbackOAuthServer(): Promise<{
  ok: boolean;
  port: number;
  redirectUri: string;
}> {
  if (!isNativeAndroidApp()) {
    throw new Error('Loopback OAuth listener is only available in the Android APK.');
  }
  return YaptoNative.startLoopbackOAuthServer();
}

export async function waitForNativeLoopbackOAuthCallback() {
  if (!isNativeAndroidApp()) {
    return { ok: false, cancelled: true, error: 'Not running inside Android APK.' };
  }
  return YaptoNative.waitForLoopbackOAuthCallback();
}

export async function stopNativeLoopbackOAuthServer(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await YaptoNative.stopLoopbackOAuthServer();
  } catch {
    // Ignore stop errors
  }
}

export async function exchangeNativeGoogleOAuthCode(options: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret?: string;
}) {
  if (!isNativeAndroidApp()) {
    throw new Error('Native Google OAuth token exchange is only available in the Android APK.');
  }
  return YaptoNative.exchangeGoogleOAuthCode(options);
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
