import { RemoteCloudFile } from '../types';

export interface GitHubStatusResponse {
  configured: boolean;
  connected: boolean;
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

export class GitHubSyncService {
  static async getStatus(): Promise<GitHubStatusResponse> {
    const res = await fetch('/api/auth/github/status', { credentials: 'include' });
    if (!res.ok) {
      throw new Error('Unable to check GitHub OAuth status');
    }
    return res.json();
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
    await fetch('/api/auth/github/logout', {
      method: 'POST',
      credentials: 'include',
    });
  }

  static async listRepos(): Promise<GitHubRepoInfo[]> {
    const res = await fetch('/api/github/repos', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to load repositories (${res.status})`);
    }
    return data.repos || [];
  }

  static async listFiles(repo: string, branch: string): Promise<GitHubRemoteNote[]> {
    const params = new URLSearchParams({ repo, branch });
    const res = await fetch(`/api/github/files?${params.toString()}`, {
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to load GitHub files (${res.status})`);
    }
    return (data.files || []).map((f: any) => ({
      id: f.id,
      name: f.name,
      source: 'GitHub' as const,
      modifiedAt: f.modifiedAt,
      modifiedTimeMs: f.modifiedTimeMs || Date.now(),
      size: f.size,
      content: f.content || '',
      relativePath: f.relativePath,
      sha: f.sha,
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

  static async getReadmePreview(
    repo: string,
    branch: string
  ): Promise<GitHubReadmePreviewResponse> {
    const params = new URLSearchParams({ repo, branch });
    const res = await fetch(`/api/github/readme?${params.toString()}`, {
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Failed to load README preview (${res.status})`);
    }
    return data as GitHubReadmePreviewResponse;
  }
}

export interface GitHubReadmePreviewResponse {
  summaryContent: string;
  remoteExists: boolean;
  remoteSha?: string;
  remoteContent?: string;
  targetPath: string;
  iconAssetPath?: string;
  iconAssetContent?: string;
  iconRemoteExists?: boolean;
  iconRemoteSha?: string;
}
