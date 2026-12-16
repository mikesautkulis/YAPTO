import { DEFAULT_GITHUB_REPOSITORY } from './nativeRuntime';

export interface ResolvedGithubProjectInfo {
  url: string;
  repoSlug: string | null;
  source: 'build' | 'hosting' | 'guide' | 'fallback';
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

export function parseGithubRepoSlug(
  raw?: string
): { owner: string; repo: string; repoSlug: string } | null {
  const trimmed = (raw || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '');
  if (!trimmed.includes('/')) return null;

  const parts = trimmed.split('/').filter(Boolean);
  const owner = cleanSlugPart(parts[0]);
  const repo = cleanSlugPart(parts[1]);
  if (!isValidRepoPair(owner, repo)) return null;

  return {
    owner,
    repo,
    repoSlug: `${owner}/${repo}`,
  };
}

/**
 * Resolves the YAPTO GitHub project URL automatically from:
 * 1. Build-time repository (`VITE_GITHUB_REPOSITORY`, e.g. from GitHub Actions `github.repository`)
 * 2. Current GitHub Pages hosting URL (`<owner>.github.io/<repo>`)
 * 3. Saved Setup Guide repository (`owner` + `repo`)
 * 4. Fallback to `https://github.com`
 */
export function resolveGithubProjectInfo(
  buildRepoOverride?: string,
  locationOverride?: { hostname: string; pathname: string }
): ResolvedGithubProjectInfo {
  // 1. Build-time YAPTO repository (CI / VITE_GITHUB_REPOSITORY)
  const buildRepo = parseGithubRepoSlug(buildRepoOverride ?? DEFAULT_GITHUB_REPOSITORY);
  if (buildRepo) {
    return {
      url: `https://github.com/${buildRepo.repoSlug}`,
      repoSlug: buildRepo.repoSlug,
      source: 'build',
    };
  }

  // 2. GitHub Pages host inference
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

  // 3. Saved Setup Guide settings (if non-placeholder)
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

  // 4. Safe fallback
  return {
    url: 'https://github.com',
    repoSlug: null,
    source: 'fallback',
  };
}
