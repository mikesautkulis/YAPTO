import { NoteFile } from '../../types';
import { normalizeFolderPath } from '../../utils/filePaths';

export interface FolderTreeNode {
  name: string;
  fullPath: string;
  folders: Map<string, FolderTreeNode>;
  files: NoteFile[];
}

/**
 * Builds a nested folder tree from a flat array of workspace notes using each note's path.
 */
export function buildWorkspaceTree(notes: NoteFile[]): FolderTreeNode {
  const root: FolderTreeNode = {
    name: '/',
    fullPath: '/',
    folders: new Map(),
    files: [],
  };

  for (const note of notes) {
    const folderPath = normalizeFolderPath(note.path);
    if (folderPath === '/') {
      root.files.push(note);
      continue;
    }
    const segments = folderPath.split('/').filter(Boolean);
    let cursor = root;
    let accum = '';
    for (const seg of segments) {
      accum += `/${seg}`;
      let child = cursor.folders.get(seg);
      if (!child) {
        child = {
          name: seg,
          fullPath: accum,
          folders: new Map(),
          files: [],
        };
        cursor.folders.set(seg, child);
      }
      cursor = child;
    }
    cursor.files.push(note);
  }

  return root;
}
