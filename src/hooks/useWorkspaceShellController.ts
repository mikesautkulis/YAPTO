import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppTab } from '../types';
import type { MarkdownEditorHandle } from '../components/MarkdownEditor';
import type { TocHeadingItem } from '../components/TableOfContentsDropdown';
import type { TodoViewHandle } from '../components/TodoView';
import type { CodeFileEditorHandle } from '../components/editor/CodeFileEditor';
import { scrollPreviewHeadingIntoView } from './useWorkspaceDocumentContext';

interface ExtraBackLayer {
  isOpen: boolean;
  close: () => void;
  priority?: 'modal' | 'drawer';
}

interface UseWorkspaceShellControllerOptions {
  activeTab: AppTab;
  activeNoteId: string;
  dailyNoteId: string;
  todoNoteId: string;
  doneNoteId: string;
  currentDocumentNoteId: string;
  activeTodoDocumentId: string;
  isTodoOrDone: boolean;
  isMarkdownOrDaily: boolean;
  isCodeDoc?: boolean;
  isEditorVisibleInMarkdown: boolean;
  onToggleToEditorMode: () => void;
  pendingNoteLineJump?: { noteId: string; lineIndex: number; token: number } | null;
  onConsumeNoteLineJump?: () => void;
  pendingTemplateTrigger?: number;
  onConsumeTemplateTrigger?: () => void;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
  extraBackLayers?: ExtraBackLayer[];
  onResetNoteChange?: () => void;
}

