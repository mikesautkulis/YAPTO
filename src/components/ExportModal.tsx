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

  const handleDownloadHtml = () => {
    downloadStandaloneHtml(note, theme, allNotes, settings);
    onClose();
  };

  const handlePrintPdf = () => {
    printNoteDocument(note, theme, allNotes, settings);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95"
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
              className="p-2 rounded-xl flex items-center justify-center"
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
            className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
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
            className="w-full p-3 rounded-xl border text-left flex items-start gap-3 hover:bg-black/5 dark:hover:bg-white/5 transition-all cursor-pointer group"
            style={{ borderColor: theme.border }}
          >
            <div
              className="p-2 rounded-lg shrink-0 mt-0.5"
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
                <span className="text-[10px] font-mono opacity-60">.zip</span>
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
            className="w-full p-3 rounded-xl border text-left flex items-start gap-3 hover:bg-black/5 dark:hover:bg-white/5 transition-all cursor-pointer group"
            style={{ borderColor: theme.border }}
          >
            <div
              className="p-2 rounded-lg shrink-0 mt-0.5"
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
                <span className="text-[10px] font-mono opacity-60">.html</span>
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
            className="w-full p-3 rounded-xl border text-left flex items-start gap-3 hover:bg-black/5 dark:hover:bg-white/5 transition-all cursor-pointer group"
            style={{ borderColor: theme.border }}
          >
            <div
              className="p-2 rounded-lg shrink-0 mt-0.5"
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
                <span className="text-[10px] font-mono opacity-60">PDF</span>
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
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: theme.textSecondary }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
