import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNaturalLanguageTodoDates } from './naturalLanguageDates.ts';
import { insertTodoTask } from './quickAddService.ts';

// Reference date: Thursday, December 31, 2026
const REF_DATE = new Date(2026, 11, 31, 10, 30, 0);

test('parseNaturalLanguageTodoDates resolves bare phrases to due: in canonical todo.txt order', () => {
  const res1 = parseNaturalLanguageTodoDates('Submit report tomorrow @work +ops', REF_DATE);
  assert.equal(res1.dueDate, '2027-01-01');
  assert.equal(res1.thresholdDate, null);
  assert.equal(res1.resolvedLine, 'Submit report @work +ops due:2027-01-01');

  const res2 = parseNaturalLanguageTodoDates('(A) Pay rent in 3d +home', REF_DATE);
  assert.equal(res2.dueDate, '2027-01-03');
  assert.equal(res2.resolvedLine, '(A) Pay rent +home due:2027-01-03');

  const res3 = parseNaturalLanguageTodoDates('Prep slides next mon @office', REF_DATE);
  assert.equal(res3.dueDate, '2027-01-04');
  assert.equal(res3.resolvedLine, 'Prep slides @office due:2027-01-04');
});

test('parseNaturalLanguageTodoDates resolves start-prefixed phrases to t: alongside due phrases', () => {
  const res = parseNaturalLanguageTodoDates(
    'Prepare tax filing start today due jan 15 @finance +taxes',
    REF_DATE
  );
  assert.equal(res.thresholdDate, '2026-12-31');
  assert.equal(res.dueDate, '2027-01-15');
  assert.equal(res.resolvedLine, 'Prepare tax filing @finance +taxes due:2027-01-15 t:2026-12-31');

  const shorthand = parseNaturalLanguageTodoDates('Draft outline t:tomorrow', REF_DATE);
  assert.equal(shorthand.thresholdDate, '2027-01-01');
  assert.equal(shorthand.resolvedLine, 'Draft outline t:2027-01-01');
});

test('parseNaturalLanguageTodoDates supports duration units, end of month, and year rollovers', () => {
  const twoWeeks = parseNaturalLanguageTodoDates('Renew cert in 2 weeks', REF_DATE);
  assert.equal(twoWeeks.dueDate, '2027-01-14');

  const oneMonthClamped = parseNaturalLanguageTodoDates(
    'Audit billing in 1 month',
    new Date(2026, 0, 31, 9, 0, 0)
  );
  assert.equal(oneMonthClamped.dueDate, '2026-02-28');

  const eom = parseNaturalLanguageTodoDates('Close ledger eom', new Date(2026, 1, 10, 9, 0, 0));
  assert.equal(eom.dueDate, '2026-02-28');

  const rolledYear = parseNaturalLanguageTodoDates('Book dentist mar 5', REF_DATE);
  assert.equal(rolledYear.dueDate, '2027-03-05');
});

test('parseNaturalLanguageTodoDates protects @contexts, +projects, quotes, ambiguous words, and explicit ISO dates', () => {
  const tagsAndQuotes = parseNaturalLanguageTodoDates(
    'Read "Tomorrow Never Dies" @Monday +1d +today https://example.com/friday',
    REF_DATE
  );
  assert.equal(tagsAndQuotes.changed, false);
  assert.equal(tagsAndQuotes.dueDate, null);

  const ambiguousLowercase = parseNaturalLanguageTodoDates('Cat sat in the sun on box', REF_DATE);
  assert.equal(ambiguousLowercase.changed, false);

  const explicitIsoKept = parseNaturalLanguageTodoDates(
    'Call Sam tomorrow due:2027-02-01',
    REF_DATE
  );
  assert.equal(explicitIsoKept.changed, false);

  const bareKeywordOnly = parseNaturalLanguageTodoDates('tomorrow', REF_DATE);
  assert.equal(bareKeywordOnly.changed, false);
  assert.equal(bareKeywordOnly.resolvedLine, 'tomorrow');
});

test('insertTodoTask converts natural dates when enabled and honors literal opt-out', () => {
  const parsedInsert = insertTodoTask('', '(B) File expenses next mon +ops', 'top', {
    parseNaturalDates: true,
    referenceDate: REF_DATE,
  });
  assert.equal(parsedInsert, '(B) 2026-12-31 File expenses +ops due:2027-01-04\n');

  const literalInsert = insertTodoTask('', '(B) File expenses next mon +ops', 'top', {
    parseNaturalDates: false,
    referenceDate: REF_DATE,
  });
  assert.equal(literalInsert, '(B) 2026-12-31 File expenses next mon +ops\n');
});
