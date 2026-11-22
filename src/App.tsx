import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  NoteFile,
  AppSettings,
  EditorThemeId,
  SyncConflict,
  RemoteCloudFile,
  AppTab,
  AutoSaveStatus,
  getEffectiveFontSize,
} from './types';
import { StorageService, DEFAULT_SETTINGS } from './services/storageService';
import { CloudSyncService, PendingRemoteWrite } from './services/cloudSyncService';
import {
  initGoogleAuth,
  getGoogleAccessToken,
  completeGoogleAuthFromInput,
} from './services/googleAuthService';
import { DropboxSyncService } from './services/dropboxSyncService';
import { THEME_PRESETS } from './utils/themePresets';
import { buildDailyNoteHeader } from './utils/dateFormatter';
import { buildDailyTemplateBody, purgeEmptyDailySections } from './utils/dailyNotes';
import {
  findTodoNote,
  findDoneNote,
  findDailyNotesNote,
  getTodoFilePath,
  getDoneFilePath,
  getDailyNotesFilePath,
  parsePathAndName,
  normalizeFolderPath,
  formatNoteRelativePath,
  appendCompletedTasksToDailyNoteContent,
  restoreDoneLineToActive,
  removeCompletedTaskFromDailyNoteContent,
} from './utils/filePaths';
import {
  insertTodoTask,
  insertDailyNoteEntry,
  moveSelectedDailyTasksToTodo,
} from './utils/quickAddService';
import {
  PendingQuickAddCapture,
  QUICK_CAPTURE_POPUP_QUERY,
  QuickAddTarget,
  drainQuickAddCaptures,
  ensureQuickAddNotificationPinnedIfMissing,
  pinQuickAddNotification,
  sanitizeSingleLineCapture,
  subscribeToNotesUpdatedBroadcast,
  subscribeToQuickAddCaptureEvents,
} from './utils/notificationQuickAdd';
import { isCancelledTodoLine, isClosedTodoLine } from './utils/todoStatus';
import { AndroidShell } from './components/AndroidShell';
import { DesktopWorkspace } from './components/DesktopWorkspace';
import { CloudSyncModal } from './components/CloudSyncModal';
import { EnvSetupGuideModal, SetupGuideTab } from './components/EnvSetupGuideModal';
import { CloudOverwriteConfirmModal } from './components/CloudOverwriteConfirmModal';
import { ThemeSwitcherModal } from './components/ThemeSwitcherModal';
import { ConflictResolverModal } from './components/ConflictResolverModal';
import { WikiLinkConfirmModal } from './components/WikiLinkConfirmModal';
import { NotificationQuickAddModal } from './components/NotificationQuickAddModal';
import { QuickCapturePopupApp } from './components/QuickCapturePopupApp';
import { ApkGoogleRelayApp } from './components/ApkGoogleRelayApp';
import { DropboxPkceCallbackApp } from './components/DropboxPkceCallbackApp';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  APK_GOOGLE_RELAY_QUERY,
  DROPBOX_PKCE_CALLBACK_QUERY,
  closeExternalBrowser,
  isNativeAndroidApp,
  subscribeNativeAppUrls,
} from './utils/nativeRuntime';
import {
  consumeNativeLaunchCapture,
  subscribeNativeQuickAddEvents,
  writeSingleNoteToNativeSafFolder,
} from './services/yaptoNativeBridge';
import {
  resolveInternalLink,
  getMissingNoteCreationTarget,
  rewriteLinksForNoteMoveOrRename,
} from './utils/wikiLinks';
import {
  cleanTagName,
  normalizeTag,
  removeTagAcrossNotes,
  renameTagAcrossNotes,
} from './utils/markdownTags';

