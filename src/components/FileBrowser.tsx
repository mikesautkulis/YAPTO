import React, { useState, useRef, useEffect } from 'react';
import {
  Folder,
  FileText,
  Search,
  Plus,
  Trash2,
  Bookmark,
  CheckSquare,
  Calendar,
  Pencil,
  FolderInput,
  History,
  Hash,
  Pin,
  X,
  FolderPlus,
  Table2,
  FileCode2,
} from 'lucide-react';
import { NoteFile, ThemeDefinition, AppSettings, ToastOptions } from '../types';
import { generateFormattedFilename } from '../utils/filenameFormatter';
import { DEFAULT_SETTINGS } from '../services/storageService';
import {
  SUPPORTED_NOTE_EXT_REGEX,
  formatNoteRelativePath,
  isCsvNote,
  isDoneArchiveNote,
  isHighlightedCodeNote,
  normalizeFolderPath,
  normalizeNewNoteFileExtension,
} from '../utils/filePaths';
import { isNativeAndroidApp } from '../utils/nativeRuntime';
import { pinCustomNativeLauncherShortcut } from '../services/yaptoNativeBridge';
import {
  applyTemplateVariables,
  buildBlankNoteContent,
  buildProjectScaffoldNotes,
  getWorkspaceTemplates,
} from '../utils/templates';
import {
  buildWorkspaceTagIndex,
  doesNoteMatchTag,
  getNoteTags,
  getTagAffectedNoteCount,
} from '../utils/markdownTags';
import { TagActionModal, TagActionState } from './TagActionModal';
import { BrandMark } from './BrandMark';

interface FileBrowserProps {
  notes: NoteFile[];
  activeNoteId: string | null;
  theme: ThemeDefinition;
  settings?: AppSettings;
  isNewModalOpen?: boolean;
  onOpenNewModal?: () => void;
  onCloseNewModal?: () => void;
  searchFocusTrigger?: number;
  selectedTagFilter?: string | null;
  onSelectTagFilter?: (tag: string | null) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onSelectNote: (noteId: string) => void;
  onCreateNote: (name: string, content?: string, path?: string) => void;
  onCreateNotesBatch?: (items: Array<{ name: string; content: string; path: string }>) => void;
  onRenameNote?: (noteId: string, newName: string) => { ok: boolean; error?: string };
  onMoveNote?: (noteId: string, targetFolder: string) => { ok: boolean; error?: string };
  onDeleteNote: (noteId: string) => void;
  onToggleBookmark: (noteId: string) => void;
  onOpenDiskFile: () => void;
  onOpenCloudModal: () => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
}

