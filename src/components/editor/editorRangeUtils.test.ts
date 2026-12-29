import test from 'node:test';
import assert from 'node:assert/strict';
import { clampDocRange, computeSmartEnterAction, isRangeVisible } from './editorRangeUtils';

test('isRangeVisible detects overlapping and boundary-touching ranges', () => {
  const visible = [
    { from: 10, to: 40 },
    { from: 100, to: 150 },
  ];
  assert.equal(isRangeVisible(5, 9, visible), false);
  assert.equal(isRangeVisible(5, 10, visible), true);
  assert.equal(isRangeVisible(20, 30, visible), true);
  assert.equal(isRangeVisible(41, 99, visible), false);
  assert.equal(isRangeVisible(150, 200, visible), true);
  assert.equal(isRangeVisible(0, 10, []), false);
});

test('clampDocRange bounds negative, inverted, and out-of-range offsets', () => {
  assert.deepEqual(clampDocRange(-5, 12, 50), { from: 0, to: 12 });
  assert.deepEqual(clampDocRange(20, 10, 50), { from: 20, to: 20 });
  assert.deepEqual(clampDocRange(45, 90, 50), { from: 45, to: 50 });
  assert.deepEqual(clampDocRange(10, 20, -3), { from: 0, to: 0 });
});

test('computeSmartEnterAction continues checklists and increments ordered checklists', () => {
  assert.deepEqual(computeSmartEnterAction('  - [x] Ship release', 12), {
    type: 'continue',
    nextPrefix: '  - [ ] ',
  });
  assert.deepEqual(computeSmartEnterAction('2. [>] Follow up', 10), {
    type: 'continue',
    nextPrefix: '3. [ ] ',
  });
  assert.deepEqual(computeSmartEnterAction('- [ ]   ', 8), {
    type: 'clear-line',
  });
  assert.equal(computeSmartEnterAction('- [ ] Task', 2), null);
});

test('computeSmartEnterAction handles ordered lists, bullets, blockquotes, and plain prose', () => {
  assert.deepEqual(computeSmartEnterAction('  4) Step four', 14), {
    type: 'continue',
    nextPrefix: '  5) ',
  });
  assert.deepEqual(computeSmartEnterAction('* Bullet item', 13), {
    type: 'continue',
    nextPrefix: '* ',
  });
  assert.deepEqual(computeSmartEnterAction('  > Quote line', 14), {
    type: 'continue',
    nextPrefix: '  > ',
  });
  assert.deepEqual(computeSmartEnterAction('1. ', 3), { type: 'clear-line' });
  assert.deepEqual(computeSmartEnterAction('- ', 2), { type: 'clear-line' });
  assert.deepEqual(computeSmartEnterAction('> ', 2), { type: 'clear-line' });
  assert.equal(computeSmartEnterAction('Plain paragraph text', 10), null);
});
