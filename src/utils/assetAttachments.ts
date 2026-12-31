const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/x-icon': '.ico',
  'application/pdf': '.pdf',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'text/csv': '.csv',
  'application/json': '.json',
};

const GENERIC_CLIPBOARD_NAMES = new Set([
  '',
  'image',
  'image.png',
  'image.jpg',
  'image.jpeg',
  'image.webp',
  'image.gif',
  'blob',
  'pasted-image',
  'pasted-image.png',
  'clipboard.png',
  'screenshot.png',
]);

export function inferExtensionFromMimeType(mimeType: string): string {
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (!clean) return '';
  if (MIME_EXTENSION_MAP[clean]) return MIME_EXTENSION_MAP[clean];
  if (clean.startsWith('image/')) return '.png';
  return '';
}

export function isGenericClipboardFilename(rawName: string): boolean {
  const trimmed = (rawName || '').trim().toLowerCase();
  return GENERIC_CLIPBOARD_NAMES.has(trimmed);
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatAssetTimestamp(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = padTwo(date.getMonth() + 1);
  const d = padTwo(date.getDate());
  const hh = padTwo(date.getHours());
  const mm = padTwo(date.getMinutes());
  const ss = padTwo(date.getSeconds());
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

function sanitizeAssetBaseName(raw: string): string {
  return raw
    .trim()
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function buildCollisionProofAssetFilename(
  rawName: string,
  mimeType: string,
  existingNamesLower: Set<string>,
  now: Date = new Date(),
  batchIndex: number = 0
): string {
  const inferredExt = inferExtensionFromMimeType(mimeType) || '.png';
  const trimmed = (rawName || '').trim();
  const useTimestampStem = isGenericClipboardFilename(trimmed);

  let stem: string;
  let ext: string;

  if (useTimestampStem) {
    const prefix = mimeType?.toLowerCase().startsWith('image/') || !mimeType ? 'img' : 'asset';
    const stamp = formatAssetTimestamp(now);
    stem = batchIndex > 0 ? `${prefix}-${stamp}-${batchIndex + 1}` : `${prefix}-${stamp}`;
    ext = inferredExt;
  } else {
    const sanitized = sanitizeAssetBaseName(trimmed);
    const dotIdx = sanitized.lastIndexOf('.');
    if (dotIdx > 0 && dotIdx < sanitized.length - 1) {
      stem = sanitized.slice(0, dotIdx);
      ext = sanitized.slice(dotIdx).toLowerCase();
    } else {
      stem = sanitized || `img-${formatAssetTimestamp(now)}`;
      ext = inferredExt;
    }
  }

  let candidate = `${stem}${ext}`;
  let suffix = 2;
  while (existingNamesLower.has(candidate.toLowerCase())) {
    candidate = `${stem}-${suffix}${ext}`;
    suffix++;
  }
  existingNamesLower.add(candidate.toLowerCase());
  return candidate;
}

export interface TransferItemLike {
  kind: string;
  type?: string;
  getAsFile?: () => File | null;
}

export interface TransferPayloadLike {
  files?: ArrayLike<File> | null;
  items?: ArrayLike<TransferItemLike> | null;
}

export function extractTransferMediaFiles(payload: TransferPayloadLike | null | undefined): File[] {
  if (!payload) return [];

  const collected: File[] = [];
  const seenKeys = new Set<string>();

  const addFile = (file: File | null | undefined) => {
    if (!file) return;
    if (collected.includes(file)) return;
    const dedupeKey = `${file.name}\0${file.size}\0${file.type}\0${file.lastModified || 0}`;
    if (file.name && file.size > 0 && seenKeys.has(dedupeKey)) {
      return;
    }
    if (file.name && file.size > 0) {
      seenKeys.add(dedupeKey);
    }
    collected.push(file);
  };

  if (payload.files && payload.files.length > 0) {
    for (let i = 0; i < payload.files.length; i++) {
      addFile(payload.files[i]);
    }
  }

  if (payload.items && payload.items.length > 0) {
    for (let i = 0; i < payload.items.length; i++) {
      const item = payload.items[i];
      if (item && item.kind === 'file' && typeof item.getAsFile === 'function') {
        addFile(item.getAsFile());
      }
    }
  }

  return collected;
}
