import { RemoteCloudFile } from '../types';
import {
  DEFAULT_DROPBOX_APP_KEY,
  generatePkcePair,
  getApkAuthRedirectUri,
  getDropboxPkceRedirectUri,
  isNativeAndroidApp,
  openExternalBrowserUrl,
} from '../utils/nativeRuntime';

const SUPPORTED_NOTE_EXT = /\.(md|markdown|mdown|mkd|txt)$/i;
const DIRECT_CREDS_KEY = 'yapto_apk_dropbox_creds';
const PKCE_PENDING_KEY = 'yapto_apk_dropbox_pkce';
const APP_KEY_STORAGE_KEY = 'yapto_apk_dropbox_app_key';

export interface DropboxStatusResponse {
  configured: boolean;
  connected: boolean;
  mode?: 'oauth' | 'pkce' | 'token';
  email?: string;
  accountName?: string;
  accountId?: string;
  callbackUrl: string;
}

export interface DropboxRemoteNote extends RemoteCloudFile {
  source: 'Dropbox';
  remoteId: string;
  relativePath: string;
  rev?: string;
  modifiedTimeMs: number;
}

interface StoredDropboxCreds {
  accessToken: string;
  refreshToken?: string;
  clientId?: string;
  expiresAt?: number;
  mode: 'pkce' | 'token';
  accountName?: string;
  accountEmail?: string;
  accountId?: string;
}

interface PendingPkceState {
  codeVerifier: string;
  clientId: string;
  state: string;
  redirectUri: string;
  createdAt: number;
}

function getStoredCreds(): StoredDropboxCreds | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DIRECT_CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDropboxCreds;
    return parsed?.accessToken ? parsed : null;
  } catch {
    return null;
  }
}

function saveStoredCreds(creds: StoredDropboxCreds): void {
  try {
    window.localStorage.setItem(DIRECT_CREDS_KEY, JSON.stringify(creds));
  } catch {
    throw new Error('Unable to save Dropbox credentials to device storage.');
  }
}

function clearStoredCreds(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DIRECT_CREDS_KEY);
    window.localStorage.removeItem(PKCE_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

function normalizeDropboxBaseFolder(rawFolder: string): string {
  const trimmed = (rawFolder || '').trim();
  if (!trimmed || trimmed === '/') return '';
  const clean = trimmed.replace(/^\/+|\/+$/g, '');
  return clean ? `/${clean}` : '';
}

function encodeDropboxApiArg(arg: Record<string, unknown>): string {
  return JSON.stringify(arg).replace(/[\u007f-\uffff]/g, (ch) => {
    return `\\u${`0000${ch.charCodeAt(0).toString(16)}`.slice(-4)}`;
  });
}

function formatSizeLabel(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

async function fetchDropboxAccount(accessToken: string): Promise<{
  accountId: string;
  accountName: string;
  email: string;
}> {
  const res = await fetch('https://api.dropboxapi.com/2/users/get_current_account', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      errText || `Dropbox token verification failed (${res.status}). Check token and scopes.`
    );
  }
  const acct = (await res.json()) as {
    account_id?: string;
    email?: string;
    name?: { display_name?: string };
  };
  return {
    accountId: acct.account_id || '',
    accountName: acct.name?.display_name || acct.email || 'Dropbox Account',
    email: acct.email || '',
  };
}

async function refreshDirectTokenIfNeeded(force: boolean = false): Promise<string> {
  const creds = getStoredCreds();
  if (!creds) {
    throw new Error('Not connected to Dropbox.');
  }

  const expiringSoon =
    typeof creds.expiresAt === 'number' && Date.now() >= creds.expiresAt - 60_000;
  if (!force && !expiringSoon) {
    return creds.accessToken;
  }

  if (!creds.refreshToken || !creds.clientId) {
    if (force) {
      clearStoredCreds();
      throw new Error('Dropbox access token expired. Please reconnect.');
    }
    return creds.accessToken;
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: creds.refreshToken,
    client_id: creds.clientId,
  });

  const tokenRes = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!tokenRes.ok) {
    clearStoredCreds();
    throw new Error('Dropbox refresh token expired. Please reconnect.');
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    expires_in?: number;
  };
  const updated: StoredDropboxCreds = {
    ...creds,
    accessToken: tokenData.access_token,
    expiresAt: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : creds.expiresAt,
  };
  saveStoredCreds(updated);
  return updated.accessToken;
}

