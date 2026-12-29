export {
  DAILY_TEMPLATE_PRESETS,
  type DailyDateHeading,
  type DailyHeadingProgress,
  clearDailyNotesCaches,
  extractDailyDateHeadings,
  getIndentWidth,
} from './dailyNotesCore/analysis';

export {
  type RolloverAncestorHeader,
  type RolloverOutcomeCounts,
  type SelectedDailyTaskItem,
  extractSelectedDailyTasksWithDates,
  formatRolloverOutcomeMessage,
  isIsoDateWithinRolloverLookback,
  normalizeRolloverLookbackDays,
  resolveRolloverCutoffIsoDate,
} from './dailyNotesCore/rollover';

export {
  buildDailyTemplateBody,
  ensureDailyHeadingForDate,
  findDailyHeadingForIsoDate,
  findTodayDailyHeading,
} from './dailyNotesCore/headings';

export {
  type DailySectionFoldTarget,
  type EmptyDailySection,
  computeDailyDateHeadingProgress,
  findEmptyDailySections,
  purgeEmptyDailySections,
  selectDailySectionsToFold,
} from './dailyNotesCore/sections';

export {
  type BatchUpdatePreviousDayResult,
  type PreviousDayOpenItem,
  type PreviousDayOpenMarker,
  type PreviousDayTargetStatus,
  type ReviewableDailyItem,
  type ReviewableDailyMarker,
  type UpdatePreviousDayItemStatusResult,
  batchUpdatePreviousDayItemStatus,
  extractPreviousDayOpenItems,
  extractReviewableDailyItems,
  markDailyLinesScheduled,
  setDailyCheckboxLineMarkerInContent,
  toggleDailyCheckboxLineAdmonitionInContent,
  updatePreviousDayItemStatus,
} from './dailyNotesCore/review';
