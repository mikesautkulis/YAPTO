import React, { useState, useMemo, useRef, useEffect, useDeferredValue } from 'react';
import { Hash, Search, Plus, Pencil, Trash2, X, Check } from 'lucide-react';
import { NoteFile, AppSettings, ThemeDefinition } from '../types';
import {
  buildWorkspaceTagIndex,
  cleanTagName,
  isValidTagName,
  getTagAffectedNoteCount,
} from '../utils/markdownTags';

interface TagPickerModalProps {
  isOpen: boolean;
  notes: NoteFile[];
  settings?: AppSettings;
  theme: ThemeDefinition;
  onInsertTag: (formattedTag: string) => void;
  onRenameTag?: (oldTag: string, newTag: string) => void;
  onRemoveTag?: (targetTag: string) => void;
  onClose: () => void;
}

export const TagPickerModal: React.FC<TagPickerModalProps> = ({
  isOpen,
  notes,
  settings,
  theme,
  onInsertTag,
  onRenameTag,
  onRemoveTag,
  onClose,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSearchTerm('');
      setEditingTag(null);
      setRenameValue('');
      setRenameError(null);
      setDeletingTag(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const deferredNotes = useDeferredValue(notes);
  const workspaceTags = useMemo(
    () => buildWorkspaceTagIndex(deferredNotes, settings),
    [deferredNotes, settings]
  );

  const cleanedSearch = cleanTagName(searchTerm);
  const normalizedSearch = cleanedSearch.toLowerCase();

  const filteredTags = useMemo(() => {
    if (!normalizedSearch) return workspaceTags;
    return workspaceTags.filter((item) => item.normalized.includes(normalizedSearch));
  }, [workspaceTags, normalizedSearch]);

  const exactMatchExists = useMemo(() => {
    if (!normalizedSearch) return true;
    return workspaceTags.some((item) => item.normalized === normalizedSearch);
  }, [workspaceTags, normalizedSearch]);

  const canCreateNewTag = Boolean(
    cleanedSearch && isValidTagName(cleanedSearch) && !exactMatchExists
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingTag || deletingTag) {
          setEditingTag(null);
          setDeletingTag(null);
          setRenameError(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, editingTag, deletingTag, onClose]);

  if (!isOpen) return null;

  const handleStartRename = (tag: string) => {
    setDeletingTag(null);
    setEditingTag(tag);
    setRenameValue(tag);
    setRenameError(null);
  };

  const handleConfirmRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTag || !onRenameTag) return;
    const nextClean = cleanTagName(renameValue);
    if (!nextClean || !isValidTagName(nextClean)) {
      setRenameError('Enter a valid tag (letters, numbers, _, -, /; e.g. work/q4).');
      return;
    }
    if (nextClean.toLowerCase() === editingTag.toLowerCase()) {
      setEditingTag(null);
      return;
    }
    onRenameTag(editingTag, nextClean);
    setEditingTag(null);
    setRenameValue('');
    setRenameError(null);
  };

  const handleConfirmDelete = (tag: string) => {
    onRemoveTag?.(tag);
    setDeletingTag(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/60 animate-in fade-in select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[2px] border overflow-hidden flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] animate-in zoom-in-95"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="p-4 border-b flex items-center justify-between gap-2"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-8 h-8 rounded-[2px] flex items-center justify-center shrink-0"
              style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
            >
              <Hash size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">Tag Picker &amp; Manager</h3>
              <p className="text-[11px] opacity-70 truncate" style={{ color: theme.textSecondary }}>
                Insert a #tag at cursor, or rename and remove tags globally
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Close tag picker"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search / Create Input */}
        <div className="p-3 border-b" style={{ borderColor: theme.border }}>
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-[2px] border text-xs"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <Search size={14} className="opacity-60 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !editingTag && !deletingTag) {
                  e.preventDefault();
                  if (filteredTags.length > 0 && exactMatchExists) {
                    onInsertTag(`#${filteredTags[0].tag} `);
                    onClose();
                  } else if (canCreateNewTag) {
                    onInsertTag(`#${cleanedSearch} `);
                    onClose();
                  } else if (filteredTags.length > 0) {
                    onInsertTag(`#${filteredTags[0].tag} `);
                    onClose();
                  }
                }
              }}
              placeholder="Search #tags or type new tag (e.g. work/q4)..."
              className="w-full bg-transparent outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Inline Global Rename / Delete Confirmation Banner */}
        {editingTag && (
          <form
            onSubmit={handleConfirmRename}
            className="p-3 border-b space-y-2"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">
                Rename <span style={{ color: theme.accent }}>#{editingTag}</span> across{' '}
                {getTagAffectedNoteCount(notes, editingTag, settings)}{' '}
                {getTagAffectedNoteCount(notes, editingTag, settings) === 1 ? 'note' : 'notes'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingTag(null);
                  setRenameError(null);
                }}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={renameValue}
                onChange={(e) => {
                  setRenameValue(e.target.value);
                  setRenameError(null);
                }}
                className="flex-1 px-2.5 py-1.5 rounded-[2px] border outline-none text-xs"
                style={{
                  backgroundColor: theme.bgSurface,
                  borderColor: renameError ? '#ef4444' : theme.border,
                  color: theme.textPrimary,
                }}
                placeholder="new-tag-name"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                <Check size={13} />
                <span>Apply</span>
              </button>
            </div>
            {renameError && <p className="text-[11px] text-red-400">{renameError}</p>}
          </form>
        )}

        {deletingTag && (
          <div
            className="p-3 border-b space-y-2"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
            }}
          >
            <p className="text-xs">
              Remove{' '}
              <span className="font-semibold" style={{ color: theme.accent }}>
                #{deletingTag}
              </span>{' '}
              from{' '}
              <span className="font-semibold">
                {getTagAffectedNoteCount(notes, deletingTag, settings)}
              </span>{' '}
              {getTagAffectedNoteCount(notes, deletingTag, settings) === 1 ? 'note' : 'notes'}?
              <span
                className="block text-[11px] opacity-70 mt-0.5"
                style={{ color: theme.textSecondary }}
              >
                Code blocks, headings, and links remain untouched.
              </span>
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTag(null)}
                className="px-3 py-1 rounded-[2px] text-xs font-medium cursor-pointer hover:brightness-110 transition-all"
                style={{ backgroundColor: theme.bgSurface }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDelete(deletingTag)}
                className="px-3 py-1 rounded-[2px] text-xs font-semibold bg-red-500 hover:bg-red-600 text-white cursor-pointer"
              >
                Remove Globally
              </button>
            </div>
          </div>
        )}

        {/* Tags List + Create New Option */}
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {canCreateNewTag && (
            <button
              type="button"
              onClick={() => {
                onInsertTag(`#${cleanedSearch} `);
                onClose();
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[2px] text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: theme.accentTonal,
                color: theme.accent,
              }}
            >
              <span className="flex items-center gap-2">
                <Plus size={14} />
                <span>Create &amp; insert #{cleanedSearch}</span>
              </span>
              <span className="text-[11px] opacity-75">New tag</span>
            </button>
          )}

          {filteredTags.length === 0 && !canCreateNewTag ? (
            <div className="py-10 text-center text-xs opacity-60">
              {searchTerm.trim()
                ? 'Type a valid tag name (letters, numbers, _, -, /)'
                : 'No #tags in workspace yet. Type above to create your first tag.'}
            </div>
          ) : (
            filteredTags.map((item) => (
              <div
                key={item.normalized}
                className="group flex items-center justify-between px-2.5 py-2 rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    onInsertTag(`#${item.tag} `);
                    onClose();
                  }}
                  className="flex-1 flex items-center justify-between min-w-0 text-left cursor-pointer pr-2"
                  style={{ paddingLeft: normalizedSearch ? 0 : item.depth * 14 }}
                >
                  <span
                    className="font-semibold truncate px-1.5 py-0.5 rounded-[2px]"
                    style={{
                      color: theme.accent,
                      backgroundColor: theme.accentTonal,
                    }}
                  >
                    #{item.tag}
                  </span>
                  <span
                    className="tabular-nums text-[11px] opacity-65 shrink-0 ml-2"
                    style={{ color: theme.textSecondary }}
                  >
                    {item.count} {item.count === 1 ? 'note' : 'notes'}
                  </span>
                </button>

                {(onRenameTag || onRemoveTag) && item.directCount > 0 && (
                  <div className="flex items-center gap-0.5 shrink-0 opacity-75 sm:opacity-50 group-hover:opacity-100 transition-opacity">
                    {onRenameTag && (
                      <button
                        type="button"
                        onClick={() => handleStartRename(item.tag)}
                        title={`Rename #${item.tag} across workspace`}
                        aria-label={`Rename #${item.tag}`}
                        className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {onRemoveTag && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTag(null);
                          setDeletingTag(item.tag);
                        }}
                        title={`Remove #${item.tag} from all notes`}
                        aria-label={`Remove #${item.tag}`}
                        className="p-1.5 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