export class DropboxSyncService {
  static hasDirectCredentials(): boolean {
    return Boolean(getStoredCreds());
  }

  static getStoredAppKey(): string {
    if (typeof window === 'undefined') return DEFAULT_DROPBOX_APP_KEY;
    try {
      return window.localStorage.getItem(APP_KEY_STORAGE_KEY)?.trim() || DEFAULT_DROPBOX_APP_KEY;
    } catch {
      return DEFAULT_DROPBOX_APP_KEY;
    }
  }

  static setStoredAppKey(appKey: string): void {
    if (typeof window === 'undefined') return;
    try {
      const clean = appKey.trim();
      if (clean) {
        window.localStorage.setItem(APP_KEY_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(APP_KEY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  static async connectWithAccessToken(rawToken: string): Promise<DropboxStatusResponse> {
    const accessToken = rawToken.trim();
    if (!accessToken) {
      throw new Error('Please paste a Dropbox API access token.');
    }

    const acct = await fetchDropboxAccount(accessToken);
    saveStoredCreds({
      accessToken,
      mode: 'token',
      accountId: acct.accountId,
      accountName: acct.accountName,
      accountEmail: acct.email,
    });

    return {
      configured: true,
      connected: true,
      mode: 'token',
      accountId: acct.accountId,
      accountName: acct.accountName,
      email: acct.email,
      callbackUrl: getApkAuthRedirectUri('dropbox'),
    };
  }

  static async startPkceSignIn(rawAppKey?: string): Promise<void> {
    const clientId = (rawAppKey ?? this.getStoredAppKey()).trim();
    if (!clientId) {
      throw new Error('Please enter a Dropbox App Key first.');
    }
    this.setStoredAppKey(clientId);

    const { codeVerifier, codeChallenge, state } = await generatePkcePair();
    const redirectUri = getDropboxPkceRedirectUri();
    const pending: PendingPkceState = {
      codeVerifier,
      clientId,
      state,
      redirectUri,
      createdAt: Date.now(),
    };
    window.localStorage.setItem(PKCE_PENDING_KEY, JSON.stringify(pending));

    const authUrl = new URL('https://www.dropbox.com/oauth2/authorize');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('token_access_type', 'offline');
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('redirect_uri', redirectUri);

    if (isNativeAndroidApp()) {
      await openExternalBrowserUrl(authUrl.toString());
      return;
    }

    const popup = window.open(authUrl.toString(), 'dropbox_pkce_popup', 'width=600,height=720');
    if (!popup) {
      throw new Error('Popup was blocked. Please allow popups for this site to connect Dropbox.');
    }
  }

  static async completePkceFromInput(callbackOrCode: string): Promise<DropboxStatusResponse> {
    const rawPending = window.localStorage.getItem(PKCE_PENDING_KEY);
    if (!rawPending) {
      throw new Error(
        'No pending Dropbox PKCE authorization session found. Tap Authorize Dropbox first.'
      );
    }
    const pending = JSON.parse(rawPending) as PendingPkceState;
    if (Date.now() - pending.createdAt > 15 * 60_000) {
      window.localStorage.removeItem(PKCE_PENDING_KEY);
      throw new Error('Dropbox authorization session expired. Please try again.');
    }

    let code = callbackOrCode.trim();
    let returnedState: string | null = null;
    if (code.includes('://') || code.includes('?')) {
      const parsed = new URL(code.includes('://') ? code : `https://dummy.local/?${code}`);
      const error = parsed.searchParams.get('error');
      const errorDesc = parsed.searchParams.get('error_description');
      if (error) {
        window.localStorage.removeItem(PKCE_PENDING_KEY);
        throw new Error(errorDesc || error);
      }
      code = parsed.searchParams.get('code') || '';
      returnedState = parsed.searchParams.get('state');
    }

    if (!code) {
      throw new Error('Missing Dropbox authorization code.');
    }
    if (returnedState && returnedState !== pending.state) {
      throw new Error('Invalid OAuth state received from Dropbox.');
    }

    const tokenRes = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: pending.clientId,
        code_verifier: pending.codeVerifier,
        redirect_uri: pending.redirectUri || getDropboxPkceRedirectUri(),
      }),
    });

    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description || tokenData.error || 'Dropbox token exchange failed.'
      );
    }

