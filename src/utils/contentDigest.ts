/**
 * Lightweight deterministic digest & UTF-8 text utilities for bounded caches
 * and snapshot metadata without retaining large raw strings or allocating Blobs.
 */

const cacheClearCallbacks = new Set<() => void>();

export function registerCacheClearer(fn: () => void): void {
  cacheClearCallbacks.add(fn);
}

export function clearRegisteredCaches(): void {
  for (const fn of cacheClearCallbacks) {
    fn();
  }
}

export function getContentCacheKey(content: string): string {
  const len = content.length;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (let i = 0; i < len; i++) {
    const ch = content.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  return `${len}:${(h1 >>> 0).toString(16).padStart(8, '0')}-${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function getUtf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < text.length) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          bytes += 4;
          i++;
          continue;
        }
      }
      bytes += 3;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function countTextLines(text: string): number {
  if (!text) return 0;
  let lines = 1;
  let idx = -1;
  while ((idx = text.indexOf('\n', idx + 1)) !== -1) {
    lines++;
  }
  return lines;
}
