import { Dispatch, MutableRefObject, SetStateAction, useMemo, useRef, useState } from 'react';
import { AppSettings, AppTab, NoteFile, ToastOptions } from '../types';
import { StorageService } from '../services/storageService';
import {
  directoryStorageService,
  WorkspaceDirectoryState,
} from '../services/directoryStorageService';
import { snapshotService } from '../services/snapshotService';
import {
  SUPPORTED_NOTE_EXT_REGEX,
  findDailyNotesNote,
  findDoneNote,
  findTodoNote,
  formatNoteRelativePath,
  getDailyNotesFilePath,
  getTodoFilePath,
  isTodoOrDoneNote,
  normalizeFolderPath,
  normalizeNewNoteFileExtension,
  parsePathAndName,
  resolveNoteTab,
} from '../utils/filePaths';
import { migrateLegacyCheckboxMarkersInNotes } from '../utils/markdownCheckboxes';
import {
  getMissingNoteCreationTarget,
  linkUnlinkedMentionInContent,
  resolveInternalLink,
  resolveNoteHeadingLineIndex,
  rewriteLinksForNoteMoveOrRename,
  slugifyMarkdownHeading,
  splitInternalLinkTarget,
  UnlinkedMentionItem,
} from '../utils/wikiLinks';
import {
  canStepNavigationHistory,
  createEmptyNavigationHistory,
  NavigationHistoryEntry,
  NavigationHistoryState,
  pushNavigationEntry,
  stepNavigationHistory,
} from '../utils/navigationHistory';
import {
  cleanTagName,
  normalizeTag,
  removeTagAcrossNotes,
  renameTagAcrossNotes,
} from '../utils/markdownTags';
import { generateFormattedFilename } from '../utils/filenameFormatter';
import { buildBlankNoteContent } from '../utils/templates';
import { buildNoteDiskSignature } from './useWorkspacePersistence';

interface UseNoteActionsOptions {
  notes: NoteFile[];
  notesRef: MutableRefObject<NoteFile[]>;
  settings: AppSettings;
  settingsRef: MutableRefObject<AppSettings>;
  activeNote: NoteFile;
  activeNoteId: string;
  activeTab: AppTab;
  openTabIds: string[];
  isDesktopMode: boolean;
  directoryStateRef: MutableRefObject<WorkspaceDirectoryState>;
  recentLocalEditTimestampsRef: MutableRefObject<Map<string, number>>;
  diskMirroredRef: MutableRefObject<Map<string, string>>;
  seedDiskSignatures: (list: NoteFile[]) => void;
  ensureOpenTab: (noteId?: string) => void;
  flushReminderSync: () => void;
  setNotes: Dispatch<SetStateAction<NoteFile[]>>;
  setSettings: Dispatch<SetStateAction<AppSettings>>;
  setActiveNoteId: Dispatch<SetStateAction<string>>;
  setActiveTab: Dispatch<SetStateAction<AppTab>>;
  setPreviewMode: Dispatch<SetStateAction<boolean>>;
  setOpenTabIds: Dispatch<SetStateAction<string[]>>;
  setPendingNoteLineJump: Dispatch<
    SetStateAction<{ noteId: string; lineIndex: number; token: number } | null>
  >;
  showToast: (msg: string, options?: ToastOptions) => void;
}

