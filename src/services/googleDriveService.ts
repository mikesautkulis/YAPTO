import { NoteFile, RemoteCloudFile } from '../types';
import { formatNoteRelativePath } from '../utils/filePaths';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const SYNC_FOLDER_NAME = 'YAPTO-Notes';

export class GoogleDriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Please sign in with Google again.') {
    super(message);
    this.name = 'GoogleDriveAuthError';
  }
}

interface DriveFileResource {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  size?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
}

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new GoogleDriveAuthError();
  }
  return res;
}

function formatDriveBytes(sizeStr?: string, contentLength?: number): string {
  const bytes = sizeStr ? Number(sizeStr) : contentLength || 0;
  if (!bytes || isNaN(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatDriveTimestamp(iso?: string): string {
  if (!iso) return 'Recently';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Recently';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export class GoogleDriveService {
  static async ensureSyncFolder(accessToken: string): Promise<{ id: string; name: string }> {
    const query = encodeURIComponent(
      `name = '${SYNC_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const searchRes = await driveFetch(
      `${DRIVE_API_BASE}/files?q=${query}&fields=files(id,name)&pageSize=1`,
      accessToken
    );
    if (!searchRes.ok) {
      throw new Error(`Unable to check Google Drive folder (${searchRes.status})`);
    }
    const data = (await searchRes.json()) as { files?: DriveFileResource[] };
    if (data.files && data.files.length > 0) {
      return { id: data.files[0].id, name: data.files[0].name };
    }

    const createRes = await driveFetch(`${DRIVE_API_BASE}/files`, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: SYNC_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    if (!createRes.ok) {
      throw new Error(`Unable to create Google Drive folder (${createRes.status})`);
    }
    const created = (await createRes.json()) as DriveFileResource;
    return { id: created.id, name: created.name };
  }

  static async downloadFileContent(accessToken: string, fileId: string): Promise<string> {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      accessToken
    );
    if (!res.ok) {
      throw new Error(`Failed to download Drive file (${res.status})`);
    }
    return await res.text();
  }

  static async listRemoteNotes(
    accessToken: string,
    includeContent: boolean = true
  ): Promise<{
    folderId: string;
    items: (RemoteCloudFile & {
      remoteId: string;
      relativePath: string;
      modifiedTimeMs: number;
    })[];
  }> {
    const folder = await GoogleDriveService.ensureSyncFolder(accessToken);
    const q = encodeURIComponent(
      `'${folder.id}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`
    );
    const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,size,appProperties)');
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=100`,
      accessToken
    );
    if (!res.ok) {
      throw new Error(`Failed to list Google Drive files (${res.status})`);
    }
    const data = (await res.json()) as { files?: DriveFileResource[] };
    const files = (data.files || []).filter((f) => /\.(md|markdown|txt)$/i.test(f.name));

    const results: (RemoteCloudFile & {
      remoteId: string;
      relativePath: string;
      modifiedTimeMs: number;
    })[] = [];

    for (const file of files) {
      let content = '';
      if (includeContent) {
        try {
          content = await GoogleDriveService.downloadFileContent(accessToken, file.id);
        } catch (err) {
          if (err instanceof GoogleDriveAuthError) throw err;
          content = '';
        }
      }
      const relativePath = file.appProperties?.yaptoPath || file.name;
      const modifiedTimeMs = file.modifiedTime ? new Date(file.modifiedTime).getTime() : Date.now();
      results.push({
        id: `gdrive-${file.id}`,
        remoteId: file.id,
        name: file.name,
        relativePath,
        source: 'Google Drive',
        modifiedAt: formatDriveTimestamp(file.modifiedTime),
        modifiedTimeMs,
        size: formatDriveBytes(file.size, content.length),
        content,
      });
    }

    return { folderId: folder.id, items: results };
  }

  static async createRemoteNote(
    accessToken: string,
    folderId: string,
    note: NoteFile
  ): Promise<string> {
    const boundary = `yapto_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const mimeType = note.name.toLowerCase().endsWith('.md') ? 'text/markdown' : 'text/plain';
    const relativePath = formatNoteRelativePath(note.path, note.name);
    const metadata = {
      name: note.name,
      parents: [folderId],
      mimeType,
      appProperties: {
        yaptoPath: relativePath,
      },
    };

    const body =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
      `${note.content}\r\n` +
      `--${boundary}--`;

    const res = await driveFetch(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
      accessToken,
      {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Google Drive upload failed (${res.status}): ${errText}`);
    }
    const created = (await res.json()) as { id: string };
    return created.id;
  }

  static async updateRemoteNote(
    accessToken: string,
    fileId: string,
    note: NoteFile
  ): Promise<void> {
    const mimeType = note.name.toLowerCase().endsWith('.md') ? 'text/markdown' : 'text/plain';
    const res = await driveFetch(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=media`,
      accessToken,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': `${mimeType}; charset=UTF-8`,
        },
        body: note.content,
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Google Drive update failed (${res.status}): ${errText}`);
    }
  }
}
