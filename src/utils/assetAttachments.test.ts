import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCollisionProofAssetFilename,
  extractTransferMediaFiles,
  inferExtensionFromMimeType,
} from './assetAttachments';

test('inferExtensionFromMimeType resolves common image, audio, video, and document extensions', () => {
  assert.equal(inferExtensionFromMimeType('image/png'), '.png');
  assert.equal(inferExtensionFromMimeType('image/jpeg; charset=binary'), '.jpg');
  assert.equal(inferExtensionFromMimeType('image/webp'), '.webp');
  assert.equal(inferExtensionFromMimeType('image/svg+xml'), '.svg');
  assert.equal(inferExtensionFromMimeType('application/pdf'), '.pdf');
  assert.equal(inferExtensionFromMimeType('image/heic'), '.png');
  assert.equal(inferExtensionFromMimeType('text/plain'), '');
});

test('buildCollisionProofAssetFilename generates timestamped names for generic clipboard payloads and avoids collisions', () => {
  const existing = new Set<string>();
  const fixedDate = new Date(2026, 11, 31, 9, 5, 7);

  const first = buildCollisionProofAssetFilename('image.png', 'image/png', existing, fixedDate, 0);
  assert.equal(first, 'img-20261231-090507.png');

  const second = buildCollisionProofAssetFilename('', 'image/jpeg', existing, fixedDate, 0);
  assert.equal(second, 'img-20261231-090507.jpg');

  const duplicatePng = buildCollisionProofAssetFilename(
    'clipboard.png',
    'image/png',
    existing,
    fixedDate,
    0
  );
  assert.equal(duplicatePng, 'img-20261231-090507-2.png');

  const namedFirst = buildCollisionProofAssetFilename(
    'architecture diagram.png',
    'image/png',
    existing,
    fixedDate,
    0
  );
  assert.equal(namedFirst, 'architecture-diagram.png');

  const namedCollision = buildCollisionProofAssetFilename(
    'architecture diagram.png',
    'image/png',
    existing,
    fixedDate,
    0
  );
  assert.equal(namedCollision, 'architecture-diagram-2.png');
});

test('extractTransferMediaFiles reads both files and items and deduplicates matching entries', () => {
  const fileA = new File(['abc'], 'photo.png', { type: 'image/png', lastModified: 100 });
  const fileADupe = new File(['abc'], 'photo.png', { type: 'image/png', lastModified: 100 });
  const fileB = new File(['defg'], 'clip.webp', { type: 'image/webp', lastModified: 200 });

  const extracted = extractTransferMediaFiles({
    files: [fileA] as unknown as FileList,
    items: [
      { kind: 'string', type: 'text/plain', getAsFile: () => null },
      { kind: 'file', type: 'image/png', getAsFile: () => fileADupe },
      { kind: 'file', type: 'image/webp', getAsFile: () => fileB },
    ] as unknown as DataTransferItemList,
  });

  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].name, 'photo.png');
  assert.equal(extracted[1].name, 'clip.webp');
});
