import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const GITHUB_COOKIE_NAME = 'yapto_gh_sid';
const DROPBOX_COOKIE_NAME = 'yapto_dbx_sid';
const SUPPORTED_NOTE_EXT = /\.(md|markdown|mdown|mkd|txt)$/i;

interface GitHubSessionData {
  accessToken: string;
  login: string;
  email: string;
  avatarUrl?: string;
  createdAt: number;
}

interface DropboxSessionData {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  accountId: string;
  accountName: string;
  email: string;
  createdAt: number;
}

const githubSessions = new Map<string, GitHubSessionData>();
const dropboxSessions = new Map<string, DropboxSessionData>();
const oauthStates = new Map<string, { createdAt: number; redirectUri: string }>();
const dropboxOauthStates = new Map<string, { createdAt: number; redirectUri: string }>();

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function getSession(req: Request): { sid: string; session: GitHubSessionData } | null {
  const cookies = parseCookies(req);
  const sid = cookies[GITHUB_COOKIE_NAME];
  if (!sid) return null;
  const session = githubSessions.get(sid);
  if (!session) return null;
  return { sid, session };
}

function getCallbackUri(req: Request): string {
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrl && !appUrl.includes('MY_APP_URL')) {
    return `${appUrl}/auth/callback`;
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}/auth/callback`;
}

function isGitHubConfigured(): boolean {
  const id = (process.env.GITHUB_CLIENT_ID || '').trim();
  const secret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
  return Boolean(id && secret);
}

function getDropboxSession(req: Request): { sid: string; session: DropboxSessionData } | null {
  const cookies = parseCookies(req);
  const sid = cookies[DROPBOX_COOKIE_NAME];
  if (!sid) return null;
  const session = dropboxSessions.get(sid);
  if (!session) return null;
  return { sid, session };
}

function getDropboxCallbackUri(req: Request): string {
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrl && !appUrl.includes('MY_APP_URL')) {
    return `${appUrl}/auth/dropbox/callback`;
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}/auth/dropbox/callback`;
}

function isDropboxConfigured(): boolean {
  const id = (process.env.DROPBOX_CLIENT_ID || '').trim();
  const secret = (process.env.DROPBOX_CLIENT_SECRET || '').trim();
  return Boolean(id && secret);
}

function encodeDropboxApiArg(arg: unknown): string {
  return JSON.stringify(arg).replace(
    /[\u007f-\uffff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

function normalizeDropboxBaseFolder(folder: string): string {
  const trimmed = folder.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '/') return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

async function ensureFreshDropboxToken(
  sid: string,
  session: DropboxSessionData
): Promise<string | null> {
  if (
    session.refreshToken &&
    session.expiresAt &&
    Date.now() >= session.expiresAt - 60_000 &&
    isDropboxConfigured()
  ) {
    try {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
        client_id: process.env.DROPBOX_CLIENT_ID!.trim(),
        client_secret: process.env.DROPBOX_CLIENT_SECRET!.trim(),
      });
      const refreshRes = await fetch('https://api.dropboxapi.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as {
          access_token?: string;
          expires_in?: number;
        };
        if (refreshed.access_token) {
          session.accessToken = refreshed.access_token;
          if (refreshed.expires_in) {
            session.expiresAt = Date.now() + refreshed.expires_in * 1000;
          }
          dropboxSessions.set(sid, session);
          return session.accessToken;
        }
      }
      dropboxSessions.delete(sid);
      return null;
    } catch {
      return null;
    }
  }
  return session.accessToken;
}

