import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

export const APK_DEEP_LINK_SCHEME = 'app.yapto.notes';
export const APK_DEEP_LINK_HOST = 'auth';
export const APK_GOOGLE_RELAY_QUERY = 'apk-auth';
export const DROPBOX_PKCE_CALLBACK_QUERY = 'dropbox-pkce';
export const GITHUB_NEW_TOKEN_URL =
  'https://github.com/settings/tokens/new?scopes=repo&description=YAPTO+Notes+Sync';

const RELAY_URL_STORAGE_KEY = 'yapto_apk_google_relay_url';
const GOOGLE_BROWSER_CLIENT_ID_KEY = 'yapto_apk_google_browser_client_id';

function getViteEnvString(key: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    const raw = env?.[key];
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

export function getAppBasePath(): string {
  const raw = getViteEnvString('BASE_URL') || '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export const DEFAULT_APK_RELAY_URL: string = getViteEnvString('VITE_APK_RELAY_URL').replace(
  /\/+$/,
  ''
);

export const DEFAULT_GOOGLE_BROWSER_CLIENT_ID: string = getViteEnvString(
  'VITE_GOOGLE_BROWSER_CLIENT_ID'
);

export const DEFAULT_DROPBOX_APP_KEY: string = getViteEnvString('VITE_DROPBOX_APP_KEY');

export const DEFAULT_GITHUB_CLIENT_ID: string = getViteEnvString('VITE_GITHUB_CLIENT_ID');

export function isNativeAndroidApp(): boolean {
  try {
    if (Capacitor.isNativePlatform()) {
      return true;
    }
  } catch {
    // Ignore fallback
  }
  return false;
}

export function getNativePlatformName(): string {
  try {
    return Capacitor.getPlatform();
  } catch {
    return 'web';
  }
}

export function getApkAuthRedirectUri(provider: 'google' | 'dropbox'): string {
  return `${APK_DEEP_LINK_SCHEME}://${APK_DEEP_LINK_HOST}/${provider}`;
}

export function getDropboxPkceRedirectUri(): string {
  if (isNativeAndroidApp()) {
    return getApkAuthRedirectUri('dropbox');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${getAppBasePath()}?${DROPBOX_PKCE_CALLBACK_QUERY}=1`;
  }
  return getApkAuthRedirectUri('dropbox');
}

export function getSavedGoogleRelayUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_APK_RELAY_URL;
  try {
    const saved = window.localStorage.getItem(RELAY_URL_STORAGE_KEY)?.trim() || '';
    if (saved) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_APK_RELAY_URL;
}

export function setSavedGoogleRelayUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) {
      window.localStorage.setItem(RELAY_URL_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(RELAY_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getSavedGoogleBrowserClientId(): string {
  if (typeof window === 'undefined') return DEFAULT_GOOGLE_BROWSER_CLIENT_ID;
  try {
    const saved = window.localStorage.getItem(GOOGLE_BROWSER_CLIENT_ID_KEY)?.trim() || '';
    if (saved) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_GOOGLE_BROWSER_CLIENT_ID;
}

export function setSavedGoogleBrowserClientId(clientId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = clientId.trim();
    if (clean) {
      window.localStorage.setItem(GOOGLE_BROWSER_CLIENT_ID_KEY, clean);
    } else {
      window.localStorage.removeItem(GOOGLE_BROWSER_CLIENT_ID_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function openExternalBrowserUrl(url: string): Promise<void> {
  if (isNativeAndroidApp()) {
    await Browser.open({ url, presentationStyle: 'popover' });
    return;
  }
  const popup = window.open(url, '_blank', 'noopener,noreferrer');
  if (!popup) {
    throw new Error('Unable to open browser window. Please allow popups and try again.');
  }
}

export async function closeExternalBrowser(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await Browser.close();
  } catch {
    // Ignore if already closed
  }
}

export function subscribeNativeAppUrls(handler: (url: string) => void): () => void {
  if (!isNativeAndroidApp()) {
    return () => {};
  }

  let cancelled = false;
  let removeHandle: { remove: () => Promise<void> } | null = null;

  void CapacitorApp.getLaunchUrl()
    .then((launch) => {
      if (!cancelled && launch?.url) {
        handler(launch.url);
      }
    })
    .catch(() => {});

  void CapacitorApp.addListener('appUrlOpen', (event) => {
    if (!cancelled && event?.url) {
      handler(event.url);
    }
  })
    .then((handle) => {
      if (cancelled) {
        void handle.remove();
      } else {
        removeHandle = handle;
      }
    })
    .catch(() => {});

  return () => {
    cancelled = true;
    if (removeHandle) {
      void removeHandle.remove();
    }
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function generatePkcePair(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
  state: string;
}> {
  const verifierBytes = new Uint8Array(48);
  const stateBytes = new Uint8Array(16);
  window.crypto.getRandomValues(verifierBytes);
  window.crypto.getRandomValues(stateBytes);

  const codeVerifier = toBase64Url(verifierBytes);
  const state = toBase64Url(stateBytes);

  const encoded = new TextEncoder().encode(codeVerifier);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  const codeChallenge = toBase64Url(new Uint8Array(digest));

  return { codeVerifier, codeChallenge, state };
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUtf8(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}
