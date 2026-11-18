import { NoteFile, SyncConflict, RemoteCloudFile } from '../types';
import { formatNoteRelativePath, normalizeFolderPath, parsePathAndName } from '../utils/filePaths';
import { getGoogleAccessToken } from './googleAuthService';
import { GoogleDriveService } from './googleDriveService';
import { GitHubSyncService } from './githubSyncService';
import { DropboxSyncService } from './dropboxSyncService';

export interface PendingRemoteWrite {
  provider: 'Google Drive' | 'Dropbox' | 'GitHub';
  operation: 'create' | 'overwrite';
  noteId: string;
  fileName: string;
  relativePath: string;
  content: string;
  remoteId?: string;
  driveFolderId?: string;
  dropboxFolder?: string;
  dropboxRev?: string;
  githubRepo?: string;
  githubBranch?: string;
  githubSha?: string;
}

export interface CloudSyncPlanResult {
  syncedNotes: NoteFile[];
  conflicts: SyncConflict[];
  pendingOverwrites: PendingRemoteWrite[];
  createdRemoteCount: number;
  pulledRemoteCount: number;
  syncedCount: number;
  driveRemoteFiles: RemoteCloudFile[];
  dropboxRemoteFiles: RemoteCloudFile[];
  githubRemoteFiles: RemoteCloudFile[];
}

export class CloudSyncService {
  /**
   * Lists real remote notes from connected Google Drive, Dropbox, and/or GitHub repositories.
   */
  static async fetchAllRemoteFiles(options: {
    googleDriveConnected: boolean;
    dropboxConnected?: boolean;
    dropboxFolder?: string;
    githubConnected: boolean;
    githubRepo?: string;
    githubBranch?: string;
  }): Promise<{
    files: RemoteCloudFile[];
    driveAuthExpired: boolean;
    dropboxError?: string;
    githubError?: string;
  }> {
    const files: RemoteCloudFile[] = [];
    let driveAuthExpired = false;
    let dropboxError: string | undefined;
    let githubError: string | undefined;

    if (options.googleDriveConnected) {
      const token = getGoogleAccessToken();
      if (!token) {
        driveAuthExpired = true;
      } else {
        try {
          const driveRes = await GoogleDriveService.listRemoteNotes(token, true);
          files.push(...driveRes.items);
        } catch (err: any) {
          if (err?.name === 'GoogleDriveAuthError') {
            driveAuthExpired = true;
          } else {
            throw err;
          }
        }
      }
    }

    if (options.dropboxConnected) {
      try {
        const dbxFiles = await DropboxSyncService.listFiles(options.dropboxFolder || '');
        files.push(...dbxFiles);
      } catch (err: any) {
        dropboxError = err?.message || 'Unable to load Dropbox files';
      }
    }

    if (options.githubConnected && options.githubRepo) {
      try {
        const ghFiles = await GitHubSyncService.listFiles(
          options.githubRepo,
          options.githubBranch || 'main'
        );
        files.push(...ghFiles);
      } catch (err: any) {
        githubError = err?.message || 'Unable to load GitHub files';
      }
    }

    return { files, driveAuthExpired, dropboxError, githubError };
  }

