import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMockTodoContent,
  generateMockDailyNotesContent,
  benchmarkTodoParsingAndFiltering,
  benchmarkTodoIncrementalEditorTransactions,
  benchmarkDailyNotesExtraction,
} from './performanceBenchmark';
import { createDefaultTodoFilter } from './todoFilter';
import { selectDailySectionsToFold } from './dailyNotes';

test('performance benchmark: 5000 todo tasks parsing, filtering, and incremental editor updates', () => {
  const mockContent = generateMockTodoContent(5000);
  const filter = createDefaultTodoFilter(true);
  filter.priorityMode = 'specific';
  filter.priorities = ['A', 'B', 'C'];

  const result = benchmarkTodoParsingAndFiltering(mockContent, filter);

  assert.equal(result.totalCount, 5000);
  assert.ok(result.matchedCount > 0);
  assert.ok(
    result.parseTimeMs < 500,
    `Parse time should be under 500ms for 5000 tasks, got ${result.parseTimeMs.toFixed(2)}ms`
  );
  assert.ok(
    result.filterTimeMs < 300,
    `Filter time should be under 300ms for 5000 tasks, got ${result.filterTimeMs.toFixed(2)}ms`
  );

  const editorPerf = benchmarkTodoIncrementalEditorTransactions(mockContent);
  assert.ok(
    editorPerf.focusToggleMs < 50,
    `Focus toggle should stay incremental under 50ms for 5000 lines, got ${editorPerf.focusToggleMs.toFixed(2)}ms`
  );
  assert.ok(
    editorPerf.singleCharEditMs < 50,
    `Single-char edit should stay incremental under 50ms for 5000 lines, got ${editorPerf.singleCharEditMs.toFixed(2)}ms`
  );
});

test('performance benchmark: 365 daily notes sections extraction, shared cache progress, and historical folding', () => {
  const mockNotes = generateMockDailyNotesContent(365);
  const result = benchmarkDailyNotesExtraction(mockNotes, {
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
  });

  assert.equal(result.headingCount, 365);
  assert.ok(
    result.extractionTimeMs < 500,
    `Extraction time should be under 500ms for 365 sections, got ${result.extractionTimeMs.toFixed(2)}ms`
  );
  assert.ok(
    result.cachedProgressTimeMs < 150,
    `Progress computation reusing analysis cache should be under 150ms, got ${result.cachedProgressTimeMs.toFixed(2)}ms`
  );

  const foldTargets = selectDailySectionsToFold(
    mockNotes,
    { dailyNotesDateFormat: 'YYYY-MM-DD ddd' },
    {
      collapseEmpty: false,
      historicalOlderThanDays: 14,
      minHeadingsForHistoricalFold: 14,
      referenceDate: new Date(2025, 11, 31, 12, 0, 0),
    }
  );
  assert.equal(foldTargets.length, 350);
  assert.ok(foldTargets.every((t) => t.reason === 'historical'));
});
