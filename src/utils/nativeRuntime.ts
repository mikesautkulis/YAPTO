import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

export const GITHUB_NEW_TOKEN_URL =
  'https://github.com/settings/tokens/new?scopes=repo&description=YAPTO+Notes+Sync';

function getViteEnvString(key: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    const raw = env?.[key];
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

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