    window.localStorage.removeItem(PKCE_PENDING_KEY);
    const acct = await fetchDropboxAccount(tokenData.access_token);
    saveStoredCreds({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      clientId: pending.clientId,
      expiresAt: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : undefined,
      mode: 'pkce',
      accountId: acct.accountId,
      accountName: acct.accountName,
      accountEmail: acct.email,
    });

    return {
      configured: true,
      connected: true,
      mode: 'pkce',
      accountId: acct.accountId,
      accountName: acct.accountName,
      email: acct.email,
      callbackUrl: getApkAuthRedirectUri('dropbox'),
    };
  }

  static async getStatus(): Promise<DropboxStatusResponse> {
    const creds = getStoredCreds();
    if (creds) {
      return {
        configured: true,
        connected: true,
        mode: creds.mode,
        email: creds.accountEmail,
        accountName: creds.accountName,
        accountId: creds.accountId,
        callbackUrl: getApkAuthRedirectUri('dropbox'),
      };
    }

    if (isNativeAndroidApp()) {
      return {
        configured: Boolean(this.getStoredAppKey()),
        connected: false,
        mode: 'pkce',
        callbackUrl: getApkAuthRedirectUri('dropbox'),
      };
    }

    try {
      const res = await fetch('/api/auth/dropbox/status', { credentials: 'include' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        return {
          configured: false,
          connected: false,
          mode: 'pkce',
          callbackUrl: getDropboxPkceRedirectUri(),
        };
      }
      const data = (await res.json()) as DropboxStatusResponse;
      return { ...data, mode: 'oauth' };
    } catch {
      return {
        configured: false,
        connected: false,
        mode: 'pkce',
        callbackUrl: getDropboxPkceRedirectUri(),
      };
    }
  }

  static async getAuthUrl(): Promise<{ url: string; redirectUri: string }> {
    const res = await fetch('/api/auth/dropbox/url', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Dropbox OAuth is not configured on the server.');
    }
    return data;
  }

  static async logout(): Promise<void> {
    clearStoredCreds();
    if (!isNativeAndroidApp()) {
      await fetch('/api/auth/dropbox/logout', {
        method: 'POST',
        credentials: 'include',
      }).catch(() => {});
    }
  }

  static async listFiles(folderPath: string = ''): Promise<DropboxRemoteNote[]> {
    const creds = getStoredCreds();
    if (creds) {
      let token = await refreshDirectTokenIfNeeded(false);
      const baseFolder = normalizeDropboxBaseFolder(folderPath);

      let listRes = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          path: baseFolder,
          recursive: true,
          include_deleted: false,
        }),
      });

      if (listRes.status === 401) {
        token = await refreshDirectTokenIfNeeded(true);
        listRes = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            path: baseFolder,
            recursive: true,
            include_deleted: false,
          }),
        });
      }

      if (listRes.status === 409) {
        const errBody = (await listRes.json().catch(() => ({}))) as { error_summary?: string };
        if (errBody.error_summary?.includes('path/not_found')) {
          return [];
        }
        throw new Error(errBody.error_summary || 'Dropbox folder error');
      }

      if (!listRes.ok) {
        throw new Error(`Failed to list Dropbox files (${listRes.status})`);
      }

      type DbxEntry = {
        '.tag': string;
        id?: string;
        name: string;
        path_lower?: string;
        path_display?: string;
        rev?: string;
        size?: number;
        server_modified?: string;
        client_modified?: string;
      };

      const firstPage = (await listRes.json()) as {
        entries?: DbxEntry[];
        cursor?: string;
        has_more?: boolean;
      };

      const allEntries: DbxEntry[] = [...(firstPage.entries || [])];
      let cursor = firstPage.cursor;
      let hasMore = Boolean(firstPage.has_more);

      while (hasMore && cursor && allEntries.length < 250) {
        const contRes = await fetch('https://api.dropboxapi.com/2/files/list_folder/continue', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ cursor }),
        });
        if (!contRes.ok) break;
        const contData = (await contRes.json()) as {
          entries?: DbxEntry[];
          cursor?: string;
          has_more?: boolean;
        };
        allEntries.push(...(contData.entries || []));
        cursor = contData.cursor;
        hasMore = Boolean(contData.has_more);
      }

      const noteEntries = allEntries
        .filter((e) => e['.tag'] === 'file' && SUPPORTED_NOTE_EXT.test(e.name))
        .slice(0, 60);

      const files = await Promise.all(
        noteEntries.map(async (entry) => {
          const targetPath = entry.path_display || entry.path_lower || `/${entry.name}`;
          let content = '';
          try {
            const dlRes = await fetch('https://content.dropboxapi.com/2/files/download', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Dropbox-API-Arg': encodeDropboxApiArg({ path: entry.path_lower || targetPath }),
              },
            });
            if (dlRes.ok) {
              content = await dlRes.text();
            }
          } catch {
            content = '';
          }

          let relPath = targetPath;
          if (baseFolder && relPath.toLowerCase().startsWith(baseFolder.toLowerCase())) {
            relPath = relPath.slice(baseFolder.length);
          }
          relPath = relPath.replace(/^\/+/, '') || entry.name;

          const sizeBytes = entry.size ?? new TextEncoder().encode(content).byteLength;
          const modIso = entry.server_modified || entry.client_modified || new Date().toISOString();
          const modMs = new Date(modIso).getTime();

          return {
            id: `dropbox-${entry.id || entry.rev || relPath}`,
            remoteId: entry.id || targetPath,
            rev: entry.rev,
            name: entry.name,
            source: 'Dropbox' as const,
            relativePath: relPath,
            size: formatSizeLabel(sizeBytes),
            modifiedAt: new Date(modMs).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }),
            modifiedTimeMs: modMs,
            content,
          };
        })
      );

      return files;
    }

    const params = new URLSearchParams();
    if (folderPath.trim()) {
      params.set('folder', folderPath.trim());
    }
    const query = params.toString();
    const res = await fetch(`/api/dropbox/files${query ? `?${query}` : ''}`, {
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to load Dropbox files (${res.status})`);
    }
    return (data.files || []).map((f: any) => ({
      id: f.id,
      remoteId: f.remoteId || f.id,
      rev: f.rev,
      name: f.name,
      source: 'Dropbox' as const,
      modifiedAt: f.modifiedAt,
      modifiedTimeMs: f.modifiedTimeMs || Date.now(),
      size: f.size,
      content: f.content || '',
      relativePath: f.relativePath || f.name,
    }));
  }

  static async writeFile(params: {
    folderPath?: string;
    relativePath: string;
    content: string;
    rev?: string;
  }): Promise<{ ok: boolean; id?: string; rev?: string; pathDisplay?: string }> {
    const creds = getStoredCreds();
    if (creds) {
      let token = await refreshDirectTokenIfNeeded(false);
      const baseFolder = normalizeDropboxBaseFolder(params.folderPath || '');
      const cleanRel = params.relativePath.replace(/^\/+/, '');
      const fullPath = baseFolder ? `${baseFolder}/${cleanRel}` : `/${cleanRel}`;
      const bodyBytes = new TextEncoder().encode(params.content);

      const uploadHeaders = (tk: string) => ({
        Authorization: `Bearer ${tk}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': encodeDropboxApiArg({
          path: fullPath,
          mode: 'overwrite',
          autorename: false,
          mute: true,
        }),
      });

      let upRes = await fetch('https://content.dropboxapi.com/2/files/upload', {
        method: 'POST',
        headers: uploadHeaders(token),
        body: bodyBytes,
      });

      if (upRes.status === 401) {
        token = await refreshDirectTokenIfNeeded(true);
        upRes = await fetch('https://content.dropboxapi.com/2/files/upload', {
          method: 'POST',
          headers: uploadHeaders(token),
          body: bodyBytes,
        });
      }

      if (!upRes.ok) {
        const errBody = (await upRes.json().catch(() => ({}))) as { error_summary?: string };
        throw new Error(errBody.error_summary || `Dropbox upload failed (${upRes.status})`);
      }

      const uploaded = (await upRes.json()) as {
        id?: string;
        rev?: string;
        path_display?: string;
      };
      return {
        ok: true,
        id: uploaded.id,
        rev: uploaded.rev,
        pathDisplay: uploaded.path_display,
      };
    }

    const res = await fetch('/api/dropbox/file', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to upload file to Dropbox (${res.status})`);
    }
    return data;
  }
}
