import React from 'react';
import {
  FileText,
  AlignLeft,
  Hash,
  Type,
  Folder,
  Clock,
  HardDrive,
  Sliders,
  X,
} from 'lucide-react';
import { NoteFile, AppSettings, ThemeDefinition } from '../types';

interface FileInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  note: NoteFile;
  settings: AppSettings;
  theme: ThemeDefinition;
}

export const FileInfoModal: React.FC<FileInfoModalProps> = ({
  isOpen,
  onClose,
  note,
  settings,
  theme,
}) => {
  if (!isOpen) return null;

  const content = note.content || '';
  const charCount = content.length;
  const charCountNoSpaces = content.replace(/\s/g, '').length;
  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const lineCount = content ? content.split('\n').length : 0;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  // Estimate file size in bytes/KB
  const byteSize = new Blob([content]).size;
  const formattedSize = byteSize < 1024 ? `${byteSize} B` : `${(byteSize / 1024).toFixed(1)} KB`;

  const formattedDate = new Date(note.modifiedAt || Date.now()).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/60 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] rounded-[2px] border overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between px-4 py-3 border-b shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2">
            <div
              className="p-1.5 rounded-[2px]"
              style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
            >
              <FileText size={18} />
            </div>
            <div>
              <h3 className="font-semibold text-sm">File Information</h3>
              <p
                className="text-[11px] truncate max-w-[220px]"
                style={{ color: theme.textSecondary }}
              >
                {note.name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            style={{ color: theme.textSecondary }}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div
              className="p-2.5 rounded-[2px] border flex flex-col items-center justify-center text-center"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <span className="text-base font-bold" style={{ color: theme.accent }}>
                {lineCount}
              </span>
              <span className="text-[10px] mt-0.5" style={{ color: theme.textSecondary }}>
                Lines
              </span>
            </div>

            <div
              className="p-2.5 rounded-[2px] border flex flex-col items-center justify-center text-center"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <span className="text-base font-bold" style={{ color: theme.accent }}>
                {wordCount}
              </span>
              <span className="text-[10px] mt-0.5" style={{ color: theme.textSecondary }}>
                Words
              </span>
            </div>

            <div
              className="p-2.5 rounded-[2px] border flex flex-col items-center justify-center text-center"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <span className="text-base font-bold" style={{ color: theme.accent }}>
                {charCount}
              </span>
              <span className="text-[10px] mt-0.5" style={{ color: theme.textSecondary }}>
                Characters
              </span>
            </div>
          </div>

          {/* Details List */}
          <div
            className="rounded-[2px] border divide-y overflow-hidden"
            style={{
              borderColor: theme.border,
              backgroundColor: theme.bgCanvas,
            }}
          >
            {/* Characters without spaces */}
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2" style={{ color: theme.textSecondary }}>
                <Type size={14} />
                <span>Chars (no spaces)</span>
              </div>
              <span className="font-semibold tabular-nums">{charCountNoSpaces}</span>
            </div>

            {/* Reading Time */}
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2" style={{ color: theme.textSecondary }}>
                <AlignLeft size={14} />
                <span>Reading time</span>
              </div>
              <span className="font-semibold">~{readingTimeMinutes} min read</span>
            </div>

            {/* File Size */}
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2" style={{ color: theme.textSecondary }}>
                <HardDrive size={14} />
                <span>File size</span>
              </div>
              <span className="font-semibold tabular-nums">{formattedSize}</span>
            </div>

            {/* Folder Location */}
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2" style={{ color: theme.textSecondary }}>
                <Folder size={14} />
                <span>Location</span>
              </div>
              <span className="text-[11px] truncate max-w-[180px]">
                {note.path || 'Root (/)'}
              </span>
            </div>

            {/* Last Modified */}
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2" style={{ color: theme.textSecondary }}>
                <Clock size={14} />
                <span>Last modified</span>
              </div>
              <span className="text-[11px]">{formattedDate}</span>
            </div>
          </div>

          {/* Editor Preferences */}
          <div
            className="rounded-[2px] border p-3 space-y-2"
            style={{
              borderColor: theme.border,
              backgroundColor: theme.bgSurfaceContainer,
            }}
          >
            <div
              className="flex items-center gap-1.5 font-semibold text-[11px]"
              style={{ color: theme.textSecondary }}
            >
              <Sliders size={13} />
              <span>EDITOR CONFIGURATION</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center justify-between p-1.5 rounded-[2px] bg-black/5 dark:bg-white/5">
                <span style={{ color: theme.textSecondary }}>Indent</span>
                <span className="font-medium">
                  {settings.indentSpaces === 'tab' ? 'Tab' : `${settings.indentSpaces} spaces`}
                </span>
              </div>
              <div className="flex items-center justify-between p-1.5 rounded-[2px] bg-black/5 dark:bg-white/5">
                <span style={{ color: theme.textSecondary }}>Cursor on Open</span>
                <span className="font-medium capitalize">{settings.cursorPositionOnOpen}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-4 py-2.5 border-t flex justify-end shrink-0"
          style={{ borderColor: theme.border }}
        >
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-[2px] text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
