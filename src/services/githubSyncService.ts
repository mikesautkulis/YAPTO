import { RemoteCloudFile } from '../types';
import { SUPPORTED_NOTE_EXT_REGEX } from '../utils/filePaths';
import {
  DEFAULT_GITHUB_CLIENT_ID,
  base64ToUtf8,
  isNativeAndroidApp,
  utf8ToBase64,
} from '../utils/nativeRuntime';
import { pollNativeGitHubDeviceToken, startNativeGitHubDeviceFlow } from './yaptoNativeBridge';

const GITHUB_API_BASE = 'https://api.github.com';
const SUPPORTED_NOTE_EXT = SUPPORTED_NOTE_EXT_REGEX;
const DIRECT_TOKEN_KEY = 'yapto_apk_github_token';
const DIRECT_USER_KEY = 'yapto_apk_github_user';
const GITHUB_CLIENT_ID_KEY = 'yapto_apk_github_client_id';

export interface GitHubStatusResponse {
  configured: boolean;
  connected: boolean;
  mode?: 'oauth' | 'pat';
  login?: string;
  email?: string;
  avatarUrl?: string;
  callbackUrl: string;
}

export interface GitHubRepoInfo {
  fullName: string;
  defaultBranch: string;
  private: boolean;
}

export interface GitHubRemoteNote extends RemoteCloudFile {
  source: 'GitHub';
  relativePath: string;
  sha: string;
  modifiedTimeMs: number;
}

interface StoredGitHubUser {
  login: string;
  email?: string;
  avatarUrl?: string;
}

function getStoredDirectToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(DIRECT_TOKEN_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

function getStoredDirectUser(): StoredGitHubUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DIRECT_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredGitHubUser;
    return parsed?.login ? parsed : null;
  } catch {
    return null;
  }
}

