import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSteMarkdown, parseSteGlossary } from './steChecker';

const sampleGlossaryMd = `
# STE Glossary

## Approved Technical Names

| Technical Name | Meaning |
| :--- | :--- |
| YAPTO | App name |
| Today | Main agenda view |

## Approved Technical Verbs

| Technical Verb | Meaning |
| :--- | :--- |
| tap | Press a button |
| sync | Exchange files |

## Disallowed and Preferred Words

| Disallowed | Preferred | Reason |
| :--- | :--- | :--- |
| via | with | Use simple English |
| cleanly | (omit) | Filler word |
| click | tap | Single UI verb |
`;

test('parseSteGlossary extracts technical names, technical verbs, and disallowed word mappings', () => {
  const glossary = parseSteGlossary(sampleGlossaryMd);
  assert.ok(glossary.technicalNames.has('yapto'));
  assert.ok(glossary.technicalNames.has('today'));
  assert.ok(glossary.technicalVerbs.has('tap'));
  assert.ok(glossary.technicalVerbs.has('sync'));
  assert.equal(glossary.disallowedWords.get('via'), 'with');
  assert.equal(glossary.disallowedWords.get('cleanly'), '(omit)');
  assert.equal(glossary.disallowedWords.get('click'), 'tap');
});

test('checkSteMarkdown enforces 20-word procedural and 25-word descriptive limits', () => {
  const glossary = parseSteGlossary(sampleGlossaryMd);
  const md = [
    '## Setup Steps',
    '',
    '1. Tap the icon and open the folder so that you can verify all local files on your phone right now today.',
    '',
    '## Overview',
    '',
    'YAPTO stores all notes in your local folder.',
    'This second sentence adds extra words in the overview section until it clearly exceeds twenty five ordinary prose words in a single long line right now.',
  ].join('\n');

  const violations = checkSteMarkdown(md, glossary, { filePath: 'README.md' });
  const lengthHits = violations.filter((v) => v.rule === 'sentence-length');
  assert.equal(lengthHits.length, 2);
  assert.match(lengthHits[0].message, /limit 20/);
  assert.match(lengthHits[1].message, /limit 25/);
});

test('checkSteMarkdown flags disallowed words, passive voice, dangling -ing clauses, and 4-noun clusters while sparing code spans', () => {
  const glossary = parseSteGlossary(sampleGlossaryMd);
  const md = [
    '## Overview',
    '',
    '- Sync notes via GitHub.',
    '- The file is saved on disk.',
    '- Tap Save, keeping your edits safe.',
    '- Open the mobile device storage folder menu today.',
    '- Ignore `via` and **Click Here** inside technical tokens.',
    '',
    '```ts',
    '// via code blocks are ignored and files are saved via code',
    '```',
  ].join('\n');

  const violations = checkSteMarkdown(md, glossary, { filePath: 'README.md' });
  const rules = violations.map((v) => v.rule);
  assert.ok(rules.includes('disallowed-word'));
  assert.ok(rules.includes('passive-voice'));
  assert.ok(rules.includes('dangling-ing'));
  assert.ok(rules.includes('noun-cluster'));
  assert.equal(violations.filter((v) => v.line === 7).length, 0);
});

test('checkSteMarkdown allows compliant ASD-STE100 prose and skips disallowed-table lookup columns in STE-Glossary.md', () => {
  const glossary = parseSteGlossary(sampleGlossaryMd);
  const compliantDoc = [
    '# Quick Start',
    '',
    '## Setup',
    '',
    '1. Tap **Today** in the bottom bar.',
    '2. Link a local folder in Settings.',
    '',
    '## Overview',
    '',
    'YAPTO saves notes as `.md` and `.txt` files inside your folder.',
  ].join('\n');

  assert.deepEqual(checkSteMarkdown(compliantDoc, glossary, { filePath: 'Quick-Start.md' }), []);
  assert.deepEqual(
    checkSteMarkdown(sampleGlossaryMd, glossary, {
      filePath: 'Projects/STE-Glossary.md',
      isGlossary: true,
    }),
    []
  );
});
