import test from 'node:test';
import assert from 'node:assert';
import {
  generateMockTodoContent,
  generateMockDailyNotesContent,
  benchmarkTodoParsingAndFiltering,
  benchmarkDailyNotesExtraction,
} from './performanceBenchmark';
import { createDefaultTodoFilter } from './todoFilter';

test('performance benchmark: 5000 todo tasks parsing and filtering', () => {
  const mockContent = generateMockTodoContent(5000);
  const filter = createDefaultTodoFilter(true);
  filter.priorityMode = 'specific';
  filter.priorities = ['A', 'B', 'C'];

  const result = benchmarkTodoParsingAndFiltering(mockContent, filter);

  assert.strictEqual(result.totalCount, 5000);
  assert.ok(result.matchedCount > 0);
  assert.ok(
    result.parseTimeMs < 500,
    `Parse time should be under 500ms for 5000 tasks, got ${result.parseTimeMs.toFixed(2)}ms`
  );
  assert.ok(
    result.filterTimeMs < 300,
    `Filter time should be under 300ms for 5000 tasks, got ${result.filterTimeMs.toFixed(2)}ms`
  );
});

test('performance benchmark: 365 daily notes sections extraction', () => {
  const mockNotes = generateMockDailyNotesContent(365);
  const result = benchmarkDailyNotesExtraction(mockNotes, {
    dailyNotesDateFormat: 'YYYY-MM-DD ddd',
  });

  assert.strictEqual(result.headingCount, 365);
  assert.ok(
    result.extractionTimeMs < 500,
    `Extraction time should be under 500ms for 365 sections, got ${result.extractionTimeMs.toFixed(2)}ms`
  );
});
