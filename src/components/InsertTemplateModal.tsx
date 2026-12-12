import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Braces,
  Check,
  Edit3,
  ExternalLink,
  FileCode2,
  FolderPlus,
  LayoutTemplate,
  Plus,
  Scissors,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AppSettings, NoteFile, ThemeDefinition } from '../types';
import {
  buildTemplateFileName,
  expandTemplateWithCursor,
  getAllUserTemplatesAndSnippets,
  getSnippetsFolderPath,
  getTemplatesFolderPath,
  WorkspaceTemplate,
} from '../utils/templates';

type TemplateModalTab = 'all' | 'templates' | 'snippets';

interface InsertTemplateModalProps {
  isOpen: boolean;
  initialTab?: TemplateModalTab;
  selectedEditorText?: string;
  note: NoteFile;
  notes: NoteFile[];
  settings: AppSettings;
  theme: ThemeDefinition;
  onInsertTemplate: (
    expandedContent: string,
    templateLabel: string,
    cursorOffset?: number | null
  ) => void;
  onCreateTemplateFile?: (name: string, content: string, folderPath: string) => void;
  onUpdateTemplateFile?: (noteId: string, content: string) => void;
  onOpenTemplateFile?: (noteId: string) => void;
  onDeleteTemplateFile?: (noteId: string) => void;
  onNotify?: (msg: string) => void;
  onClose: () => void;
}

const TEMPLATE_VARIABLE_CHIPS = [
  { token: '{{cursor}}', label: '{{cursor}}', title: 'Place editor cursor here after insertion' },
  { token: '{{date}}', label: '{{date}}', title: 'Formatted local date' },
  { token: '{{isoDate}}', label: '{{isoDate}}', title: 'YYYY-MM-DD date' },
  { token: '{{time}}', label: '{{time}}', title: 'Formatted local time' },
  { token: '{{title}}', label: '{{title}}', title: 'Current note title' },
];

