import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FilePlus2,
  ImagePlus,
  Link2,
  RefreshCw,
  Search,
  Unlink,
  X,
} from 'lucide-react';
import { NoteFile, ThemeDefinition } from '../types';
import { WorkspaceAssetRecord } from '../services/yaptoNativeBridge';
import { formatNoteRelativePath } from '../utils/filePaths';
import { BrokenLinkIssue, scanWorkspaceLinkIntegrity } from '../utils/linkIntegrity';
import { computeRelativeMarkdownHref, normalizeNoteName } from '../utils/wikiLinks';

interface LinkHealthModalProps {
  isOpen: boolean;
  notes: NoteFile[];
  assets: WorkspaceAssetRecord[];
  templatesFolderPath?: string;
  theme: ThemeDefinition;
  onJumpToNoteLine: (noteId: string, lineIndex: number) => void;
  onCreateMissingNote: (
    targetOrHref: string,
    sourceNote: NoteFile
  ) => Promise<NoteFile | undefined> | NoteFile | undefined;
  onRelinkToken: (
    sourceNote: NoteFile,
    lineIndex: number,
    rawToken: string,
    replacementToken: string
  ) => Promise<void> | void;
  onImportAssetForTarget: (expectedRelPath: string, file: File) => Promise<void>;
  onRefreshScan: () => Promise<void>;
  onClose: () => void;
}

type LinkHealthTab = 'all' | 'wiki' | 'md' | 'assets' | 'orphans';

