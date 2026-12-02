import React, { useMemo, useState } from 'react';
import { FileCode2, Search, X } from 'lucide-react';
import { AppSettings, NoteFile, ThemeDefinition } from '../types';
import {
  applyTemplateVariables,
  BUILT_IN_NOTE_TEMPLATES,
  getWorkspaceTemplates,
  WorkspaceTemplate,
} from '../utils/templates';

interface InsertTemplateModalProps {
  isOpen: boolean;
  note: NoteFile;
  notes: NoteFile[];
  settings: AppSettings;
  theme: ThemeDefinition;
  onInsertTemplate: (expandedContent: string, templateLabel: string) => void;
  onClose: () => void;
}

export const InsertTemplateModal: React.FC<InsertTemplateModalProps> = ({
  isOpen,
  note,
  notes,
  settings,
  theme,
  onInsertTemplate,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const workspaceTemplates = useMemo(
    () => getWorkspaceTemplates(notes, settings),
    [notes, settings]
  );

  const allTemplates = useMemo(() => {
    const combined = [...workspaceTemplates, ...BUILT_IN_NOTE_TEMPLATES];
    const q = query.trim().toLowerCase();
    if (!q) return combined;
    return combined.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.content.toLowerCase().includes(q)
    );
  }, [workspaceTemplates, query]);

  const [selectedId, setSelectedId] = useState<string>('');
  const selectedTemplate: WorkspaceTemplate | null = useMemo(() => {
    return allTemplates.find((t) => t.id === selectedId) || allTemplates[0] || null;
  }, [allTemplates, selectedId]);

  const expandedPreview = useMemo(() => {
    if (!selectedTemplate) return '';
    return applyTemplateVariables(selectedTemplate.content, {
      filename: note.name,
      folder: note.path,
      settings,
    });
  }, [selectedTemplate, note.name, note.path, settings]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(0.75rem+var(--safe-area-top,0px))] pb-[calc(0.75rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/65 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Insert Template"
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
        <div
          className="flex items-center justify-between px-4 py-3 border-b shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2">
            <FileCode2 size={17} style={{ color: theme.accent }} />
            <div>
              <h2 className="text-sm font-bold">Insert Offline Template</h2>
              <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                From {settings.templatesFolderPath || '/Templates'} &amp; built-in snippets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close insert template dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div
          className="px-4 py-2 border-b shrink-0"
          style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
        >
          <div className="relative">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50"
              style={{ color: theme.textSecondary }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter templates..."
              className="w-full h-8 pl-8 pr-2.5 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              autoFocus
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          <div
            className="w-full sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-r max-h-48 sm:max-h-none overflow-y-auto divide-y"
            style={{ borderColor: theme.border }}
          >
            {allTemplates.length === 0 ? (
              <div className="p-4 text-xs" style={{ color: theme.textSecondary }}>
                No matching templates.
              </div>
            ) : (
              allTemplates.map((tpl) => {
                const active = selectedTemplate?.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedId(tpl.id)}
                    className="w-full text-left px-3 py-2.5 transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? theme.accentTonal : 'transparent',
                      borderColor: theme.border,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className="text-xs font-semibold truncate"
                        style={{ color: active ? theme.accent : theme.textPrimary }}
                      >
                        {tpl.label}
                      </span>
                      <span
                        className="text-[9px] uppercase font-bold px-1 py-0.5 rounded-[2px] shrink-0"
                        style={{
                          backgroundColor: theme.bgCanvas,
                          color: theme.textSecondary,
                        }}
                      >
                        {tpl.kind === 'workspace' ? 'Folder' : 'Built-in'}
                      </span>
                    </div>
                    <p
                      className="text-[10px] mt-0.5 truncate"
                      style={{ color: theme.textSecondary }}
                    >
                      {tpl.description}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          <div
            className="flex-1 overflow-auto p-3 sm:p-4 select-text"
            style={{ backgroundColor: theme.bgCanvas }}
          >
            <div
              className="text-[10px] font-bold uppercase tracking-wider mb-1.5"
              style={{ color: theme.textSecondary }}
            >
              Expanded Preview
            </div>
            <pre
              className="p-3 rounded-[2px] border text-xs font-editor-mono whitespace-pre-wrap leading-relaxed"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              {expandedPreview || '(Empty template)'}
            </pre>
          </div>
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 min-h-[36px] rounded-[2px] text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedTemplate}
            onClick={() => {
              if (!selectedTemplate) return;
              onInsertTemplate(expandedPreview, selectedTemplate.label);
              onClose();
            }}
            className="px-4 min-h-[36px] rounded-[2px] text-xs font-semibold cursor-pointer disabled:opacity-40"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            Insert at Cursor
          </button>
        </div>
      </div>
    </div>
  );
};