function MainApp() {
  // Primary state
  const [notes, setNotes] = useState<NoteFile[]>(() => StorageService.loadNotes());
  const [settings, setSettings] = useState<AppSettings>(() => StorageService.loadSettings());

  const resolveNoteTab = (note: NoteFile | undefined, cfg: AppSettings): AppTab => {
    if (!note) return 'editor';
    const todoPath = getTodoFilePath(cfg);
    const donePath = getDoneFilePath(cfg);
    const dailyPath = getDailyNotesFilePath(cfg);
    const isTodo = note.name === todoPath || note.name.toLowerCase() === 'todo.txt' || note.isTodo;
    const isDone = note.name === donePath || note.name.toLowerCase() === 'done.txt';
    const isDaily =
      note.name.toLowerCase() === dailyPath.toLowerCase() ||
      note.name.toLowerCase() === 'daily-notes.md' ||
      note.isQuickNote;
    if (isTodo) return 'todo';
    if (isDone) return 'done';
    if (isDaily) return 'daily-notes';
    return 'editor';
  };

  // Active note selection
  const [activeNoteId, setActiveNoteId] = useState<string>(() => {
    const launch = settings.defaultLaunchView || 'todo';
    if (launch === 'last-opened' && settings.lastOpenedFileId) {
      const found = notes.find((n) => n.id === settings.lastOpenedFileId);
      if (found) return found.id;
    }
    if (launch === 'daily-notes') {
      const dailyNote = findDailyNotesNote(notes, settings);
      return dailyNote ? dailyNote.id : notes[0]?.id || '';
    }
    const todoNote = findTodoNote(notes, settings);
    return todoNote ? todoNote.id : notes[0]?.id || '';
  });

  // Navigation tab: 'todo' | 'done' | 'daily-notes' | 'files' | 'settings' | 'editor'
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const launch = settings.defaultLaunchView || 'todo';
    if (launch === 'last-opened' && settings.lastOpenedFileId) {
      const found = notes.find((n) => n.id === settings.lastOpenedFileId);
      if (found) return resolveNoteTab(found, settings);
    }
    if (launch === 'daily-notes') return 'daily-notes';
    if (launch === 'files') return 'files';
    return 'todo';
  });

  // UI modes
  const [previewMode, setPreviewMode] = useState(() => settings.defaultMarkdownView === 'preview');
  const [splitPreview, setSplitPreview] = useState(true);
  const [isPhoneFrame, setIsPhoneFrame] = useState(false);
  const [viewportMode, setViewportMode] = useState<'auto' | 'android' | 'desktop'>('auto');

  // Modals state
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [isSetupGuideOpen, setIsSetupGuideOpen] = useState(false);
  const [setupGuideInitialTab, setSetupGuideInitialTab] = useState<SetupGuideTab>('pages');
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [currentConflict, setCurrentConflict] = useState<SyncConflict | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [googleNeedsAuth, setGoogleNeedsAuth] = useState(false);
  const [pendingRemoteOverwrites, setPendingRemoteOverwrites] = useState<PendingRemoteWrite[]>([]);
  const [isCommittingOverwrites, setIsCommittingOverwrites] = useState(false);
  const [wikiConfirmTarget, setWikiConfirmTarget] = useState<{
    target: string;
    sourceNote?: NoteFile;
  } | null>(null);
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);

  // Toast feedback state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Notification Quick Add overlay state
  const [isNotificationQuickAddOpen, setIsNotificationQuickAddOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('quick-add') === '1';
  });
  const [quickAddInitialText, setQuickAddInitialText] = useState<string>('');
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const safMirroredRef = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      () => setGoogleNeedsAuth(false),
      () => setGoogleNeedsAuth(true)
    );
    return () => unsubscribe();
  }, []);

  const showToast = (msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  };

  const applyQuickAddCaptures = (captures: PendingQuickAddCapture[]) => {
    const valid = captures
      .map((c) => ({ ...c, text: sanitizeSingleLineCapture(c.text || '') }))
      .filter((c) => c.text.length > 0);
    if (valid.length === 0) return;

    const cfg = settingsRef.current;
    const todoPosition = cfg.quickAddTodoPosition ?? 'top';
    const dailyPosition = cfg.quickAddDailyNotesPosition ?? 'top';

    setNotes((prevNotes) => {
      let nextNotes = [...prevNotes];
      const now = Date.now();

      for (const item of valid) {
        const cleanText = item.text;
        if (!cleanText) continue;

        if (item.target === 'todo') {
          const existingTodo = findTodoNote(nextNotes, cfg);
          if (existingTodo) {
            const updatedContent = insertTodoTask(existingTodo.content, cleanText, todoPosition);
            nextNotes = nextNotes.map((n) =>
              n.id === existingTodo.id
                ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
                : n
            );
          } else {
            const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(cfg));
            nextNotes.unshift({
              id: `note-todo-${now}`,
              name: todoName,
              path: todoPath,
              content: insertTodoTask('', cleanText, todoPosition),
              modifiedAt: now,
              createdAt: now,
              isTodo: true,
              tags: ['tasks'],
              syncStatus: 'modified',
            });
          }
        } else {
          const existingDaily = findDailyNotesNote(nextNotes, cfg);
          if (existingDaily) {
            const updatedContent = insertDailyNoteEntry(
              existingDaily.content,
              cleanText,
              cfg,
              dailyPosition
            );
            nextNotes = nextNotes.map((n) =>
              n.id === existingDaily.id
                ? { ...n, content: updatedContent, modifiedAt: now, syncStatus: 'modified' }
                : n
            );
          } else {
            const { path: dailyPath, name: dailyName } = parsePathAndName(
              getDailyNotesFilePath(cfg)
            );
            nextNotes.unshift({
              id: `note-daily-${now}`,
              name: dailyName,
              path: dailyPath,
              content: insertDailyNoteEntry('', cleanText, cfg, dailyPosition),
              modifiedAt: now,
              createdAt: now,
              isQuickNote: true,
              tags: ['journal', 'daily'],
              syncStatus: 'modified',
            });
          }
        }
      }

      StorageService.saveNotes(nextNotes);
      return nextNotes;
    });

    if (valid.length === 1) {
      const only = valid[0];
      showToast(
        only.target === 'todo'
          ? `Saved Todo to ${parsePathAndName(getTodoFilePath(cfg)).name}`
          : `Saved Note to today's ${parsePathAndName(getDailyNotesFilePath(cfg)).name}`
      );
    } else {
      showToast(`Imported ${valid.length} Quick Add captures`);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('quick-add') || params.has('target')) {
      params.delete('quick-add');
      params.delete('target');
      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncPendingCaptures = async () => {
      try {
        const queued = await drainQuickAddCaptures();
        if (active && queued.length > 0) {
          applyQuickAddCaptures(queued);
        }
      } catch {
        // Ignore IndexedDB unavailability
      }
    };

    void syncPendingCaptures();

    const unsubscribe = subscribeToQuickAddCaptureEvents(
      () => {
        void syncPendingCaptures();
      },
      () => {
        setIsNotificationQuickAddOpen(true);
      }
    );

    const unsubscribeNotesSync = subscribeToNotesUpdatedBroadcast(() => {
      setNotes(StorageService.loadNotes());
    });

    const unsubscribeNative = subscribeNativeQuickAddEvents({
      onQueueUpdated: () => {
        void syncPendingCaptures();
      },
      onShareCapture: (sharedText) => {
        setQuickAddInitialText(sharedText);
        setIsNotificationQuickAddOpen(true);
      },
      onOpenQuickCapture: () => {
        setQuickAddInitialText('');
        setIsNotificationQuickAddOpen(true);
      },
      onAppForeground: () => {
        if (settingsRef.current.notificationQuickAddEnabled) {
          void ensureQuickAddNotificationPinnedIfMissing();
        }
      },
    });

    void consumeNativeLaunchCapture().then((launch) => {
      if (!active) return;
      if (launch.shareText) {
        setQuickAddInitialText(launch.shareText);
        setIsNotificationQuickAddOpen(true);
      } else if (launch.openQuickCapture) {
        setQuickAddInitialText('');
        setIsNotificationQuickAddOpen(true);
      }
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncPendingCaptures();
        if (settingsRef.current.notificationQuickAddEnabled) {
          void ensureQuickAddNotificationPinnedIfMissing();
        }
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      active = false;
      unsubscribe();
      unsubscribeNotesSync();
      unsubscribeNative();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    if (settings.notificationQuickAddEnabled) {
      void ensureQuickAddNotificationPinnedIfMissing();
    }
  }, [settings.notificationQuickAddEnabled]);

  const handleDirectNotificationQuickAdd = (target: QuickAddTarget, text: string) => {
    applyQuickAddCaptures([
      {
        id: `modal-${Date.now()}`,
        target,
        text,
        createdAt: Date.now(),
      },
    ]);
    if (
      settingsRef.current.notificationQuickAddEnabled &&
      (isNativeAndroidApp() ||
        (typeof Notification !== 'undefined' && Notification.permission === 'granted'))
    ) {
      const preview = text.length > 44 ? `${text.slice(0, 44)}...` : text;
      const targetLabel = target === 'todo' ? 'Todo' : 'Daily Note';
      void pinQuickAddNotification(`Saved ${targetLabel}: "${preview}" — Ready for next entry.`);
    }
  };

  // Active theme definition
  const currentTheme = useMemo(() => {
    return THEME_PRESETS[settings.editorTheme] || THEME_PRESETS['atom-one-dark'];
  }, [settings.editorTheme]);

  // Active note object
  const activeNote = useMemo(() => {
    const found = notes.find((n) => n.id === activeNoteId);
    if (found) return found;
    return (
      notes[0] || {
        id: 'default',
        name: 'Untitled.md',
        path: '/',
        content: '',
        modifiedAt: Date.now(),
        createdAt: Date.now(),
      }
    );
  }, [notes, activeNoteId]);

  // Auto-save status tracking
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number>(Date.now());
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isFirstRender = useRef(true);

  // Auto-save notes whenever they change (with brief debounce to show live saving progress)
  useEffect(() => {
    if (safMirroredRef.current === null) {
      const seed = new Map<string, string>();
      notes.forEach((n) => seed.set(n.id, `${n.modifiedAt}:${n.content.length}`));
      safMirroredRef.current = seed;
    }

    if (isFirstRender.current) {
      isFirstRender.current = false;
      StorageService.saveNotes(notes);
      return;
    }

    setAutoSaveStatus('saving');
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      StorageService.saveNotes(notes);
      setAutoSaveStatus('saved');
      setLastSavedAt(Date.now());

      const saf = settingsRef.current.androidSafSync;
      if (isNativeAndroidApp() && saf?.enabled && saf.autoSync && saf.treeUri) {
        const snapshot = safMirroredRef.current!;
        const changedNotes = notes.filter((n) => {
          const sig = `${n.modifiedAt}:${n.content.length}`;
          return snapshot.get(n.id) !== sig;
        });
        if (changedNotes.length > 0) {
          void Promise.all(
            changedNotes.map(async (note) => {
              const ok = await writeSingleNoteToNativeSafFolder(note);
              if (ok) {
                snapshot.set(note.id, `${note.modifiedAt}:${note.content.length}`);
              }
            })
          );
        }
      }
    }, 400);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [notes]);

  // Save settings whenever they change
  useEffect(() => {
    StorageService.saveSettings(settings);
  }, [settings]);

  // Synchronize global document and editor font size to CSS variables on root document and body
  useEffect(() => {
    const effectiveSize = getEffectiveFontSize(settings.fontSize);
    document.documentElement.style.setProperty('--app-document-font-size', `${effectiveSize}px`);
    document.documentElement.style.setProperty('--app-editor-font-size', `${effectiveSize}px`);
    document.documentElement.style.setProperty('-webkit-text-size-adjust', '100%');
    document.documentElement.style.setProperty('-moz-text-size-adjust', 'none');
    document.documentElement.style.setProperty('text-size-adjust', 'none');
    if (document.body) {
      document.body.style.setProperty('--app-document-font-size', `${effectiveSize}px`);
      document.body.style.setProperty('--app-editor-font-size', `${effectiveSize}px`);
      document.body.style.setProperty('-webkit-text-size-adjust', '100%');
      document.body.style.setProperty('-moz-text-size-adjust', 'none');
      document.body.style.setProperty('text-size-adjust', 'none');
    }
  }, [settings.fontSize]);

  // Ensure daily-notes.md exists and has today's header when daily-notes tab is activated
  const ensureDailyNotesHeader = () => {
    const dailyFile = findDailyNotesNote(notes, settings);

    const now = new Date();
    const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);

    if (dailyFile) {
      setActiveNoteId(dailyFile.id);
      // Normalize legacy level 1 date headers (# YYYY-MM-DD) to level 2 (##) while preserving ### timestamp subheadings
      const currentContent = dailyFile.content.replace(/^#\s+(\d{4}-\d{2}-\d{2})/gm, '## $1');

      // Check if today's header already exists in content
      if (!currentContent.includes(todayHeader)) {
        const templateBody = buildDailyTemplateBody(now, settings, '- ');
        let updatedContent = '';
        if (settings.dailyNotesInsertPosition === 'prepend') {
          const trimmedExisting = currentContent.trim();
          updatedContent = trimmedExisting
            ? `${todayHeader}\n${templateBody}\n\n${trimmedExisting}\n`
            : `${todayHeader}\n${templateBody}\n`;
        } else {
          const trimmedExisting = currentContent.trim();
          updatedContent = trimmedExisting
            ? `${trimmedExisting}\n\n${todayHeader}\n${templateBody}\n`
            : `${todayHeader}\n${templateBody}\n`;
        }
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id ? { ...n, content: updatedContent, modifiedAt: Date.now() } : n
          )
        );
        showToast(`Added Daily Notes entry: "${todayHeader}"`);
      } else if (currentContent !== dailyFile.content) {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === dailyFile.id ? { ...n, content: currentContent, modifiedAt: Date.now() } : n
          )
        );
      }
    } else {
      // Create daily-notes.md if missing
      const templateBody = buildDailyTemplateBody(now, settings, '- [ ] Daily priorities');
      const { path: dailyPath, name: dailyName } = parsePathAndName(
        getDailyNotesFilePath(settings)
      );
      const newDailyNote: NoteFile = {
        id: `note-daily-${Date.now()}`,
        name: dailyName,
        path: dailyPath,
        content: `${todayHeader}\n${templateBody}\n`,
        modifiedAt: Date.now(),
        createdAt: Date.now(),
        isQuickNote: true,
        tags: ['journal', 'daily'],
        syncStatus: 'synced',
      };
      setNotes((prev) => [newDailyNote, ...prev]);
      setActiveNoteId(newDailyNote.id);
      setSettings((prev) => ({ ...prev, lastOpenedFileId: newDailyNote.id }));
      showToast(`Created ${newDailyNote.name} with today's header`);
    }
  };

  // Handle Tab navigation
  const handleTabChange = (tab: AppTab) => {
    if (tab === 'done') {
      handleOpenDoneFile();
      return;
    }
    setActiveTab(tab);
    if (tab === 'todo') {
      const todoNote = findTodoNote(notes, settings);
      if (todoNote) {
        setActiveNoteId(todoNote.id);
        setSettings((prev) =>
          prev.lastOpenedFileId === todoNote.id ? prev : { ...prev, lastOpenedFileId: todoNote.id }
        );
      }
    } else if (tab === 'daily-notes') {
      ensureDailyNotesHeader();
      const dailyFile = findDailyNotesNote(notes, settings);
      if (dailyFile) {
        setSettings((prev) =>
          prev.lastOpenedFileId === dailyFile.id
            ? prev
            : { ...prev, lastOpenedFileId: dailyFile.id }
        );
      }
    }
  };

  // Handle Note selection from notebook or search
  const handleSelectNote = (noteId: string) => {
    const selected = notes.find((n) => n.id === noteId);
    setActiveNoteId(noteId);
    setSettings((prev) =>
      prev.lastOpenedFileId === noteId ? prev : { ...prev, lastOpenedFileId: noteId }
    );
    if (!selected) {
      setActiveTab('editor');
      setPreviewMode(settings.defaultMarkdownView === 'preview');
      return;
    }

    const nextTab = resolveNoteTab(selected, settings);
    setActiveTab(nextTab);
    if (nextTab === 'daily-notes' || nextTab === 'editor') {
      setPreviewMode(settings.defaultMarkdownView === 'preview');
    }
  };

  const handleUpdateSettings = (newSettings: AppSettings) => {
    if (newSettings.defaultMarkdownView !== settings.defaultMarkdownView) {
      setPreviewMode(newSettings.defaultMarkdownView === 'preview');
    }
    setSettings(newSettings);
  };

  // Content change handler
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

  // Create new note
  const handleCreateNote = (name: string, content: string = '', path: string = '/') => {
    const isTodo = name.endsWith('todo.txt');
    const isQuick = name.includes('Daily-Notes') || name.includes('quicknote');
    const newNote: NoteFile = {
      id: `note-${Date.now()}`,
      name,
      path,
      content,
      modifiedAt: Date.now(),
      createdAt: Date.now(),
      isTodo,
      isQuickNote: isQuick,
      syncStatus: 'modified',
    };
    setNotes((prev) => [newNote, ...prev]);
    setActiveNoteId(newNote.id);
    setSettings((prev) => ({ ...prev, lastOpenedFileId: newNote.id }));
    if (isTodo) setActiveTab('todo');
    else if (isQuick) setActiveTab('daily-notes');
    else setActiveTab('editor');
    showToast(`Created "${name}"`);
  };

  // Wiki-link & relative Markdown link navigation and missing note handling
  const handleWikiLinkClick = (targetName: string, sourceNote?: NoteFile) => {
    const cleanTarget = targetName.trim();
    if (!cleanTarget) return;

    const originNote = sourceNote || activeNote;
    const resolved = resolveInternalLink(cleanTarget, notes, originNote);
    if (resolved) {
      handleSelectNote(resolved.id);
      showToast(`Jumped to "${resolved.name}"`);
    } else {
      // Target note not found: open quick confirmation dialog before creating the note!
      setWikiConfirmTarget({ target: cleanTarget, sourceNote: originNote });
    }
  };

  const handleConfirmCreateWikiNote = (targetName: string) => {
    const { path, name } = getMissingNoteCreationTarget(targetName, wikiConfirmTarget?.sourceNote);
    const initialTitle = name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '');
    const initialContent = `# ${initialTitle}\n\n`;
    handleCreateNote(name, initialContent, path);
    setWikiConfirmTarget(null);
  };

  // Rename note (and auto-update incoming [[Wiki-Links]] and relative Markdown links)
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
    if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(nextName)) {
      const fallbackExt = target.name.toLowerCase().endsWith('.txt')
        ? '.txt'
        : settings.newNoteFileExtension || '.md';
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

  // Move note to folder (and auto-update incoming & outgoing relative links)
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

  // Restore notes from .zip / .json backup
  const handleRestoreNotes = (nextNotes: NoteFile[], summaryText: string) => {
    setNotes(nextNotes);
    StorageService.saveNotes(nextNotes);
    if (!nextNotes.some((n) => n.id === activeNoteId)) {
      const fallbackTodo = findTodoNote(nextNotes, settings);
      const nextActive = fallbackTodo || nextNotes[0];
      if (nextActive) {
        setActiveNoteId(nextActive.id);
        setSettings((prev) => ({ ...prev, lastOpenedFileId: nextActive.id }));
      }
    }
    showToast(summaryText);
  };

  // Delete note
  const handleDeleteNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (activeNoteId === noteId) {
      const remaining = notes.filter((n) => n.id !== noteId);
      if (remaining.length > 0) {
        setActiveNoteId(remaining[0].id);
      }
    }
    showToast('Note deleted');
  };

  // Global #tag navigation ("Other files"), rename, and remove handlers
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

  // Toggle bookmark
  const handleToggleBookmark = (noteId: string) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, isBookmarked: !n.isBookmarked } : n))
    );
  };

  // Archive completed tasks in todo.txt to done.txt (and optionally that day's note)
  const handleArchiveDoneTasks = () => {
    const todoNote = findTodoNote(notes, settings);
    if (!todoNote) return;

    const lines = todoNote.content.split('\n');
    const remainingLines: string[] = [];
    const doneLines: string[] = [];

    lines.forEach((line) => {
      if (isClosedTodoLine(line)) {
        doneLines.push(line);
      } else {
        remainingLines.push(line);
      }
    });

    if (doneLines.length === 0) {
      showToast('No completed or cancelled tasks to archive');
      return;
    }

    const existingDone = findDoneNote(notes, settings);
    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    let updatedDoneContent = '';
    if (existingDone) {
      updatedDoneContent = `${existingDone.content.trim()}\n${doneLines.join('\n')}\n`;
    } else {
      updatedDoneContent = `${doneLines.join('\n')}\n`;
    }

    // Optional: Archive completed tasks to that day's note under '### Completed Tasks' (skip cancelled tasks)
    const existingDaily = findDailyNotesNote(notes, settings);
    let updatedDailyContent = '';
    const now = new Date();
    const dateHeaderLevel = settings.dailyNotesHeaderLevel || 2;
    const todayHeader = buildDailyNoteHeader(now, settings.dailyNotesDateFormat, dateHeaderLevel);
    const completedOnlyLines = doneLines.filter((l) => !isCancelledTodoLine(l));

    if (settings.archiveToDailyNotes && completedOnlyLines.length > 0) {
      updatedDailyContent = appendCompletedTasksToDailyNoteContent(
        existingDaily ? existingDaily.content : '',
        completedOnlyLines,
        todayHeader
      );
    }

    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === todoNote.id) {
          return { ...n, content: remainingLines.join('\n'), modifiedAt: Date.now() };
        }
        if (existingDone && n.id === existingDone.id) {
          return { ...n, content: updatedDoneContent, modifiedAt: Date.now() };
        }
        if (settings.archiveToDailyNotes && existingDaily && n.id === existingDaily.id) {
          return { ...n, content: updatedDailyContent, modifiedAt: Date.now() };
        }
        return n;
      });

      if (!existingDone) {
        next.push({
          id: `note-done-${Date.now()}`,
          name: doneName,
          path: donePath,
          content: updatedDoneContent,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          tags: ['tasks', 'archive'],
          syncStatus: 'modified',
        });
      }

      if (settings.archiveToDailyNotes && completedOnlyLines.length > 0 && !existingDaily) {
        const { path: dailyPath, name: dailyName } = parsePathAndName(
          getDailyNotesFilePath(settings)
        );
        next.push({
          id: `note-daily-${Date.now()}`,
          name: dailyName,
          path: dailyPath,
          content: updatedDailyContent,
          modifiedAt: Date.now(),
          createdAt: Date.now(),
          isQuickNote: true,
          tags: ['journal', 'daily'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    if (settings.archiveToDailyNotes && completedOnlyLines.length > 0) {
      showToast(`Archived ${doneLines.length} tasks to ${doneName} & that day's note`);
    } else {
      showToast(`Archived ${doneLines.length} tasks to ${doneName}`);
    }
  };

  const handleOpenDoneFile = () => {
    const existingDone = findDoneNote(notes, settings);
    if (existingDone) {
      setActiveNoteId(existingDone.id);
      setActiveTab('done');
      setSettings((prev) =>
        prev.lastOpenedFileId === existingDone.id
          ? prev
          : { ...prev, lastOpenedFileId: existingDone.id }
      );
      return;
    }
    const { path: donePath, name: doneName } = parsePathAndName(getDoneFilePath(settings));
    const newDone: NoteFile = {
      id: `note-done-${Date.now()}`,
      name: doneName,
      path: donePath,
      content: '',
      modifiedAt: Date.now(),
      createdAt: Date.now(),
      tags: ['tasks', 'archive'],
      syncStatus: 'synced',
    };
    setNotes((prev) => [...prev, newDone]);
    setActiveNoteId(newDone.id);
    setActiveTab('done');
    setSettings((prev) => ({ ...prev, lastOpenedFileId: newDone.id }));
    showToast(`Opened ${doneName}`);
  };

  const handleRestoreDoneTask = (lineIndex: number, rawLine: string) => {
    const doneNote = findDoneNote(notes, settings);
    if (!doneNote) return;

    const doneLines = doneNote.content.split('\n');
    if (lineIndex < 0 || lineIndex >= doneLines.length) return;

    const targetRaw = doneLines[lineIndex] || rawLine;
    const restoredTask = restoreDoneLineToActive(targetRaw);
    if (!restoredTask) return;

    doneLines.splice(lineIndex, 1);
    const trimmedRemainingDone = doneLines.join('\n').trim();
    const updatedDoneContent = trimmedRemainingDone
      ? `${doneLines.join('\n').replace(/\n+$/, '')}\n`
      : '';

    const todoNote = findTodoNote(notes, settings);
    const position = settings.quickAddTodoPosition ?? 'top';
    const updatedTodoContent = insertTodoTask(
      todoNote ? todoNote.content : '',
      restoredTask,
      position
    );

    const dailyNote = findDailyNotesNote(notes, settings);
    const updatedDailyContent = dailyNote
      ? removeCompletedTaskFromDailyNoteContent(dailyNote.content, targetRaw)
      : undefined;

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === doneNote.id) {
          return {
            ...n,
            content: updatedDoneContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (todoNote && n.id === todoNote.id) {
          return {
            ...n,
            content: updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (
          dailyNote &&
          n.id === dailyNote.id &&
          updatedDailyContent !== undefined &&
          updatedDailyContent !== n.content
        ) {
          return {
            ...n,
            content: updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!todoNote) {
        const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    const dailyCleaned = Boolean(
      dailyNote && updatedDailyContent !== undefined && updatedDailyContent !== dailyNote.content
    );
    showToast(
      dailyCleaned
        ? `Restored task to ${todoNote?.name || 'todo.txt'} & cleaned ${dailyNote?.name || 'daily-notes.md'}`
        : `Restored task to ${todoNote?.name || 'todo.txt'}`
    );
  };

  const handleMoveDailyTasksToTodo = (selectedLineIndices: number[]) => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote || selectedLineIndices.length === 0) return;

    const existingTodo = findTodoNote(notes, settings);
    const { path: todoPath, name: todoName } = parsePathAndName(getTodoFilePath(settings));
    const result = moveSelectedDailyTasksToTodo(
      dailyNote.content,
      existingTodo ? existingTodo.content : '',
      settings,
      selectedLineIndices
    );

    if (result.movedCount === 0) return;

    const now = Date.now();
    setNotes((prev) => {
      const next = prev.map((n) => {
        if (n.id === dailyNote.id) {
          return {
            ...n,
            content: result.updatedDailyContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        if (existingTodo && n.id === existingTodo.id) {
          return {
            ...n,
            content: result.updatedTodoContent,
            modifiedAt: now,
            syncStatus: 'modified' as const,
          };
        }
        return n;
      });

      if (!existingTodo) {
        next.unshift({
          id: `note-todo-${now}`,
          name: todoName,
          path: todoPath,
          content: result.updatedTodoContent,
          modifiedAt: now,
          createdAt: now,
          isTodo: true,
          tags: ['tasks'],
          syncStatus: 'modified',
        });
      }

      return next;
    });

    showToast(
      `Moved ${result.movedCount} ${result.movedCount === 1 ? 'task' : 'tasks'} to ${existingTodo?.name || todoName}`
    );
  };

  const handlePurgeEmptyDailyDays = () => {
    const dailyNote = findDailyNotesNote(notes, settings);
    if (!dailyNote) return;

    const { updatedContent, purgedCount } = purgeEmptyDailySections(dailyNote.content, settings);
    if (purgedCount === 0 || updatedContent === dailyNote.content) {
      showToast('No empty past days to purge');
      return;
    }

    handleContentChange(updatedContent, dailyNote.id);
    showToast(
      `Purged ${purgedCount} empty ${purgedCount === 1 ? 'day' : 'days'} from ${dailyNote.name}`
    );
  };

  // Open note from Local Computer Disk (File System Access API)
  const handleOpenDiskFile = async () => {
    try {
      const diskResult = await StorageService.openLocalFileFromDisk();
      if (!diskResult) return;

      const existing = notes.find((n) => n.name === diskResult.name);
      if (existing) {
        // Update content and activate
        setNotes((prev) =>
          prev.map((n) =>
            n.id === existing.id
              ? { ...n, content: diskResult.content, modifiedAt: Date.now(), isDiskFile: true }
              : n
          )
        );
        setActiveNoteId(existing.id);
        showToast(`Loaded "${diskResult.name}" from local storage`);
      } else {
        // Add new disk note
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
        setActiveTab('files');
      }
    } catch (e) {
      console.error('Error opening local file:', e);
      showToast('Could not load local file');
    }
  };

  // Import file from Cloud Explorer
  const handleImportRemoteFile = (rf: RemoteCloudFile) => {
    const parsed = parsePathAndName(rf.relativePath || rf.name);
    const existing = notes.find(
      (n) =>
        (rf.remoteId && n.remoteIdGoogle === rf.remoteId) ||
        (rf.remoteId && n.remoteIdDropbox === rf.remoteId) ||
        formatNoteRelativePath(n.path, n.name).toLowerCase() ===
          formatNoteRelativePath(parsed.path, parsed.name).toLowerCase()
    );
    const remoteMeta =
      rf.source === 'Google Drive' && rf.remoteId
        ? { remoteIdGoogle: rf.remoteId }
        : rf.source === 'Dropbox' && rf.remoteId
          ? { remoteIdDropbox: rf.remoteId }
          : {};
    if (existing) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === existing.id
            ? {
                ...n,
                content: rf.content,
                modifiedAt: Date.now(),
                syncStatus: 'synced',
                ...remoteMeta,
              }
            : n
        )
      );
      setActiveNoteId(existing.id);
      showToast(`Updated "${existing.name}" from ${rf.source}`);
    } else {
      const newRemoteNote: NoteFile = {
        id: `remote-${Date.now()}`,
        name: parsed.name,
        path: parsed.path,
        content: rf.content,
        modifiedAt: Date.now(),
        createdAt: Date.now(),
        isTodo: parsed.name.toLowerCase() === 'todo.txt',
        isQuickNote: parsed.name.toLowerCase() === 'daily-notes.md',
        syncStatus: 'synced',
        ...remoteMeta,
      };
      setNotes((prev) => [newRemoteNote, ...prev]);
      setActiveNoteId(newRemoteNote.id);
      showToast(`Imported "${parsed.name}" from ${rf.source}`);
    }
  };

  // Trigger Cloud Sync
  const handleTriggerSync = async () => {
    const driveConnected =
      settings.cloudSync.googleDrive.connected && Boolean(getGoogleAccessToken());
    const dropboxConnected = Boolean(settings.cloudSync.dropbox.connected);
    const githubConnected = Boolean(
      settings.cloudSync.github?.connected && settings.cloudSync.github?.repo
    );

    if (settings.cloudSync.googleDrive.connected && !getGoogleAccessToken()) {
      setGoogleNeedsAuth(true);
      setIsCloudModalOpen(true);
      showToast('Please click "Sign in with Google" to authorize Drive sync');
      return;
    }

    if (!driveConnected && !dropboxConnected && !githubConnected) {
      setIsCloudModalOpen(true);
      showToast('Connect Google Drive, Dropbox, or GitHub to synchronize notes');
      return;
    }

    setIsSyncing(true);
    try {
      const result = await CloudSyncService.performSync(notes, {
        googleDrive: driveConnected,
        dropbox: dropboxConnected,
        dropboxFolder: settings.cloudSync.dropbox.folderPath || '',
        github: githubConnected,
        githubRepo: settings.cloudSync.github?.repo,
        githubBranch: settings.cloudSync.github?.branch || 'main',
      });

      setNotes(result.syncedNotes);

      if (result.pendingOverwrites.length > 0) {
        setPendingRemoteOverwrites(result.pendingOverwrites);
      }

      // Check if conflict occurred
      if (result.conflicts.length > 0) {
        setCurrentConflict(result.conflicts[0]);
        showToast(`Sync alert: Conflict detected in "${result.conflicts[0].fileName}"`);
      } else {
        const now = Date.now();
        setSettings((prev) => ({
          ...prev,
          cloudSync: {
            ...prev.cloudSync,
            googleDrive: {
              ...prev.cloudSync.googleDrive,
              lastSynced: driveConnected ? now : prev.cloudSync.googleDrive.lastSynced,
            },
            dropbox: {
              ...prev.cloudSync.dropbox,
              lastSynced: dropboxConnected ? now : prev.cloudSync.dropbox.lastSynced,
            },
            github: prev.cloudSync.github
              ? {
                  ...prev.cloudSync.github,
                  lastSynced: githubConnected ? now : prev.cloudSync.github.lastSynced,
                }
              : undefined,
          },
        }));

        if (result.pendingOverwrites.length > 0) {
          showToast(
            `Confirm overwriting ${result.pendingOverwrites.length} remote ${
              result.pendingOverwrites.length === 1 ? 'file' : 'files'
            }`
          );
        } else {
          const detailParts: string[] = [];
          if (result.pulledRemoteCount > 0) detailParts.push(`${result.pulledRemoteCount} pulled`);
          if (result.createdRemoteCount > 0)
            detailParts.push(`${result.createdRemoteCount} uploaded`);
          showToast(
            detailParts.length > 0
              ? `Cloud Sync complete (${detailParts.join(', ')})`
              : `Cloud Sync completed: ${result.syncedCount} notes up-to-date`
          );
        }
      }
    } catch (e: any) {
      console.error('Sync failed:', e);
      if (e?.name === 'GoogleDriveAuthError') {
        setGoogleNeedsAuth(true);
        setIsCloudModalOpen(true);
        showToast('Google Drive session expired — please sign in again');
      } else {
        showToast(e?.message || 'Cloud sync failed, check connectivity');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  // Commit confirmed remote overwrites after user explicitly clicks Confirm in modal
  const handleConfirmRemoteOverwrites = async () => {
    if (pendingRemoteOverwrites.length === 0) return;
    setIsCommittingOverwrites(true);
    try {
      const { updatedNotes, completedCount } = await CloudSyncService.commitConfirmedOverwrites(
        pendingRemoteOverwrites,
        notes
      );
      setNotes(updatedNotes);
      setPendingRemoteOverwrites([]);
      const now = Date.now();
      setSettings((prev) => ({
        ...prev,
        cloudSync: {
          ...prev.cloudSync,
          googleDrive: {
            ...prev.cloudSync.googleDrive,
            lastSynced: prev.cloudSync.googleDrive.connected
              ? now
              : prev.cloudSync.googleDrive.lastSynced,
          },
          dropbox: {
            ...prev.cloudSync.dropbox,
            lastSynced: prev.cloudSync.dropbox.connected ? now : prev.cloudSync.dropbox.lastSynced,
          },
          github: prev.cloudSync.github
            ? {
                ...prev.cloudSync.github,
                lastSynced: prev.cloudSync.github.connected
                  ? now
                  : prev.cloudSync.github.lastSynced,
              }
            : undefined,
        },
      }));
      showToast(
        `Uploaded ${completedCount} updated ${completedCount === 1 ? 'file' : 'files'} to cloud`
      );
    } catch (err: any) {
      if (err?.name === 'GoogleDriveAuthError') {
        setGoogleNeedsAuth(true);
        setPendingRemoteOverwrites([]);
        setIsCloudModalOpen(true);
      }
      showToast(err?.message || 'Unable to overwrite remote files');
    } finally {
      setIsCommittingOverwrites(false);
    }
  };

  // Resolve sync conflict
  const handleResolveConflict = (action: 'keep-local' | 'keep-remote' | 'merge') => {
    if (!currentConflict) return;

    setNotes((prev) =>
      prev.map((n) => {
        if (n.id === currentConflict.fileId) {
          let resolved = n.content;
          if (action === 'keep-remote') {
            resolved = currentConflict.remoteContent;
          } else if (action === 'merge') {
            resolved = `${currentConflict.localContent.trim()}\n\n--- MERGED FROM ${currentConflict.remoteSource} ---\n\n${currentConflict.remoteContent.trim()}\n`;
          }
          return {
            ...n,
            content: resolved,
            modifiedAt: Date.now(),
            syncStatus: action === 'keep-remote' ? 'synced' : 'modified',
          };
        }
        return n;
      })
    );

    showToast(`Conflict resolved: ${action}`);
    setCurrentConflict(null);
  };

  // Background auto-sync timer
  useEffect(() => {
    if (settings.cloudSync.autoSyncIntervalMinutes <= 0) return;
    const intervalMs = settings.cloudSync.autoSyncIntervalMinutes * 60 * 1000;
    const timer = setInterval(() => {
      if (
        settings.cloudSync.googleDrive.connected ||
        settings.cloudSync.dropbox.connected ||
        settings.cloudSync.github?.connected
      ) {
        handleTriggerSync();
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [
    settings.cloudSync.autoSyncIntervalMinutes,
    settings.cloudSync.googleDrive.connected,
    settings.cloudSync.dropbox.connected,
    settings.cloudSync.github?.connected,
  ]);

  // Android APK deep-link OAuth handoff listener (Google Drive relay & Dropbox PKCE)
  useEffect(() => {
    return subscribeNativeAppUrls((rawUrl) => {
      const lower = rawUrl.toLowerCase();
      if (lower.startsWith('app.yapto.notes://auth/google-close')) {
        void closeExternalBrowser();
        return;
      }
      if (lower.startsWith('app.yapto.notes://auth/google')) {
        void (async () => {
          await closeExternalBrowser();
          try {
            const session = await completeGoogleAuthFromInput(rawUrl);
            setGoogleNeedsAuth(false);
            setSettings((prev) => ({
              ...prev,
              cloudSync: {
                ...prev.cloudSync,
                googleDrive: {
                  ...prev.cloudSync.googleDrive,
                  connected: true,
                  accountEmail: session.email || 'Google Account',
                  accountName: session.displayName,
                },
              },
            }));
            showToast(`Google Drive connected (${session.email || 'Authorized'})`);
          } catch (err: any) {
            showToast(err?.message || 'Google Drive authorization failed');
          }
        })();
      } else if (lower.startsWith('app.yapto.notes://auth/dropbox')) {
        void (async () => {
          await closeExternalBrowser();
          try {
            const status = await DropboxSyncService.completePkceFromInput(rawUrl);
            setSettings((prev) => ({
              ...prev,
              cloudSync: {
                ...prev.cloudSync,
                dropbox: {
                  ...prev.cloudSync.dropbox,
                  connected: true,
                  accountName: status.accountName,
                  accountEmail: status.email || status.accountName,
                  autoSync: prev.cloudSync.dropbox.autoSync ?? true,
                },
              },
            }));
            showToast(`Dropbox connected (${status.email || status.accountName || 'Authorized'})`);
          } catch (err: any) {
            showToast(err?.message || 'Dropbox authorization failed');
          }
        })();
      }
    });
  }, []);

  // Window resize responsive check
  const [windowWidth, setWindowWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isDesktopMode =
    viewportMode === 'desktop' || (viewportMode === 'auto' && windowWidth >= 840);

  return (
    <div
      className="h-dvh w-screen overflow-hidden flex flex-col antialiased"
      style={{
        backgroundColor: currentTheme.bgCanvas,
        color: currentTheme.textPrimary,
      }}
    >
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed top-[calc(1rem+var(--safe-area-top,0px))] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl shadow-xl text-xs font-semibold animate-in fade-in slide-in-from-top-2 flex items-center gap-2 border bg-neutral-900 text-neutral-100 border-neutral-700">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Workspace: Desktop vs Android Phone */}
      {isDesktopMode ? (
        <DesktopWorkspace
          notes={notes}
          activeNote={activeNote}
          activeTab={activeTab}
          previewMode={previewMode}
          splitPreview={splitPreview}
          settings={settings}
          theme={currentTheme}
          isSyncing={isSyncing}
          autoSaveStatus={autoSaveStatus}
          lastSavedAt={lastSavedAt}
          onTabChange={handleTabChange}
          onSelectNote={handleSelectNote}
          onContentChange={handleContentChange}
          onCreateNote={handleCreateNote}
          onRenameNote={handleRenameNote}
          onMoveNote={handleMoveNote}
          onRestoreNotes={handleRestoreNotes}
          onDeleteNote={handleDeleteNote}
          onToggleBookmark={handleToggleBookmark}
          onOpenDiskFile={handleOpenDiskFile}
          onOpenCloudModal={() => setIsCloudModalOpen(true)}
          onOpenSetupGuide={() => {
            setSetupGuideInitialTab('pages');
            setIsSetupGuideOpen(true);
          }}
          onOpenThemeModal={() => setIsThemeModalOpen(true)}
          onUpdateSettings={handleUpdateSettings}
          onToggleSplitPreview={() => setSplitPreview(!splitPreview)}
          onTogglePreviewMode={() => setPreviewMode(!previewMode)}
          onSwitchToAndroidMode={() => {
            setViewportMode('android');
            setIsPhoneFrame(true);
          }}
          onArchiveDoneTasks={handleArchiveDoneTasks}
          onOpenDoneFile={handleOpenDoneFile}
          onRestoreDoneTask={handleRestoreDoneTask}
          onMoveDailyTasksToTodo={handleMoveDailyTasksToTodo}
          onPurgeEmptyDailyDays={handlePurgeEmptyDailyDays}
          onWikiLinkClick={handleWikiLinkClick}
          selectedTagFilter={selectedTagFilter}
          onSelectTagFilter={setSelectedTagFilter}
          onViewTagInFiles={handleViewTagInFiles}
          onRenameTag={handleRenameTagAcrossNotes}
          onRemoveTag={handleRemoveTagAcrossNotes}
          onNotify={showToast}
          onOpenNotificationQuickAdd={() => {
            setIsNotificationQuickAddOpen(true);
          }}
        />
      ) : (
        <div className="flex-1 flex flex-col h-full overflow-hidden relative">
          <AndroidShell
            notes={notes}
            activeNote={activeNote}
            activeTab={activeTab}
            previewMode={previewMode}
            settings={settings}
            theme={currentTheme}
            isPhoneFrame={isPhoneFrame}
            isSyncing={isSyncing}
            autoSaveStatus={autoSaveStatus}
            lastSavedAt={lastSavedAt}
            onTabChange={handleTabChange}
            onTogglePreview={() => setPreviewMode(!previewMode)}
            onSelectNote={handleSelectNote}
            onContentChange={handleContentChange}
            onCreateNote={handleCreateNote}
            onRenameNote={handleRenameNote}
            onMoveNote={handleMoveNote}
            onRestoreNotes={handleRestoreNotes}
            onDeleteNote={handleDeleteNote}
            onToggleBookmark={handleToggleBookmark}
            onOpenDiskFile={handleOpenDiskFile}
            onOpenCloudModal={() => setIsCloudModalOpen(true)}
            onOpenSetupGuide={() => {
              setSetupGuideInitialTab('pages');
              setIsSetupGuideOpen(true);
            }}
            onOpenThemeModal={() => setIsThemeModalOpen(true)}
            onUpdateSettings={handleUpdateSettings}
            onTogglePhoneFrame={() => setIsPhoneFrame(!isPhoneFrame)}
            onArchiveDoneTasks={handleArchiveDoneTasks}
            onOpenDoneFile={handleOpenDoneFile}
            onRestoreDoneTask={handleRestoreDoneTask}
            onMoveDailyTasksToTodo={handleMoveDailyTasksToTodo}
            onPurgeEmptyDailyDays={handlePurgeEmptyDailyDays}
            onWikiLinkClick={handleWikiLinkClick}
            selectedTagFilter={selectedTagFilter}
            onSelectTagFilter={setSelectedTagFilter}
            onViewTagInFiles={handleViewTagInFiles}
            onRenameTag={handleRenameTagAcrossNotes}
            onRemoveTag={handleRemoveTagAcrossNotes}
            onNotify={showToast}
            onOpenNotificationQuickAdd={() => {
              setIsNotificationQuickAddOpen(true);
            }}
          />

          {/* Quick Floating Desktop Switcher for tablet/desktop monitors */}
          {windowWidth >= 768 && (
            <button
              onClick={() => {
                setViewportMode('desktop');
                setIsPhoneFrame(false);
              }}
              className="fixed bottom-4 left-4 z-40 px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg border bg-neutral-900/90 text-neutral-100 border-neutral-700 hover:bg-neutral-800 transition-transform active:scale-95"
            >
              🖥️ Switch to Desktop View
            </button>
          )}
        </div>
      )}

      {/* Cloud Sync Modal */}
      <CloudSyncModal
        isOpen={isCloudModalOpen}
        onClose={() => setIsCloudModalOpen(false)}
        settings={settings}
        theme={currentTheme}
        onUpdateSettings={handleUpdateSettings}
        onTriggerSync={handleTriggerSync}
        isSyncing={isSyncing}
        onImportRemoteFile={handleImportRemoteFile}
        googleNeedsAuth={googleNeedsAuth}
        onGoogleSessionChange={setGoogleNeedsAuth}
        onOpenSetupGuide={(tab) => {
          setSetupGuideInitialTab(tab || 'pages');
          setIsSetupGuideOpen(true);
        }}
      />

      {/* GitHub Publishing & Environment Setup Guide Modal */}
      <EnvSetupGuideModal
        isOpen={isSetupGuideOpen}
        onClose={() => setIsSetupGuideOpen(false)}
        theme={currentTheme}
        githubRepo={settings.cloudSync.github?.repo}
        initialTab={setupGuideInitialTab}
      />

      {/* Explicit Confirmation Modal Before Overwriting Remote Cloud Files */}
      <CloudOverwriteConfirmModal
        pendingWrites={pendingRemoteOverwrites}
        theme={currentTheme}
        isSubmitting={isCommittingOverwrites}
        onConfirm={handleConfirmRemoteOverwrites}
        onCancel={() => {
          setPendingRemoteOverwrites([]);
          showToast('Remote overwrite cancelled — local edits preserved');
        }}
      />

      {/* Theme Switcher Modal (10 Themes including Atom One Dark & Material 3) */}
      <ThemeSwitcherModal
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
        settings={settings}
        theme={currentTheme}
        onSelectTheme={(themeId: EditorThemeId) => {
          setSettings((prev) => ({ ...prev, editorTheme: themeId }));
          showToast(`Applied "${THEME_PRESETS[themeId]?.name || themeId}"`);
        }}
        onUpdateSettings={handleUpdateSettings}
      />

      {/* Conflict Resolver Modal */}
      <ConflictResolverModal
        conflict={currentConflict}
        theme={currentTheme}
        onResolve={handleResolveConflict}
        onClose={() => setCurrentConflict(null)}
      />

      {/* WikiLink & Relative Note Link Missing Target Confirmation Modal */}
      <WikiLinkConfirmModal
        isOpen={Boolean(wikiConfirmTarget)}
        targetName={
          wikiConfirmTarget
            ? (() => {
                const { path, name } = getMissingNoteCreationTarget(
                  wikiConfirmTarget.target,
                  wikiConfirmTarget.sourceNote
                );
                return formatNoteRelativePath(path, name);
              })()
            : ''
        }
        theme={currentTheme}
        onConfirm={() => {
          if (wikiConfirmTarget) {
            handleConfirmCreateWikiNote(wikiConfirmTarget.target);
          }
        }}
        onClose={() => setWikiConfirmTarget(null)}
      />

      {/* Notification / Lock-Screen / Share-Sheet Quick Capture Modal */}
      <NotificationQuickAddModal
        isOpen={isNotificationQuickAddOpen}
        initialText={quickAddInitialText}
        theme={currentTheme}
        todoFileName={parsePathAndName(getTodoFilePath(settings)).name}
        dailyFileName={parsePathAndName(getDailyNotesFilePath(settings)).name}
        todoPosition={settings.quickAddTodoPosition ?? 'top'}
        dailyPosition={settings.quickAddDailyNotesPosition ?? 'top'}
        autoClose={settings.quickAddAutoClose ?? true}
        onSaveTodo={(text) => handleDirectNotificationQuickAdd('todo', text)}
        onSaveNote={(text) => handleDirectNotificationQuickAdd('note', text)}
        onClose={() => {
          setIsNotificationQuickAddOpen(false);
          setQuickAddInitialText('');
        }}
      />

      {/* Non-intrusive PWA Offline Banner */}
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const isCompactPopup = searchParams?.get(QUICK_CAPTURE_POPUP_QUERY) === '1';
  const apkAuthParam = searchParams?.get(APK_GOOGLE_RELAY_QUERY);
  const isApkGoogleRelay = apkAuthParam === 'google' || apkAuthParam === '1';
  const isDropboxPkce = searchParams?.get(DROPBOX_PKCE_CALLBACK_QUERY) === '1';

  if (isCompactPopup) {
    return <QuickCapturePopupApp />;
  }

  if (isApkGoogleRelay) {
    return <ApkGoogleRelayApp />;
  }

  if (isDropboxPkce) {
    return <DropboxPkceCallbackApp />;
  }

  return <MainApp />;
}
