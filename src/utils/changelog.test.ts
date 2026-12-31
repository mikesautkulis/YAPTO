import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { parseLatestChangelogSection } from './changelog.ts';

test('parseLatestChangelogSection extracts Unreleased highlights, titles, and category tags', () => {
  const sample = [
    '# Changelog',
    '',
    '## [Unreleased]',
    '',
    '### Added',
    '',
    "- **Changelog & What's New**: Added root `CHANGELOG.md` and Settings viewer.",
    '- **Portable Workspace Settings**: Synced `.yapto/workspace-settings.json` across folders.',
    '  - Nested implementation note should not count as a top highlight.',
    '- **Heading Links**: Enabled `[[Note#Heading]]` navigation.',
    '',
    '### Changed',
    '',
    '- Plain item with inline [link text](https://example.com) and `code`.',
    '- Fifth highlight item.',
    '- Sixth highlight item beyond default limit.',
    '',
    '## [1.0.0] - 2026-12-30',
    '',
    '### Added',
    '',
    '- Initial release baseline.',
  ].join('\n');

  const section = parseLatestChangelogSection(sample, 5);
  assert.ok(section);
  assert.equal(section.versionLabel, 'Unreleased');
  assert.equal(section.isUnreleased, true);
  assert.equal(section.dateLabel, undefined);
  assert.equal(section.totalItemCount, 6);
  assert.equal(section.highlights.length, 5);
  assert.deepEqual(section.highlights[0], {
    category: 'Added',
    title: "Changelog & What's New",
    summary: 'Added root CHANGELOG.md and Settings viewer.',
    rawText: "Changelog & What's New: Added root CHANGELOG.md and Settings viewer.",
  });
  assert.equal(section.highlights[3].category, 'Changed');
  assert.equal(section.highlights[3].summary, 'Plain item with inline link text and code.');
});

test('parseLatestChangelogSection falls back to first populated release when Unreleased is empty', () => {
  const sample = [
    '# Changelog',
    '',
    '## [Unreleased]',
    '',
    '## [1.2.0] — 2026-12-31',
    '',
    '### Fixed',
    '',
    '- **Sync Lock**: Resolved offline merge edge case.',
  ].join('\n');

  const section = parseLatestChangelogSection(sample);
  assert.ok(section);
  assert.equal(section.versionLabel, '1.2.0');
  assert.equal(section.dateLabel, '2026-12-31');
  assert.equal(section.isUnreleased, false);
  assert.equal(section.highlights.length, 1);
  assert.equal(section.highlights[0].category, 'Fixed');
  assert.equal(section.highlights[0].title, 'Sync Lock');
});

test('parseLatestChangelogSection returns null on empty or headingless input and parses root CHANGELOG.md', () => {
  assert.equal(parseLatestChangelogSection(''), null);
  assert.equal(parseLatestChangelogSection('# Changelog\nNo sections yet.'), null);

  const rootChangelog = readFileSync(resolve(process.cwd(), 'CHANGELOG.md'), 'utf8');
  const parsed = parseLatestChangelogSection(rootChangelog, 4);
  assert.ok(parsed);
  assert.equal(parsed.isUnreleased, true);
  assert.equal(parsed.highlights.length, 4);
  assert.ok(parsed.totalItemCount >= 4);
});
