import test from 'node:test';
import assert from 'node:assert/strict';
import { getErrorMessage, getErrorName, withErrorName } from './errorUtils';

test('getErrorMessage extracts messages from Error instances, strings, and objects', () => {
  assert.equal(getErrorMessage(new Error('Disk full')), 'Disk full');
  assert.equal(getErrorMessage('Permission denied'), 'Permission denied');
  assert.equal(getErrorMessage({ message: 'Network timeout' }), 'Network timeout');
});

test('getErrorMessage falls back cleanly on blank or unknown values', () => {
  assert.equal(getErrorMessage(new Error('   ')), 'Unexpected error');
  assert.equal(getErrorMessage('   ', 'Custom fallback'), 'Custom fallback');
  assert.equal(getErrorMessage({ message: '' }, 'No details'), 'No details');
  assert.equal(getErrorMessage(null), 'Unexpected error');
  assert.equal(getErrorMessage(404, 'Request failed'), 'Request failed');
});

test('getErrorName reads error names safely across Error instances and plain objects', () => {
  assert.equal(getErrorName(new TypeError('Bad input')), 'TypeError');
  assert.equal(getErrorName({ name: 'AbortError' }), 'AbortError');
  assert.equal(getErrorName({ name: 123 }), undefined);
  assert.equal(getErrorName('boom'), undefined);
  assert.equal(getErrorName(undefined), undefined);
});

test('withErrorName assigns Error.name for both Error and non-Error values', () => {
  const original = new Error('Token expired');
  const tagged = withErrorName(original, 'AuthError');
  assert.equal(tagged, original);
  assert.equal(tagged.name, 'AuthError');
  assert.equal(tagged.message, 'Token expired');

  const wrappedString = withErrorName('Socket closed', 'NetworkError');
  assert.ok(wrappedString instanceof Error);
  assert.equal(wrappedString.name, 'NetworkError');
  assert.equal(wrappedString.message, 'Socket closed');

  const wrappedEmpty = withErrorName(null, 'StorageError', 'Could not read folder');
  assert.equal(wrappedEmpty.name, 'StorageError');
  assert.equal(wrappedEmpty.message, 'Could not read folder');
});
