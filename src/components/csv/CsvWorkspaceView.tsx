import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Code2,
  Columns,
  Copy,
  Download,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { AppSettings, NoteFile, ThemeDefinition, ToastOptions } from '../../types';
import {
  CsvDelimiter,
  CsvDelimiterSetting,
  CsvSortState,
  csvToMarkdownTable,
  filterAndSortCsvRows,
  getCsvColumnCount,
  getDelimiterLabel,
  isNumericColumn,
  normalizeCsvRows,
  parseCsv,
  serializeCsv,
} from '../../utils/csv';
import { CsvRawEditor } from './CsvRawEditor';
import type { CsvTokenizerHighlightMode } from '../../utils/csvLanguage';
import { computeCsvPageWindow, CSV_PAGE_SIZE } from '../../utils/largeFileGuard';

type CsvViewMode = 'table' | 'raw' | 'split';

interface CsvWorkspaceViewProps {
  note: NoteFile;
  theme: ThemeDefinition;
  settings: AppSettings;
  isDesktop: boolean;
  onChange: (nextContent: string, explicitNoteId?: string) => void;
  onSave?: () => void;
  onNotify?: (msg: string, options?: ToastOptions) => void;
  onFocusChange?: (focused: boolean) => void;
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
}

interface EditingCell {
  rowIndex: number;
  colIndex: number;
}