export const LinkHealthModal: React.FC<LinkHealthModalProps> = ({
  isOpen,
  notes,
  assets,
  templatesFolderPath = '/Templates',
  theme,
  onJumpToNoteLine,
  onCreateMissingNote,
  onRelinkToken,
  onImportAssetForTarget,
  onRefreshScan,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LinkHealthTab>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [pendingUploadExpectedPath, setPendingUploadExpectedPath] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const report = useMemo(() => {
    return scanWorkspaceLinkIntegrity(notes, assets, templatesFolderPath);
  }, [notes, assets, templatesFolderPath]);

  const filteredIssues = useMemo(() => {
    let pool: BrokenLinkIssue[] = [];
    if (activeTab === 'all') {
      pool = [...report.unresolvedWikiLinks, ...report.brokenNoteLinks, ...report.brokenAssetLinks];
    } else if (activeTab === 'wiki') {
      pool = report.unresolvedWikiLinks;
    } else if (activeTab === 'md') {
      pool = report.brokenNoteLinks;
    } else if (activeTab === 'assets') {
      pool = report.brokenAssetLinks;
    }

    const q = filterQuery.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter(
      (i) =>
        i.target.toLowerCase().includes(q) ||
        i.sourceNote.name.toLowerCase().includes(q) ||
        i.sourceNote.path.toLowerCase().includes(q) ||
        i.snippet.toLowerCase().includes(q)
    );
  }, [report, activeTab, filterQuery]);

  const filteredOrphans = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return report.orphanNotes;
    return report.orphanNotes.filter(
      (o) => o.relativePath.toLowerCase().includes(q) || o.note.name.toLowerCase().includes(q)
    );
  }, [report.orphanNotes, filterQuery]);

  if (!isOpen) return null;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshScan();
    } finally {
      setRefreshing(false);
    }
  };

  const buildManualReplacementToken = (
    issue: BrokenLinkIssue,
    targetNoteId: string
  ): string | null => {
    const target = notes.find((n) => n.id === targetNoteId);
    if (!target) return null;
    if (issue.kind === 'unresolved-wiki') {
      const aliasMatch = issue.rawToken.match(/^\[\[[^\]|]+(\|[^\]]+)\]\]$/);
      const aliasPart = aliasMatch ? aliasMatch[1] : '';
      const hasDupName =
        notes.filter((n) => normalizeNoteName(n.name) === normalizeNoteName(target.name)).length >
        1;
      const targetName = hasDupName
        ? formatNoteRelativePath(target.path, target.name).replace(/\.md$/i, '')
        : target.name.replace(/\.md$/i, '');
      return `[[${targetName}${aliasPart}]]`;
    }
    if (issue.kind === 'broken-md-link') {
      const labelMatch = issue.rawToken.match(/^\[([^\]]+)\]/);
      const label = labelMatch ? labelMatch[1] : target.name.replace(/\.md$/i, '');
      const relHref = computeRelativeMarkdownHref(issue.sourceNote.path, target);
      return `[${label}](${relHref})`;
    }
    return null;
  };

  const tabs: Array<{ id: LinkHealthTab; label: string; count: number }> = [
    { id: 'all', label: 'Broken Links', count: report.totalBrokenCount },
    { id: 'wiki', label: '[[Wiki]]', count: report.unresolvedWikiLinks.length },
    { id: 'md', label: 'Markdown', count: report.brokenNoteLinks.length },
    { id: 'assets', label: 'Assets', count: report.brokenAssetLinks.length },
    { id: 'orphans', label: 'Orphans', count: report.orphanNotes.length },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(0.75rem+var(--safe-area-top,0px))] pb-[calc(0.75rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/70 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Offline Link Integrity Checker"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          const expectedPath = pendingUploadExpectedPath;
          e.target.value = '';
          setPendingUploadExpectedPath(null);
          if (file && expectedPath) {
            await onImportAssetForTarget(expectedPath, file);
            await onRefreshScan();
          }
        }}
      />

      <div
        className="w-full max-w-4xl rounded-[2px] border flex flex-col max-h-[calc(100dvh-1.5rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-[2px] flex items-center justify-center shrink-0"
              style={{
                backgroundColor:
                  report.totalBrokenCount > 0 ? 'rgba(245, 158, 11, 0.16)' : theme.accentTonal,
                color: report.totalBrokenCount > 0 ? '#f59e0b' : theme.accent,
              }}
            >
              {report.totalBrokenCount > 0 ? (
                <AlertTriangle size={17} />
              ) : (
                <CheckCircle2 size={17} />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">Offline Link Integrity Checker</h2>
              <p className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
                Scanned {report.totalScannedNotes} notes &middot; {report.totalScannedAssets} assets
                {' · '}
                {report.totalBrokenCount === 0
                  ? 'All links healthy'
                  : `${report.totalBrokenCount} unresolved references`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              className="flex items-center gap-1.5 px-3 min-h-[34px] rounded-[2px] text-xs font-semibold cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              <span>Rescan</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close link integrity checker"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tabs + Search */}
        <div
          className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ backgroundColor: theme.bgSurfaceContainer, borderColor: theme.border }}
        >
          <div className="flex items-center gap-1 flex-wrap">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="px-2.5 min-h-[30px] rounded-[2px] text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? theme.accentTonal : 'transparent',
                    color: active ? theme.accent : theme.textSecondary,
                  }}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 min-w-[180px] max-w-[260px]">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50"
              style={{ color: theme.textSecondary }}
            />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter note or link target..."
              className="w-full h-8 pl-8 pr-2.5 rounded-[2px] border text-xs outline-none"
              style={{
                backgroundColor: theme.bgCanvas,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>
        </div>

        {/* Results */}
        <div
          className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 select-text"
          style={{ backgroundColor: theme.bgCanvas }}
        >
          {activeTab === 'orphans' ? (
            filteredOrphans.length === 0 ? (
              <div className="p-8 text-center text-xs" style={{ color: theme.textSecondary }}>
                No orphaned notes found — every note connects into your workspace graph.
              </div>
            ) : (
              filteredOrphans.map((orphan) => (
                <div
                  key={orphan.note.id}
                  className="p-3 rounded-[2px] border flex items-center justify-between gap-3"
                  style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{orphan.relativePath}</div>
                    <div className="text-[11px]" style={{ color: theme.textSecondary }}>
                      0 incoming &middot; 0 outgoing note links &middot; {orphan.wordCount} words
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToNoteLine(orphan.note.id, 0);
                      onClose();
                    }}
                    className="flex items-center gap-1 px-2.5 min-h-[30px] rounded-[2px] text-[11px] font-semibold cursor-pointer shrink-0"
                    style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
                  >
                    <span>Open Note</span>
                    <ArrowUpRight size={13} />
                  </button>
                </div>
              ))
            )
          ) : filteredIssues.length === 0 ? (
            <div
              className="p-8 text-center text-xs space-y-1.5"
              style={{ color: theme.textSecondary }}
            >
              <CheckCircle2 size={24} className="mx-auto text-emerald-400" />
              <p className="font-semibold" style={{ color: theme.textPrimary }}>
                {report.totalBrokenCount === 0
                  ? 'Zero broken links or missing local assets!'
                  : 'No issues match your filter.'}
              </p>
            </div>
          ) : (
            filteredIssues.map((issue) => (
              <div
                key={issue.id}
                className="p-3 rounded-[2px] border space-y-2"
                style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold uppercase"
                        style={{
                          backgroundColor:
                            issue.kind === 'broken-asset-link'
                              ? 'rgba(239, 68, 68, 0.14)'
                              : 'rgba(245, 158, 11, 0.14)',
                          color: issue.kind === 'broken-asset-link' ? '#f87171' : '#fbbf24',
                        }}
                      >
                        {issue.kind === 'unresolved-wiki'
                          ? '[[Wiki-Link]]'
                          : issue.kind === 'broken-md-link'
                            ? 'Markdown Link'
                            : 'Missing Asset'}
                      </span>
                      <span className="text-xs font-bold truncate">
                        {formatNoteRelativePath(issue.sourceNote.path, issue.sourceNote.name)}:
                        {issue.lineNumber}
                      </span>
                    </div>
                    <div
                      className="text-xs font-editor-mono mt-1 break-all"
                      style={{ color: theme.textPrimary }}
                    >
                      {issue.rawToken}
                    </div>
                    {issue.snippet && (
                      <div
                        className="text-[11px] mt-0.5 truncate"
                        style={{ color: theme.textSecondary }}
                      >
                        {issue.snippet}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToNoteLine(issue.sourceNote.id, issue.lineIndex);
                        onClose();
                      }}
                      className="flex items-center gap-1 px-2.5 min-h-[30px] rounded-[2px] text-[11px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: theme.bgSurfaceContainer,
                        color: theme.textPrimary,
                      }}
                    >
                      <span>Jump</span>
                      <ArrowUpRight size={12} />
                    </button>

                    {issue.kind === 'broken-asset-link' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPendingUploadExpectedPath(issue.expectedRelPath);
                          fileInputRef.current?.click();
                        }}
                        className="flex items-center gap-1 px-2.5 min-h-[30px] rounded-[2px] text-[11px] font-semibold cursor-pointer"
                        style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
                      >
                        <ImagePlus size={12} />
                        <span>Attach Asset</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onCreateMissingNote(issue.target, issue.sourceNote)}
                        className="flex items-center gap-1 px-2.5 min-h-[30px] rounded-[2px] text-[11px] font-semibold cursor-pointer"
                        style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
                      >
                        <FilePlus2 size={12} />
                        <span>Create Note</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Suggestions + Manual Relink */}
                {(issue.suggestions.length > 0 || issue.kind !== 'broken-asset-link') && (
                  <div
                    className="pt-2 border-t flex flex-wrap items-center gap-1.5 text-[11px]"
                    style={{ borderColor: theme.border }}
                  >
                    {issue.suggestions.length > 0 && (
                      <>
                        <span style={{ color: theme.textSecondary }}>
                          <Link2 size={11} className="inline mr-1" />
                          Suggestions:
                        </span>
                        {issue.suggestions.map((sug, idx) => (
                          <button
                            key={`${issue.id}:sug:${idx}`}
                            type="button"
                            onClick={() =>
                              void onRelinkToken(
                                issue.sourceNote,
                                issue.lineIndex,
                                issue.rawToken,
                                sug.replacementToken
                              )
                            }
                            className="px-2 py-1 rounded-[2px] border text-[11px] font-medium cursor-pointer hover:brightness-110"
                            style={{
                              backgroundColor: theme.bgCanvas,
                              borderColor: theme.border,
                              color: theme.accent,
                            }}
                          >
                            Relink &rarr; {sug.label}
                          </button>
                        ))}
                      </>
                    )}

                    {issue.kind !== 'broken-asset-link' && notes.length > 1 && (
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const replacement = buildManualReplacementToken(issue, e.target.value);
                          e.target.value = '';
                          if (replacement) {
                            void onRelinkToken(
                              issue.sourceNote,
                              issue.lineIndex,
                              issue.rawToken,
                              replacement
                            );
                          }
                        }}
                        className="h-7 px-2 rounded-[2px] border text-[11px] ml-auto outline-none max-w-[200px]"
                        style={{
                          backgroundColor: theme.bgCanvas,
                          borderColor: theme.border,
                          color: theme.textSecondary,
                        }}
                        aria-label="Relink to any workspace note"
                      >
                        <option value="" disabled>
                          Relink to other note...
                        </option>
                        {notes
                          .filter((n) => n.id !== issue.sourceNote.id)
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {formatNoteRelativePath(n.path, n.name)}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div
          className="px-4 py-2.5 border-t flex items-center justify-between text-[11px] shrink-0"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.bgSurface,
            color: theme.textSecondary,
          }}
        >
          <span className="flex items-center gap-1.5">
            <Unlink size={12} />
            All scans run offline inside your local workspace folder.
          </span>
          <span>
            Folders scanned: Notes ({report.totalScannedNotes}) &middot; Assets (
            {report.totalScannedAssets})
          </span>
        </div>
      </div>
    </div>
  );
};
