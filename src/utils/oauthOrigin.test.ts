import assert from 'node:assert/strict';
import test from 'node:test';
import { isTrustedOAuthOrigin } from './oauthOrigin';

test('isTrustedOAuthOrigin allows exact match against current app origin', () => {
  assert.equal(isTrustedOAuthOrigin('https://app.example.com', 'https://app.example.com'), true);
  assert.equal(isTrustedOAuthOrigin('http://localhost:3000', 'http://localhost:3000'), true);
});

test('isTrustedOAuthOrigin rejects suffix and substring spoofing attempts', () => {
  assert.equal(isTrustedOAuthOrigin('https://evil.run.app', 'https://my-app.run.app'), false);
  assert.equal(isTrustedOAuthOrigin('https://localhost.evil.com', 'http://localhost:3000'), false);
  assert.equal(isTrustedOAuthOrigin('http://localhost:9999', 'http://localhost:3000'), false);
  assert.equal(isTrustedOAuthOrigin('http://app.example.com', 'https://app.example.com'), false);
});

test('isTrustedOAuthOrigin rejects null, empty, and malformed origins', () => {
  assert.equal(isTrustedOAuthOrigin('', 'https://app.example.com'), false);
  assert.equal(isTrustedOAuthOrigin('null', 'https://app.example.com'), false);
  assert.equal(isTrustedOAuthOrigin('not-a-url', 'https://app.example.com'), false);
  assert.equal(isTrustedOAuthOrigin('https://app.example.com', 'not-a-url'), false);
});

test('isTrustedOAuthOrigin supports explicitly allowlisted origins only', () => {
  assert.equal(
    isTrustedOAuthOrigin('https://preview.example.com', 'https://app.example.com', [
      'https://preview.example.com/callback',
      'bad-entry',
    ]),
    true
  );
  assert.equal(
    isTrustedOAuthOrigin('https://other.example.com', 'https://app.example.com', [
      'https://preview.example.com',
    ]),
    false
  );
});