export const CsvWorkspaceView: React.FC<CsvWorkspaceViewProps> = ({
  note,
  theme,
  settings,
  isDesktop,
  onChange,
  onSave,
  onNotify,
  onFocusChange,
  onHistoryChange,
}) => {
  const [viewMode, setViewMode] = useState<CsvViewMode>('table');
  const [delimiterSetting, setDelimiterSetting] = useState<CsvDelimiterSetting>('auto');
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortState, setSortState] = useState<CsvSortState | null>(null);
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [visibleRowLimit, setVisibleRowLimit] = useState(CSV_PAGE_SIZE);
  const cancelEditRef = useRef(false);

  React.useEffect(() => {
    setVisibleRowLimit(CSV_PAGE_SIZE);
  }, [note.id, searchQuery]);

  const effectiveMode: CsvViewMode = !isDesktop && viewMode === 'split' ? 'table' : viewMode;
  const globalCsvHighlightMode = settings.csvHighlightMode || 'columns-and-header';
  const csvColorPalette = settings.csvColorPalette === 'theme' ? 'theme' : 'rainbow';
  const effectiveHighlightMode: CsvTokenizerHighlightMode =
    globalCsvHighlightMode === 'header'
      ? hasHeaderRow
        ? 'header'
        : 'none'
      : globalCsvHighlightMode === 'columns'
        ? 'columns'
        : hasHeaderRow
          ? 'columns-and-header'
          : 'columns';

  const parsed = useMemo(
    () =>
      parseCsv(note.content, {
        delimiter: delimiterSetting,
        fileName: note.name,
      }),
    [note.content, delimiterSetting, note.name]
  );

  const columnCount = useMemo(() => getCsvColumnCount(parsed.rows), [parsed.rows]);

  const numericColumnFlags = useMemo(
    () =>
      Array.from({ length: columnCount }, (_, colIdx) =>
        isNumericColumn(parsed.rows, colIdx, hasHeaderRow)
      ),
    [parsed.rows, columnCount, hasHeaderRow]
  );

  const headerCells = useMemo(() => {
    if (columnCount === 0) return [];
    if (hasHeaderRow && parsed.rows.length > 0) {
      return parsed.rows[0].map((val, i) => val || `Column ${i + 1}`);
    }
    return Array.from({ length: columnCount }, (_, i) => `Column ${i + 1}`);
  }, [parsed.rows, columnCount, hasHeaderRow]);

  const rawHeaderValues = useMemo(() => {
    if (!hasHeaderRow || parsed.rows.length === 0) return [];
    return parsed.rows[0];
  }, [parsed.rows, hasHeaderRow]);

  const visibleRows = useMemo(
    () =>
      filterAndSortCsvRows(parsed.rows, {
        hasHeaderRow,
        searchQuery,
        sortState,
      }),
    [parsed.rows, hasHeaderRow, searchQuery, sortState]
  );

  const rowPage = useMemo(
    () => computeCsvPageWindow(visibleRows, visibleRowLimit),
    [visibleRows, visibleRowLimit]
  );

  const totalDataRowCount = hasHeaderRow ? Math.max(0, parsed.rows.length - 1) : parsed.rows.length;

  const commitRows = (nextRows: string[][], delimiterOverride?: CsvDelimiter) => {
    const serialized = serializeCsv(nextRows, {
      delimiter: delimiterOverride ?? parsed.delimiter,
      lineEnding: parsed.lineEnding,
      hasBom: parsed.hasBom,
    });
    onChange(serialized, note.id);
  };

  const beginEdit = (rowIndex: number, colIndex: number, initialValue: string) => {
    cancelEditRef.current = false;
    setEditingCell({ rowIndex, colIndex });
    setEditingDraft(initialValue);
  };

  const commitActiveEdit = () => {
    if (!editingCell || cancelEditRef.current) {
      cancelEditRef.current = false;
      setEditingCell(null);
      return;
    }
    const { rowIndex, colIndex } = editingCell;
    const width = Math.max(columnCount, colIndex + 1);
    const nextRows = normalizeCsvRows(parsed.rows, width);
    while (nextRows.length <= rowIndex) {
      nextRows.push(new Array<string>(width).fill(''));
    }
    const prevValue = nextRows[rowIndex][colIndex] ?? '';
    setEditingCell(null);
    if (prevValue !== editingDraft) {
      nextRows[rowIndex][colIndex] = editingDraft;
      commitRows(nextRows);
    }
  };

  const moveFocusFromCell = (
    rowIndex: number,
    colIndex: number,
    deltaRow: number,
    deltaCol: number
  ) => {
    const maxCol = Math.max(0, columnCount - 1);
    let nextCol = colIndex + deltaCol;
    let targetViewPos = -1;

    if (deltaCol !== 0) {
      if (rowIndex === 0 && hasHeaderRow) {
        if (nextCol >= 0 && nextCol <= maxCol) {
          beginEdit(0, nextCol, parsed.rows[0]?.[nextCol] ?? '');
        }
        return;
      }
      targetViewPos = visibleRows.findIndex((r) => r.sourceRowIndex === rowIndex);
      if (nextCol > maxCol) {
        nextCol = 0;
        targetViewPos += 1;
      } else if (nextCol < 0) {
        nextCol = maxCol;
        targetViewPos -= 1;
      }
      const nextViewRow = visibleRows[targetViewPos];
      if (nextViewRow) {
        beginEdit(nextViewRow.sourceRowIndex, nextCol, nextViewRow.cells[nextCol] ?? '');
      }
      return;
    }

    if (deltaRow !== 0) {
      if (rowIndex === 0 && hasHeaderRow) {
        const target = deltaRow > 0 ? visibleRows[0] : null;
        if (target) {
          beginEdit(target.sourceRowIndex, colIndex, target.cells[colIndex] ?? '');
        }
        return;
      }
      targetViewPos = visibleRows.findIndex((r) => r.sourceRowIndex === rowIndex) + deltaRow;
      if (targetViewPos < 0 && hasHeaderRow && parsed.rows.length > 0) {
        beginEdit(0, colIndex, parsed.rows[0]?.[colIndex] ?? '');
        return;
      }
      const nextViewRow = visibleRows[targetViewPos];
      if (nextViewRow) {
        beginEdit(nextViewRow.sourceRowIndex, colIndex, nextViewRow.cells[colIndex] ?? '');
      }
    }
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number
  ) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelEditRef.current = true;
      setEditingCell(null);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const deltaRow = e.shiftKey ? -1 : 1;
      commitActiveEdit();
      moveFocusFromCell(rowIndex, colIndex, deltaRow, 0);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const deltaCol = e.shiftKey ? -1 : 1;
      commitActiveEdit();
      moveFocusFromCell(rowIndex, colIndex, 0, deltaCol);
    }
  };

  const handleAddRow = () => {
    const width = Math.max(columnCount, 1);
    const nextRows =
      parsed.rows.length === 0
        ? hasHeaderRow
          ? [
              Array.from({ length: width }, (_, i) => `Column ${i + 1}`),
              new Array<string>(width).fill(''),
            ]
          : [new Array<string>(width).fill('')]
        : [...normalizeCsvRows(parsed.rows, width), new Array<string>(width).fill('')];
    commitRows(nextRows);
    const newRowIdx = nextRows.length - 1;
    beginEdit(newRowIdx, 0, '');
  };

  const handleAddColumn = () => {
    const nextColIndex = columnCount;
    const nextRows =
      parsed.rows.length === 0
        ? [[hasHeaderRow ? 'Column 1' : '']]
        : normalizeCsvRows(parsed.rows, columnCount).map((row, idx) => [
            ...row,
            hasHeaderRow && idx === 0 ? `Column ${nextColIndex + 1}` : '',
          ]);
    commitRows(nextRows);
    if (hasHeaderRow) {
      beginEdit(0, nextColIndex, `Column ${nextColIndex + 1}`);
    }
  };

  const handleDeleteRow = (sourceRowIndex: number) => {
    const previousContent = note.content;
    const nextRows = parsed.rows.filter((_, idx) => idx !== sourceRowIndex);
    setEditingCell(null);
    commitRows(nextRows);
    onNotify?.('Deleted row.', {
      actionLabel: 'Undo',
      onAction: () => onChange(previousContent, note.id),
    });
  };

  const handleDeleteColumn = (colIndex: number) => {
    if (columnCount <= 1) {
      const previousContent = note.content;
      setEditingCell(null);
      commitRows([]);
      onNotify?.('Cleared last column.', {
        actionLabel: 'Undo',
        onAction: () => onChange(previousContent, note.id),
      });
      return;
    }
    const previousContent = note.content;
    const nextRows = normalizeCsvRows(parsed.rows, columnCount).map((row) =>
      row.filter((_, idx) => idx !== colIndex)
    );
    setEditingCell(null);
    if (sortState) {
      if (sortState.columnIndex === colIndex) {
        setSortState(null);
      } else if (sortState.columnIndex > colIndex) {
        setSortState({ ...sortState, columnIndex: sortState.columnIndex - 1 });
      }
    }
    commitRows(nextRows);
    onNotify?.(`Deleted column "${headerCells[colIndex] || colIndex + 1}".`, {
      actionLabel: 'Undo',
      onAction: () => onChange(previousContent, note.id),
    });
  };

  const handleCycleSort = (colIndex: number) => {
    setSortState((prev) => {
      if (!prev || prev.columnIndex !== colIndex) {
        return { columnIndex: colIndex, direction: 'asc' };
      }
      if (prev.direction === 'asc') {
        return { columnIndex: colIndex, direction: 'desc' };
      }
      return null;
    });
  };

  const handleCopyMarkdown = async () => {
    const exportRows =
      hasHeaderRow && parsed.rows.length > 0
        ? [parsed.rows[0], ...visibleRows.map((r) => r.cells)]
        : visibleRows.map((r) => r.cells);
    const md = csvToMarkdownTable(exportRows, { hasHeaderRow });
    if (!md) {
      onNotify?.('Add data rows before copying a Markdown table.');
      return;
    }
    try {
      await navigator.clipboard.writeText(md);
      onNotify?.('Copied Markdown table.');
    } catch {
      const area = document.createElement('textarea');
      area.value = md;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
        onNotify?.('Copied Markdown table.');
      } catch {
        onNotify?.('Could not copy Markdown table.');
      } finally {
        document.body.removeChild(area);
      }
    }
  };

  const handleExportCsv = () => {
    const exportText = serializeCsv(parsed.rows, {
      delimiter: parsed.delimiter,
      lineEnding: parsed.lineEnding,
      hasBom: parsed.hasBom,
    });
    const blob = new Blob([exportText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = /\.csv$/i.test(note.name) ? note.name : `${note.name}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${link.download}.`);
  };

  const delimiterOptions: Array<{ value: CsvDelimiterSetting; label: string }> = [
    { value: 'auto', label: `Auto (${getDelimiterLabel(parsed.delimiter)})` },
    { value: ',', label: 'Comma (,)' },
    { value: ';', label: 'Semicolon (;)' },
    { value: '\t', label: 'Tab' },
  ];

  const renderTablePane = () => {
    if (parsed.rows.length === 0 || columnCount === 0) {
      return (
        <div
          className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3"
          style={{ backgroundColor: theme.bgCanvas, color: theme.textSecondary }}
        >
          <Table2 size={28} style={{ color: theme.accent }} />
          <div className="space-y-1 max-w-sm">
            <h2 className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
              Empty CSV table
            </h2>
            <p className="text-xs">
              Add a row or column to start entering structured data, or switch to Raw mode to paste
              delimited text.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleAddRow}
              className="min-h-[44px] sm:min-h-[36px] px-4 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition-all whitespace-nowrap"
              style={{ backgroundColor: theme.accent, color: theme.accentForeground }}
            >
              <Plus size={14} />
              <span>Add Row</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('raw')}
              className="min-h-[44px] sm:min-h-[36px] px-4 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition-all whitespace-nowrap border"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <Code2 size={14} />
              <span>Open Raw Editor</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 min-h-0 overflow-auto" style={{ backgroundColor: theme.bgCanvas }}>
        <table className="w-full border-collapse text-xs">
          <thead
            className="sticky top-0 z-10"
            style={{ backgroundColor: theme.bgSurfaceContainer }}
          >
            <tr>
              <th
                className="w-11 px-2 py-2 border-b border-r text-right font-mono tabular-nums font-medium select-none"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
              >
                #
              </th>
              {headerCells.map((label, colIdx) => {
                const isEditingHeader =
                  hasHeaderRow && editingCell?.rowIndex === 0 && editingCell?.colIndex === colIdx;
                const isActiveSort = sortState?.columnIndex === colIdx;
                const isNumeric = numericColumnFlags[colIdx];
                return (
                  <th
                    key={`col-${colIdx}`}
                    className="min-w-[130px] max-w-[320px] border-b border-r p-0 font-semibold group"
                    style={{ borderColor: theme.border, color: theme.textPrimary }}
                  >
                    {isEditingHeader ? (
                      <input
                        type="text"
                        autoFocus
                        value={editingDraft}
                        onChange={(e) => setEditingDraft(e.target.value)}
                        onBlur={commitActiveEdit}
                        onKeyDown={(e) => handleCellKeyDown(e, 0, colIdx)}
                        className="w-full min-h-[40px] sm:min-h-[36px] px-2.5 text-xs font-semibold outline-none"
                        style={{
                          backgroundColor: theme.bgSurface,
                          color: theme.textPrimary,
                          boxShadow: `inset 0 0 0 2px ${theme.accent}`,
                        }}
                      />
                    ) : (
                      <div className="flex items-center gap-1 px-2.5 min-h-[40px] sm:min-h-[36px]">
                        <button
                          type="button"
                          onClick={() => {
                            if (hasHeaderRow) {
                              beginEdit(0, colIdx, rawHeaderValues[colIdx] ?? '');
                            }
                          }}
                          className={`flex-1 min-w-0 truncate py-1.5 ${
                            isNumeric ? 'text-right' : 'text-left'
                          } ${hasHeaderRow ? 'cursor-text' : 'cursor-default'}`}
                          title={hasHeaderRow ? 'Edit column header' : label}
                        >
                          {label}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCycleSort(colIdx)}
                          aria-label={`Sort by ${label}`}
                          className="shrink-0 p-1 rounded-[2px] cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                          style={{
                            color: isActiveSort ? theme.accent : theme.textSecondary,
                          }}
                        >
                          {isActiveSort ? (
                            sortState.direction === 'asc' ? (
                              <ArrowUp size={12} />
                            ) : (
                              <ArrowDown size={12} />
                            )
                          ) : (
                            <ArrowUpDown size={12} className="opacity-60" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteColumn(colIdx)}
                          aria-label={`Delete column ${label}`}
                          className="shrink-0 p-1 rounded-[2px] cursor-pointer opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-black/5 dark:hover:bg-white/5"
                          style={{ color: theme.textSecondary }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </th>
                );
              })}
              <th
                className="w-10 border-b p-0"
                style={{ borderColor: theme.border, color: theme.textSecondary }}
              >
                <button
                  type="button"
                  onClick={handleAddColumn}
                  aria-label="Add column"
                  title="Add column"
                  className="w-full min-h-[40px] sm:min-h-[36px] flex items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <Plus size={14} />
                </button>
              </th>
            </tr>
          </thead>

          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columnCount + 2}
                  className="px-4 py-8 text-center border-b"
                  style={{ borderColor: theme.border, color: theme.textSecondary }}
                >
                  {searchQuery.trim() ? (
                    <div className="flex flex-col items-center gap-2">
                      <span>No rows match &ldquo;{searchQuery.trim()}&rdquo;.</span>
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="min-h-[36px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer border hover:brightness-110"
                        style={{
                          backgroundColor: theme.bgSurface,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        }}
                      >
                        Clear Search
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <span>No data rows yet.</span>
                      <button
                        type="button"
                        onClick={handleAddRow}
                        className="min-h-[36px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer hover:brightness-110"
                        style={{ backgroundColor: theme.accent, color: theme.accentForeground }}
                      >
                        Add Row
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              rowPage.items.map((row, displayIdx) => (
                <tr
                  key={`row-${row.sourceRowIndex}`}
                  className="group transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                >
                  <td
                    className="px-2 py-1.5 border-b border-r text-right font-mono tabular-nums select-none"
                    style={{
                      borderColor: theme.border,
                      backgroundColor: theme.bgSurface,
                      color: theme.textSecondary,
                    }}
                  >
                    {displayIdx + 1}
                  </td>
                  {Array.from({ length: columnCount }, (_, colIdx) => {
                    const cellValue = row.cells[colIdx] ?? '';
                    const isEditing =
                      editingCell?.rowIndex === row.sourceRowIndex &&
                      editingCell?.colIndex === colIdx;
                    const isNumeric = numericColumnFlags[colIdx];

                    return (
                      <td
                        key={`cell-${row.sourceRowIndex}-${colIdx}`}
                        className="border-b border-r p-0 align-top max-w-[360px]"
                        style={{ borderColor: theme.border, color: theme.textPrimary }}
                      >
                        {isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingDraft}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            onBlur={commitActiveEdit}
                            onKeyDown={(e) => handleCellKeyDown(e, row.sourceRowIndex, colIdx)}
                            className={`w-full min-h-[44px] sm:min-h-[36px] px-2.5 text-xs outline-none ${
                              isNumeric ? 'font-mono tabular-nums text-right' : ''
                            }`}
                            style={{
                              backgroundColor: theme.bgSurface,
                              color: theme.textPrimary,
                              boxShadow: `inset 0 0 0 2px ${theme.accent}`,
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => beginEdit(row.sourceRowIndex, colIdx, cellValue)}
                            className={`w-full min-h-[44px] sm:min-h-[36px] px-2.5 py-2 text-xs block truncate cursor-text ${
                              isNumeric ? 'font-mono tabular-nums text-right' : 'text-left'
                            }`}
                            title={cellValue}
                          >
                            {cellValue || (
                              <span className="opacity-0 group-hover:opacity-30">&mdash;</span>
                            )}
                          </button>
                        )}
                      </td>
                    );
                  })}
                  <td
                    className="border-b p-0 text-center align-middle"
                    style={{ borderColor: theme.border, backgroundColor: theme.bgSurface }}
                  >
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(row.sourceRowIndex)}
                      aria-label={`Delete row ${displayIdx + 1}`}
                      className="w-full min-h-[44px] sm:min-h-[36px] flex items-center justify-center cursor-pointer opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-black/5 dark:hover:bg-white/5"
                      style={{ color: theme.textSecondary }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {rowPage.isPaged && (
          <div
            className="px-3 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: theme.bgSurface,
              borderColor: theme.border,
              color: theme.textSecondary,
            }}
          >
            <span className="tabular-nums">
              Showing {rowPage.visibleCount} of {rowPage.totalCount} rows
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleRowLimit((prev) => prev + CSV_PAGE_SIZE)}
                className="min-h-[36px] px-3 rounded-[2px] border text-xs font-semibold cursor-pointer hover:brightness-110"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                Show {Math.min(CSV_PAGE_SIZE, rowPage.remainingCount)} more
              </button>
              <button
                type="button"
                onClick={() => setVisibleRowLimit(rowPage.totalCount)}
                className="min-h-[36px] px-3 rounded-[2px] text-xs font-semibold cursor-pointer hover:brightness-110"
                style={{ color: theme.accent, backgroundColor: theme.accentTonal }}
              >
                Show all
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="flex-1 flex flex-col min-h-0 overflow-hidden"
      style={{ backgroundColor: theme.bgCanvas, color: theme.textPrimary }}
    >
      {/* Toolbar */}
      <div
        className="px-3 py-2 border-b flex flex-wrap items-center gap-2 shrink-0"
        style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
      >
        <div
          className="flex items-center p-0.5 rounded-[2px] border shrink-0"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
        >
          <button
            type="button"
            onClick={() => setViewMode('table')}
            aria-pressed={effectiveMode === 'table'}
            className="min-h-[36px] px-2.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            style={{
              backgroundColor: effectiveMode === 'table' ? theme.bgSurface : 'transparent',
              color: effectiveMode === 'table' ? theme.accent : theme.textSecondary,
            }}
          >
            <Table2 size={13} />
            <span>Table</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('raw')}
            aria-pressed={effectiveMode === 'raw'}
            className="min-h-[36px] px-2.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            style={{
              backgroundColor: effectiveMode === 'raw' ? theme.bgSurface : 'transparent',
              color: effectiveMode === 'raw' ? theme.accent : theme.textSecondary,
            }}
          >
            <Code2 size={13} />
            <span>Raw</span>
          </button>
          {isDesktop && (
            <button
              type="button"
              onClick={() => setViewMode('split')}
              aria-pressed={effectiveMode === 'split'}
              className="min-h-[36px] px-2.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              style={{
                backgroundColor: effectiveMode === 'split' ? theme.bgSurface : 'transparent',
                color: effectiveMode === 'split' ? theme.accent : theme.textSecondary,
              }}
            >
              <Columns size={13} />
              <span>Split</span>
            </button>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-[2px] border flex-1 min-w-[150px] max-w-[260px]"
          style={{ borderColor: theme.border, backgroundColor: theme.bgSurfaceContainer }}
        >
          <Search size={13} style={{ color: theme.textSecondary }} className="shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter rows..."
            aria-label="Filter CSV rows"
            className="flex-1 min-w-0 bg-transparent outline-none text-xs"
            style={{ color: theme.textPrimary }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear filter"
              className="p-0.5 cursor-pointer shrink-0"
              style={{ color: theme.textSecondary }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <label className="flex items-center gap-1.5 text-xs shrink-0">
          <span className="sr-only">Delimiter</span>
          <select
            value={delimiterSetting}
            onChange={(e) => setDelimiterSetting(e.target.value as CsvDelimiterSetting)}
            aria-label="CSV delimiter"
            className="min-h-[36px] px-2 rounded-[2px] border text-xs font-medium outline-none cursor-pointer"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            {delimiterOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => {
            setEditingCell(null);
            setHasHeaderRow((prev) => !prev);
          }}
          aria-pressed={hasHeaderRow}
          className="min-h-[36px] px-2.5 rounded-[2px] border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
          style={{
            backgroundColor: hasHeaderRow ? theme.accentTonal : theme.bgSurfaceContainer,
            borderColor: theme.border,
            color: hasHeaderRow ? theme.accent : theme.textSecondary,
          }}
        >
          Header Row
        </button>

        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          <button
            type="button"
            onClick={handleAddRow}
            className="min-h-[36px] px-2.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <Plus size={13} />
            <span>Row</span>
          </button>
          <button
            type="button"
            onClick={handleAddColumn}
            className="min-h-[36px] px-2.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <Plus size={13} />
            <span>Column</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="min-h-[36px] px-2.5 rounded-[2px] border text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            title="Copy visible table as Markdown"
          >
            <Copy size={13} />
            <span>Copy MD</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[36px] px-2.5 rounded-[2px] text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
            title="Download CSV file"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Quiet metadata line */}
      <div
        className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-[11px] shrink-0"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textSecondary,
        }}
      >
        <div className="flex items-center gap-2 tabular-nums min-w-0 truncate">
          <span>
            {searchQuery.trim()
              ? `${visibleRows.length} of ${totalDataRowCount} rows`
              : `${totalDataRowCount} ${totalDataRowCount === 1 ? 'row' : 'rows'}`}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {columnCount} {columnCount === 1 ? 'column' : 'columns'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{getDelimiterLabel(parsed.delimiter)}</span>
          {sortState && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Sorted by {headerCells[sortState.columnIndex] || `Col ${sortState.columnIndex + 1}`}{' '}
                ({sortState.direction})
              </span>
            </>
          )}
        </div>
      </div>

      {/* Body */}
      {effectiveMode === 'table' && renderTablePane()}

      {effectiveMode === 'raw' && (
        <CsvRawEditor
          value={note.content}
          delimiter={parsed.delimiter}
          hasHeaderRow={hasHeaderRow}
          highlightMode={effectiveHighlightMode}
          colorPalette={csvColorPalette}
          theme={theme}
          settings={settings}
          onChange={(nextVal) => onChange(nextVal, note.id)}
          onSave={onSave}
          onFocusChange={onFocusChange}
          onHistoryChange={onHistoryChange}
        />
      )}

      {effectiveMode === 'split' && (
        <div
          className="flex-1 flex divide-x min-h-0 overflow-hidden"
          style={{ borderColor: theme.border }}
        >
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            {renderTablePane()}
          </div>
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <CsvRawEditor
              value={note.content}
              delimiter={parsed.delimiter}
              hasHeaderRow={hasHeaderRow}
              highlightMode={effectiveHighlightMode}
              colorPalette={csvColorPalette}
              theme={theme}
              settings={settings}
              onChange={(nextVal) => onChange(nextVal, note.id)}
              onSave={onSave}
              onFocusChange={onFocusChange}
              onHistoryChange={onHistoryChange}
            />
          </div>
        </div>
      )}
    </div>
  );
};