export function useNoteActions({
  notes,
  notesRef,
  settings,
  settingsRef,
  activeNote,
  activeNoteId,
  activeTab,
  openTabIds,
  isDesktopMode,
  directoryStateRef,
  recentLocalEditTimestampsRef,
  diskMirroredRef,
  seedDiskSignatures,
  ensureOpenTab,
  flushReminderSync,
  setNotes,
  setSettings,
  setActiveNoteId,
  setActiveTab,
  setPreviewMode,
  setOpenTabIds,
  setPendingNoteLineJump,
  showToast,
}: UseNoteActionsOptions) {
  const [wikiConfirmTarget, setWikiConfirmTarget] = useState<{
    target: string;
    sourceNote?: NoteFile;
  } | null>(null);
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
  const [navigationHistory, setNavigationHistory] = useState<NavigationHistoryState>(
    createEmptyNavigationHistory
  );
  const navigationHistoryRef = useRef<NavigationHistoryState>(navigationHistory);
  navigationHistoryRef.current = navigationHistory;

  const recordNavigationLocation = (entry: NavigationHistoryEntry) => {
    let nextState = navigationHistoryRef.current;
    if (nextState.index === -1 && activeNoteId && activeNoteId !== 'default') {
      if (activeNoteId !== entry.noteId) {
        nextState = pushNavigationEntry(nextState, { noteId: activeNoteId });
      } else if (entry.lineIndex !== undefined || entry.headingSlug) {
        nextState = pushNavigationEntry(nextState, { noteId: activeNoteId, lineIndex: 0 });
      }
    }
    nextState = pushNavigationEntry(nextState, entry);
    navigationHistoryRef.current = nextState;
    setNavigationHistory(nextState);
  };

  const validNoteIds = useMemo(() => new Set(notes.map((n) => n.id)), [notes]);
  const canNavigateBack = useMemo(
    () => canStepNavigationHistory(navigationHistory, 'back', validNoteIds),
    [navigationHistory, validNoteIds]
  );
  const canNavigateForward = useMemo(
    () => canStepNavigationHistory(navigationHistory, 'forward', validNoteIds),
    [navigationHistory, validNoteIds]
  );

  const handleSelectNote = (
    noteId: string,
    options?: { skipHistory?: boolean; headingSlug?: string }
  ) => {
    flushReminderSync();
    if (!options?.skipHistory) {
      recordNavigationLocation({
        noteId,
        headingSlug: options?.headingSlug,
      });
    }
    const selected = notesRef.current.find((n) => n.id === noteId);
    ensureOpenTab(noteId);
    setActiveNoteId(noteId);
    setSettings((prev) =>
      prev.lastOpenedFileId === noteId ? prev : { ...prev, lastOpenedFileId: noteId }
    );
    if (!selected) {
      setActiveTab('editor');
      setPreviewMode(settingsRef.current.defaultMarkdownView === 'preview');
      return;
    }

    const nextTab = resolveNoteTab(selected, settingsRef.current);
    setActiveTab(nextTab);
    if (nextTab === 'daily-notes' || nextTab === 'editor') {
      setPreviewMode(settingsRef.current.defaultMarkdownView === 'preview');
    }
  };

  const handleSelectNoteAtLine = (
    noteId: string,
    lineIndex: number,
    options?: { skipHistory?: boolean; headingSlug?: string }
  ) => {
    const safeLine = Math.max(0, lineIndex);
    flushReminderSync();
    if (!options?.skipHistory) {
      recordNavigationLocation({
        noteId,
        lineIndex: safeLine,
        headingSlug: options?.headingSlug,
      });
    }
    handleSelectNote(noteId, { skipHistory: true });
    setPendingNoteLineJump({
      noteId,
      lineIndex: safeLine,
      token: Date.now(),
    });
  };

  const stepHistoryDirection = (direction: 'back' | 'forward') => {
    const liveValidIds = new Set(notesRef.current.map((n) => n.id));
    const stepped = stepNavigationHistory(navigationHistoryRef.current, direction, liveValidIds);
    if (!stepped) return;
    navigationHistoryRef.current = stepped.state;
    setNavigationHistory(stepped.state);
    if (stepped.entry.lineIndex !== undefined) {
      handleSelectNoteAtLine(stepped.entry.noteId, stepped.entry.lineIndex, { skipHistory: true });
    } else {
      handleSelectNote(stepped.entry.noteId, { skipHistory: true });
    }
  };

  const handleNavigateBack = () => stepHistoryDirection('back');
  const handleNavigateForward = () => stepHistoryDirection('forward');

  const handleCloseOpenTab = (noteId: string) => {
    const idx = openTabIds.indexOf(noteId);
    const remaining = openTabIds.filter((id) => id !== noteId);
    setOpenTabIds(remaining);

    if (activeNoteId === noteId) {
      const fallbackId =
        remaining.length > 0 ? remaining[Math.min(idx, remaining.length - 1)] : undefined;
      if (fallbackId) {
        const nextNote = notes.find((n) => n.id === fallbackId);
        setActiveNoteId(fallbackId);
        setSettings((prev) => ({ ...prev, lastOpenedFileId: fallbackId }));
        setActiveTab(resolveNoteTab(nextNote, settings));
      } else {
        setActiveTab('files');
      }
    }
  };

  const handleContentChange = (newContent: string, explicitNoteId?: string) => {
    const targetId =
      explicitNoteId ||
      (activeTab === 'todo'
        ? findTodoNote(notes, settings)?.id || activeNote.id
        : activeTab === 'done'
          ? findDoneNote(notes, settings)?.id || activeNote.id
          : activeTab === 'daily-notes'
            ? findDailyNotesNote(notes, settings)?.id || activeNote.id
            : activeNote.id);

    recentLocalEditTimestampsRef.current.set(targetId, Date.now());
    setNotes((prev) => {
      const target = prev.find((n) => n.id === targetId);
      if (!target || target.content === newContent) return prev;
      const now = Date.now();
      return prev.map((n) =>
        n.id === targetId
          ? {
              ...n,
              content: newContent,
              modifiedAt: now,
              syncStatus: 'modified',
            }
          : n
      );
    });
  };

  const handleCreateNote = (name: string, content: string = '', path: string = '/') => {
    const normPath = normalizeFolderPath(path);
    const createdRel = formatNoteRelativePath(normPath, name).toLowerCase();
    const configuredTodo = parsePathAndName(getTodoFilePath(settings));
    const configuredDaily = parsePathAndName(getDailyNotesFilePath(settings));
    const todoRel = formatNoteRelativePath(configuredTodo.path, configuredTodo.name).toLowerCase();
    const dailyRel = formatNoteRelativePath(
      configuredDaily.path,
      configuredDaily.name
    ).toLowerCase();
    const lowerName = name.toLowerCase();
    const isTodo = lowerName === 'todo.txt' || createdRel === todoRel;
    const isQuick =
      !isTodo &&
      (lowerName === 'daily-notes.md' ||
        createdRel === dailyRel ||
        lowerName.includes('quicknote'));
    const now = Date.now();
    const newNote: NoteFile = {
      id: `note-${now}`,
      name,
      path: normPath,
      content,
      modifiedAt: now,
      createdAt: now,
      isTodo,
      isQuickNote: isQuick,
      isDiskFile: directoryStateRef.current.status === 'ready',
      syncStatus: 'modified',
    };
    recentLocalEditTimestampsRef.current.set(newNote.id, now);
    recordNavigationLocation({ noteId: newNote.id });
    setNotes((prev) => [newNote, ...prev]);
    ensureOpenTab(newNote.id);
    setActiveNoteId(newNote.id);
    setSettings((prev) => ({ ...prev, lastOpenedFileId: newNote.id }));
    if (isTodo) setActiveTab('todo');
    else if (isQuick) setActiveTab('daily-notes');
    else setActiveTab('editor');
    showToast(`Created "${name}"`);
  };

  const handleCreateQuickBlankNote = () => {
    const filename = generateFormattedFilename(
      settings.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
      settings.newNoteFileExtension || '.md'
    );
    handleCreateNote(filename, buildBlankNoteContent(filename));
  };

  const handleCreateTemplateFile = (name: string, content: string, folderPath: string) => {
    const normFolder = normalizeFolderPath(
      folderPath || settings.templatesFolderPath || '/Templates'
    );
    const targetRel = formatNoteRelativePath(normFolder, name).toLowerCase();
    const existing = notesRef.current.find(
      (n) => formatNoteRelativePath(n.path, n.name).toLowerCase() === targetRel
    );
    const now = Date.now();
    if (existing) {
      recentLocalEditTimestampsRef.current.set(existing.id, now);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === existing.id ? { ...n, content, modifiedAt: now, syncStatus: 'modified' } : n
        )
      );
      return;
    }

    const newNote: NoteFile = {
      id: `note-${now}`,
      name,
      path: normFolder,
      content,
      modifiedAt: now,
      createdAt: now,
      isTodo: false,
      isQuickNote: false,
      isDiskFile: directoryStateRef.current.status === 'ready',
      syncStatus: 'modified',
    };
    recentLocalEditTimestampsRef.current.set(newNote.id, now);
    setNotes((prev) => [newNote, ...prev]);
  };

  const handleCreateNotesBatch = (
    items: Array<{ name: string; content: string; path?: string }>
  ) => {
    if (!items || items.length === 0) return;
    const now = Date.now();
    const existingPaths = new Set(
      notesRef.current.map((n) => formatNoteRelativePath(n.path, n.name).toLowerCase())
    );
    const created: NoteFile[] = [];
    items.forEach((item, idx) => {
      const normPath = normalizeFolderPath(item.path || '/');
      const rel = formatNoteRelativePath(normPath, item.name).toLowerCase();
      if (existingPaths.has(rel)) return;
      existingPaths.add(rel);
      const nextNote: NoteFile = {
        id: `note-${now}-${idx}`,
        name: item.name,
        path: normPath,
        content: item.content,
        modifiedAt: now,
        createdAt: now,
        isTodo: item.name.toLowerCase() === 'todo.txt',
        isQuickNote: item.name.toLowerCase() === 'daily-notes.md',
        isDiskFile: directoryStateRef.current.status === 'ready',
        syncStatus: 'modified',
      };
      recentLocalEditTimestampsRef.current.set(nextNote.id, now);
      created.push(nextNote);
    });

    if (created.length === 0) {
      showToast('All target project files already exist in workspace');
      return;
    }

    setNotes((prev) => [...created, ...prev]);
    const primary = created[0];
    ensureOpenTab(primary.id);
    setActiveNoteId(primary.id);
    setSettings((prev) => ({ ...prev, lastOpenedFileId: primary.id }));
    setActiveTab(resolveNoteTab(primary, settings));
    showToast(
      created.length === 1
        ? `Created "${created[0].name}"`
        : `Created ${created.length} project notes`
    );
  };

  const handleWikiLinkClick = (targetName: string, sourceNote?: NoteFile) => {
    const cleanTarget = targetName.trim();
    if (!cleanTarget) return;

    const originNote = sourceNote || activeNote;
    const { noteTarget, headingFragment } = splitInternalLinkTarget(cleanTarget);

    if (!noteTarget && headingFragment) {
      const lineIdx = resolveNoteHeadingLineIndex(originNote.content || '', headingFragment);
      if (lineIdx !== null) {
        const headingSlug = slugifyMarkdownHeading(headingFragment) || headingFragment;
        handleSelectNoteAtLine(originNote.id, lineIdx, { headingSlug });
        showToast(`Jumped to "#${headingFragment}"`);
      } else {
        showToast(`Heading "#${headingFragment}" not found in "${originNote.name}"`);
      }
      return;
    }

    const resolved = resolveInternalLink(cleanTarget, notes, originNote);
    if (resolved) {
      if (headingFragment) {
        const lineIdx = resolveNoteHeadingLineIndex(resolved.content || '', headingFragment);
        if (lineIdx !== null) {
          const headingSlug = slugifyMarkdownHeading(headingFragment) || headingFragment;
          handleSelectNoteAtLine(resolved.id, lineIdx, { headingSlug });
          showToast(`Jumped to "${resolved.name}" · #${headingFragment}`);
        } else {
          handleSelectNote(resolved.id);
          showToast(`Opened "${resolved.name}" (heading "#${headingFragment}" not found)`);
        }
      } else {
        handleSelectNote(resolved.id);
        showToast(`Jumped to "${resolved.name}"`);
      }
    } else {
      setWikiConfirmTarget({ target: noteTarget || cleanTarget, sourceNote: originNote });
    }
  };

  const handleConvertUnlinkedMention = (targetNote: NoteFile, mention: UnlinkedMentionItem) => {
    const source = notesRef.current.find((n) => n.id === mention.sourceNoteId);
    if (!source) return;
    const updatedContent = linkUnlinkedMentionInContent(source.content || '', targetNote, mention);
    if (!updatedContent) {
      showToast(`Could not link mention in "${source.name}"`);
      return;
    }
    handleContentChange(updatedContent, source.id);
    showToast(`Linked mention in "${source.name}"`);
  };

  const handleConfirmCreateWikiNote = (targetName: string) => {
    const { path, name } = getMissingNoteCreationTarget(targetName, wikiConfirmTarget?.sourceNote);
    handleCreateNote(name, buildBlankNoteContent(name), path);
    setWikiConfirmTarget(null);
  };

  const handleRenameNote = (
    noteId: string,
    rawNewName: string
  ): { ok: boolean; error?: string } => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return { ok: false, error: 'Note not found.' };

    let nextName = rawNewName.trim();
    if (!nextName) return { ok: false, error: 'File name cannot be empty.' };
    if (nextName.includes('/') || nextName.includes('\\')) {
      return { ok: false, error: 'Use "Move to folder" to change directories.' };
    }
    if (!SUPPORTED_NOTE_EXT_REGEX.test(nextName)) {
      const targetMatch = target.name.trim().match(SUPPORTED_NOTE_EXT_REGEX);
      const fallbackExt = targetMatch
        ? targetMatch[0].toLowerCase()
        : normalizeNewNoteFileExtension(settings.newNoteFileExtension);
      nextName += fallbackExt;
    }

    const targetFolder = normalizeFolderPath(target.path);
    const duplicate = notes.find(
      (n) =>
        n.id !== noteId &&
        normalizeFolderPath(n.path) === targetFolder &&
        n.name.toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: `A note named "${nextName}" already exists in ${targetFolder}.` };
    }

    const isTodoTarget = findTodoNote(notes, settings)?.id === noteId;
    const isDoneTarget = findDoneNote(notes, settings)?.id === noteId;
    const isDailyTarget = findDailyNotesNote(notes, settings)?.id === noteId;

    const { updatedNotes, updatedNoteCount } = rewriteLinksForNoteMoveOrRename(
      notes,
      noteId,
      targetFolder,
      nextName
    );
    setNotes(updatedNotes);

    if (directoryStateRef.current.status === 'ready') {
      const renamedNote = updatedNotes.find((n) => n.id === noteId);
      if (renamedNote) {
        void directoryStorageService.moveOrRenameNote(target, renamedNote).then((ok) => {
          if (ok) {
            diskMirroredRef.current.set(renamedNote.id, buildNoteDiskSignature(renamedNote));
          }
        });
      }
    }
    void snapshotService.migrateSnapshotsForMovedNote(target, {
      path: targetFolder,
      name: nextName,
    });

    if (isTodoTarget || isDoneTarget || isDailyTarget) {
      const updatedRel = formatNoteRelativePath(targetFolder, nextName);
      setSettings((prev) => ({
        ...prev,
        ...(isTodoTarget ? { todoFilePath: updatedRel } : {}),
        ...(isDoneTarget ? { doneFilePath: updatedRel } : {}),
        ...(isDailyTarget ? { dailyNotesFileName: updatedRel } : {}),
      }));
    }

    const linkSuffix =
      updatedNoteCount > 0
        ? ` · updated links in ${updatedNoteCount} ${updatedNoteCount === 1 ? 'note' : 'notes'}`
        : '';
    showToast(`Renamed "${target.name}" to "${nextName}"${linkSuffix}`);
    return { ok: true };
  };

  const handleMoveNote = (noteId: string, rawFolder: string): { ok: boolean; error?: string } => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return { ok: false, error: 'Note not found.' };

    const nextFolder = normalizeFolderPath(rawFolder);
    const duplicate = notes.find(
      (n) =>
        n.id !== noteId &&
        normalizeFolderPath(n.path) === nextFolder &&
        n.name.toLowerCase() === target.name.toLowerCase()
    );
    if (duplicate) {
      return {
        ok: false,
        error: `"${target.name}" already exists in ${nextFolder === '/' ? 'Root (/)' : nextFolder}.`,
      };
    }

    const isTodoTarget = findTodoNote(notes, settings)?.id === noteId;
    const isDoneTarget = findDoneNote(notes, settings)?.id === noteId;
    const isDailyTarget = findDailyNotesNote(notes, settings)?.id === noteId;

    const { updatedNotes, updatedNoteCount } = rewriteLinksForNoteMoveOrRename(
      notes,
      noteId,
      nextFolder,
      target.name
    );
    setNotes(updatedNotes);

    if (directoryStateRef.current.status === 'ready') {
      const movedNote = updatedNotes.find((n) => n.id === noteId);
      if (movedNote) {
        void directoryStorageService.moveOrRenameNote(target, movedNote).then((ok) => {
          if (ok) {
            diskMirroredRef.current.set(movedNote.id, buildNoteDiskSignature(movedNote));
          }
        });
      }
    }
    void snapshotService.migrateSnapshotsForMovedNote(target, {
      path: nextFolder,
      name: target.name,
    });

    if (isTodoTarget || isDoneTarget || isDailyTarget) {
      const updatedRel = formatNoteRelativePath(nextFolder, target.name);
      setSettings((prev) => ({
        ...prev,
        ...(isTodoTarget ? { todoFilePath: updatedRel } : {}),
        ...(isDoneTarget ? { doneFilePath: updatedRel } : {}),
        ...(isDailyTarget ? { dailyNotesFileName: updatedRel } : {}),
      }));
    }

    const linkSuffix =
      updatedNoteCount > 0
        ? ` · updated links in ${updatedNoteCount} ${updatedNoteCount === 1 ? 'note' : 'notes'}`
        : '';
    showToast(
      `Moved "${target.name}" to ${nextFolder === '/' ? 'Root (/)' : nextFolder}${linkSuffix}`
    );
    return { ok: true };
  };

  const handleRestoreNotes = (nextNotes: NoteFile[], summaryText: string) => {
    const cfg = settingsRef.current;
    const { notes: migratedNotes } = migrateLegacyCheckboxMarkersInNotes(nextNotes, (n) =>
      isTodoOrDoneNote(n, cfg)
    );
    setNotes(migratedNotes);
    if (directoryStateRef.current.status === 'ready') {
      void directoryStorageService.writeAllNotes(migratedNotes).then(() => {
        seedDiskSignatures(migratedNotes);
      });
    }
    if (!migratedNotes.some((n) => n.id === activeNoteId)) {
      const fallbackTodo = findTodoNote(migratedNotes, settings);
      const nextActive = fallbackTodo || migratedNotes[0];
      if (nextActive) {
        setActiveNoteId(nextActive.id);
        setSettings((prev) => ({ ...prev, lastOpenedFileId: nextActive.id }));
      }
    }
    showToast(summaryText);
  };

  const handleDeleteNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (target && settingsRef.current.snapshotsEnabled !== false) {
      void snapshotService.captureSnapshot(target, {
        reason: 'pre-delete',
        force: true,
        maxSnapshotsPerNote: settingsRef.current.maxSnapshotsPerNote,
      });
    }
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    setOpenTabIds((prev) => prev.filter((id) => id !== noteId));
    if (target) {
      diskMirroredRef.current.delete(target.id);
      if (directoryStateRef.current.status === 'ready') {
        void directoryStorageService.deleteNote(target);
      }
    }
    if (activeNoteId === noteId) {
      const remaining = notes.filter((n) => n.id !== noteId);
      setActiveNoteId(remaining.length > 0 ? remaining[0].id : '');
    }
    showToast('Note deleted');
  };

  const handleViewTagInFiles = (rawTag: string) => {
    const cleaned = cleanTagName(rawTag);
    if (!cleaned) return;
    setSelectedTagFilter(cleaned);
    if (!isDesktopMode) {
      setActiveTab('files');
    }
  };

  const handleRenameTagAcrossNotes = (oldTag: string, newTag: string) => {
    const cleanOld = cleanTagName(oldTag);
    const cleanNew = cleanTagName(newTag);
    if (!cleanOld || !cleanNew) return;
    const { updatedNotes, affectedCount } = renameTagAcrossNotes(
      notes,
      cleanOld,
      cleanNew,
      settings
    );
    if (affectedCount === 0) {
      showToast(`No occurrences of #${cleanOld} found`);
      return;
    }
    setNotes(updatedNotes);
    if (selectedTagFilter && normalizeTag(selectedTagFilter) === normalizeTag(cleanOld)) {
      setSelectedTagFilter(cleanNew);
    }
    showToast(
      `Renamed #${cleanOld} to #${cleanNew} in ${affectedCount} ${affectedCount === 1 ? 'note' : 'notes'}`
    );
  };

  const handleRemoveTagAcrossNotes = (targetTag: string) => {
    const cleanTarget = cleanTagName(targetTag);
    if (!cleanTarget) return;
    const { updatedNotes, affectedCount } = removeTagAcrossNotes(notes, cleanTarget, settings);
    if (affectedCount === 0) {
      showToast(`No occurrences of #${cleanTarget} found`);
      return;
    }
    setNotes(updatedNotes);
    if (selectedTagFilter && normalizeTag(selectedTagFilter) === normalizeTag(cleanTarget)) {
      setSelectedTagFilter(null);
    }
    showToast(
      `Removed #${cleanTarget} from ${affectedCount} ${affectedCount === 1 ? 'note' : 'notes'}`
    );
  };

  const handleToggleBookmark = (noteId: string) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, isBookmarked: !n.isBookmarked } : n))
    );
  };

  const handleOpenDiskFile = async () => {
    try {
      const diskResult = await StorageService.openLocalFileFromDisk();
      if (!diskResult) return;

      const targetNameLower = diskResult.name.toLowerCase();
      const existing = notes.find(
        (n) => normalizeFolderPath(n.path) === '/' && n.name.toLowerCase() === targetNameLower
      );
      if (existing) {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === existing.id
              ? { ...n, content: diskResult.content, modifiedAt: Date.now(), isDiskFile: true }
              : n
          )
        );
        ensureOpenTab(existing.id);
        setActiveNoteId(existing.id);
        showToast(`Loaded "${diskResult.name}" from local storage`);
      } else {
        const newDiskNote: NoteFile = {
          id: `disk-${Date.now()}`,
          name: diskResult.name,
          path: '/',
          content: diskResult.content,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          isDiskFile: true,
          syncStatus: 'synced',
        };
        setNotes((prev) => [newDiskNote, ...prev]);
        ensureOpenTab(newDiskNote.id);
        setActiveNoteId(newDiskNote.id);
        showToast(`Loaded "${diskResult.name}" from local disk`);
      }

      if (diskResult.name.toLowerCase().endsWith('todo.txt')) {
        setActiveTab('todo');
      } else if (diskResult.name.toLowerCase().endsWith('done.txt')) {
        setActiveTab('done');
      } else if (diskResult.name.toLowerCase().includes('daily-notes')) {
        setActiveTab('daily-notes');
      } else {
        setActiveTab('editor');
      }
    } catch (e) {
      console.error('Error opening local file:', e);
      showToast('Could not load local file');
    }
  };

  return {
    wikiConfirmTarget,
    setWikiConfirmTarget,
    selectedTagFilter,
    setSelectedTagFilter,
    canNavigateBack,
    canNavigateForward,
    handleNavigateBack,
    handleNavigateForward,
    handleSelectNote,
    handleSelectNoteAtLine,
    handleCloseOpenTab,
    handleContentChange,
    handleCreateNote,
    handleCreateQuickBlankNote,
    handleCreateTemplateFile,
    handleCreateNotesBatch,
    handleWikiLinkClick,
    handleConvertUnlinkedMention,
    handleConfirmCreateWikiNote,
    handleRenameNote,
    handleMoveNote,
    handleRestoreNotes,
    handleDeleteNote,
    handleViewTagInFiles,
    handleRenameTagAcrossNotes,
    handleRemoveTagAcrossNotes,
    handleToggleBookmark,
    handleOpenDiskFile,
  };
}
