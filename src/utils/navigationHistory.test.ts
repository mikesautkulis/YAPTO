import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canStepNavigationHistory,
  createEmptyNavigationHistory,
  MAX_NAVIGATION_HISTORY,
  pushNavigationEntry,
  stepNavigationHistory,
} from './navigationHistory';

test('navigationHistory pushes entries, deduplicates repeats, and truncates forward stack on new navigation', () => {
  let state = createEmptyNavigationHistory();
  const valid = new Set(['a', 'b', 'c', 'd']);

  assert.equal(canStepNavigationHistory(state, 'back', valid), false);
  assert.equal(canStepNavigationHistory(state, 'forward', valid), false);

  state = pushNavigationEntry(state, { noteId: 'a' });
  state = pushNavigationEntry(state, { noteId: 'a' });
  assert.equal(state.entries.length, 1);

  state = pushNavigationEntry(state, { noteId: 'b', lineIndex: 12, headingSlug: 'goals' });
  state = pushNavigationEntry(state, { noteId: 'c' });
  assert.equal(state.index, 2);
  assert.equal(canStepNavigationHistory(state, 'back', valid), true);
  assert.equal(canStepNavigationHistory(state, 'forward', valid), false);

  const back1 = stepNavigationHistory(state, 'back', valid)!;
  assert.equal(back1.entry.noteId, 'b');
  assert.equal(back1.entry.lineIndex, 12);
  assert.equal(canStepNavigationHistory(back1.state, 'back', valid), true);
  assert.equal(canStepNavigationHistory(back1.state, 'forward', valid), true);

  const branched = pushNavigationEntry(back1.state, { noteId: 'd' });
  assert.deepEqual(
    branched.entries.map((e) => e.noteId),
    ['a', 'b', 'd']
  );
  assert.equal(canStepNavigationHistory(branched, 'forward', valid), false);
});

test('navigationHistory skips deleted note IDs and enforces max history size', () => {
  let state = createEmptyNavigationHistory();
  for (let i = 0; i < MAX_NAVIGATION_HISTORY + 10; i++) {
    state = pushNavigationEntry(state, { noteId: `note-${i}` });
  }
  assert.equal(state.entries.length, MAX_NAVIGATION_HISTORY);
  assert.equal(state.index, MAX_NAVIGATION_HISTORY - 1);

  const valid = new Set(['note-56', 'note-59']);
  const steppedBack = stepNavigationHistory(state, 'back', valid)!;
  assert.equal(steppedBack.entry.noteId, 'note-56');
  assert.equal(canStepNavigationHistory(steppedBack.state, 'back', valid), false);

  const steppedForward = stepNavigationHistory(steppedBack.state, 'forward', valid)!;
  assert.equal(steppedForward.entry.noteId, 'note-59');
});
