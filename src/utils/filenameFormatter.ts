import { NewNoteFilenameFormat } from '../types';

/**
 * Generates a note filename according to standard formatting rules.
 * Supports date, timestamp, compact, random ID, and untitled patterns.
 */
export function generateFormattedFilename(
  format: NewNoteFilenameFormat = 'YYYY-MM-DD_HH-mm',
  extension: '.md' | '.txt' = '.md'
): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');

  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const seconds = pad(now.getSeconds());

  switch (format) {
    case 'YYYY-MM-DD':
      return `${year}-${month}-${day}${extension}`;
    case 'YYYY-MM-DD_HH-mm':
      return `${year}-${month}-${day}_${hours}-${minutes}${extension}`;
    case 'YYYY-MM-DD_HH-mm-ss':
      return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}${extension}`;
    case 'YYYYMMDD_HHmmss':
      return `${year}${month}${day}_${hours}${minutes}${seconds}${extension}`;
    case 'Note-XXXX': {
      const randId = Math.floor(1000 + Math.random() * 9000);
      return `Note-${randId}${extension}`;
    }
    case 'Untitled':
      return `Untitled${extension}`;
    default: {
      if (typeof format === 'string' && format.trim()) {
        const formatted = format
          .replace(/YYYY/g, String(year))
          .replace(/YY/g, String(year).slice(-2))
          .replace(/MM/g, month)
          .replace(/DD/g, day)
          .replace(/HH/g, hours)
          .replace(/mm/g, minutes)
          .replace(/ss/g, seconds);
        return formatted.endsWith('.md') || formatted.endsWith('.txt')
          ? formatted
          : `${formatted}${extension}`;
      }
      return `${year}-${month}-${day}_${hours}-${minutes}${extension}`;
    }
  }
}

/**
 * Returns a human-friendly example of what a given format produces
 */
export function getFilenameFormatExample(
  format: NewNoteFilenameFormat,
  extension: '.md' | '.txt' = '.md'
): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');

  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const seconds = pad(now.getSeconds());

  switch (format) {
    case 'YYYY-MM-DD':
      return `${year}-${month}-${day}${extension}`;
    case 'YYYY-MM-DD_HH-mm':
      return `${year}-${month}-${day}_${hours}-${minutes}${extension}`;
    case 'YYYY-MM-DD_HH-mm-ss':
      return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}${extension}`;
    case 'YYYYMMDD_HHmmss':
      return `${year}${month}${day}_${hours}${minutes}${seconds}${extension}`;
    case 'Note-XXXX':
      return `Note-4821${extension}`;
    case 'Untitled':
      return `Untitled${extension}`;
    default: {
      if (typeof format === 'string' && format.trim()) {
        const formatted = format
          .replace(/YYYY/g, String(year))
          .replace(/YY/g, String(year).slice(-2))
          .replace(/MM/g, month)
          .replace(/DD/g, day)
          .replace(/HH/g, hours)
          .replace(/mm/g, minutes)
          .replace(/ss/g, seconds);
        return formatted.endsWith('.md') || formatted.endsWith('.txt')
          ? formatted
          : `${formatted}${extension}`;
      }
      return `${year}-${month}-${day}_${hours}-${minutes}${extension}`;
    }
  }
}

export const NEW_NOTE_FILENAME_FORMAT_OPTIONS: {
  id: NewNoteFilenameFormat;
  label: string;
  description: string;
}[] = [
  {
    id: 'YYYY-MM-DD_HH-mm',
    label: 'Date & Time (Default)',
    description: 'e.g. 2026-10-12_14-30.md',
  },
  {
    id: 'YYYY-MM-DD',
    label: 'Date only',
    description: 'e.g. 2026-10-12.md',
  },
  {
    id: 'YYYY-MM-DD_HH-mm-ss',
    label: 'Date & Seconds',
    description: 'e.g. 2026-10-12_14-30-45.md',
  },
  {
    id: 'YYYYMMDD_HHmmss',
    label: 'Compact Timestamp',
    description: 'e.g. 20261012_143045.md',
  },
  {
    id: 'Note-XXXX',
    label: 'Random Note ID',
    description: 'e.g. Note-7429.md',
  },
  {
    id: 'Untitled',
    label: 'Untitled',
    description: 'e.g. Untitled.md',
  },
];
