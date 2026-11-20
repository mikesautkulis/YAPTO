import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  APK_GOOGLE_RELAY_QUERY,
  getSavedGoogleRelayUrl,
  isNativeAndroidApp,
  openExternalBrowserUrl,
  setSavedGoogleRelayUrl,
} from '../utils/nativeRuntime';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];
const APK_GOOGLE_TOKEN_KEY = 'yapto_apk_google_token';

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

interface StoredGoogleApkSession {
  accessToken: string;
  email?: string;
  displayName?: string;
  expiresAt?: number;
}

// In-memory token cache (plus local device persistence when running inside Android APK)
let isSigningIn = false;
let activeSignInPromise: Promise<{ user: User; accessToken: string }> | null = null;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = auth.currentUser;

function loadStoredApkSession(): StoredGoogleApkSession | null {
  if (typeof window === 'undefined' || !isNativeAndroidApp()) return null;
  try {
    const raw = window.localStorage.getItem(APK_GOOGLE_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredGoogleApkSession;
    if (!parsed?.accessToken) return null;
    if (parsed.expiresAt && Date.now() >= parsed.expiresAt - 30_000) {
      window.localStorage.removeItem(APK_GOOGLE_TOKEN_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveApkSession(session: StoredGoogleApkSession): void {
  cachedAccessToken = session.accessToken;
  if (typeof window === 'undefined' || !isNativeAndroidApp()) return;
  try {
    window.localStorage.setItem(APK_GOOGLE_TOKEN_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

function clearStoredApkSession(): void {
  cachedAccessToken = null;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(APK_GOOGLE_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface GoogleAuthErrorInfo {
  code: string;
  message: string;
  suggestNewTab: boolean;
  suggestPopupUnblock: boolean;
}

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function getGoogleAuthDiagnostics(): {
  origin: string;
  authDomain: string;
  projectId: string;
  inIframe: boolean;
  nativeApk: boolean;
} {
  return {
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    authDomain: firebaseConfig.authDomain || '',
    projectId: firebaseConfig.projectId || '',
    inIframe: isRunningInIframe(),
    nativeApk: isNativeAndroidApp(),
  };
}

export function classifyGoogleAuthError(err: unknown): GoogleAuthErrorInfo {
  const rawCode =
    typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const code =
    rawCode ||
    (rawMsg.includes('auth/popup-closed-by-user')
      ? 'auth/popup-closed-by-user'
      : rawMsg.includes('auth/popup-blocked')
        ? 'auth/popup-blocked'
        : rawMsg.includes('auth/cancelled-popup-request')
          ? 'auth/cancelled-popup-request'
          : rawMsg.includes('auth/unauthorized-domain')
            ? 'auth/unauthorized-domain'
            : rawMsg.includes('auth/network-request-failed')
              ? 'auth/network-request-failed'
              : 'auth/unknown');

  const inIframe = isRunningInIframe();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: isNativeAndroidApp()
          ? 'Android WebView closed the embedded popup. Use System Browser Relay or paste a Drive token below.'
          : inIframe
            ? 'Google sign-in popup closed before finishing. Embedded preview frames and strict third-party cookie settings can close auth popups—try opening the app in a standalone tab or retrying.'
            : 'Google sign-in popup closed before completing authorization. Click Try Again and complete sign-in inside the popup.',
        suggestNewTab: inIframe && !isNativeAndroidApp(),
        suggestPopupUnblock: !isNativeAndroidApp(),
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Your browser blocked the Google sign-in popup window. Allow popups for this site or open the app in a new tab to sign in.',
        suggestNewTab: !isNativeAndroidApp(),
        suggestPopupUnblock: !isNativeAndroidApp(),
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'A previous Google sign-in window was interrupted. Please click Try Again.',
        suggestNewTab: false,
        suggestPopupUnblock: false,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `Origin (${origin}) is not in Firebase Authentication Authorized domains.`,
        suggestNewTab: false,
        suggestPopupUnblock: false,
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error while reaching Google sign-in. Check your connection and retry.',
        suggestNewTab: false,
        suggestPopupUnblock: false,
      };
    default:
      return {
        code,
        message: rawMsg || 'Google sign-in was cancelled or failed.',
        suggestNewTab: inIframe && !isNativeAndroidApp(),
        suggestPopupUnblock: false,
      };
  }
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
): () => void {
  const restored = loadStoredApkSession();
  if (restored?.accessToken) {
    cachedAccessToken = restored.accessToken;
  }

  return onAuthStateChanged(auth, (user: User | null) => {
    cachedUser = user;
    const activeToken = getGoogleAccessToken();
    if (user && activeToken) {
      onAuthSuccess?.(user, activeToken);
    } else if (activeToken && isNativeAndroidApp()) {
      // Standalone APK session uses persisted browser relay/direct token
      return;
    } else if (user) {
      if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else if (!isNativeAndroidApp()) {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  activeSignInPromise = (async () => {
    try {
      isSigningIn = true;
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Failed to retrieve Google Drive access token from sign-in.');
      }
      cachedUser = result.user;
      saveApkSession({
        accessToken: credential.accessToken,
        email: result.user.email || undefined,
        displayName: result.user.displayName || undefined,
        expiresAt: Date.now() + 55 * 60_000,
      });
      return {
        user: result.user,
        accessToken: credential.accessToken,
      };
    } finally {
      isSigningIn = false;
      activeSignInPromise = null;
    }
  })();

  return activeSignInPromise;
}

export async function startGoogleSystemBrowserSignIn(relayOrigin?: string): Promise<void> {
  const cleanOrigin = (relayOrigin || getSavedGoogleRelayUrl()).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(cleanOrigin)) {
    throw new Error('Enter a valid hosted YAPTO URL (https://...) for system browser sign-in.');
  }
  setSavedGoogleRelayUrl(cleanOrigin);
  const relayUrl = `${cleanOrigin}/?${APK_GOOGLE_RELAY_QUERY}=1`;
  await openExternalBrowserUrl(relayUrl);
}

export async function completeGoogleAuthFromInput(
  rawInput: string
): Promise<{ accessToken: string; email?: string; displayName?: string }> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Paste a Google OAuth callback link or Drive access token.');
  }

  // Case 1: Deep-link URL (`app.yapto.notes://auth/google#access_token=...`)
  if (trimmed.includes('access_token=')) {
    const queryOrHash = trimmed.includes('#')
      ? trimmed.split('#').slice(1).join('#')
      : trimmed.includes('?')
        ? trimmed.split('?').slice(1).join('?')
        : trimmed;
    const params = new URLSearchParams(queryOrHash);
    const error = params.get('error');
    if (error) {
      throw new Error(error);
    }
    const accessToken = params.get('access_token')?.trim();
    if (!accessToken) {
      throw new Error('Missing access_token in Google relay callback.');
    }
    const email = params.get('email') || undefined;
    const displayName = params.get('name') || undefined;
    const expiresInSec = Number(params.get('expires_in') || '3300');
    const expiresAt =
      Date.now() +
      (Number.isFinite(expiresInSec) && expiresInSec > 60 ? expiresInSec : 3300) * 1000;

    saveApkSession({ accessToken, email, displayName, expiresAt });
    return { accessToken, email, displayName };
  }

  // Case 2: Raw Google OAuth access token -> validate with Drive `about` endpoint (uses drive.file scope)
  const aboutRes = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
    {
      headers: { Authorization: `Bearer ${trimmed}` },
    }
  );
  if (!aboutRes.ok) {
    throw new Error(
      `Google Drive rejected the access token (${aboutRes.status}). Make sure it includes the drive.file scope.`
    );
  }
  const about = (await aboutRes.json()) as {
    user?: { emailAddress?: string; displayName?: string };
  };
  const email = about.user?.emailAddress || undefined;
  const displayName = about.user?.displayName || undefined;
  saveApkSession({
    accessToken: trimmed,
    email,
    displayName,
    expiresAt: Date.now() + 55 * 60_000,
  });
  return { accessToken: trimmed, email, displayName };
}

export function getGoogleAccessToken(): string | null {
  if (cachedAccessToken) {
    return cachedAccessToken;
  }
  const restored = loadStoredApkSession();
  if (restored?.accessToken) {
    cachedAccessToken = restored.accessToken;
    return cachedAccessToken;
  }
  return null;
}

export function clearGoogleAccessToken(): void {
  clearStoredApkSession();
}

export function getCurrentGoogleUser(): User | null {
  return cachedUser || auth.currentUser;
}

export async function signOutGoogleDrive(): Promise<void> {
  clearStoredApkSession();
  cachedUser = null;
  await auth.signOut().catch(() => {});
}