export function useWorkspaceShellController({
  activeTab,
  activeNoteId,
  dailyNoteId,
  todoNoteId,
  doneNoteId,
  currentDocumentNoteId,
  activeTodoDocumentId,
  isTodoOrDone,
  isMarkdownOrDaily,
  isCodeDoc = false,
  isEditorVisibleInMarkdown,
  onToggleToEditorMode,
  pendingNoteLineJump,
  onConsumeNoteLineJump,
  pendingTemplateTrigger,
  onConsumeTemplateTrigger,
  onRegisterBackHandler,
  extraBackLayers = [],
  onResetNoteChange,
}: UseWorkspaceShellControllerOptions) {
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isTodoFilterOpen, setIsTodoFilterOpen] = useState(false);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const [isFileInfoOpen, setIsFileInfoOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isRolloverModalOpen, setIsRolloverModalOpen] = useState(false);
  const [isCalendarImportModalOpen, setIsCalendarImportModalOpen] = useState(false);
  const [calendarImportInitialDate, setCalendarImportInitialDate] = useState<string | undefined>(
    undefined
  );
  const [pendingSettingsCategory, setPendingSettingsCategory] = useState<string | null>(null);
  const consumePendingSettingsCategory = useCallback(() => setPendingSettingsCategory(null), []);
  const [fileSearchTrigger, setFileSearchTrigger] = useState(0);

  const [editorHistory, setEditorHistory] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  const todoEditorRef = useRef<TodoViewHandle>(null);
  const markdownEditorRef = useRef<MarkdownEditorHandle>(null);
  const codeEditorRef = useRef<CodeFileEditorHandle>(null);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const pendingDeferredJumpRef = useRef<{ noteId: string; lineIndex: number } | null>(null);
  const childBackHandlerRef = useRef<(() => boolean) | null>(null);
  const [hasChildBackLayer, setHasChildBackLayer] = useState(false);

  const extraBackLayersRef = useRef(extraBackLayers);
  extraBackLayersRef.current = extraBackLayers;
  const onResetNoteChangeRef = useRef(onResetNoteChange);
  onResetNoteChangeRef.current = onResetNoteChange;

  const registerChildBackHandler = useCallback((handler: (() => boolean) | null) => {
    childBackHandlerRef.current = handler;
    setHasChildBackLayer(Boolean(handler));
  }, []);

  const handleOpenRolloverModal = useCallback(() => {
    setIsRolloverModalOpen(true);
  }, []);

  const handleOpenCalendarImport = useCallback((initialIso?: string) => {
    setCalendarImportInitialDate(initialIso);
    setIsCalendarImportModalOpen(true);
  }, []);

  // Reset undo/redo history (and optional per-shell state) when switching files or tabs
  useEffect(() => {
    setEditorHistory({ canUndo: false, canRedo: false });
    onResetNoteChangeRef.current?.();
  }, [activeTab, activeNoteId, isMarkdownOrDaily]);

  // Dismiss transient dropdowns on tab switch
  useEffect(() => {
    setIsTocOpen(false);
    setIsTodoFilterOpen(false);
    setShowOverflowMenu(false);
    if (activeTab !== 'files') {
      setFileSearchTrigger(0);
    }
  }, [activeTab]);

  // Dismiss overflow menu on outside click or Escape
  useEffect(() => {
    if (!showOverflowMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target as Node)) {
        setShowOverflowMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowOverflowMenu(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showOverflowMenu]);

  // Register unified Android back-button / Escape dismissal stack
  const extraBackOpenKey = extraBackLayers.map((l) => (l.isOpen ? '1' : '0')).join(',');
  useEffect(() => {
    if (!onRegisterBackHandler) return;
    const handler = () => {
      for (const layer of extraBackLayersRef.current) {
        if ((layer.priority ?? 'modal') === 'modal' && layer.isOpen) {
          layer.close();
          return true;
        }
      }
      if (isRolloverModalOpen) {
        setIsRolloverModalOpen(false);
        return true;
      }
      if (isCalendarImportModalOpen) {
        setIsCalendarImportModalOpen(false);
        return true;
      }
      if (isExportModalOpen) {
        setIsExportModalOpen(false);
        return true;
      }
      if (isFileInfoOpen) {
        setIsFileInfoOpen(false);
        return true;
      }
      for (const layer of extraBackLayersRef.current) {
        if (layer.priority === 'drawer' && layer.isOpen) {
          layer.close();
          return true;
        }
      }
      if (showOverflowMenu) {
        setShowOverflowMenu(false);
        return true;
      }
      if (isTocOpen) {
        setIsTocOpen(false);
        return true;
      }
      if (isTodoFilterOpen) {
        setIsTodoFilterOpen(false);
        return true;
      }
      if (childBackHandlerRef.current?.()) {
        return true;
      }
      return false;
    };

    const hasOpenExtra = extraBackLayersRef.current.some((l) => l.isOpen);
    const hasOpenLayer =
      hasOpenExtra ||
      isRolloverModalOpen ||
      isCalendarImportModalOpen ||
      isExportModalOpen ||
      isFileInfoOpen ||
      showOverflowMenu ||
      isTocOpen ||
      isTodoFilterOpen ||
      hasChildBackLayer;
    onRegisterBackHandler(hasOpenLayer ? handler : null);
    return () => onRegisterBackHandler(null);
  }, [
    onRegisterBackHandler,
    extraBackOpenKey,
    isRolloverModalOpen,
    isCalendarImportModalOpen,
    isExportModalOpen,
    isFileInfoOpen,
    showOverflowMenu,
    isTocOpen,
    isTodoFilterOpen,
    hasChildBackLayer,
  ]);

  // Complete a deferred line jump once MarkdownEditor mounts after leaving preview-only mode
  useEffect(() => {
    if (!isEditorVisibleInMarkdown || (activeTab !== 'daily-notes' && activeTab !== 'editor')) {
      return;
    }
    const target = pendingDeferredJumpRef.current;
    if (!target) return;
    if (target.noteId !== currentDocumentNoteId) return;
    pendingDeferredJumpRef.current = null;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        markdownEditorRef.current?.scrollToLine(target.lineIndex, { focus: true });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [isEditorVisibleInMarkdown, activeTab, currentDocumentNoteId]);

  // Open Insert Template modal when triggered from Command Palette
  useEffect(() => {
    if (!pendingTemplateTrigger) return;
    if (!isMarkdownOrDaily || !isEditorVisibleInMarkdown) return;
    const raf = requestAnimationFrame(() => {
      markdownEditorRef.current?.openInsertTemplate();
      onConsumeTemplateTrigger?.();
    });
    return () => cancelAnimationFrame(raf);
  }, [
    pendingTemplateTrigger,
    isMarkdownOrDaily,
    isEditorVisibleInMarkdown,
    onConsumeTemplateTrigger,
  ]);

  // Handle deep-link line jump from Quick Switcher, Daily Reminder tap, or Settings reminder list
  useEffect(() => {
    if (!pendingNoteLineJump) return;
    const { noteId, lineIndex } = pendingNoteLineJump;

    if (activeTab === 'todo' || activeTab === 'done') {
      if (activeTodoDocumentId !== noteId) return;
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          todoEditorRef.current?.scrollToLine(lineIndex, { focus: true });
          onConsumeNoteLineJump?.();
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    }

    if (activeTab !== 'daily-notes' && activeTab !== 'editor') return;
    if (currentDocumentNoteId !== noteId) return;

    if (isEditorVisibleInMarkdown) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          markdownEditorRef.current?.scrollToLine(lineIndex, { focus: true });
          onConsumeNoteLineJump?.();
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    } else {
      pendingDeferredJumpRef.current = { noteId, lineIndex };
      onConsumeNoteLineJump?.();
      onToggleToEditorMode();
    }
  }, [
    pendingNoteLineJump,
    activeTab,
    todoNoteId,
    doneNoteId,
    dailyNoteId,
    activeNoteId,
    activeTodoDocumentId,
    currentDocumentNoteId,
    isEditorVisibleInMarkdown,
    onConsumeNoteLineJump,
    onToggleToEditorMode,
  ]);

  const handleUndo = useCallback(() => {
    if (isTodoOrDone) {
      todoEditorRef.current?.undo();
    } else if (isCodeDoc) {
      codeEditorRef.current?.undo();
    } else {
      markdownEditorRef.current?.undo();
    }
  }, [isTodoOrDone, isCodeDoc]);

  const handleRedo = useCallback(() => {
    if (isTodoOrDone) {
      todoEditorRef.current?.redo();
    } else if (isCodeDoc) {
      codeEditorRef.current?.redo();
    } else {
      markdownEditorRef.current?.redo();
    }
  }, [isTodoOrDone, isCodeDoc]);

  const handleTopBarFindClick = useCallback(() => {
    if (isTodoOrDone) {
      todoEditorRef.current?.toggleFind(false);
    } else if (isCodeDoc) {
      codeEditorRef.current?.toggleFind(false);
    } else if (isMarkdownOrDaily) {
      if (!isEditorVisibleInMarkdown) {
        onToggleToEditorMode();
        requestAnimationFrame(() => {
          setTimeout(() => markdownEditorRef.current?.openFind(false), 40);
        });
      } else {
        markdownEditorRef.current?.toggleFind(false);
      }
    } else if (activeTab === 'files') {
      setFileSearchTrigger((prev) => prev + 1);
    }
  }, [
    isTodoOrDone,
    isCodeDoc,
    isMarkdownOrDaily,
    isEditorVisibleInMarkdown,
    onToggleToEditorMode,
    activeTab,
  ]);

  const handleSelectTocHeading = useCallback(
    (item: TocHeadingItem) => {
      if (markdownEditorRef.current && isEditorVisibleInMarkdown) {
        markdownEditorRef.current.scrollToLine(item.lineIndex);
      }
      scrollPreviewHeadingIntoView(item.text);
    },
    [isEditorVisibleInMarkdown]
  );

  const jumpToDailyLine = useCallback(
    (lineIndex: number, focus = false) => {
      if (isEditorVisibleInMarkdown) {
        requestAnimationFrame(() => {
          markdownEditorRef.current?.scrollToLine(lineIndex, focus ? { focus: true } : undefined);
        });
      } else {
        pendingDeferredJumpRef.current = { noteId: dailyNoteId, lineIndex };
        onToggleToEditorMode();
      }
    },
    [isEditorVisibleInMarkdown, dailyNoteId, onToggleToEditorMode]
  );

  return {
    isTocOpen,
    setIsTocOpen,
    isTodoFilterOpen,
    setIsTodoFilterOpen,
    showOverflowMenu,
    setShowOverflowMenu,
    isFileInfoOpen,
    setIsFileInfoOpen,
    isExportModalOpen,
    setIsExportModalOpen,
    isRolloverModalOpen,
    setIsRolloverModalOpen,
    handleOpenRolloverModal,
    isCalendarImportModalOpen,
    setIsCalendarImportModalOpen,
    calendarImportInitialDate,
    handleOpenCalendarImport,
    pendingSettingsCategory,
    setPendingSettingsCategory,
    consumePendingSettingsCategory,
    fileSearchTrigger,
    setFileSearchTrigger,
    editorHistory,
    setEditorHistory,
    todoEditorRef,
    markdownEditorRef,
    codeEditorRef,
    overflowMenuRef,
    registerChildBackHandler,
    handleUndo,
    handleRedo,
    handleTopBarFindClick,
    handleSelectTocHeading,
    jumpToDailyLine,
  };
}
