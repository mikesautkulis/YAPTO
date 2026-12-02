import { NoteFile, SyncConflict, RemoteCloudFile } from '../types';
import { formatNoteRelativePath, normalizeFolderPath, parsePathAndName } from '../utils/filePaths';
import { GitHubSyncService } from './githubSyncService';
import { getErrorMessage } from '../utils/errorUtils';

export interface PendingRemoteWrite {
  provider: 'GitHub';
  operation: 'create' | 'overwrite';
  noteId: string;
  fileName: string;
  relativePath: string;
  content: string;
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
  githubRemoteFiles: RemoteCloudFile[];
}

export class CloudSyncService {
  /**
   * Lists real remote notes from the connected GitHub repository.
   */
  static async fetchAllRemoteFiles(options: {
    githubConnected: boolean;
    githubRepo?: string;
    githubBranch?: string;
  }): Promise<{
    files: RemoteCloudFile[];
    githubError?: string;
  }> {
    const files: RemoteCloudFile[] = [];
    let githubError: string | undefined;

    if (options.githubConnected && options.githubRepo) {
      try {
        const ghFiles = await GitHubSyncService.listFiles(
          options.githubRepo,
          options.githubBranch || 'main'
        );
        files.push(...ghFiles);
      } catch (err: unknown) {
        githubError = getErrorMessage(err, 'Unable to load GitHub files');
      }
    }

    return { files, githubError };
  }

  /**
   * Performs two-way synchronization with GitHub.
   * Non-destructive operations (creating missing remote files, pulling unmodified notes, importing new remote notes)
   * execute automatically. Overwriting any existing remote file is staged in `pendingOverwrites` so the UI
   * always presents an explicit user confirmation modal first.
   */
  static async performSync(
    localNotes: NoteFile[],
    providers: {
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
    const githubRemoteFiles: RemoteCloudFile[] = [];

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
            isDiskFile: true,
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

    const syncedCount = updatedNotes.filter((n) => n.syncStatus === 'synced').length;

    return {
      syncedNotes: updatedNotes,
      conflicts,
      pendingOverwrites,
      createdRemoteCount,
      pulledRemoteCount,
      syncedCount,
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
      if (write.provider === 'GitHub' && write.githubRepo) {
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