export const FileBrowser: React.FC<FileBrowserProps> = ({
  notes,
  activeNoteId,
  theme,
  settings,
  isNewModalOpen,
  onOpenNewModal,
  onCloseNewModal,
  searchFocusTrigger,
  selectedTagFilter = null,
  onSelectTagFilter,
  onRenameTag,
  onRemoveTag,
  onSelectNote,
  onCreateNote,
  onCreateNotesBatch,
  onRenameNote,
  onMoveNote,
  onDeleteNote,
  onToggleBookmark,
  onRegisterBackHandler,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [currentFolder, setCurrentFolder] = useState<string>('/');
  const [browseMode, setBrowseMode] = useState<'folders' | 'tags'>('folders');
  const [tagActionModal, setTagActionModal] = useState<TagActionState | null>(null);
  const [internalShowModal, setInternalShowModal] = useState(false);
  const [pendingDeleteNote, setPendingDeleteNote] = useState<NoteFile | null>(null);
  const [pendingRenameNote, setPendingRenameNote] = useState<NoteFile | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [pendingMoveNote, setPendingMoveNote] = useState<NoteFile | null>(null);
  const [moveFolderValue, setMoveFolderValue] = useState('/');
  const [moveError, setMoveError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const prevExternalTagRef = useRef<string | null | undefined>(selectedTagFilter);

  useEffect(() => {
    if (selectedTagFilter && selectedTagFilter !== prevExternalTagRef.current) {
      setBrowseMode('folders');
    }
    prevExternalTagRef.current = selectedTagFilter;
  }, [selectedTagFilter]);

  useEffect(() => {
    if (!pendingDeleteNote && !pendingRenameNote && !pendingMoveNote && !internalShowModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDeleteNote) setPendingDeleteNote(null);
        else if (pendingRenameNote) setPendingRenameNote(null);
        else if (pendingMoveNote) setPendingMoveNote(null);
        else if (internalShowModal) {
          onCloseNewModal?.();
          setInternalShowModal(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteNote, pendingRenameNote, pendingMoveNote, internalShowModal, onCloseNewModal]);

  const showModal = Boolean(isNewModalOpen || internalShowModal);
  const openNewModal = () => {
    onOpenNewModal?.();
    setInternalShowModal(true);
  };
  const closeNewModal = () => {
    onCloseNewModal?.();
    setInternalShowModal(false);
  };
  const [newFileName, setNewFileName] = useState('');
  const [newCreateKind, setNewCreateKind] = useState<'note' | 'project'>('note');
  const [newTargetFolder, setNewTargetFolder] = useState<string>('/');
  const [newTemplateId, setNewTemplateId] = useState<string>('');
  const [sortBy] = useState<'modified' | 'name' | 'size'>('modified');

  const effectiveSettings = settings || DEFAULT_SETTINGS;
  const workspaceTemplates = React.useMemo(
    () => getWorkspaceTemplates(notes, effectiveSettings),
    [notes, effectiveSettings]
  );

  // Prefill default formatted filename when modal opens
  useEffect(() => {
    if (showModal) {
      setNewCreateKind('note');
      setNewTargetFolder(currentFolder || '/');
      setNewFileName(
        generateFormattedFilename(
          settings?.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
          settings?.newNoteFileExtension || '.md'
        )
      );
      setNewTemplateId('');
    }
  }, [showModal, currentFolder, settings?.newNoteFilenameFormat, settings?.newNoteFileExtension]);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const prevSearchTriggerRef = useRef<number>(searchFocusTrigger || 0);

  // Toggle search bar open/closed when triggered from top bar Search icon
  useEffect(() => {
    const current = searchFocusTrigger || 0;
    if (current > 0 && current !== prevSearchTriggerRef.current) {
      setIsSearchOpen((prev) => {
        const next = !prev;
        if (next) {
          setTimeout(() => {
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          }, 50);
        } else {
          setSearchQuery('');
        }
        return next;
      });
    }
    prevSearchTriggerRef.current = current;
  }, [searchFocusTrigger]);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const hasLayer =
      Boolean(pendingDeleteNote) ||
      Boolean(pendingRenameNote) ||
      Boolean(pendingMoveNote) ||
      Boolean(tagActionModal) ||
      showModal ||
      isSearchOpen;

    if (!hasLayer) {
      onRegisterBackHandler(null);
      return;
    }

    onRegisterBackHandler(() => {
      if (pendingDeleteNote) {
        setPendingDeleteNote(null);
        return true;
      }
      if (pendingRenameNote) {
        setPendingRenameNote(null);
        return true;
      }
      if (pendingMoveNote) {
        setPendingMoveNote(null);
        return true;
      }
      if (tagActionModal) {
        setTagActionModal(null);
        return true;
      }
      if (showModal) {
        closeNewModal();
        return true;
      }
      if (isSearchOpen) {
        setIsSearchOpen(false);
        setSearchQuery('');
        return true;
      }
      return false;
    });
    return () => onRegisterBackHandler(null);
  }, [
    onRegisterBackHandler,
    pendingDeleteNote,
    pendingRenameNote,
    pendingMoveNote,
    tagActionModal,
    showModal,
    isSearchOpen,
  ]);

  // Extract unique normalized folders, always keeping '/' first
  const allFolders = React.useMemo(
    () =>
      Array.from(new Set(['/', ...notes.map((n) => normalizeFolderPath(n.path))])).sort((a, b) =>
        a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)
      ),
    [notes]
  );

  // Keep currentFolder valid if a folder becomes empty after moving/deleting its last note
  useEffect(() => {
    if (!allFolders.includes(currentFolder)) {
      setCurrentFolder('/');
    }
  }, [allFolders, currentFolder]);

  const deferredNotes = React.useDeferredValue(notes);

  const workspaceTags = React.useMemo(
    () => buildWorkspaceTagIndex(deferredNotes, settings),
    [deferredNotes, settings?.todoFilePath, settings?.doneFilePath]
  );

  const filteredWorkspaceTags = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^#+/, '');
    if (!q) return workspaceTags;
    return workspaceTags.filter((item) => item.normalized.includes(q));
  }, [workspaceTags, searchQuery]);

  // Filter notes by tag, search, and folder
  const filteredNotes = React.useMemo(
    () =>
      notes
        .filter((note) => {
          if (selectedTagFilter && !doesNoteMatchTag(note, selectedTagFilter, settings)) {
            return false;
          }
          if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            const extractedTags = getNoteTags(note, settings);
            return (
              note.name.toLowerCase().includes(query) ||
              note.content.toLowerCase().includes(query) ||
              extractedTags.some((t) => t.toLowerCase().includes(query)) ||
              (note.tags && note.tags.some((t) => t.toLowerCase().includes(query)))
            );
          }
          if (selectedTagFilter) {
            return true;
          }
          return normalizeFolderPath(note.path) === currentFolder;
        })
        .sort((a, b) => {
          if (sortBy === 'name') return a.name.localeCompare(b.name);
          if (sortBy === 'size') return b.content.length - a.content.length;
          return b.modifiedAt - a.modifiedAt;
        }),
    [
      notes,
      selectedTagFilter,
      searchQuery,
      currentFolder,
      sortBy,
      settings?.todoFilePath,
      settings?.doneFilePath,
    ]
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCreateKind === 'project') {
      const cleanProjName = newFileName.trim();
      if (!cleanProjName) return;
      const parentPath =
        newTargetFolder === '/' ? '/Projects' : normalizeFolderPath(newTargetFolder);
      const scaffoldItems = buildProjectScaffoldNotes(cleanProjName, parentPath, effectiveSettings);
      if (onCreateNotesBatch) {
        onCreateNotesBatch(scaffoldItems);
      } else {
        scaffoldItems.forEach((item) => onCreateNote(item.name, item.content, item.path));
      }
      if (scaffoldItems[0]) {
        setCurrentFolder(scaffoldItems[0].path);
      }
      setNewFileName('');
      closeNewModal();
      return;
    }

    let name = newFileName.trim();
    if (!name) return;
    if (!SUPPORTED_NOTE_EXT_REGEX.test(name)) {
      name += normalizeNewNoteFileExtension(settings?.newNoteFileExtension);
    }
    const targetFolder = normalizeFolderPath(newTargetFolder || currentFolder || '/');
    const pickedTpl = workspaceTemplates.find((t) => t.id === newTemplateId) || null;
    const expandedContent = pickedTpl
      ? applyTemplateVariables(pickedTpl.content, {
          filename: name,
          folder: targetFolder,
          settings: effectiveSettings,
        })
      : buildBlankNoteContent(name);

    onCreateNote(name, expandedContent, targetFolder);
    setCurrentFolder(targetFolder);
    setNewFileName('');
    closeNewModal();
  };

  const handleSquareNewNoteClick = () => {
    if (settings?.newNoteCreationMode === 'instant') {
      const filename = generateFormattedFilename(
        settings?.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
        normalizeNewNoteFileExtension(settings?.newNoteFileExtension)
      );
      onCreateNote(filename, buildBlankNoteContent(filename), currentFolder);
    } else {
      openNewModal();
    }
  };

  const handleOpenRenameModal = (note: NoteFile) => {
    setPendingRenameNote(note);
    setRenameValue(note.name);
    setRenameError(null);
  };

  const handleConfirmRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRenameNote || !onRenameNote) return;
    const res = onRenameNote(pendingRenameNote.id, renameValue);
    if (!res.ok) {
      setRenameError(res.error || 'Could not rename note.');
      return;
    }
    setPendingRenameNote(null);
    setRenameError(null);
  };

  const handleOpenMoveModal = (note: NoteFile) => {
    setPendingMoveNote(note);
    setMoveFolderValue(normalizeFolderPath(note.path));
    setMoveError(null);
  };

  const handleConfirmMove = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMoveNote || !onMoveNote) return;
    const targetFolder = normalizeFolderPath(moveFolderValue);
    const res = onMoveNote(pendingMoveNote.id, targetFolder);
    if (!res.ok) {
      setMoveError(res.error || 'Could not move note.');
      return;
    }
    setCurrentFolder(targetFolder);
    setPendingMoveNote(null);
    setMoveError(null);
  };

  const formatFileSize = (length: number) => {
    if (length < 1024) return `${length} B`;
    return `${(length / 1024).toFixed(1)} KB`;
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const configuredDailyName = (settings?.dailyNotesFileName || 'daily-notes.md')
    .split('/')
    .pop()
    ?.toLowerCase();
  const configuredTodoName = (settings?.todoFilePath || 'todo.txt').split('/').pop()?.toLowerCase();

  return (
    <div
      className="flex flex-col h-full w-full select-text relative overflow-hidden"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      {/* On-demand Search Bar (Triggered via Top Bar Search icon) */}
      {isSearchOpen && (
        <div
          className="p-3 border-b flex items-center gap-2 select-none animate-in fade-in duration-150"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          <div
            className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-[2px] border text-xs md:text-sm"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <Search size={15} className="opacity-60 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes, tags, contents..."
              className="w-full bg-transparent outline-none text-xs md:text-sm"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-xs opacity-60 hover:opacity-100"
              >
                ✕
              </button>
            )}
          </div>
          <button
            onClick={() => {
              setSearchQuery('');
              setIsSearchOpen(false);
            }}
            className="px-3 py-1.5 text-xs font-semibold rounded-[2px] hover:brightness-110 transition-all cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            Done
          </button>
        </div>
      )}

      {/* Folders | Tags browse bar */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-1.5 border-b text-xs select-none shrink-0"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
        }}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setBrowseMode('folders')}
            className="px-2.5 py-1 rounded-[2px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            style={{
              backgroundColor: browseMode === 'folders' ? theme.accentTonal : 'transparent',
              color: browseMode === 'folders' ? theme.accent : theme.textSecondary,
            }}
          >
            <Folder size={13} />
            <span>Folders</span>
          </button>
          <button
            type="button"
            onClick={() => setBrowseMode('tags')}
            className="px-2.5 py-1 rounded-[2px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            style={{
              backgroundColor: browseMode === 'tags' ? theme.accentTonal : 'transparent',
              color: browseMode === 'tags' ? theme.accent : theme.textSecondary,
            }}
          >
            <Hash size={13} />
            <span>Tags</span>
            <span className="tabular-nums text-[11px] opacity-75">({workspaceTags.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          {selectedTagFilter && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="px-2 py-0.5 rounded-[2px] font-semibold truncate max-w-[120px]"
                style={{
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
              >
                #{selectedTagFilter}
              </span>
              <button
                type="button"
                onClick={() => onSelectTagFilter?.(null)}
                className="px-1.5 py-0.5 rounded-[2px] text-[11px] flex items-center gap-0.5 hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
                title="Clear tag filter"
              >
                <X size={11} />
                <span>Clear</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              openNewModal();
              setTimeout(() => {
                setNewCreateKind('project');
                setNewFileName('');
                setNewTargetFolder('/Projects');
              }, 0);
            }}
            className="px-2 py-1 rounded-[2px] font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer shrink-0"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
            title="New Project folder scaffold (Overview, Tasks, Notes)"
          >
            <FolderPlus size={13} />
            <span className="hidden sm:inline">Project</span>
          </button>
        </div>
      </div>

      {/* Folders navigation tabs (when browsing folders with no active search/tag filter) */}
      {browseMode === 'folders' && !searchQuery && !selectedTagFilter && (
        <div
          className="flex items-center gap-1 px-3 py-1.5 border-b overflow-x-auto text-xs select-none shrink-0"
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          <Folder size={14} className="opacity-60 ml-1 shrink-0" />
          {allFolders.map((f) => (
            <button
              key={f}
              onClick={() => setCurrentFolder(f)}
              className={`px-2.5 py-1 rounded-[2px] shrink-0 transition-colors cursor-pointer ${
                currentFolder === f ? 'font-semibold' : 'opacity-70 hover:opacity-100'
              }`}
              style={{
                backgroundColor: currentFolder === f ? theme.accentTonal : 'transparent',
                color: currentFolder === f ? theme.accent : theme.textPrimary,
              }}
            >
              {f === '/' ? 'Root (/)' : f}
            </button>
          ))}
        </div>
      )}

      {/* Main Browser Content: Workspace Tags View OR File List Items */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 pb-24">
        {browseMode === 'tags' ? (
          filteredWorkspaceTags.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center opacity-60">
              <Hash size={38} className="mb-2" />
              <p className="text-sm font-medium">
                {searchQuery.trim() ? 'No matching #tags found' : 'No #tags yet'}
              </p>
              <p className="text-xs mt-1">
                Add inline #tags or YAML frontmatter tags in your Markdown notes.
              </p>
            </div>
          ) : (
            filteredWorkspaceTags.map((item) => {
              const isSelectedTag = selectedTagFilter?.toLowerCase() === item.normalized;
              return (
                <div
                  key={item.normalized}
                  className="flex items-center justify-between px-3 py-2 rounded-[2px] border transition-colors group select-none hover:bg-black/5 dark:hover:bg-white/5"
                  style={{
                    backgroundColor: isSelectedTag ? theme.bgSurfaceContainer : theme.bgSurface,
                    borderColor: isSelectedTag ? theme.accent : theme.border,
                    boxShadow: isSelectedTag ? `inset 2px 0 0 ${theme.accent}` : 'none',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTagFilter?.(item.tag);
                      setBrowseMode('folders');
                    }}
                    className="flex-1 flex items-center justify-between min-w-0 text-left cursor-pointer pr-2"
                    style={{ paddingLeft: searchQuery.trim() ? 0 : item.depth * 14 }}
                  >
                    <span
                      className="text-sm font-semibold truncate px-2 py-0.5 rounded-[2px]"
                      style={{
                        color: theme.accent,
                        backgroundColor: theme.accentTonal,
                      }}
                    >
                      #{item.tag}
                    </span>
                    <span
                      className="tabular-nums text-xs opacity-70 shrink-0 ml-2"
                      style={{ color: theme.textSecondary }}
                    >
                      {item.count} {item.count === 1 ? 'note' : 'notes'}
                    </span>
                  </button>

                  {(onRenameTag || onRemoveTag) && item.directCount > 0 && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onRenameTag && (
                        <button
                          type="button"
                          onClick={() =>
                            setTagActionModal({
                              mode: 'rename',
                              tag: item.tag,
                              affectedCount: getTagAffectedNoteCount(notes, item.tag, settings),
                            })
                          }
                          title={`Rename #${item.tag}`}
                          aria-label={`Rename #${item.tag}`}
                          className="p-1.5 rounded-[2px] opacity-65 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      {onRemoveTag && (
                        <button
                          type="button"
                          onClick={() =>
                            setTagActionModal({
                              mode: 'delete',
                              tag: item.tag,
                              affectedCount: getTagAffectedNoteCount(notes, item.tag, settings),
                            })
                          }
                          title={`Remove #${item.tag}`}
                          aria-label={`Remove #${item.tag}`}
                          className="p-1.5 rounded-[2px] opacity-65 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )
        ) : filteredNotes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <div
              className="w-12 h-12 rounded-[2px] border flex items-center justify-center mb-3"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <BrandMark size={26} accentColor={theme.accent} />
            </div>
            <p className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
              No files found
            </p>
            <p className="text-xs mt-1 max-w-xs" style={{ color: theme.textSecondary }}>
              {selectedTagFilter
                ? `No notes matched #${selectedTagFilter}. Clear the tag filter or create a note.`
                : 'Tap + to create a new markdown note or open a file from disk.'}
            </p>
            {selectedTagFilter && onSelectTagFilter && (
              <button
                type="button"
                onClick={() => onSelectTagFilter(null)}
                className="mt-4 min-h-[40px] px-4 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textPrimary,
                }}
              >
                Clear #{selectedTagFilter} filter
              </button>
            )}
          </div>
        ) : (
          filteredNotes.map((note) => {
            const isSelected = note.id === activeNoteId;
            const lowerName = note.name.toLowerCase();
            const isDaily =
              lowerName === 'daily-notes.md' ||
              lowerName === 'daily-notes' ||
              (Boolean(configuredDailyName) && lowerName === configuredDailyName) ||
              Boolean(note.isQuickNote);
            const isDone = isDoneArchiveNote(note, settings);
            const isTodo =
              !isDone &&
              (lowerName === 'todo.txt' ||
                (Boolean(configuredTodoName) && lowerName === configuredTodoName) ||
                Boolean(note.isTodo));
            const isCsv = !isDaily && !isDone && !isTodo && isCsvNote(note);
            const isCode = !isDaily && !isDone && !isTodo && !isCsv && isHighlightedCodeNote(note);

            return (
              <div
                key={note.id}
                onClick={() => {
                  if (document.activeElement instanceof HTMLElement) {
                    document.activeElement.blur();
                  }
                  onSelectNote(note.id);
                }}
                className="flex items-center justify-between p-2.5 rounded-[2px] border transition-colors cursor-pointer group select-none hover:bg-black/5 dark:hover:bg-white/5"
                style={{
                  backgroundColor: isSelected ? theme.bgSurfaceContainer : theme.bgSurface,
                  borderColor: isSelected ? theme.accent : theme.border,
                  boxShadow: isSelected ? `inset 2px 0 0 ${theme.accent}` : 'none',
                }}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className="w-9 h-9 rounded-[2px] border flex items-center justify-center shrink-0"
                    style={{
                      borderColor: theme.border,
                      backgroundColor: isDaily
                        ? 'rgba(234, 179, 8, 0.12)'
                        : isTodo
                          ? 'rgba(59, 130, 246, 0.12)'
                          : isDone
                            ? 'rgba(16, 185, 129, 0.12)'
                            : isCsv
                              ? 'rgba(20, 184, 166, 0.12)'
                              : isCode
                                ? 'rgba(99, 102, 241, 0.12)'
                                : theme.accentTonal,
                      color: isDaily
                        ? '#eab308'
                        : isTodo
                          ? '#3b82f6'
                          : isDone
                            ? '#10b981'
                            : isCsv
                              ? '#14b8a6'
                              : isCode
                                ? '#6366f1'
                                : theme.accent,
                    }}
                  >
                    {isDaily ? (
                      <Calendar size={20} />
                    ) : isTodo ? (
                      <CheckSquare size={20} />
                    ) : isDone ? (
                      <History size={20} />
                    ) : isCsv ? (
                      <Table2 size={20} />
                    ) : isCode ? (
                      <FileCode2 size={20} />
                    ) : (
                      <FileText size={20} />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-semibold text-sm truncate"
                        style={{ color: theme.textPrimary }}
                      >
                        {note.name}
                      </span>
                      {note.isDiskFile && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded-[2px] bg-blue-500/20 text-blue-400">
                          Local Disk
                        </span>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-2 text-xs mt-0.5"
                      style={{ color: theme.textSecondary }}
                    >
                      <span>{formatDate(note.modifiedAt)}</span>
                      <span>·</span>
                      <span>{formatFileSize(note.content.length)}</span>
                      {normalizeFolderPath(note.path) !== '/' && (
                        <>
                          <span>·</span>
                          <span className="truncate max-w-[120px]">
                            {normalizeFolderPath(note.path)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 ml-2">
                  {onRenameNote && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenRenameModal(note);
                      }}
                      className="p-1.5 rounded-[2px] opacity-55 sm:opacity-45 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-all cursor-pointer"
                      title="Rename note"
                      aria-label={`Rename ${note.name}`}
                    >
                      <Pencil size={15} />
                    </button>
                  )}

                  {onMoveNote && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenMoveModal(note);
                      }}
                      className="p-1.5 rounded-[2px] opacity-55 sm:opacity-45 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-all cursor-pointer"
                      title="Move to folder"
                      aria-label={`Move ${note.name} to folder`}
                    >
                      <FolderInput size={15} />
                    </button>
                  )}

                  {isNativeAndroidApp() && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const relPath = formatNoteRelativePath(note.path, note.name);
                        const baseLabel =
                          note.name.replace(/\.[^/.]+$/, '').slice(0, 20) || note.name;
                        void pinCustomNativeLauncherShortcut({
                          shortcutType: 'note',
                          relativePath: relPath,
                          shortLabel: baseLabel,
                          longLabel: `Open ${note.name}`,
                        }).then((res) => {
                          onNotify?.(
                            res.ok
                              ? `Pinned "${note.name}" shortcut to home screen`
                              : res.error || 'Could not pin note shortcut.'
                          );
                        });
                      }}
                      className="p-1.5 rounded-[2px] opacity-55 sm:opacity-45 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-all cursor-pointer"
                      title="Pin to home screen"
                      aria-label={`Pin ${note.name} to home screen`}
                    >
                      <Pin size={15} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleBookmark(note.id);
                    }}
                    className={`p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer ${
                      note.isBookmarked ? 'text-amber-400' : 'opacity-45 hover:opacity-100'
                    }`}
                    title="Bookmark note"
                    aria-label={`Bookmark ${note.name}`}
                  >
                    <Bookmark size={15} fill={note.isBookmarked ? 'currentColor' : 'none'} />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDeleteNote(note);
                    }}
                    className="p-1.5 rounded-[2px] opacity-45 hover:opacity-100 hover:text-red-400 transition-colors cursor-pointer"
                    title="Delete note"
                    aria-label={`Delete ${note.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Rename Note Modal */}
      {pendingRenameNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65 select-none"
          onClick={() => setPendingRenameNote(null)}
        >
          <div
            className="w-full max-w-sm rounded-[2px] p-5 border space-y-4"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold">Rename Document</h3>
              <p className="text-xs opacity-75" style={{ color: theme.textSecondary }}>
                Enter a new filename for{' '}
                <span className="font-semibold" style={{ color: theme.textPrimary }}>
                  {pendingRenameNote.name}
                </span>
                .
              </p>
            </div>
            <form onSubmit={handleConfirmRename} className="space-y-3">
              <input
                type="text"
                autoFocus
                value={renameValue}
                onChange={(e) => {
                  setRenameValue(e.target.value);
                  setRenameError(null);
                }}
                placeholder="e.g. Meeting-Notes.md"
                className="w-full px-3 py-2 rounded-[2px] border outline-none text-xs"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: renameError ? '#ef4444' : theme.border,
                  color: theme.textPrimary,
                }}
              />
              {renameError && <p className="text-xs text-red-400 font-medium">{renameError}</p>}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingRenameNote(null)}
                  className="px-3.5 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!renameValue.trim()}
                  className="px-3.5 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer disabled:opacity-40"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentForeground,
                  }}
                >
                  Save Name
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move to Folder Modal */}
      {pendingMoveNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65 select-none"
          onClick={() => setPendingMoveNote(null)}
        >
          <div
            className="w-full max-w-sm rounded-[2px] p-5 border space-y-4"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold">Move to Folder</h3>
              <p className="text-xs opacity-75" style={{ color: theme.textSecondary }}>
                Choose an existing folder or type a new folder path for{' '}
                <span className="font-semibold" style={{ color: theme.textPrimary }}>
                  {pendingMoveNote.name}
                </span>
                .
              </p>
            </div>
            <form onSubmit={handleConfirmMove} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold opacity-70 block mb-1.5">
                  Existing Folders
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {allFolders.map((folderPath) => {
                    const isPicked = normalizeFolderPath(moveFolderValue) === folderPath;
                    return (
                      <button
                        key={folderPath}
                        type="button"
                        onClick={() => {
                          setMoveFolderValue(folderPath);
                          setMoveError(null);
                        }}
                        className={`px-2.5 py-1 rounded-[2px] text-xs font-medium hover:brightness-110 transition-all cursor-pointer ${
                          isPicked ? 'font-semibold' : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: isPicked ? theme.accentTonal : theme.bgSurfaceContainer,
                          color: isPicked ? theme.accent : theme.textPrimary,
                        }}
                      >
                        {folderPath === '/' ? 'Root (/)' : folderPath}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold opacity-70 block mb-1">
                  Destination Folder Path (type a new name to create a folder)
                </label>
                <input
                  type="text"
                  autoFocus
                  value={moveFolderValue}
                  onChange={(e) => {
                    setMoveFolderValue(e.target.value);
                    setMoveError(null);
                  }}
                  placeholder="/Projects or /Archive"
                  className="w-full px-3 py-2 rounded-[2px] border outline-none text-xs"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: moveError ? '#ef4444' : theme.border,
                    color: theme.textPrimary,
                  }}
                />
              </div>

              {moveError && <p className="text-xs text-red-400 font-medium">{moveError}</p>}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingMoveNote(null)}
                  className="px-3.5 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentForeground,
                  }}
                >
                  Move Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Note Confirmation Modal */}
      {pendingDeleteNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65 select-none"
          onClick={() => setPendingDeleteNote(null)}
        >
          <div
            className="w-full max-w-sm rounded-[2px] p-5 border space-y-4"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold">Delete Document?</h3>
              <p className="text-xs opacity-75" style={{ color: theme.textSecondary }}>
                Are you sure you want to delete{' '}
                <span className="font-semibold" style={{ color: theme.textPrimary }}>
                  {pendingDeleteNote.name}
                </span>
                ? This cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteNote(null)}
                className="px-3.5 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingDeleteNote.id;
                  setPendingDeleteNote(null);
                  onDeleteNote(targetId);
                }}
                className="px-3.5 py-1.5 rounded-[2px] text-xs font-semibold bg-red-500 hover:bg-red-600 text-white transition-colors cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Note / Project Scaffold Modal Dialog */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeNewModal();
          }}
        >
          <div
            className="w-full max-w-lg rounded-[2px] p-5 border max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-y-auto"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold">
                {newCreateKind === 'project' ? 'Create Project Scaffold' : 'Create New Document'}
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setNewCreateKind('note');
                    setNewFileName(
                      generateFormattedFilename(
                        settings?.newNoteFilenameFormat || 'YYYY-MM-DD_HH-mm',
                        settings?.newNoteFileExtension || '.md'
                      )
                    );
                    setNewTargetFolder(currentFolder || '/');
                  }}
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor:
                      newCreateKind === 'note' ? theme.accentTonal : theme.bgSurfaceContainer,
                    color: newCreateKind === 'note' ? theme.accent : theme.textSecondary,
                  }}
                >
                  Single Note
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewCreateKind('project');
                    setNewFileName('');
                    setNewTargetFolder('/Projects');
                  }}
                  className="px-2.5 py-1 rounded-[2px] text-[11px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor:
                      newCreateKind === 'project' ? theme.accentTonal : theme.bgSurfaceContainer,
                    color: newCreateKind === 'project' ? theme.accent : theme.textSecondary,
                  }}
                >
                  Project Folder
                </button>
              </div>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-semibold mb-1 block opacity-80">
                  {newCreateKind === 'project' ? 'Project Folder Name' : 'File Name'}
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder={
                    newCreateKind === 'project'
                      ? 'e.g. Offline Search Engine'
                      : 'e.g. Project-Notes.md'
                  }
                  className="w-full px-3 py-2 rounded-[2px] border outline-none text-xs"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
              </div>

              <div>
                <label className="text-xs font-semibold mb-1 block opacity-80">
                  {newCreateKind === 'project' ? 'Parent Folder' : 'Destination Folder'}
                </label>
                <input
                  type="text"
                  value={newTargetFolder}
                  onChange={(e) => setNewTargetFolder(e.target.value)}
                  placeholder={newCreateKind === 'project' ? '/Projects' : '/'}
                  className="w-full px-3 py-2 rounded-[2px] border outline-none text-xs"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                />
              </div>

              {newCreateKind === 'project' ? (
                <div
                  className="p-3 rounded-[2px] border text-xs space-y-1"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textSecondary,
                  }}
                >
                  <div className="font-semibold" style={{ color: theme.textPrimary }}>
                    Creates 3 linked plain-text files inside the project folder:
                  </div>
                  <p className="font-editor-mono text-[11px]">
                    Overview.md &middot; Tasks.md &middot; Notes.md
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold opacity-80">Template (Optional)</label>
                    <span className="text-[11px]" style={{ color: theme.textSecondary }}>
                      {effectiveSettings.templatesFolderPath || '/Templates'}
                    </span>
                  </div>

                  {workspaceTemplates.length === 0 ? (
                    <div
                      className="p-2.5 rounded-[2px] border text-[11px]"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      Starts as a blank note. Add <code>.md</code> or <code>.txt</code> files in{' '}
                      <code>{effectiveSettings.templatesFolderPath || '/Templates'}</code> to pick a
                      template here.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 text-xs max-h-48 overflow-y-auto pr-0.5">
                      <button
                        type="button"
                        onClick={() => setNewTemplateId('')}
                        className="p-2.5 rounded-[2px] text-left hover:brightness-110 transition-all cursor-pointer border"
                        style={{
                          backgroundColor:
                            newTemplateId === '' ? theme.accentTonal : theme.bgSurfaceContainer,
                          borderColor: newTemplateId === '' ? theme.accent : theme.border,
                          color: newTemplateId === '' ? theme.accent : theme.textPrimary,
                        }}
                      >
                        <div className="font-semibold truncate">Blank Note</div>
                        <div
                          className="text-[10px] truncate mt-0.5"
                          style={{ color: theme.textSecondary }}
                        >
                          Default &middot; Clean heading
                        </div>
                      </button>

                      {workspaceTemplates.map((tpl) => {
                        const selected = newTemplateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setNewTemplateId(tpl.id)}
                            className="p-2.5 rounded-[2px] text-left hover:brightness-110 transition-all cursor-pointer border"
                            style={{
                              backgroundColor: selected
                                ? theme.accentTonal
                                : theme.bgSurfaceContainer,
                              borderColor: selected ? theme.accent : theme.border,
                              color: selected ? theme.accent : theme.textPrimary,
                            }}
                          >
                            <div className="font-semibold truncate">{tpl.label}</div>
                            <div
                              className="text-[10px] truncate mt-0.5"
                              style={{ color: theme.textSecondary }}
                            >
                              Template &middot; {tpl.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeNewModal}
                  className="px-3.5 py-1.5 rounded-[2px] text-xs font-medium hover:brightness-110 transition-all cursor-pointer"
                  style={{ backgroundColor: theme.bgSurfaceContainer }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newFileName.trim()}
                  className="px-4 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all disabled:opacity-40 cursor-pointer"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentForeground,
                  }}
                >
                  {newCreateKind === 'project' ? 'Create Project' : 'Create Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Flat Create New Note Action Button */}
      <button
        onClick={handleSquareNewNoteClick}
        className="absolute right-4 bottom-4 w-12 h-12 rounded-[2px] flex items-center justify-center z-20 cursor-pointer hover:brightness-110 transition-all"
        style={{
          backgroundColor: theme.accent,
          color: theme.accentForeground,
        }}
        title="Create new note"
        aria-label="Create new note"
      >
        <Plus size={22} strokeWidth={2.5} />
      </button>

      {/* Global Tag Rename / Delete Confirmation Modal */}
      <TagActionModal
        action={tagActionModal}
        theme={theme}
        onConfirmRename={(oldTag, newTag) => onRenameTag?.(oldTag, newTag)}
        onConfirmDelete={(tag) => onRemoveTag?.(tag)}
        onClose={() => setTagActionModal(null)}
      />
    </div>
  );
};
