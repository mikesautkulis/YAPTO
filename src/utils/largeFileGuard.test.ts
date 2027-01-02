import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CSV_PAGE_SIZE,
  LARGE_CODE_MAX_BYTES,
  LARGE_CODE_MAX_LINES,
  computeCsvPageWindow,
  evaluateCodeFileSize,
  formatApproximateFileSize,
} from './largeFileGuard';

test('evaluateCodeFileSize pauses highlighting above line or byte thresholds', () => {
  assert.deepEqual(evaluateCodeFileSize(''), {
    isLarge: false,
    lineCount: 1,
    byteSize: 0,
    reason: null,
  });

  const manyLines = 'a\n'.repeat(LARGE_CODE_MAX_LINES + 1);
  const lineResult = evaluateCodeFileSize(manyLines);
  assert.equal(lineResult.isLarge, true);
  assert.equal(lineResult.reason, 'lines');

  const bigSingleLine = 'x'.repeat(LARGE_CODE_MAX_BYTES + 10);
  const byteResult = evaluateCodeFileSize(bigSingleLine);
  assert.equal(byteResult.isLarge, true);
  assert.equal(byteResult.reason, 'bytes');
});

test('computeCsvPageWindow slices rows safely and reports remaining counts', () => {
  const rows = Array.from({ length: 450 }, (_, i) => i);
  const page1 = computeCsvPageWindow(rows, CSV_PAGE_SIZE);
  assert.equal(page1.isPaged, true);
  assert.equal(page1.visibleCount, 200);
  assert.equal(page1.remainingCount, 250);
  assert.equal(page1.items.length, 200);

  const pageAll = computeCsvPageWindow(rows, 500);
  assert.equal(pageAll.isPaged, false);
  assert.equal(pageAll.remainingCount, 0);
  assert.equal(pageAll.items.length, 450);

  assert.equal(formatApproximateFileSize(512), '512 B');
  assert.equal(formatApproximateFileSize(2048), '2 KB');
  assert.equal(formatApproximateFileSize(2 * 1024 * 1024), '2.0 MB');
});
