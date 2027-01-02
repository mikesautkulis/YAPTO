export const LARGE_CODE_MAX_LINES = 8000;
export const LARGE_CODE_MAX_BYTES = 512 * 1024;
export const CSV_PAGE_SIZE = 200;

export interface LargeCodeGuardStatus {
  isLarge: boolean;
  lineCount: number;
  byteSize: number;
  reason: 'lines' | 'bytes' | null;
}

export function evaluateCodeFileSize(content: string): LargeCodeGuardStatus {
  const byteSize = content.length;
  if (byteSize === 0) {
    return { isLarge: false, lineCount: 1, byteSize: 0, reason: null };
  }

  let lineCount = 1;
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10) {
      lineCount++;
    }
  }

  if (lineCount > LARGE_CODE_MAX_LINES) {
    return { isLarge: true, lineCount, byteSize, reason: 'lines' };
  }
  if (byteSize > LARGE_CODE_MAX_BYTES) {
    return { isLarge: true, lineCount, byteSize, reason: 'bytes' };
  }
  return { isLarge: false, lineCount, byteSize, reason: null };
}

export function formatApproximateFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export interface CsvPageWindow<T> {
  items: T[];
  totalCount: number;
  visibleCount: number;
  remainingCount: number;
  isPaged: boolean;
}

export function computeCsvPageWindow<T>(rows: T[], limit: number): CsvPageWindow<T> {
  const safeLimit = Math.max(CSV_PAGE_SIZE, Math.floor(limit || CSV_PAGE_SIZE));
  const totalCount = rows.length;
  if (totalCount <= safeLimit) {
    return {
      items: rows,
      totalCount,
      visibleCount: totalCount,
      remainingCount: 0,
      isPaged: false,
    };
  }
  return {
    items: rows.slice(0, safeLimit),
    totalCount,
    visibleCount: safeLimit,
    remainingCount: totalCount - safeLimit,
    isPaged: true,
  };
}
