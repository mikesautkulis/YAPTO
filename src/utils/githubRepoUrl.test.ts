import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGithubRepoSlug, resolveGithubProjectInfo } from './githubRepoUrl';

test('parseGithubRepoSlug normalizes owner/repo strings and rejects placeholders', () => {
  assert.deepEqual(parseGithubRepoSlug('AcmeOrg/yapto-notes'), {
    owner: 'AcmeOrg',
    repo: 'yapto-notes',
    repoSlug: 'AcmeOrg/yapto-notes',
  });
  assert.deepEqual(parseGithubRepoSlug('https://github.com/AcmeOrg/yapto-notes.git'), {
    owner: 'AcmeOrg',
    repo: 'yapto-notes',
    repoSlug: 'AcmeOrg/yapto-notes',
  });
  assert.equal(parseGithubRepoSlug('username/yapto'), null);
  assert.equal(parseGithubRepoSlug('invalid-slug'), null);
});

test('resolveGithubProjectInfo prioritizes build-time repository even on localhost APK origin', () => {
  const resolved = resolveGithubProjectInfo('AcmeOrg/yapto-notes', {
    hostname: 'localhost',
    pathname: '/',
  });
  assert.deepEqual(resolved, {
    url: 'https://github.com/AcmeOrg/yapto-notes',
    repoSlug: 'AcmeOrg/yapto-notes',
    source: 'build',
  });
});

test('resolveGithubProjectInfo infers GitHub Pages project URL when build repo is unset', () => {
  const resolved = resolveGithubProjectInfo('', {
    hostname: 'janedev.github.io',
    pathname: '/yapto/',
  });
  assert.deepEqual(resolved, {
    url: 'https://github.com/janedev/yapto',
    repoSlug: 'janedev/yapto',
    source: 'hosting',
  });
});

test('resolveGithubProjectInfo falls back safely on non-GitHub localhost without build repo', () => {
  const resolved = resolveGithubProjectInfo('', {
    hostname: 'localhost',
    pathname: '/',
  });
  assert.deepEqual(resolved, {
    url: 'https://github.com',
    repoSlug: null,
    source: 'fallback',
  });
});

test('CI workflows inject github.repository into VITE_GITHUB_REPOSITORY during web builds', () => {
  const apkWorkflow = fs.readFileSync(
    path.join(process.cwd(), '.github', 'workflows', 'android-apk.yml'),
    'utf8'
  );
  const pagesWorkflow = fs.readFileSync(
    path.join(process.cwd(), '.github', 'workflows', 'deploy-pages.yml'),
    'utf8'
  );

  assert.match(apkWorkflow, /VITE_GITHUB_REPOSITORY:\s*\$\{\{\s*github\.repository\s*\}\}/);
  assert.match(pagesWorkflow, /VITE_GITHUB_REPOSITORY:\s*\$\{\{\s*github\.repository\s*\}\}/);
});