  /**
   * Performs real synchronization with Google Drive, Dropbox, and/or GitHub.
   * Non-destructive operations (creating missing remote files, pulling unmodified notes, importing new remote notes)
   * execute automatically. Overwriting any existing remote file is staged in `pendingOverwrites` so the UI
   * always presents an explicit user confirmation modal first.
   */
  static async performSync(
    localNotes: NoteFile[],
    providers: {
      googleDrive: boolean;
      dropbox: boolean;
      dropboxFolder?: string;
      github?: boolean;
      githubRepo?: string;
      githubBranch?: string;
    }
  ): Promise<CloudSyncPlanResult> {
    const updatedNotes = localNotes.map((n) => ({ ...n }));
    const conflicts: SyncConflict[] = [];
    const pendingOverwrites: PendingRemoteWrite[] = [];
    let createdRemoteCount = 0;
    let pulledRemoteCount = 0;
    const driveRemoteFiles: RemoteCloudFile[] = [];
    const dropboxRemoteFiles: RemoteCloudFile[] = [];
    const githubRemoteFiles: RemoteCloudFile[] = [];

    // 1. Google Drive Real Sync
    if (providers.googleDrive) {
      const token = getGoogleAccessToken();
      if (!token) {
        const err = new Error(
          'Google Drive sign-in session expired. Please click Sign in with Google.'
        );
        err.name = 'GoogleDriveAuthError';
        throw err;
      }

      const driveListing = await GoogleDriveService.listRemoteNotes(token, true);
      driveRemoteFiles.push(...driveListing.items);

      const matchedLocalIds = new Set<string>();

      for (const rf of driveListing.items) {
        const localIdx = updatedNotes.findIndex(
          (n) =>
            (n.remoteIdGoogle && n.remoteIdGoogle === rf.remoteId) ||
            formatNoteRelativePath(n.path, n.name).toLowerCase() ===
              rf.relativePath.toLowerCase() ||
            n.name.toLowerCase() === rf.name.toLowerCase()
        );

        if (localIdx === -1) {
          // New file on Drive -> import locally
          const parsed = parsePathAndName(rf.relativePath);
          const imported: NoteFile = {
            id: `gdrive-note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: parsed.name,
            path: parsed.path,
            content: rf.content,
            modifiedAt: rf.modifiedTimeMs || Date.now(),
            createdAt: rf.modifiedTimeMs || Date.now(),
            isTodo: parsed.name.toLowerCase() === 'todo.txt',
            isQuickNote: parsed.name.toLowerCase() === 'daily-notes.md',
            syncStatus: 'synced',
            remoteIdGoogle: rf.remoteId,
          };
          updatedNotes.push(imported);
          matchedLocalIds.add(imported.id);
          pulledRemoteCount++;
        } else {
          const local = updatedNotes[localIdx];
          matchedLocalIds.add(local.id);

          if (local.content === rf.content) {
            updatedNotes[localIdx] = {
              ...local,
              remoteIdGoogle: rf.remoteId,
              syncStatus: 'synced',
            };
          } else if (local.syncStatus !== 'modified') {
            // Pull newer/changed remote content safely
            updatedNotes[localIdx] = {
              ...local,
              content: rf.content,
              modifiedAt: rf.modifiedTimeMs || Date.now(),
              remoteIdGoogle: rf.remoteId,
              syncStatus: 'synced',
            };
            pulledRemoteCount++;
          } else if (rf.modifiedTimeMs > local.modifiedAt + 2000) {
            // Both edited -> conflict resolver
            updatedNotes[localIdx] = {
              ...local,
              remoteIdGoogle: rf.remoteId,
              syncStatus: 'conflict',
            };
            conflicts.push({
              fileId: local.id,
              fileName: local.name,
              localContent: local.content,
              remoteContent: rf.content,
              remoteSource: 'Google Drive',
              timestamp: Date.now(),
            });
          } else {
            // Local edits are newer than remote -> stage overwrite confirmation
            pendingOverwrites.push({
              provider: 'Google Drive',
              operation: 'overwrite',
              noteId: local.id,
              fileName: local.name,
              relativePath: formatNoteRelativePath(local.path, local.name),
              content: local.content,
              remoteId: rf.remoteId,
              driveFolderId: driveListing.folderId,
            });
          }
        }
      }

      // Upload local notes missing from Drive (non-destructive creation)
      for (let i = 0; i < updatedNotes.length; i++) {
        const local = updatedNotes[i];
        if (!matchedLocalIds.has(local.id)) {
          const newRemoteId = await GoogleDriveService.createRemoteNote(
            token,
            driveListing.folderId,
            local
          );
          updatedNotes[i] = {
            ...local,
            remoteIdGoogle: newRemoteId,
            syncStatus: 'synced',
          };
          createdRemoteCount++;
        }
      }
    }

    // 2. GitHub Real Sync
    if (providers.github && providers.githubRepo) {
      const repo = providers.githubRepo.trim();
      const branch = (providers.githubBranch || 'main').trim();
      const ghFiles = await GitHubSyncService.listFiles(repo, branch);
      githubRemoteFiles.push(...ghFiles);

      const matchedLocalIds = new Set<string>();

      for (const rf of ghFiles) {
        const localIdx = updatedNotes.findIndex(
          (n) =>
            formatNoteRelativePath(n.path, n.name).toLowerCase() ===
              rf.relativePath.toLowerCase() ||
            (normalizeFolderPath(n.path) === '/' &&
              n.name.toLowerCase() === rf.name.toLowerCase() &&
              !rf.relativePath.includes('/'))
        );

        if (localIdx === -1) {
          const parsed = parsePathAndName(rf.relativePath);
          const imported: NoteFile = {
            id: `github-note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: parsed.name,
            path: parsed.path,
            content: rf.content,
            modifiedAt: rf.modifiedTimeMs || Date.now(),
            createdAt: rf.modifiedTimeMs || Date.now(),
            isTodo: parsed.name.toLowerCase() === 'todo.txt',
            isQuickNote: parsed.name.toLowerCase() === 'daily-notes.md',
            syncStatus: 'synced',
          };
          updatedNotes.push(imported);
          matchedLocalIds.add(imported.id);
          pulledRemoteCount++;
        } else {
          const local = updatedNotes[localIdx];
          matchedLocalIds.add(local.id);

          if (local.content === rf.content) {
            if (local.syncStatus !== 'conflict') {
              updatedNotes[localIdx] = { ...local, syncStatus: 'synced' };
            }
          } else if (local.syncStatus !== 'modified') {
            updatedNotes[localIdx] = {
              ...local,
              content: rf.content,
              modifiedAt: rf.modifiedTimeMs || Date.now(),
              syncStatus: 'synced',
            };
            pulledRemoteCount++;
          } else {
            // Existing file in GitHub differs -> require explicit overwrite confirmation
            pendingOverwrites.push({
              provider: 'GitHub',
              operation: 'overwrite',
              noteId: local.id,
              fileName: local.name,
              relativePath: rf.relativePath,
              content: local.content,
              githubRepo: repo,
              githubBranch: branch,
              githubSha: rf.sha,
            });
          }
        }
      }

      // Create missing files in GitHub repo (non-destructive)
      for (let i = 0; i < updatedNotes.length; i++) {
        const local = updatedNotes[i];
        if (!matchedLocalIds.has(local.id)) {
          const relPath = formatNoteRelativePath(local.path, local.name);
          await GitHubSyncService.writeFile({
            repo,
            branch,
            filePath: relPath,
            content: local.content,
            message: `Add ${relPath} from YAPTO`,
          });
          updatedNotes[i] = { ...local, syncStatus: 'synced' };
          createdRemoteCount++;
        }
      }
    }

    // 3. Dropbox Real Sync
    if (providers.dropbox) {
      const folderPath = (providers.dropboxFolder || '').trim();
      const dbxFiles = await DropboxSyncService.listFiles(folderPath);
      dropboxRemoteFiles.push(...dbxFiles);

      const matchedLocalIds = new Set<string>();

      for (const rf of dbxFiles) {
        const localIdx = updatedNotes.findIndex(
          (n) =>
            (n.remoteIdDropbox && n.remoteIdDropbox === rf.remoteId) ||
            formatNoteRelativePath(n.path, n.name).toLowerCase() ===
              rf.relativePath.toLowerCase() ||
            (normalizeFolderPath(n.path) === '/' &&
              n.name.toLowerCase() === rf.name.toLowerCase() &&
              !rf.relativePath.includes('/'))
        );

        if (localIdx === -1) {
          const parsed = parsePathAndName(rf.relativePath);
          const imported: NoteFile = {
            id: `dropbox-note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: parsed.name,
            path: parsed.path,
            content: rf.content,
            modifiedAt: rf.modifiedTimeMs || Date.now(),
            createdAt: rf.modifiedTimeMs || Date.now(),
            isTodo: parsed.name.toLowerCase() === 'todo.txt',
            isQuickNote: parsed.name.toLowerCase() === 'daily-notes.md',
            syncStatus: 'synced',
            remoteIdDropbox: rf.remoteId,
          };
          updatedNotes.push(imported);
          matchedLocalIds.add(imported.id);
          pulledRemoteCount++;
        } else {
          const local = updatedNotes[localIdx];
          matchedLocalIds.add(local.id);

          if (local.content === rf.content) {
            if (local.syncStatus !== 'conflict') {
              updatedNotes[localIdx] = {
                ...local,
                remoteIdDropbox: rf.remoteId,
                syncStatus: 'synced',
              };
            }
          } else if (local.syncStatus !== 'modified') {
            updatedNotes[localIdx] = {
              ...local,
              content: rf.content,
              modifiedAt: rf.modifiedTimeMs || Date.now(),
              remoteIdDropbox: rf.remoteId,
              syncStatus: 'synced',
            };
            pulledRemoteCount++;
          } else if (rf.modifiedTimeMs > local.modifiedAt + 2000) {
            updatedNotes[localIdx] = {
              ...local,
              remoteIdDropbox: rf.remoteId,
              syncStatus: 'conflict',
            };
            conflicts.push({
              fileId: local.id,
              fileName: local.name,
              localContent: local.content,
              remoteContent: rf.content,
              remoteSource: 'Dropbox',
              timestamp: Date.now(),
            });
          } else {
            pendingOverwrites.push({
              provider: 'Dropbox',
              operation: 'overwrite',
              noteId: local.id,
              fileName: local.name,
              relativePath: rf.relativePath,
              content: local.content,
              remoteId: rf.remoteId,
              dropboxFolder: folderPath,
              dropboxRev: rf.rev,
            });
          }
        }
      }

      // Create missing files in Dropbox (non-destructive)
      for (let i = 0; i < updatedNotes.length; i++) {
        const local = updatedNotes[i];
        if (!matchedLocalIds.has(local.id)) {
          const relPath = formatNoteRelativePath(local.path, local.name);
          const created = await DropboxSyncService.writeFile({
            folderPath,
            relativePath: relPath,
            content: local.content,
          });
          updatedNotes[i] = {
            ...local,
            remoteIdDropbox: created.id || relPath,
            syncStatus: 'synced',
          };
          createdRemoteCount++;
        }
      }
    }

    const syncedCount = updatedNotes.filter((n) => n.syncStatus === 'synced').length;

    return {
      syncedNotes: updatedNotes,
      conflicts,
      pendingOverwrites,
      createdRemoteCount,
      pulledRemoteCount,
      syncedCount,
      driveRemoteFiles,
      dropboxRemoteFiles,
      githubRemoteFiles,
    };
  }

  /**
   * Executes remote file overwrites ONLY after the user explicitly confirmed in the confirmation dialog.
   */
  static async commitConfirmedOverwrites(
    writes: PendingRemoteWrite[],
    notes: NoteFile[]
  ): Promise<{ updatedNotes: NoteFile[]; completedCount: number }> {
    const completedNoteIds = new Set<string>();
    let completedCount = 0;

    for (const write of writes) {
      if (write.provider === 'Google Drive') {
        const token = getGoogleAccessToken();
        if (!token) {
          const err = new Error('Google Drive sign-in session expired.');
          err.name = 'GoogleDriveAuthError';
          throw err;
        }
        const targetNote = notes.find((n) => n.id === write.noteId);
        if (!targetNote || !write.remoteId) continue;
        await GoogleDriveService.updateRemoteNote(token, write.remoteId, targetNote);
        completedNoteIds.add(write.noteId);
        completedCount++;
      } else if (write.provider === 'Dropbox') {
        const targetNote = notes.find((n) => n.id === write.noteId);
        if (!targetNote) continue;
        await DropboxSyncService.writeFile({
          folderPath: write.dropboxFolder || '',
          relativePath: write.relativePath,
          content: targetNote.content,
          rev: write.dropboxRev,
        });
        completedNoteIds.add(write.noteId);
        completedCount++;
      } else if (write.provider === 'GitHub' && write.githubRepo) {
        const targetNote = notes.find((n) => n.id === write.noteId);
        if (!targetNote) continue;
        await GitHubSyncService.writeFile({
          repo: write.githubRepo,
          branch: write.githubBranch || 'main',
          filePath: write.relativePath,
          content: targetNote.content,
          sha: write.githubSha,
          message: `Update ${write.relativePath} from YAPTO`,
        });
        completedNoteIds.add(write.noteId);
        completedCount++;
      }
    }

    const updatedNotes = notes.map((n) =>
      completedNoteIds.has(n.id) ? { ...n, syncStatus: 'synced' as const } : n
    );

    return { updatedNotes, completedCount };
  }
}
