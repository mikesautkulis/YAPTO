import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAFE_DRAWER_EDGE_MAX_PX,
  SAFE_DRAWER_EDGE_MIN_PX,
  addDaysToIsoDate,
  cycleTodoLinePriority,
  deferTodoLineToDate,
  isWithinSafeDrawerEdgeZone,
  resolveSwipeTabTarget,
} from './mobileGestures';
import { BottomNavActionId, HelperBarItemConfig } from '../types';

const DEFAULT_NAV: HelperBarItemConfig<BottomNavActionId>[] = [
  { id: 'today', visible: true },
  { id: 'todo', visible: true },
  { id: 'done', visible: false },
  { id: 'daily-notes', visible: true },
  { id: 'files', visible: true },
  { id: 'quickAdd', visible: true },
];

test('isWithinSafeDrawerEdgeZone excludes Android edge-back zone and accepts inner band', () => {
  assert.equal(isWithinSafeDrawerEdgeZone(0), false);
  assert.equal(isWithinSafeDrawerEdgeZone(12), false);
  assert.equal(isWithinSafeDrawerEdgeZone(SAFE_DRAWER_EDGE_MIN_PX - 1), false);

  assert.equal(isWithinSafeDrawerEdgeZone(SAFE_DRAWER_EDGE_MIN_PX), true);
  assert.equal(isWithinSafeDrawerEdgeZone(48), true);
  assert.equal(isWithinSafeDrawerEdgeZone(SAFE_DRAWER_EDGE_MAX_PX), true);
  assert.equal(isWithinSafeDrawerEdgeZone(SAFE_DRAWER_EDGE_MAX_PX + 1), false);

  const frameLeft = 320;
  assert.equal(isWithinSafeDrawerEdgeZone(frameLeft + 16, frameLeft), false);
  assert.equal(isWithinSafeDrawerEdgeZone(frameLeft + 44, frameLeft), true);
  assert.equal(isWithinSafeDrawerEdgeZone(frameLeft + 120, frameLeft), false);
});

test('resolveSwipeTabTarget steps through visible bottom-bar views and respects settings boundary', () => {
  assert.equal(resolveSwipeTabTarget('today', 'prev', DEFAULT_NAV), null);
  assert.equal(resolveSwipeTabTarget('today', 'next', DEFAULT_NAV), 'todo');
  assert.equal(resolveSwipeTabTarget('todo', 'next', DEFAULT_NAV), 'daily-notes');
  assert.equal(resolveSwipeTabTarget('daily-notes', 'next', DEFAULT_NAV), 'files');
  assert.equal(resolveSwipeTabTarget('files', 'next', DEFAULT_NAV), null);
  assert.equal(resolveSwipeTabTarget('files', 'prev', DEFAULT_NAV), 'daily-notes');

  assert.equal(resolveSwipeTabTarget('editor', 'prev', DEFAULT_NAV), 'daily-notes');
  assert.equal(resolveSwipeTabTarget('editor', 'next', DEFAULT_NAV), null);
  assert.equal(resolveSwipeTabTarget('settings', 'next', DEFAULT_NAV), null);
  assert.equal(resolveSwipeTabTarget('settings', 'prev', DEFAULT_NAV), null);

  const withDone: HelperBarItemConfig<BottomNavActionId>[] = DEFAULT_NAV.map((item) =>
    item.id === 'done' ? { ...item, visible: true } : item
  );
  assert.equal(resolveSwipeTabTarget('todo', 'next', withDone), 'done');
  assert.equal(resolveSwipeTabTarget('done', 'next', withDone), 'daily-notes');
});

test('task row swipe mutations update due dates, calendar arithmetic, and priorities cleanly', () => {
  assert.equal(addDaysToIsoDate('2026-03-31', 1), '2026-04-01');
  assert.equal(addDaysToIsoDate('2026-12-31', 1), '2027-01-01');

  assert.equal(
    deferTodoLineToDate('(A) 2026-05-01 Pay rent @bills +Home due:2026-05-01', '2026-05-02'),
    '(A) 2026-05-01 Pay rent @bills +Home due:2026-05-02'
  );
  assert.equal(
    deferTodoLineToDate('x 2026-05-01 Already done', '2026-05-02'),
    'x 2026-05-01 Already done'
  );

  const first = cycleTodoLinePriority('2026-05-01 Review draft +work');
  assert.deepEqual(first, {
    updatedLine: '(A) 2026-05-01 Review draft +work',
    nextPriority: 'A',
  });

  const second = cycleTodoLinePriority(first.updatedLine);
  assert.deepEqual(second, {
    updatedLine: '(B) 2026-05-01 Review draft +work',
    nextPriority: 'B',
  });

  const third = cycleTodoLinePriority(second.updatedLine);
  assert.deepEqual(third, {
    updatedLine: '(C) 2026-05-01 Review draft +work',
    nextPriority: 'C',
  });

  const fourth = cycleTodoLinePriority(third.updatedLine);
  assert.deepEqual(fourth, {
    updatedLine: '2026-05-01 Review draft +work',
    nextPriority: '',
  });
});