async function githubApiFetch(
  endpoint: string,
  token: string,
  init?: RequestInit
): Promise<globalThis.Response> {
  return fetch(`https://api.github.com${endpoint}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'YAPTO-Notes-App',
      ...(init?.headers || {}),
    },
  });
}

const FALLBACK_APP_README = `# Yet Another PlainText Organizer (YAPTO)

<p align="left">
  <img src="public/yapto-icon.svg" alt="Yet Another PlainText Organizer (YAPTO) icon" width="48" height="48" />
</p>

> **AI Summary** — Generated overview of **Yet Another PlainText Organizer (YAPTO)**, highlighting its updated plain-text notebook features, customization options, cloud synchronization, and day-to-day workflows.

Yet Another PlainText Organizer (YAPTO) is an offline-first plain-text Markdown notebook, Daily Notes journal, and \`todo.txt\` task organizer built for Android-style mobile ergonomics and desktop split-pane productivity. Everything is stored in open, portable \`.md\` and \`.txt\` files with optional two-way sync across Google Drive, Dropbox, and GitHub.

## Feature Overview

- **CodeMirror 6 Markdown Editor**: Syntax highlighting, smart list continuation, cursor-preserving line transforms, Find & Replace, Prettier formatting, and \`markdownlint\` diagnostics with one-tap \`Fix\`.
- **Wiki-Links & Tags**: \`[[Note]]\` / \`[Title](path.md)\` linking, backlinks panel, and hierarchical \`#tags\` navigation.
- **Daily Notes & \`todo.txt\`**: Rolling journal headings, custom templates, task rollover, priorities, \`due:\`/\`t:\` dates, \`rec:\` recurrence, hidden/cancelled filters, and \`done.txt\` archiving.
- **Cloud Sync & Portability**: Two-way sync across Google Drive, Dropbox, and GitHub alongside HTML, PDF, \`.zip\`, and \`.json\` backup exports.

---

*This document is an AI Summary of Yet Another PlainText Organizer (YAPTO).*
`;

const FALLBACK_BRAND_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
  <rect width="24" height="24" rx="6" fill="#121316" />
  <path
    d="M9.25 6.75H6.75V17.25H9.25"
    stroke="#e2e8f0"
    stroke-width="2.1"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <path
    d="M14.75 6.75H17.25V17.25H14.75"
    stroke="#e2e8f0"
    stroke-width="2.1"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <line
    x1="12"
    y1="7"
    x2="12"
    y2="17"
    stroke="#38bdf8"
    stroke-width="2.4"
    stroke-linecap="round"
  />
</svg>
`;

function getBrandedReadmeContent(): string {
  try {
    const readmePath = path.join(__dirname, 'README.md');
    if (fs.existsSync(readmePath)) {
      const raw = fs.readFileSync(readmePath, 'utf8').trim();
      if (raw) {
        return `${raw}\n`;
      }
    }
  } catch {
    // Use fallback summary if local README.md cannot be read
  }
  return `${FALLBACK_APP_README.trim()}\n`;
}

function getBrandIconSvgContent(): string {
  try {
    const iconPath = path.join(__dirname, 'public', 'yapto-icon.svg');
    if (fs.existsSync(iconPath)) {
      const raw = fs.readFileSync(iconPath, 'utf8').trim();
      if (raw) {
        return `${raw}\n`;
      }
    }
  } catch {
    // Use fallback SVG if public/yapto-icon.svg cannot be read
  }
  return FALLBACK_BRAND_ICON_SVG;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // GitHub OAuth configuration status
  app.get('/api/auth/github/status', (req: Request, res: Response) => {
    const cookiesSession = getSession(req);
    const callbackUrl = getCallbackUri(req);
    res.json({
      configured: isGitHubConfigured(),
      connected: Boolean(cookiesSession),
      login: cookiesSession?.session.login,
      email: cookiesSession?.session.email,
      avatarUrl: cookiesSession?.session.avatarUrl,
      callbackUrl,
    });
  });

  // Construct direct GitHub OAuth authorization URL for popup window
  app.get('/api/auth/github/url', (req: Request, res: Response) => {
    if (!isGitHubConfigured()) {
      res.status(400).json({
        error:
          'GitHub OAuth credentials (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET) are not configured on the server.',
        callbackUrl: getCallbackUri(req),
      });
      return;
    }

    const clientId = process.env.GITHUB_CLIENT_ID!.trim();
    const redirectUri = getCallbackUri(req);
    const state = crypto.randomBytes(24).toString('hex');
    oauthStates.set(state, { createdAt: Date.now(), redirectUri });

    // Clean stale states older than 10 minutes
    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [key, entry] of oauthStates.entries()) {
      if (entry.createdAt < cutoff) oauthStates.delete(key);
    }

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'repo read:user user:email',
      state,
    });

    res.json({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
      redirectUri,
    });
  });

  // OAuth callback handler (supports both /auth/callback and /auth/callback/)
  const handleOAuthCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError =
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : typeof req.query.error === 'string'
          ? req.query.error
          : '';

    const sendPopupError = (message: string) => {
      const safe = JSON.stringify(message);
      res.status(400).send(`<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;padding:24px;">
<script>
  if (window.opener) {
    window.opener.postMessage({ type: 'GITHUB_OAUTH_ERROR', error: ${safe} }, '*');
  }
</script>
<h3>GitHub Connection Failed</h3>
<p>${message.replace(/</g, '&lt;')}</p>
</body></html>`);
    };

    if (oauthError) {
      sendPopupError(oauthError);
      return;
    }

    if (!code || !state) {
      sendPopupError('Missing authorization code or state parameter.');
      return;
    }

    const storedState = oauthStates.get(state);
    oauthStates.delete(state);
    if (!storedState) {
      sendPopupError('OAuth state mismatch or session expired. Please try connecting again.');
      return;
    }

    if (!isGitHubConfigured()) {
      sendPopupError('Server GitHub OAuth credentials are missing.');
      return;
    }

    try {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID!.trim(),
          client_secret: process.env.GITHUB_CLIENT_SECRET!.trim(),
          code,
          redirect_uri: storedState.redirectUri,
        }),
      });

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenRes.ok || !tokenJson.access_token) {
        sendPopupError(
          tokenJson.error_description || tokenJson.error || 'Failed to obtain GitHub access token.'
        );
        return;
      }

      const accessToken = tokenJson.access_token;
      const userRes = await githubApiFetch('/user', accessToken);
      if (!userRes.ok) {
        sendPopupError('Failed to verify GitHub profile.');
        return;
      }
      const userProfile = (await userRes.json()) as {
        login: string;
        email?: string | null;
        avatar_url?: string;
      };

      let primaryEmail = userProfile.email || '';
      if (!primaryEmail) {
        try {
          const emailsRes = await githubApiFetch('/user/emails', accessToken);
          if (emailsRes.ok) {
            const emails = (await emailsRes.json()) as { email: string; primary: boolean }[];
            const primary = emails.find((e) => e.primary) || emails[0];
            if (primary) primaryEmail = primary.email;
          }
        } catch {
          // Optional email lookup
        }
      }

      const sid = crypto.randomBytes(24).toString('hex');
      githubSessions.set(sid, {
        accessToken,
        login: userProfile.login,
        email: primaryEmail || `${userProfile.login}@users.noreply.github.com`,
        avatarUrl: userProfile.avatar_url,
        createdAt: Date.now(),
      });

      res.cookie(GITHUB_COOKIE_NAME, sid, {
        httpOnly: true,
        sameSite: 'none',
        secure: true,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      const payload = JSON.stringify({
        type: 'GITHUB_OAUTH_SUCCESS',
        user: {
          login: userProfile.login,
          email: primaryEmail || `${userProfile.login}@users.noreply.github.com`,
          avatarUrl: userProfile.avatar_url,
        },
      });

      res.send(`<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;padding:24px;background:#111;color:#f5f5f5;">
<script>
  if (window.opener) {
    window.opener.postMessage(${payload}, '*');
    window.close();
  } else {
    window.location.href = '/';
  }
</script>
<p>GitHub authentication successful. This window will close automatically.</p>
</body>
</html>`);
    } catch (err) {
      console.error('GitHub OAuth callback error:', err);
      sendPopupError('Unexpected error while completing GitHub sign-in.');
    }
  };

  app.get(['/auth/callback', '/auth/callback/'], handleOAuthCallback);

  app.post('/api/auth/github/logout', (req: Request, res: Response) => {
    const found = getSession(req);
    if (found) {
      githubSessions.delete(found.sid);
    }
    res.clearCookie(GITHUB_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
    });
    res.json({ ok: true });
  });

  // List authenticated user's GitHub repositories
  app.get('/api/github/repos', async (req: Request, res: Response) => {
    const found = getSession(req);
    if (!found) {
      res.status(401).json({ error: 'Not authenticated with GitHub' });
      return;
    }

    try {
      const ghRes = await githubApiFetch(
        '/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator',
        found.session.accessToken
      );
      if (ghRes.status === 401) {
        githubSessions.delete(found.sid);
        res.status(401).json({ error: 'GitHub session expired' });
        return;
      }
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: `Failed to fetch repositories (${ghRes.status})` });
        return;
      }
      const repos = (await ghRes.json()) as {
        full_name: string;
        default_branch: string;
        private: boolean;
      }[];
      res.json({
        repos: repos.map((r) => ({
          fullName: r.full_name,
          defaultBranch: r.default_branch,
          private: r.private,
        })),
      });
    } catch (err) {
      console.error('GitHub repos error:', err);
      res.status(500).json({ error: 'Unable to fetch GitHub repositories' });
    }
  });

  // List .md and .txt files in a repo/branch (with content for notes)
  app.get('/api/github/files', async (req: Request, res: Response) => {
    const found = getSession(req);
    if (!found) {
      res.status(401).json({ error: 'Not authenticated with GitHub' });
      return;
    }

    const repo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    const branch =
      typeof req.query.branch === 'string' && req.query.branch.trim()
        ? req.query.branch.trim()
        : 'main';

    if (!repo || !repo.includes('/')) {
      res.status(400).json({ error: 'Valid owner/repo parameter is required' });
      return;
    }

    try {
      const branchRefRes = await githubApiFetch(
        `/repos/${repo}/branches/${encodeURIComponent(branch)}`,
        found.session.accessToken
      );

      if (branchRefRes.status === 404) {
        res.json({ files: [], emptyBranch: true });
        return;
      }
      if (branchRefRes.status === 401) {
        githubSessions.delete(found.sid);
        res.status(401).json({ error: 'GitHub session expired' });
        return;
      }
      if (!branchRefRes.ok) {
        res.status(branchRefRes.status).json({ error: `Unable to read branch ${branch}` });
        return;
      }

      const branchData = (await branchRefRes.json()) as {
        commit?: { sha?: string; commit?: { committer?: { date?: string } } };
      };
      const commitSha = branchData.commit?.sha;
      const branchDate = branchData.commit?.commit?.committer?.date || new Date().toISOString();
      if (!commitSha) {
        res.json({ files: [] });
        return;
      }

      const treeRes = await githubApiFetch(
        `/repos/${repo}/git/trees/${commitSha}?recursive=1`,
        found.session.accessToken
      );
      if (!treeRes.ok) {
        res.status(treeRes.status).json({ error: 'Unable to read repository file tree' });
        return;
      }

      const treeJson = (await treeRes.json()) as {
        tree?: { path: string; type: string; sha: string; size?: number }[];
      };

      const noteEntries = (treeJson.tree || [])
        .filter((item) => item.type === 'blob' && SUPPORTED_NOTE_EXT.test(item.path))
        .slice(0, 60);

      const files = await Promise.all(
        noteEntries.map(async (entry) => {
          let content = '';
          try {
            const blobRes = await githubApiFetch(
              `/repos/${repo}/git/blobs/${entry.sha}`,
              found.session.accessToken
            );
            if (blobRes.ok) {
              const blob = (await blobRes.json()) as { content?: string; encoding?: string };
              if (blob.content && blob.encoding === 'base64') {
                content = Buffer.from(blob.content.replace(/\n/g, ''), 'base64').toString('utf8');
              }
            }
          } catch {
            content = '';
          }
          const sizeBytes = entry.size ?? Buffer.byteLength(content, 'utf8');
          const sizeLabel =
            sizeBytes < 1024 ? `${sizeBytes} B` : `${(sizeBytes / 1024).toFixed(1)} KB`;
          return {
            id: `github-${entry.sha}-${entry.path}`,
            name: entry.path.split('/').pop() || entry.path,
            relativePath: entry.path,
            sha: entry.sha,
            size: sizeLabel,
            modifiedAt: new Date(branchDate).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }),
            modifiedTimeMs: new Date(branchDate).getTime(),
            content,
          };
        })
      );

      res.json({ files });
    } catch (err) {
      console.error('GitHub list files error:', err);
      res.status(500).json({ error: 'Unable to list repository files' });
    }
  });

  // Inspect target repo README.md status and return canonical AI Summary Markdown
  app.get('/api/github/readme', async (req: Request, res: Response) => {
    const found = getSession(req);
    if (!found) {
      res.status(401).json({ error: 'Not authenticated with GitHub' });
      return;
    }

    const repo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    const branch =
      typeof req.query.branch === 'string' && req.query.branch.trim()
        ? req.query.branch.trim()
        : 'main';

    if (!repo || !repo.includes('/')) {
      res.status(400).json({ error: 'Valid owner/repo parameter is required' });
      return;
    }

    const summaryContent = getBrandedReadmeContent();
    const iconAssetPath = 'public/yapto-icon.svg';
    const iconAssetContent = getBrandIconSvgContent();

    try {
      const [readmeRes, iconRes] = await Promise.all([
        githubApiFetch(
          `/repos/${repo}/contents/README.md?ref=${encodeURIComponent(branch)}`,
          found.session.accessToken
        ),
        githubApiFetch(
          `/repos/${repo}/contents/${iconAssetPath}?ref=${encodeURIComponent(branch)}`,
          found.session.accessToken
        ),
      ]);

      if (readmeRes.status === 401 || iconRes.status === 401) {
        githubSessions.delete(found.sid);
        res.status(401).json({ error: 'GitHub session expired' });
        return;
      }

      let iconRemoteExists = false;
      let iconRemoteSha: string | undefined;
      if (iconRes.ok) {
        const iconData = (await iconRes.json().catch(() => ({}))) as { sha?: string };
        iconRemoteExists = true;
        iconRemoteSha = iconData.sha;
      }

      if (readmeRes.status === 404) {
        res.json({
          summaryContent,
          remoteExists: false,
          targetPath: 'README.md',
          iconAssetPath,
          iconAssetContent,
          iconRemoteExists,
          iconRemoteSha,
        });
        return;
      }

      if (!readmeRes.ok) {
        const errBody = await readmeRes.json().catch(() => ({}));
        res.status(readmeRes.status).json({
          error:
            (errBody as { message?: string }).message ||
            `Unable to inspect README.md (${readmeRes.status})`,
        });
        return;
      }

      const fileData = (await readmeRes.json()) as {
        sha?: string;
        content?: string;
        encoding?: string;
      };
      const remoteContent =
        fileData.content && fileData.encoding === 'base64'
          ? Buffer.from(fileData.content.replace(/\n/g, ''), 'base64').toString('utf8')
          : '';

      res.json({
        summaryContent,
        remoteExists: true,
        remoteSha: fileData.sha,
        remoteContent,
        targetPath: 'README.md',
        iconAssetPath,
        iconAssetContent,
        iconRemoteExists,
        iconRemoteSha,
      });
    } catch (err) {
      console.error('GitHub README inspect error:', err);
      res.status(500).json({ error: 'Unable to check repository README.md' });
    }
  });

  // Commit (create or update) a note file to GitHub repository
  app.put('/api/github/file', async (req: Request, res: Response) => {
    const found = getSession(req);
    if (!found) {
      res.status(401).json({ error: 'Not authenticated with GitHub' });
      return;
    }

    const { repo, branch, filePath, content, sha, message } = req.body as {
      repo?: string;
      branch?: string;
      filePath?: string;
      content?: string;
      sha?: string;
      message?: string;
    };

    if (!repo || !filePath || typeof content !== 'string') {
      res.status(400).json({ error: 'repo, filePath, and content are required' });
      return;
    }

    const cleanFilePath = filePath.replace(/^\/+/, '');
    const encodedPath = cleanFilePath.split('/').map(encodeURIComponent).join('/');

    try {
      const ghRes = await githubApiFetch(
        `/repos/${repo}/contents/${encodedPath}`,
        found.session.accessToken,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: message || `Sync ${cleanFilePath} from YAPTO`,
            content: Buffer.from(content, 'utf8').toString('base64'),
            branch: branch || 'main',
            ...(sha ? { sha } : {}),
          }),
        }
      );

      if (ghRes.status === 401) {
        githubSessions.delete(found.sid);
        res.status(401).json({ error: 'GitHub session expired' });
        return;
      }
      if (!ghRes.ok) {
        const errBody = await ghRes.json().catch(() => ({}));
        res.status(ghRes.status).json({
          error:
            (errBody as { message?: string }).message || `GitHub commit failed (${ghRes.status})`,
        });
        return;
      }
      const data = (await ghRes.json()) as { content?: { sha?: string } };
      res.json({ ok: true, sha: data.content?.sha });
    } catch (err) {
      console.error('GitHub commit error:', err);
      res.status(500).json({ error: 'Failed to push file to GitHub' });
    }
  });

  // Dropbox OAuth configuration status
  app.get('/api/auth/dropbox/status', (req: Request, res: Response) => {
    const found = getDropboxSession(req);
    const callbackUrl = getDropboxCallbackUri(req);
    res.json({
      configured: isDropboxConfigured(),
      connected: Boolean(found),
      email: found?.session.email,
      accountName: found?.session.accountName,
      accountId: found?.session.accountId,
      callbackUrl,
    });
  });

  // Construct direct Dropbox OAuth 2.0 authorization URL for popup window
  app.get('/api/auth/dropbox/url', (req: Request, res: Response) => {
    if (!isDropboxConfigured()) {
      res.status(400).json({
        error:
          'Dropbox OAuth credentials (DROPBOX_CLIENT_ID / DROPBOX_CLIENT_SECRET) are not configured on the server.',
        callbackUrl: getDropboxCallbackUri(req),
      });
      return;
    }

    const clientId = process.env.DROPBOX_CLIENT_ID!.trim();
    const redirectUri = getDropboxCallbackUri(req);
    const state = crypto.randomBytes(24).toString('hex');
    dropboxOauthStates.set(state, { createdAt: Date.now(), redirectUri });

    const cutoff = Date.now() - 10 * 60 * 1000;
    for (const [key, entry] of dropboxOauthStates.entries()) {
      if (entry.createdAt < cutoff) dropboxOauthStates.delete(key);
    }

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      token_access_type: 'offline',
      state,
    });

    res.json({
      url: `https://www.dropbox.com/oauth2/authorize?${params.toString()}`,
      redirectUri,
    });
  });

  // Dropbox OAuth callback handler (supports both /auth/dropbox/callback and /auth/dropbox/callback/)
  const handleDropboxCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError =
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : typeof req.query.error === 'string'
          ? req.query.error
          : '';

    const sendPopupError = (message: string) => {
      const safe = JSON.stringify(message);
      res.status(400).send(`<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;padding:24px;">
<script>
  if (window.opener) {
    window.opener.postMessage({ type: 'DROPBOX_OAUTH_ERROR', error: ${safe} }, '*');
  }
</script>
<h3>Dropbox Connection Failed</h3>
<p>${message.replace(/</g, '&lt;')}</p>
</body></html>`);
    };

    if (oauthError) {
      sendPopupError(oauthError);
      return;
    }

    if (!code || !state) {
      sendPopupError('Missing authorization code or state parameter.');
      return;
    }

    const storedState = dropboxOauthStates.get(state);
    dropboxOauthStates.delete(state);
    if (!storedState) {
      sendPopupError('OAuth state mismatch or session expired. Please try connecting again.');
      return;
    }

    if (!isDropboxConfigured()) {
      sendPopupError('Server Dropbox OAuth credentials are missing.');
      return;
    }

    try {
      const tokenBody = new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: process.env.DROPBOX_CLIENT_ID!.trim(),
        client_secret: process.env.DROPBOX_CLIENT_SECRET!.trim(),
        redirect_uri: storedState.redirectUri,
      });

      const tokenRes = await fetch('https://api.dropboxapi.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
      });

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        account_id?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenRes.ok || !tokenJson.access_token) {
        sendPopupError(
          tokenJson.error_description || tokenJson.error || 'Failed to obtain Dropbox access token.'
        );
        return;
      }

      const accessToken = tokenJson.access_token;
      const accountRes = await fetch('https://api.dropboxapi.com/2/users/get_current_account', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (!accountRes.ok) {
        sendPopupError('Failed to verify Dropbox account profile.');
        return;
      }

      const account = (await accountRes.json()) as {
        account_id: string;
        email?: string;
        name?: { display_name?: string };
      };

      const sid = crypto.randomBytes(24).toString('hex');
      const accountName = account.name?.display_name || account.email || 'Dropbox Account';
      const email = account.email || '';

      dropboxSessions.set(sid, {
        accessToken,
        refreshToken: tokenJson.refresh_token,
        expiresAt: tokenJson.expires_in ? Date.now() + tokenJson.expires_in * 1000 : undefined,
        accountId: account.account_id || tokenJson.account_id || '',
        accountName,
        email,
        createdAt: Date.now(),
      });

      res.cookie(DROPBOX_COOKIE_NAME, sid, {
        httpOnly: true,
        sameSite: 'none',
        secure: true,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      const payload = JSON.stringify({
        type: 'DROPBOX_OAUTH_SUCCESS',
        user: {
          accountId: account.account_id,
          accountName,
          email,
        },
      });

      res.send(`<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;padding:24px;background:#111;color:#f5f5f5;">
<script>
  if (window.opener) {
    window.opener.postMessage(${payload}, '*');
    window.close();
  } else {
    window.location.href = '/';
  }
</script>
<p>Dropbox authentication successful. This window will close automatically.</p>
</body>
</html>`);
    } catch (err) {
      console.error('Dropbox OAuth callback error:', err);
      sendPopupError('Unexpected error while completing Dropbox sign-in.');
    }
  };

  app.get(['/auth/dropbox/callback', '/auth/dropbox/callback/'], handleDropboxCallback);

  app.post('/api/auth/dropbox/logout', (req: Request, res: Response) => {
    const found = getDropboxSession(req);
    if (found) {
      dropboxSessions.delete(found.sid);
    }
    res.clearCookie(DROPBOX_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
    });
    res.json({ ok: true });
  });

  // List .md and .txt files in Dropbox folder (recursively)
  app.get('/api/dropbox/files', async (req: Request, res: Response) => {
    const found = getDropboxSession(req);
    if (!found) {
      res.status(401).json({ error: 'Not authenticated with Dropbox' });
      return;
    }

    const token = await ensureFreshDropboxToken(found.sid, found.session);
    if (!token) {
      res.status(401).json({ error: 'Dropbox session expired. Please reconnect.' });
      return;
    }

    const rawFolder = typeof req.query.folder === 'string' ? req.query.folder : '';
    const baseFolder = normalizeDropboxBaseFolder(rawFolder);

    try {
      const listRes = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          path: baseFolder,
          recursive: true,
          include_deleted: false,
        }),
      });

      if (listRes.status === 401) {
        dropboxSessions.delete(found.sid);
        res.status(401).json({ error: 'Dropbox session expired. Please reconnect.' });
        return;
      }

      if (listRes.status === 409) {
        const errBody = (await listRes.json().catch(() => ({}))) as { error_summary?: string };
        if (errBody.error_summary?.includes('path/not_found')) {
          res.json({ files: [], missingFolder: true });
          return;
        }
        res.status(409).json({ error: errBody.error_summary || 'Dropbox folder error' });
        return;
      }

      if (!listRes.ok) {
        res
          .status(listRes.status)
          .json({ error: `Failed to list Dropbox files (${listRes.status})` });
        return;
      }

      type DbxEntry = {
        '.tag': string;
        id?: string;
        name: string;
        path_lower?: string;
        path_display?: string;
        rev?: string;
        size?: number;
        server_modified?: string;
        client_modified?: string;
      };

      const firstPage = (await listRes.json()) as {
        entries?: DbxEntry[];
        cursor?: string;
        has_more?: boolean;
      };

      const allEntries: DbxEntry[] = [...(firstPage.entries || [])];
      let cursor = firstPage.cursor;
      let hasMore = Boolean(firstPage.has_more);

      while (hasMore && cursor && allEntries.length < 250) {
        const contRes = await fetch('https://api.dropboxapi.com/2/files/list_folder/continue', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ cursor }),
        });
        if (!contRes.ok) break;
        const contData = (await contRes.json()) as {
          entries?: DbxEntry[];
          cursor?: string;
          has_more?: boolean;
        };
        allEntries.push(...(contData.entries || []));
        cursor = contData.cursor;
        hasMore = Boolean(contData.has_more);
      }

      const noteEntries = allEntries
        .filter((e) => e['.tag'] === 'file' && SUPPORTED_NOTE_EXT.test(e.name))
        .slice(0, 60);

      const files = await Promise.all(
        noteEntries.map(async (entry) => {
          const targetPath = entry.path_display || entry.path_lower || `/${entry.name}`;
          let content = '';
          try {
            const dlRes = await fetch('https://content.dropboxapi.com/2/files/download', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Dropbox-API-Arg': encodeDropboxApiArg({ path: entry.path_lower || targetPath }),
              },
            });
            if (dlRes.ok) {
              content = await dlRes.text();
            }
          } catch {
            content = '';
          }

          let relPath = targetPath;
          if (baseFolder && relPath.toLowerCase().startsWith(baseFolder.toLowerCase())) {
            relPath = relPath.slice(baseFolder.length);
          }
          relPath = relPath.replace(/^\/+/, '') || entry.name;

          const sizeBytes = entry.size ?? Buffer.byteLength(content, 'utf8');
          const sizeLabel =
            sizeBytes < 1024 ? `${sizeBytes} B` : `${(sizeBytes / 1024).toFixed(1)} KB`;
          const modIso = entry.server_modified || entry.client_modified || new Date().toISOString();
          const modMs = new Date(modIso).getTime();

          return {
            id: `dropbox-${entry.id || entry.rev || relPath}`,
            remoteId: entry.id || targetPath,
            rev: entry.rev,
            name: entry.name,
            relativePath: relPath,
            size: sizeLabel,
            modifiedAt: new Date(modMs).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }),
            modifiedTimeMs: modMs,
            content,
          };
        })
      );

      res.json({ files });
    } catch (err) {
      console.error('Dropbox list files error:', err);
      res.status(500).json({ error: 'Unable to fetch Dropbox files' });
    }
  });

  // Upload (create or overwrite) a note file in Dropbox
  app.put('/api/dropbox/file', async (req: Request, res: Response) => {
    const found = getDropboxSession(req);
    if (!found) {
      res.status(401).json({ error: 'Not authenticated with Dropbox' });
      return;
    }

    const token = await ensureFreshDropboxToken(found.sid, found.session);
    if (!token) {
      res.status(401).json({ error: 'Dropbox session expired. Please reconnect.' });
      return;
    }

    const { folderPath, relativePath, content } = req.body as {
      folderPath?: string;
      relativePath?: string;
      content?: string;
    };

    if (!relativePath || typeof content !== 'string') {
      res.status(400).json({ error: 'relativePath and content are required' });
      return;
    }

    const baseFolder = normalizeDropboxBaseFolder(folderPath || '');
    const cleanRel = relativePath.replace(/^\/+/, '');
    const fullPath = baseFolder ? `${baseFolder}/${cleanRel}` : `/${cleanRel}`;

    try {
      const upRes = await fetch('https://content.dropboxapi.com/2/files/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'Dropbox-API-Arg': encodeDropboxApiArg({
            path: fullPath,
            mode: 'overwrite',
            autorename: false,
            mute: true,
          }),
        },
        body: Buffer.from(content, 'utf8'),
      });

      if (upRes.status === 401) {
        dropboxSessions.delete(found.sid);
        res.status(401).json({ error: 'Dropbox session expired. Please reconnect.' });
        return;
      }

      if (!upRes.ok) {
        const errBody = (await upRes.json().catch(() => ({}))) as { error_summary?: string };
        res.status(upRes.status).json({
          error: errBody.error_summary || `Dropbox upload failed (${upRes.status})`,
        });
        return;
      }

      const data = (await upRes.json()) as {
        id?: string;
        rev?: string;
        path_display?: string;
      };
      res.json({ ok: true, id: data.id, rev: data.rev, pathDisplay: data.path_display });
    } catch (err) {
      console.error('Dropbox upload error:', err);
      res.status(500).json({ error: 'Failed to upload file to Dropbox' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        ws: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
