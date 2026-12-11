import React from 'react';
import { FileDown, Printer, FileCode, X, Archive } from 'lucide-react';
import { AppSettings, NoteFile, ThemeDefinition } from '../types';
import { downloadStandaloneHtml, printNoteDocument, exportAllNotesZip } from '../utils/exportUtils';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  note: NoteFile;
  theme: ThemeDefinition;
  allNotes?: NoteFile[];
  settings?: AppSettings;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  note,
  theme,
  allNotes = [],
  settings,
}) => {
  if (!isOpen) return null;

  const handleDownloadZip = async () => {
    const targetNotes = allNotes.length > 0 ? allNotes : [note];
    await exportAllNotesZip(targetNotes);
    onClose();
  };

  const handleDownloadHtml = async () => {
    await downloadStandaloneHtml(note, theme, allNotes, settings);
    onClose();
  };

  const handlePrintPdf = async () => {
    await printNoteDocument(note, theme, allNotes, settings);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/60 animate-in fade-in select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] rounded-[2px] border overflow-y-auto flex flex-col animate-in zoom-in-95"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="p-4 border-b flex items-center justify-between"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2">
            <div
              className="p-2 rounded-[2px] flex items-center justify-center"
              style={{
                backgroundColor: theme.accent + '20',
                color: theme.accent,
              }}
            >
              <FileDown size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold leading-tight">Export Document</h3>
              <p
                className="text-[11px] truncate max-w-[200px] opacity-70"
                style={{ color: theme.textSecondary }}
              >
                {note.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: theme.textSecondary }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Export Options */}
        <div className="p-4 space-y-2.5">
          {/* All Notes ZIP Archive Option */}
          <button
            type="button"
            onClick={handleDownloadZip}
            className="w-full p-3 rounded-[2px] text-left flex items-start gap-3 hover:brightness-110 transition-all cursor-pointer group"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            <div
              className="p-2 rounded-[2px] shrink-0 mt-0.5"
              style={{
                backgroundColor: 'rgba(234, 179, 8, 0.15)',
                color: '#eab308',
              }}
            >
              <Archive size={18} />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-xs font-bold group-hover:underline">
                  All Notes ZIP Archive
                </span>
                <span className="text-[10px] opacity-60">.zip</span>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
                All workspace notes as separate .txt and .md files with preserved filenames and
                directory paths.
              </p>
            </div>
          </button>

          {/* Standalone HTML Option */}
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="w-full p-3 rounded-[2px] text-left flex items-start gap-3 hover:brightness-110 transition-all cursor-pointer group"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            <div
              className="p-2 rounded-[2px] shrink-0 mt-0.5"
              style={{
                backgroundColor: theme.accent + '20',
                color: theme.accent,
              }}
            >
              <FileCode size={18} />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-xs font-bold group-hover:underline">Standalone HTML</span>
                <span className="text-[10px] opacity-60">.html</span>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
                Self-contained HTML file with embedded styling, offline readable in any browser.
              </p>
            </div>
          </button>

          {/* Print / Save to PDF Option */}
          <button
            type="button"
            onClick={handlePrintPdf}
            className="w-full p-3 rounded-[2px] text-left flex items-start gap-3 hover:brightness-110 transition-all cursor-pointer group"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            <div
              className="p-2 rounded-[2px] shrink-0 mt-0.5"
              style={{
                backgroundColor: 'rgba(56, 189, 248, 0.2)',
                color: '#38bdf8',
              }}
            >
              <Printer size={18} />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-xs font-bold group-hover:underline">Print / Save as PDF</span>
                <span className="text-[10px] opacity-60">PDF</span>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
                Formatted print view without app chrome, ready to print or save to PDF.
              </p>
            </div>
          </button>
        </div>

        {/* Footer */}
        <div
          className="p-3 border-t flex justify-end"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.bgSurfaceContainer || theme.bgCanvas,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-[2px] text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: theme.textSecondary }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