export const InsertTemplateModal: React.FC<InsertTemplateModalProps> = ({
  isOpen,
  initialTab = 'all',
  selectedEditorText = '',
  note,
  notes,
  settings,
  theme,
  onInsertTemplate,
  onCreateTemplateFile,
  onUpdateTemplateFile,
  onOpenTemplateFile,
  onDeleteTemplateFile,
  onNotify,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<TemplateModalTab>(initialTab);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [formMode, setFormMode] = useState<'browse' | 'create' | 'edit'>('browse');
  const [draftName, setDraftName] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftDestination, setDraftDestination] = useState<'snippet' | 'template-file'>('snippet');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const templatesFolder = getTemplatesFolderPath(settings);
  const snippetsFolder = getSnippetsFolderPath(settings);
  const trimmedSelection = selectedEditorText.trim();

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setQuery('');
    setConfirmDeleteId(null);
    setFormMode('browse');
    setEditingNoteId(null);
  }, [isOpen, initialTab]);

  const allEntries = useMemo(
    () => getAllUserTemplatesAndSnippets(notes, settings),
    [notes, settings]
  );

  const filteredEntries = useMemo(() => {
    const byTab = allEntries.filter((entry) => {
      if (activeTab === 'templates') return entry.kind === 'workspace';
      if (activeTab === 'snippets') return entry.kind === 'snippet';
      return true;
    });

    const q = query.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.content.toLowerCase().includes(q)
    );
  }, [allEntries, activeTab, query]);

  const selectedTemplate: WorkspaceTemplate | null = useMemo(() => {
    return filteredEntries.find((t) => t.id === selectedId) || filteredEntries[0] || null;
  }, [filteredEntries, selectedId]);

  const expandedResult = useMemo(() => {
    if (!selectedTemplate) return { text: '', cursorOffset: null };
    return expandTemplateWithCursor(selectedTemplate.content, {
      filename: note.name,
      folder: note.path,
      settings,
    });
  }, [selectedTemplate, note.name, note.path, settings]);

  if (!isOpen) return null;

  const openCreateForm = (prefillContent: string = '') => {
    setFormMode('create');
    setEditingNoteId(null);
    setDraftName('');
    setDraftContent(prefillContent);
    setDraftDestination(activeTab === 'templates' ? 'template-file' : 'snippet');
  };

  const openEditFileForm = (tpl: WorkspaceTemplate) => {
    setFormMode('edit');
    setEditingNoteId(tpl.sourceNoteId);
    setDraftName(tpl.label);
    setDraftContent(tpl.content);
    setDraftDestination(tpl.kind === 'snippet' ? 'snippet' : 'template-file');
  };

  const insertTokenIntoDraft = (token: string) => {
    const el = bodyTextareaRef.current;
    if (!el) {
      setDraftContent((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? draftContent.length;
    const end = el.selectionEnd ?? draftContent.length;
    const next = draftContent.slice(0, start) + token + draftContent.slice(end);
    setDraftContent(next);
    const nextPos = start + token.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftContent.trim()) return;

    if (formMode === 'edit' && editingNoteId) {
      if (!onUpdateTemplateFile) {
        onNotify?.('Template editing is unavailable in this view');
        return;
      }
      onUpdateTemplateFile(editingNoteId, draftContent);
      setFormMode('browse');
      onNotify?.(`Updated "${draftName.trim() || 'template'}"`);
      return;
    }

    const cleanName = draftName.trim();
    if (!cleanName) return;
    if (!onCreateTemplateFile) {
      onNotify?.('Template file creation is unavailable in this view');
      return;
    }

    const targetFolder = draftDestination === 'snippet' ? snippetsFolder : templatesFolder;
    const fileName = buildTemplateFileName(cleanName, settings);
    onCreateTemplateFile(fileName, draftContent, targetFolder);
    setActiveTab(draftDestination === 'snippet' ? 'snippets' : 'templates');
    setFormMode('browse');
    onNotify?.(`Saved "${fileName}" to ${targetFolder}`);
  };

  const handleDeleteEntry = (tpl: WorkspaceTemplate) => {
    if (!onDeleteTemplateFile) return;
    onDeleteTemplateFile(tpl.sourceNoteId);
    setConfirmDeleteId(null);
    if (selectedId === tpl.id) {
      setSelectedId('');
    }
    onNotify?.(`Deleted "${tpl.label}"`);
  };

  const renderPreviewContent = () => {
    const { text, cursorOffset } = expandedResult;
    if (!text && cursorOffset === null) {
      return <span style={{ color: theme.textSecondary }}>(Empty)</span>;
    }
    if (cursorOffset === null) {
      return text;
    }
    const before = text.slice(0, cursorOffset);
    const after = text.slice(cursorOffset);
    return (
      <>
        {before}
        <span
          className="inline-block align-baseline px-0.5 font-bold"
          style={{
            backgroundColor: theme.accentTonal,
            color: theme.accent,
          }}
          title="Cursor lands here after insertion"
        >
          |
        </span>
        {after}
      </>
    );
  };

  const tabCounts = useMemo(() => {
    let templates = 0;
    let snippets = 0;
    for (const item of allEntries) {
      if (item.kind === 'workspace') templates++;
      else snippets++;
    }
    return { all: allEntries.length, templates, snippets };
  }, [allEntries]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(0.75rem+var(--safe-area-top,0px))] pb-[calc(0.75rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="User Templates and Snippets"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl rounded-[2px] border flex flex-col max-h-[calc(100dvh-1.5rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b shrink-0 gap-2"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode2 size={17} style={{ color: theme.accent }} className="shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                {formMode === 'edit'
                  ? `Edit ${draftDestination === 'snippet' ? 'Snippet' : 'Template'}`
                  : formMode === 'create'
                    ? trimmedSelection
                      ? 'Save Selection as File'
                      : 'New Template or Snippet'
                    : 'Templates & Snippets'}
              </h2>
              <p className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
                <span>{templatesFolder}</span>
                <span className="mx-1.5" aria-hidden="true">
                  &middot;
                </span>
                <span className="tabular-nums">
                  {tabCounts.templates} {tabCounts.templates === 1 ? 'template' : 'templates'}
                </span>
                <span className="mx-1.5" aria-hidden="true">
                  &middot;
                </span>
                <span className="tabular-nums">
                  {tabCounts.snippets} {tabCounts.snippets === 1 ? 'snippet' : 'snippets'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {formMode === 'browse' && trimmedSelection.length > 0 && (
              <button
                type="button"
                onClick={() => openCreateForm(selectedEditorText)}
                className="min-h-[38px] px-2.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.accentTonal,
                  borderColor: theme.accent,
                  color: theme.accent,
                }}
                title="Save selected editor text to /Templates or /Templates/Snippets"
              >
                <Scissors size={13} />
                <span>Save Selection</span>
              </button>
            )}
            {formMode === 'browse' && onCreateTemplateFile && (
              <button
                type="button"
                onClick={() => openCreateForm('')}
                className="min-h-[38px] px-2.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1 hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
                title="Create a new file in /Templates or /Templates/Snippets"
              >
                <Plus size={13} />
                <span>New</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close templates and snippets dialog"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {formMode !== 'browse' ? (
          /* CREATE / EDIT / SAVE SELECTION FORM */
          <form onSubmit={handleSaveForm} className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs">
              {formMode === 'create' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold opacity-80 block">
                      Save Folder
                    </label>
                    <div
                      className="grid grid-cols-2 gap-1 p-1 rounded-[2px] border"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        borderColor: theme.border,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setDraftDestination('snippet')}
                        className="min-h-[38px] px-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor:
                            draftDestination === 'snippet' ? theme.accentTonal : 'transparent',
                          color:
                            draftDestination === 'snippet' ? theme.accent : theme.textSecondary,
                        }}
                      >
                        <Braces size={13} />
                        <span>Snippet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftDestination('template-file')}
                        className="min-h-[38px] px-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor:
                            draftDestination === 'template-file'
                              ? theme.accentTonal
                              : 'transparent',
                          color:
                            draftDestination === 'template-file'
                              ? theme.accent
                              : theme.textSecondary,
                        }}
                      >
                        <FolderPlus size={13} />
                        <span>Template</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold opacity-80 block">File Name</label>
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder={
                        draftDestination === 'template-file'
                          ? 'e.g. Meeting Notes'
                          : 'e.g. Callout Block'
                      }
                      className="w-full min-h-[42px] px-3 py-1.5 rounded-[2px] border text-xs outline-none"
                      style={{
                        backgroundColor: theme.bgCanvas,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                      autoFocus
                      required
                    />
                  </div>
                </div>
              ) : (
                <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Editing{' '}
                  <code>
                    {draftDestination === 'snippet' ? snippetsFolder : templatesFolder}/{draftName}
                  </code>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold opacity-80">Content</label>
                  <div className="flex flex-wrap items-center gap-1">
                    {TEMPLATE_VARIABLE_CHIPS.map((chip) => (
                      <button
                        key={chip.token}
                        type="button"
                        onClick={() => insertTokenIntoDraft(chip.token)}
                        title={chip.title}
                        className="min-h-[30px] px-2 py-1 rounded-[2px] border text-[11px] font-editor-mono hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: theme.bgSurfaceContainer,
                          borderColor: theme.border,
                          color: chip.token === '{{cursor}}' ? theme.accent : theme.textSecondary,
                        }}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  ref={bodyTextareaRef}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  rows={8}
                  placeholder="Write your markdown or plain text... Use {{cursor}} where the caret should land."
                  className="w-full p-3 rounded-[2px] border text-xs font-editor-mono leading-relaxed outline-none resize-y min-h-[150px]"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                  required
                />
                <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                  Saved as a plain file in{' '}
                  <code>{draftDestination === 'snippet' ? snippetsFolder : templatesFolder}</code>.
                  Supports <code>{'{{cursor}}'}</code>, <code>{'{{date}}'}</code>,{' '}
                  <code>{'{{isoDate}}'}</code>, <code>{'{{time}}'}</code>,{' '}
                  <code>{'{{title}}'}</code>, and <code>{'{{recurring}}'}</code>.
                </p>
              </div>
            </div>

            <div
              className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
              style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
            >
              <button
                type="button"
                onClick={() => setFormMode('browse')}
                className="px-3.5 min-h-[40px] rounded-[2px] text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                Back
              </button>
              <button
                type="submit"
                disabled={(formMode === 'create' && !draftName.trim()) || !draftContent.trim()}
                className="px-4 min-h-[40px] rounded-[2px] text-xs font-semibold cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                <Check size={14} />
                <span>
                  {formMode === 'edit'
                    ? 'Save File'
                    : `Save to ${draftDestination === 'snippet' ? snippetsFolder : templatesFolder}`}
                </span>
              </button>
            </div>
          </form>
        ) : (
          /* BROWSE & INSERT VIEW */
          <>
            {/* Filter tabs & search */}
            <div
              className="px-4 py-2.5 border-b shrink-0 flex flex-col sm:flex-row sm:items-center gap-2"
              style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
            >
              <div
                className="flex items-center p-0.5 rounded-[2px] border shrink-0 gap-0.5"
                style={{ backgroundColor: theme.bgCanvas, borderColor: theme.border }}
              >
                {(
                  [
                    { id: 'all', label: `All (${tabCounts.all})` },
                    { id: 'templates', label: `Templates (${tabCounts.templates})` },
                    { id: 'snippets', label: `Snippets (${tabCounts.snippets})` },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className="px-2.5 min-h-[34px] rounded-[2px] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: active ? theme.accentTonal : 'transparent',
                        color: active ? theme.accent : theme.textSecondary,
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative flex-1 min-w-0">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50"
                  style={{ color: theme.textSecondary }}
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter /Templates & /Templates/Snippets..."
                  className="w-full min-h-[36px] pl-8 pr-2.5 rounded-[2px] border text-xs outline-none"
                  style={{
                    backgroundColor: theme.bgCanvas,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                  autoFocus
                />
              </div>
            </div>

            {allEntries.length === 0 ? (
              /* Clean Empty State */
              <div
                className="flex-1 overflow-auto p-6 flex flex-col items-center justify-center text-center space-y-3"
                style={{ backgroundColor: theme.bgCanvas }}
              >
                <div
                  className="w-10 h-10 rounded-[2px] border flex items-center justify-center"
                  style={{
                    backgroundColor: theme.bgSurface,
                    borderColor: theme.border,
                    color: theme.accent,
                  }}
                >
                  <LayoutTemplate size={20} />
                </div>
                <div className="max-w-md space-y-1">
                  <h3 className="text-sm font-bold">No Templates or Snippets Yet</h3>
                  <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                    Save any <code>.md</code> or <code>.txt</code> file in{' '}
                    <code>{templatesFolder}</code> for full-note templates, or in{' '}
                    <code>{snippetsFolder}</code> for reusable inline snippets.
                  </p>
                </div>
                {onCreateTemplateFile && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openCreateForm(selectedEditorText)}
                      className="px-3.5 min-h-[40px] rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.accentForeground,
                      }}
                    >
                      <BookmarkPlus size={14} />
                      <span>
                        {trimmedSelection
                          ? 'Save Selection as Snippet / Template'
                          : 'Create First Snippet or Template'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Split List + Preview */
              <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
                <div
                  className="w-full sm:w-60 shrink-0 border-b sm:border-b-0 sm:border-r max-h-48 sm:max-h-none overflow-y-auto divide-y"
                  style={{ borderColor: theme.border }}
                >
                  {filteredEntries.length === 0 ? (
                    <div className="p-4 text-xs space-y-2" style={{ color: theme.textSecondary }}>
                      <p>No matching templates or snippets.</p>
                      {activeTab === 'templates' && tabCounts.templates === 0 && (
                        <p>
                          Save notes in <code>{templatesFolder}</code> to list page templates here.
                        </p>
                      )}
                      {activeTab === 'snippets' && tabCounts.snippets === 0 && (
                        <p>
                          Save snippets in <code>{snippetsFolder}</code> for quick cursor reuse.
                        </p>
                      )}
                    </div>
                  ) : (
                    filteredEntries.map((tpl) => {
                      const active = selectedTemplate?.id === tpl.id;
                      const hasCursorToken = /\{\{cursor\}\}/i.test(tpl.content);
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(tpl.id);
                            setConfirmDeleteId(null);
                          }}
                          className="w-full min-h-[44px] text-left px-3 py-2.5 transition-colors cursor-pointer"
                          style={{
                            backgroundColor: active ? theme.accentTonal : 'transparent',
                            borderColor: theme.border,
                          }}
                        >
                          <div
                            className="text-xs font-semibold truncate"
                            style={{ color: active ? theme.accent : theme.textPrimary }}
                          >
                            {tpl.label}
                          </div>
                          <div
                            className="text-[10px] mt-0.5 flex items-center gap-1 truncate"
                            style={{ color: theme.textSecondary }}
                          >
                            <span>{tpl.kind === 'workspace' ? 'Template' : 'Snippet'}</span>
                            {hasCursorToken && (
                              <>
                                <span aria-hidden="true">&middot;</span>
                                <span>cursor</span>
                              </>
                            )}
                            <span aria-hidden="true">&middot;</span>
                            <span className="truncate">{tpl.description}</span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div
                  className="flex-1 overflow-auto p-3 sm:p-4 select-text space-y-2.5"
                  style={{ backgroundColor: theme.bgCanvas }}
                >
                  {selectedTemplate ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{selectedTemplate.label}</div>
                          <div
                            className="text-[11px] truncate"
                            style={{ color: theme.textSecondary }}
                          >
                            <span>{selectedTemplate.folderRelativePath}</span>
                            {expandedResult.cursorOffset !== null && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">
                                  &middot;
                                </span>
                                <span style={{ color: theme.accent }}>Places cursor at |</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {onUpdateTemplateFile && (
                            <button
                              type="button"
                              onClick={() => openEditFileForm(selectedTemplate)}
                              className="min-h-[34px] px-2 rounded-[2px] border text-[11px] font-semibold flex items-center gap-1 hover:brightness-110 cursor-pointer whitespace-nowrap"
                              style={{
                                backgroundColor: theme.bgSurface,
                                borderColor: theme.border,
                                color: theme.textPrimary,
                              }}
                              title="Edit file inline"
                            >
                              <Edit3 size={12} />
                              <span>Edit</span>
                            </button>
                          )}
                          {onOpenTemplateFile && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenTemplateFile(selectedTemplate.sourceNoteId);
                                onClose();
                              }}
                              className="min-h-[34px] px-2 rounded-[2px] border text-[11px] font-semibold flex items-center gap-1 hover:brightness-110 cursor-pointer whitespace-nowrap"
                              style={{
                                backgroundColor: theme.bgSurface,
                                borderColor: theme.border,
                                color: theme.textPrimary,
                              }}
                              title="Open file in Markdown editor"
                            >
                              <ExternalLink size={12} />
                              <span>Open</span>
                            </button>
                          )}
                          {onDeleteTemplateFile &&
                            (confirmDeleteId === selectedTemplate.sourceNoteId ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteEntry(selectedTemplate)}
                                className="min-h-[34px] px-2 rounded-[2px] border text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                style={{
                                  backgroundColor: theme.accentTonal,
                                  borderColor: theme.accent,
                                  color: theme.accent,
                                }}
                              >
                                Confirm Delete
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(selectedTemplate.sourceNoteId)}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-[2px] border hover:brightness-110 cursor-pointer"
                                style={{
                                  backgroundColor: theme.bgSurface,
                                  borderColor: theme.border,
                                  color: theme.textSecondary,
                                }}
                                aria-label="Delete template or snippet file"
                                title="Delete file"
                              >
                                <Trash2 size={12} />
                              </button>
                            ))}
                        </div>
                      </div>

                      <pre
                        className="p-3 rounded-[2px] border text-xs font-editor-mono whitespace-pre-wrap leading-relaxed"
                        style={{
                          backgroundColor: theme.bgSurface,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        }}
                      >
                        {renderPreviewContent()}
                      </pre>
                    </>
                  ) : (
                    <div
                      className="h-full flex items-center justify-center text-xs"
                      style={{ color: theme.textSecondary }}
                    >
                      Select a template or snippet to preview.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div
              className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
              style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
            >
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 min-h-[40px] rounded-[2px] text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedTemplate}
                onClick={() => {
                  if (!selectedTemplate) return;
                  onInsertTemplate(
                    expandedResult.text,
                    selectedTemplate.label,
                    expandedResult.cursorOffset
                  );
                  onClose();
                }}
                className="px-4 min-h-[40px] rounded-[2px] text-xs font-semibold cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                Insert at Cursor
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
