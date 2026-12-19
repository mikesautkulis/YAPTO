import test from 'node:test';
import assert from 'node:assert/strict';
import { GitHubSyncService } from './githubSyncService';

test('GitHubSyncService.listFiles throws instead of substituting empty content when a blob fetch fails', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevFetch = globalThis.fetch;

  const store = new Map<string, string>([['yapto_apk_github_token', 'test-token']]);
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    },
  });

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('/branches/')) {
      return new Response(
        JSON.stringify({
          commit: {
            sha: 'commit-1',
            commit: { committer: { date: '2026-12-18T12:00:00Z' } },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/git/trees/')) {
      return new Response(
        JSON.stringify({
          tree: [{ path: 'notes.txt', type: 'blob', sha: 'blob-1', size: 12 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ message: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => GitHubSyncService.listFiles('owner/repo', 'main'),
      /Unable to read "notes\.txt" from GitHub \(500\)/
    );
  } finally {
    globalThis.fetch = prevFetch;
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }
  }
});
