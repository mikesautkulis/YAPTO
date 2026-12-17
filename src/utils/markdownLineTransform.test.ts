import test from 'node:test';
import assert from 'node:assert/strict';
import { setHeadingLevelTransform, toggleLinePrefixTransform } from './markdownLineTransform';

test('toggleLinePrefixTransform converts checkbox lines cleanly to plain bullets without stranding brackets', () => {
  const unchecked = toggleLinePrefixTransform('- [ ] Draft notes', '- ');
  assert.equal(unchecked.newText, '- Draft notes');
  assert.equal(unchecked.mapOffset(6), 2);
  assert.equal(unchecked.mapOffset(11), 7);

  const indentedDone = toggleLinePrefixTransform('  - [x] Finished step', '- ');
  assert.equal(indentedDone.newText, '  - Finished step');
  assert.equal(indentedDone.mapOffset(8), 4);
  assert.equal(indentedDone.mapOffset(16), 12);

  const starInProgress = toggleLinePrefixTransform('* [/] Working on it', '- ');
  assert.equal(starInProgress.newText, '- Working on it');

  const numberedDeferred = toggleLinePrefixTransform('1. [>] Next week', '- ');
  assert.equal(numberedDeferred.newText, '- Next week');

  const emptyTask = toggleLinePrefixTransform('  - [ ] ', '- ');
  assert.equal(emptyTask.newText, '  - ');
  assert.equal(emptyTask.mapOffset(8), 4);

  // Clicking bullet a second time on a plain bullet still toggles the bullet off
  const toggledOff = toggleLinePrefixTransform(unchecked.newText, '- ');
  assert.equal(toggledOff.newText, 'Draft notes');
});

test('toggleLinePrefixTransform replaces checkbox prefixes cleanly for numbered, quote, and heading prefixes', () => {
  const toNumbered = toggleLinePrefixTransform('  - [ ] First item', '1. ');
  assert.equal(toNumbered.newText, '  1. First item');
  assert.equal(toNumbered.mapOffset(8), 5);

  const toNumberedIndex = toggleLinePrefixTransform('- [x] Second item', '1. ', {
    numberedMarker: '2. ',
  });
  assert.equal(toNumberedIndex.newText, '2. Second item');

  const orderedCheckboxToNumbered = toggleLinePrefixTransform('1. [ ] Ordered task', '1. ');
  assert.equal(orderedCheckboxToNumbered.newText, '1. Ordered task');

  const toQuote = toggleLinePrefixTransform('- [<] Scheduled thought', '> ');
  assert.equal(toQuote.newText, '> Scheduled thought');

  const toHeading = toggleLinePrefixTransform('- [-] Cancelled item', '# ');
  assert.equal(toHeading.newText, '# Cancelled item');
});

test('setHeadingLevelTransform replaces checkbox prefix when applying a heading level and ignores Clear on checkboxes', () => {
  const promoted = setHeadingLevelTransform('- [ ] Section Title', 2);
  assert.equal(promoted.newText, '## Section Title');

  const cleared = setHeadingLevelTransform('- [ ] Keep task', 0);
  assert.equal(cleared.newText, '- [ ] Keep task');
});
