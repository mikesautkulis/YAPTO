export interface ResolvedGithubProjectInfo {
  url: string;
  repoSlug: string | null;
  source: 'sync' | 'guide' | 'hosting' | 'fallback';
}

const SETUP_GUIDE_STORAGE_KEY = 'yapto_setup_guide_v1';

function cleanSlugPart(val: string | undefined): string {
  return (val || '').trim().replace(/^\/+|\/+$/g, '');
}

function isValidRepoPair(owner: string, repo: string): boolean {
  if (!owner || !repo) return false;
  if (owner.toLowerCase() === 'username') return false;
  return /^[A-Za-z0-9_.-]+$/.test(owner) && /^[A-Za-z0-9_.-]+$/.test(repo);
}

/**
 * Resolves the YAPTO GitHub project URL automatically from:
 * 1. Connected GitHub sync repository (`owner/repo`)
 * 2. Saved Setup Guide repository (`owner` + `repo`)
 * 3. Current GitHub Pages hosting URL (`<owner>.github.io/<repo>`)
 * 4. Fallback to `https://github.com`
 */
export function resolveGithubProjectInfo(
  syncRepo?: string,
  locationOverride?: { hostname: string; pathname: string }
): ResolvedGithubProjectInfo {
  // 1. Connected / configured GitHub sync repo
  const trimmedSync = (syncRepo || '').trim();
  if (trimmedSync.includes('/')) {
    const parts = trimmedSync.split('/');
    const owner = cleanSlugPart(parts[0]);
    const repo = cleanSlugPart(parts[1]);
    if (isValidRepoPair(owner, repo)) {
      const repoSlug = `${owner}/${repo}`;
      return {
        url: `https://github.com/${repoSlug}`,
        repoSlug,
        source: 'sync',
      };
    }
  }

  // 2. Saved Env & Publish Guide settings (if non-placeholder)
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(SETUP_GUIDE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { owner?: string; repo?: string };
        const owner = cleanSlugPart(parsed.owner);
        const repo = cleanSlugPart(parsed.repo);
        if (isValidRepoPair(owner, repo)) {
          const repoSlug = `${owner}/${repo}`;
          return {
            url: `https://github.com/${repoSlug}`,
            repoSlug,
            source: 'guide',
          };
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  // 3. GitHub Pages host inference
  const loc =
    locationOverride ??
    (typeof window !== 'undefined'
      ? { hostname: window.location.hostname, pathname: window.location.pathname }
      : null);

  if (loc && loc.hostname.toLowerCase().endsWith('.github.io')) {
    const owner = cleanSlugPart(loc.hostname.replace(/\.github\.io$/i, ''));
    const firstSeg = cleanSlugPart(loc.pathname.split('/').filter(Boolean)[0]);
    const repo = firstSeg || cleanSlugPart(loc.hostname);
    if (isValidRepoPair(owner, repo)) {
      const repoSlug = `${owner}/${repo}`;
      return {
        url: `https://github.com/${repoSlug}`,
        repoSlug,
        source: 'hosting',
      };
    }
  }

  // 4. Safe fallback
  return {
    url: 'https://github.com',
    repoSlug: null,
    source: 'fallback',
  };
}
