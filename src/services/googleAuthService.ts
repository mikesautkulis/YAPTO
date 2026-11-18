import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

// Strict in-memory token cache (never stored in localStorage or sessionStorage)
let isSigningIn = false;
let activeSignInPromise: Promise<{ user: User; accessToken: string }> | null = null;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = auth.currentUser;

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
} {
  return {
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    authDomain: firebaseConfig.authDomain || '',
    projectId: firebaseConfig.projectId || '',
    inIframe: isRunningInIframe(),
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
        message: inIframe
          ? 'Google sign-in popup closed before finishing. Embedded preview frames and strict third-party cookie settings can close auth popups—try opening the app in a standalone tab or retrying.'
          : 'Google sign-in popup closed before completing authorization. Click Try Again and complete sign-in inside the popup.',
        suggestNewTab: inIframe,
        suggestPopupUnblock: true,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Your browser blocked the Google sign-in popup window. Allow popups for this site or open the app in a new tab to sign in.',
        suggestNewTab: true,
        suggestPopupUnblock: true,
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
        suggestNewTab: inIframe,
        suggestPopupUnblock: false,
      };
  }
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    cachedUser = user;
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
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
      cachedAccessToken = credential.accessToken;
      return {
        user: result.user,
        accessToken: cachedAccessToken,
      };
    } finally {
      isSigningIn = false;
      activeSignInPromise = null;
    }
  })();

  return activeSignInPromise;
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedAccessToken = null;
}

export function getCurrentGoogleUser(): User | null {
  return cachedUser || auth.currentUser;
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  cachedUser = null;
  await auth.signOut();
}
