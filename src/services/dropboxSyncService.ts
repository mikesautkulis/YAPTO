import { RemoteCloudFile } from '../types';

export interface DropboxStatusResponse {
  configured: boolean;
  connected: boolean;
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

export class DropboxSyncService {
  static async getStatus(): Promise<DropboxStatusResponse> {
    const res = await fetch('/api/auth/dropbox/status', { credentials: 'include' });
    if (!res.ok) {
      throw new Error('Unable to check Dropbox OAuth status');
    }
    return res.json();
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
    await fetch('/api/auth/dropbox/logout', {
      method: 'POST',
      credentials: 'include',
    });
  }

  static async listFiles(folderPath: string = ''): Promise<DropboxRemoteNote[]> {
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