function clearDirectCredentials(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DIRECT_TOKEN_KEY);
    window.localStorage.removeItem(DIRECT_USER_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function directGitHubFetch(
  apiPath: string,
  token: string,
  init?: RequestInit
): Promise<Response> {
  return fetch(`${GITHUB_API_BASE}${apiPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init?.headers || {}),
    },
  });
}

function formatSizeLabel(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

export interface GitHubDeviceCodeResponse {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

export class GitHubSyncService {
  static hasDirectToken(): boolean {
    return Boolean(getStoredDirectToken());
  }

  static getStoredClientId(): string {
    if (typeof window === 'undefined') return DEFAULT_GITHUB_CLIENT_ID;
    try {
      return window.localStorage.getItem(GITHUB_CLIENT_ID_KEY)?.trim() || DEFAULT_GITHUB_CLIENT_ID;
    } catch {
      return DEFAULT_GITHUB_CLIENT_ID;
    }
  }

  static setStoredClientId(clientId: string): void {
    if (typeof window === 'undefined') return;
    try {
      const clean = clientId.trim();
      if (clean) {
        window.localStorage.setItem(GITHUB_CLIENT_ID_KEY, clean);
      } else {
        window.localStorage.removeItem(GITHUB_CLIENT_ID_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  static async startDeviceFlow(rawClientId?: string): Promise<GitHubDeviceCodeResponse> {
    const clientId = (rawClientId ?? this.getStoredClientId()).trim();
    if (!clientId) {
      throw new Error('Enter a GitHub OAuth App Client ID first (with Device Flow enabled).');
    }
    this.setStoredClientId(clientId);

    const data = await startNativeGitHubDeviceFlow(clientId, 'repo read:user user:email');
    if (data.error || !data.device_code || !data.user_code) {
      const hint =
        data.error === 'incorrect_client_credentials' || data.error === 'unauthorized_client'
          ? ' Check that Client ID is valid and "Enable Device Flow" is checked in your GitHub OAuth App settings.'
          : '';
      throw new Error(
        (data.error_description || data.error || 'Failed to start GitHub Device Flow.') + hint
      );
    }

    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri || 'https://github.com/login/device',
      expiresIn: Number(data.expires_in) || 900,
      interval: Math.max(5, Number(data.interval) || 5),
    };
  }

  static async pollDeviceTokenOnce(
    clientId: string,
    deviceCode: string
  ): Promise<
    | { status: 'pending'; interval?: number }
    | { status: 'authorized'; session: GitHubStatusResponse }
  > {
    const res = await pollNativeGitHubDeviceToken(clientId.trim(), deviceCode.trim());
    if (res.access_token) {
      const session = await this.connectWithToken(res.access_token);
      return { status: 'authorized', session };
    }
    if (res.error === 'authorization_pending') {
      return { status: 'pending' };
    }
    if (res.error === 'slow_down') {
      return { status: 'pending', interval: Math.max(10, Number(res.interval) || 10) };
    }
    if (res.error === 'expired_token') {
      throw new Error('GitHub Device Flow code expired. Start sign-in again.');
    }
    if (res.error === 'access_denied') {
      throw new Error('GitHub authorization was denied.');
    }
    throw new Error(res.error_description || res.error || 'Unable to complete GitHub Device Flow.');
  }

  static async connectWithToken(rawToken: string): Promise<GitHubStatusResponse> {
    const token = rawToken.trim();
    if (!token) {
      throw new Error('Please paste a GitHub Personal Access Token.');
    }

    const userRes = await directGitHubFetch('/user', token);
    if (!userRes.ok) {
      const errBody = (await userRes.json().catch(() => ({}))) as { message?: string };
      throw new Error(
        errBody.message ||
          `GitHub token verification failed (${userRes.status}). Check token scopes.`
      );
    }

    const user = (await userRes.json()) as {
      login: string;
      email?: string | null;
      avatar_url?: string;
    };

    const storedUser: StoredGitHubUser = {
      login: user.login,
      email: user.email || undefined,
      avatarUrl: user.avatar_url || undefined,
    };

    try {
      window.localStorage.setItem(DIRECT_TOKEN_KEY, token);
      window.localStorage.setItem(DIRECT_USER_KEY, JSON.stringify(storedUser));
    } catch {
      throw new Error('Unable to save GitHub token to device storage.');
    }

    return {
      configured: true,
      connected: true,
      mode: 'pat',
      login: storedUser.login,
      email: storedUser.email,
      avatarUrl: storedUser.avatarUrl,
      callbackUrl: 'direct-pat',
    };
  }

  static async getStatus(): Promise<GitHubStatusResponse> {
    const directToken = getStoredDirectToken();
    if (directToken) {
      const cachedUser = getStoredDirectUser();
      return {
        configured: true,
        connected: true,
        mode: 'pat',
        login: cachedUser?.login || 'GitHub User',
        email: cachedUser?.email,
        avatarUrl: cachedUser?.avatarUrl,
        callbackUrl: 'direct-pat',
      };
    }

    if (isNativeAndroidApp()) {
      return {
        configured: Boolean(this.getStoredClientId()),
        connected: false,
        mode: 'pat',
        callbackUrl: 'direct-pat',
      };
    }

    try {
      const res = await fetch('/api/auth/github/status', { credentials: 'include' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        return {
          configured: false,
          connected: false,
          mode: 'pat',
          callbackUrl: 'direct-pat',
        };
      }
      const data = (await res.json()) as GitHubStatusResponse;
      return { ...data, mode: 'oauth' };
    } catch {
      return {
        configured: false,
        connected: false,
        mode: 'pat',
        callbackUrl: 'direct-pat',
      };
    }
  }

  static async getAuthUrl(): Promise<{ url: string; redirectUri: string }> {
    const res = await fetch('/api/auth/github/url', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'GitHub OAuth is not configured on the server.');
    }
    return data;
  }

  static async logout(): Promise<void> {
    clearDirectCredentials();
    if (!isNativeAndroidApp()) {
      await fetch('/api/auth/github/logout', {
        method: 'POST',
        credentials: 'include',
      }).catch(() => {});
    }
  }

  static async listRepos(): Promise<GitHubRepoInfo[]> {
    const directToken = getStoredDirectToken();
    if (directToken) {
      const ghRes = await directGitHubFetch(
        '/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator',
        directToken
      );
      if (ghRes.status === 401) {
        clearDirectCredentials();
        throw new Error('GitHub token expired or revoked. Please reconnect.');
      }
      if (!ghRes.ok) {
        const errBody = (await ghRes.json().catch(() => ({}))) as { message?: string };
        throw new Error(errBody.message || `Failed to fetch GitHub repositories (${ghRes.status})`);
      }
      const repos = (await ghRes.json()) as {
        full_name: string;
        default_branch: string;
        private: boolean;
      }[];
      return repos.map((r) => ({
        fullName: r.full_name,
        defaultBranch: r.default_branch,
        private: r.private,
      }));
    }

    const res = await fetch('/api/github/repos', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to load repositories (${res.status})`);
    }
    return data.repos || [];
  }

  static async listFiles(repo: string, branch: string): Promise<GitHubRemoteNote[]> {
    const directToken = getStoredDirectToken();
    if (directToken) {
      const cleanRepo = repo.trim();
      const cleanBranch = (branch || 'main').trim();
      const branchRefRes = await directGitHubFetch(
        `/repos/${cleanRepo}/branches/${encodeURIComponent(cleanBranch)}`,
        directToken
      );
      if (branchRefRes.status === 404) {
        return [];
      }
      if (branchRefRes.status === 401) {
        clearDirectCredentials();
        throw new Error('GitHub token expired or revoked. Please reconnect.');
      }
      if (!branchRefRes.ok) {
        const errBody = (await branchRefRes.json().catch(() => ({}))) as { message?: string };
        throw new Error(errBody.message || `Unable to read branch ${cleanBranch}`);
      }

      const branchData = (await branchRefRes.json()) as {
        commit?: { sha?: string; commit?: { committer?: { date?: string } } };
      };
      const commitSha = branchData.commit?.sha;
      const branchDate = branchData.commit?.commit?.committer?.date || new Date().toISOString();
      if (!commitSha) return [];

      const treeRes = await directGitHubFetch(
        `/repos/${cleanRepo}/git/trees/${commitSha}?recursive=1`,
        directToken
      );
      if (!treeRes.ok) {
        throw new Error(`Unable to read repository file tree (${treeRes.status})`);
      }

      const treeJson = (await treeRes.json()) as {
        tree?: { path: string; type: string; sha: string; size?: number }[];
      };

      const noteEntries = (treeJson.tree || [])
        .filter((item) => item.type === 'blob' && SUPPORTED_NOTE_EXT.test(item.path))
        .slice(0, 60);

      const files = await Promise.all(
        noteEntries.map(async (entry) => {
          const blobRes = await directGitHubFetch(
            `/repos/${cleanRepo}/git/blobs/${entry.sha}`,
            directToken
          );
          if (blobRes.status === 401) {
            clearDirectCredentials();
            throw new Error('GitHub token expired or revoked. Please reconnect.');
          }
          if (!blobRes.ok) {
            throw new Error(`Unable to read "${entry.path}" from GitHub (${blobRes.status}).`);
          }
          const blob = (await blobRes.json()) as { content?: string; encoding?: string };
          if (blob.encoding !== 'base64' || typeof blob.content !== 'string') {
            throw new Error(`Unexpected response while reading "${entry.path}" from GitHub.`);
          }
          const content = base64ToUtf8(blob.content);

          const sizeBytes = entry.size ?? new TextEncoder().encode(content).byteLength;
          const modMs = new Date(branchDate).getTime();
          return {
            id: `github-${entry.sha}-${entry.path}`,
            name: entry.path.split('/').pop() || entry.path,
            source: 'GitHub' as const,
            relativePath: entry.path,
            sha: entry.sha,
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

    const params = new URLSearchParams({ repo, branch });
    const res = await fetch(`/api/github/files?${params.toString()}`, {
      credentials: 'include',
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      files?: Array<{
        id: string;
        name: string;
        modifiedAt: string;
        modifiedTimeMs?: number;
        size: string | number;
        content?: string;
        relativePath?: string;
        sha?: string;
      }>;
    };
    if (!res.ok) {
      throw new Error(data.error || `Failed to load GitHub files (${res.status})`);
    }
    return (data.files || []).map((f) => ({
      id: f.id,
      name: f.name,
      source: 'GitHub' as const,
      modifiedAt: f.modifiedAt,
      modifiedTimeMs: f.modifiedTimeMs || Date.now(),
      size: typeof f.size === 'number' ? formatSizeLabel(f.size) : f.size,
      content: f.content || '',
      relativePath: f.relativePath || f.name,
      sha: f.sha || '',
    }));
  }

  static async writeFile(params: {
    repo: string;
    branch: string;
    filePath: string;
    content: string;
    sha?: string;
    message?: string;
  }): Promise<{ ok: boolean; sha?: string }> {
    const directToken = getStoredDirectToken();
    if (directToken) {
      const cleanFilePath = params.filePath.replace(/^\/+/, '');
      const encodedPath = cleanFilePath.split('/').map(encodeURIComponent).join('/');
      const ghRes = await directGitHubFetch(
        `/repos/${params.repo.trim()}/contents/${encodedPath}`,
        directToken,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: params.message || `Sync ${cleanFilePath} from YAPTO`,
            content: utf8ToBase64(params.content),
            branch: (params.branch || 'main').trim(),
            ...(params.sha ? { sha: params.sha } : {}),
          }),
        }
      );

      if (ghRes.status === 401) {
        clearDirectCredentials();
        throw new Error('GitHub token expired or revoked. Please reconnect.');
      }
      if (!ghRes.ok) {
        const errBody = (await ghRes.json().catch(() => ({}))) as { message?: string };
        throw new Error(errBody.message || `GitHub commit failed (${ghRes.status})`);
      }
      const data = (await ghRes.json()) as { content?: { sha?: string } };
      return { ok: true, sha: data.content?.sha };
    }

    const res = await fetch('/api/github/file', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to commit file to GitHub (${res.status})`);
    }
    return data;
  }
}
