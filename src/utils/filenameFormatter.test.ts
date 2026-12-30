import test from 'node:test';
import assert from 'node:assert/strict';
import { generateFormattedFilename } from './filenameFormatter';

const SAMPLE_DATE = new Date(2026, 2, 5, 9, 4, 7); // 2026-03-05 09:04:07

test('generateFormattedFilename formats built-in date and timestamp patterns deterministically', () => {
  assert.equal(generateFormattedFilename('YYYY-MM-DD', '.md', SAMPLE_DATE), '2026-03-05.md');
  assert.equal(
    generateFormattedFilename('YYYY-MM-DD_HH-mm', '.md', SAMPLE_DATE),
    '2026-03-05_09-04.md'
  );
  assert.equal(
    generateFormattedFilename('YYYY-MM-DD_HH-mm-ss', '.txt', SAMPLE_DATE),
    '2026-03-05_09-04-07.txt'
  );
  assert.equal(
    generateFormattedFilename('YYYYMMDD_HHmmss', '.md', SAMPLE_DATE),
    '20260305_090407.md'
  );
  assert.equal(generateFormattedFilename('Untitled', '.txt', SAMPLE_DATE), 'Untitled.txt');
});

test('generateFormattedFilename generates 4-digit random note IDs', () => {
  const filename = generateFormattedFilename('Note-XXXX', '.md', SAMPLE_DATE);
  assert.match(filename, /^Note-\d{4}\.md$/);
});

test('generateFormattedFilename expands custom token templates and preserves explicit extensions', () => {
  assert.equal(
    generateFormattedFilename('meeting-YY-MM-DD_HH-mm', '.md', SAMPLE_DATE),
    'meeting-26-03-05_09-04.md'
  );
  assert.equal(
    generateFormattedFilename('journal-YYYY-MM-DD.txt', '.md', SAMPLE_DATE),
    'journal-2026-03-05.txt'
  );
  assert.equal(generateFormattedFilename('   ', '.md', SAMPLE_DATE), '2026-03-05_09-04.md');
});
