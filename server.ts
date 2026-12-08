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

const PORT =
  process.env.NODE_ENV === 'production'
    ? Number(process.env.PORT) || 3000
    : Number(process.env.DEFAULT_APP_PORT) || 3000;
const GITHUB_COOKIE_NAME = 'yapto_gh_sid';
const SUPPORTED_NOTE_EXT = /\.(md|markdown|mdown|mkd|txt)$/i;

interface GitHubSessionData {
  accessToken: string;
  login: string;
  email: string;
  avatarUrl?: string;
  createdAt: number;
}

const githubSessions = new Map<string, GitHubSessionData>();
const oauthStates = new Map<string, { createdAt: number; redirectUri: string }>();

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

  let viteServer: { close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const swEntryPath = path.resolve(__dirname, 'src/sw.ts');
    const quickAddPath = path.resolve(__dirname, 'src/utils/notificationQuickAdd.ts');
    let cachedSwStamp = '';
    let cachedSwCode = '';
    let esbuildPromise: Promise<typeof import('esbuild')> | null = null;

    app.get('/dev-sw.js', async (_req: Request, res: Response, next) => {
      try {
        const swStat = fs.statSync(swEntryPath);
        const qaStat = fs.statSync(quickAddPath);
        const stamp = `${swStat.mtimeMs}:${qaStat.mtimeMs}`;

        if (!cachedSwCode || cachedSwStamp !== stamp) {
          esbuildPromise ??= import('esbuild');
          const esbuild = await esbuildPromise;
          const result = await esbuild.build({
            entryPoints: [swEntryPath],
            bundle: true,
            write: false,
            format: 'iife',
            platform: 'browser',
            target: 'es2020',
            define: {
              'self.__WB_MANIFEST': '[]',
              'import.meta.env.BASE_URL': '"/"',
              'import.meta.env.DEV': 'true',
              'import.meta.env.PROD': 'false',
              'process.env.NODE_ENV': '"development"',
            },
          });
          cachedSwCode = result.outputFiles[0]?.text || '';
          cachedSwStamp = stamp;
        }

        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Service-Worker-Allowed', '/');
        res.send(cachedSwCode);
      } catch (err) {
        console.error('Failed to bundle dev service worker:', err);
        next(err);
      }
    });

    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: !disableHmr,
            ws: disableHmr ? false : { server: httpServer },
            watch: null,
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteServer = vite;
        return vite;
      })
      .catch((err) => {
        console.error('Fatal Vite initialization error:', err);
        process.exit(1);
      });

    if (disableHmr) {
      app.get('/@vite/client', async (_req: Request, res: Response, next) => {
        try {
          const vite = await vitePromise;
          const result = await vite.transformRequest('/@vite/client');
          if (!result?.code) {
            next();
            return;
          }
          const patchedCode = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\([\s\S]*?let willUnload = false;/,
            'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\nlet willUnload = false;'
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patchedCode);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use((req: Request, res: Response, next) => {
      vitePromise
        .then((vite) => {
          vite.middlewares(req, res, next);
        })
        .catch(next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceTimer = setTimeout(() => process.exit(0), 2000);
    forceTimer.unref();
    Promise.resolve()
      .then(() => viteServer?.close())
      .catch(() => {})
      .finally(() => {
        httpServer.close(() => {
          process.exit(0);
        });
        httpServer.closeAllConnections?.();
      });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  httpServer.on('error', (err) => {
    console.error(`HTTP server error on port ${PORT}:`, err);
    process.exit(1);
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(PORT, () => {
      console.log(`Server listening on http://localhost:${PORT}`);
      resolve();
    });
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
