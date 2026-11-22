import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Cloud,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  RotateCcw,
  Shield,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { ThemeDefinition } from '../types';
import {
  DEFAULT_APK_RELAY_URL,
  DEFAULT_DROPBOX_APP_KEY,
  DEFAULT_GITHUB_CLIENT_ID,
  DEFAULT_GOOGLE_BROWSER_CLIENT_ID,
  DROPBOX_PKCE_CALLBACK_QUERY,
  getApkAuthRedirectUri,
  isNativeAndroidApp,
} from '../utils/nativeRuntime';
import { getNativeAppSigningInfo } from '../services/yaptoNativeBridge';
import { BrandMark } from './BrandMark';

export type SetupGuideTab = 'pages' | 'keystore' | 'dropbox' | 'google';

interface EnvSetupGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeDefinition;
  githubRepo?: string;
  initialTab?: SetupGuideTab;
}

interface GuidePersistedState {
  owner: string;
  repo: string;
  customDomain: string;
  shell: 'unix' | 'windows';
  checkedSteps: Record<string, boolean>;
}

const STORAGE_KEY = 'yapto_setup_guide_v1';

function detectInitialRepoContext(githubRepo?: string): {
  owner: string;
  repo: string;
  customDomain: string;
} {
  if (githubRepo && githubRepo.includes('/')) {
    const [ownerPart, repoPart] = githubRepo.split('/').map((s) => s.trim());
    if (ownerPart && repoPart) {
      return { owner: ownerPart, repo: repoPart, customDomain: '' };
    }
  }

  if (typeof window !== 'undefined') {
    const { hostname, pathname } = window.location;
    if (hostname.endsWith('.github.io')) {
      const ownerPart = hostname.replace(/\.github\.io$/i, '');
      const firstSeg = pathname.split('/').filter(Boolean)[0] || '';
      return {
        owner: ownerPart || 'username',
        repo: firstSeg || hostname,
        customDomain: '',
      };
    }
    if (hostname && !hostname.includes('localhost') && !hostname.endsWith('.run.app')) {
      return {
        owner: 'username',
        repo: 'yapto',
        customDomain: hostname,
      };
    }
  }

  return { owner: 'username', repo: 'yapto', customDomain: '' };
}

function loadSavedGuideState(githubRepo?: string): GuidePersistedState {
  const detected = detectInitialRepoContext(githubRepo);
  const defaults: GuidePersistedState = {
    ...detected,
    shell: 'unix',
    checkedSteps: {},
  };

  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GuidePersistedState>;
    return {
      owner:
        typeof parsed.owner === 'string' && parsed.owner.trim() ? parsed.owner : defaults.owner,
      repo: typeof parsed.repo === 'string' && parsed.repo.trim() ? parsed.repo : defaults.repo,
      customDomain:
        typeof parsed.customDomain === 'string' ? parsed.customDomain : defaults.customDomain,
      shell: parsed.shell === 'windows' ? 'windows' : 'unix',
      checkedSteps:
        parsed.checkedSteps && typeof parsed.checkedSteps === 'object' ? parsed.checkedSteps : {},
    };
  } catch {
    return defaults;
  }
}

export const EnvSetupGuideModal: React.FC<EnvSetupGuideModalProps> = ({
  isOpen,
  onClose,
  theme,
  githubRepo,
  initialTab = 'pages',
}) => {
  const [activeTab, setActiveTab] = useState<SetupGuideTab>(initialTab);
  const [state, setState] = useState<GuidePersistedState>(() => loadSavedGuideState(githubRepo));
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nativeSigningInfo, setNativeSigningInfo] = useState<{
    packageName: string;
    sha1: string;
    versionName?: string;
    versionCode?: number;
  } | null>(null);
  const isNativeApk = isNativeAndroidApp();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (isNativeApk) {
        void getNativeAppSigningInfo().then((info) => {
          if (info) setNativeSigningInfo(info);
        });
      }
    }
  }, [isOpen, initialTab, isNativeApk]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage errors
    }
  }, [state]);

  const computed = useMemo(() => {
    const cleanOwner = state.owner.trim() || 'username';
    const cleanRepo = state.repo.trim() || 'yapto';
    const cleanDomain = state.customDomain
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    const isUserSite = cleanRepo.toLowerCase() === `${cleanOwner.toLowerCase()}.github.io`;

    const pagesUrl = cleanDomain
      ? `https://${cleanDomain}`
      : isUserSite
        ? `https://${cleanOwner}.github.io`
        : `https://${cleanOwner}.github.io/${cleanRepo}`;

    const basePath = cleanDomain || isUserSite ? '/' : `/${cleanRepo}/`;
    const allowedOrigin = cleanDomain
      ? `https://${cleanDomain}`
      : `https://${cleanOwner}.github.io`;
    const authorizedDomain = cleanDomain || `${cleanOwner}.github.io`;

    return {
      cleanOwner,
      cleanRepo,
      cleanDomain,
      pagesUrl,
      basePath,
      allowedOrigin,
      authorizedDomain,
      dropboxWebRedirect: `${pagesUrl}/?${DROPBOX_PKCE_CALLBACK_QUERY}=1`,
      dropboxApkRedirect: getApkAuthRedirectUri('dropbox'),
      githubPagesSettingsUrl: `https://github.com/${cleanOwner}/${cleanRepo}/settings/pages`,
      githubVarsUrl: `https://github.com/${cleanOwner}/${cleanRepo}/settings/variables/actions`,
      githubSecretsUrl: `https://github.com/${cleanOwner}/${cleanRepo}/settings/secrets/actions`,
      dropboxConsoleUrl: 'https://www.dropbox.com/developers/apps',
      firebaseAuthUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`,
      gcpCredentialsUrl: `https://console.cloud.google.com/apis/credentials?project=${firebaseConfig.projectId}`,
    };
  }, [state.owner, state.repo, state.customDomain]);

  if (!isOpen) return null;

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1600);
    } catch {
      // Clipboard API restricted
    }
  };

  const toggleStep = (stepId: string) => {
    setState((prev) => ({
      ...prev,
      checkedSteps: {
        ...prev.checkedSteps,
        [stepId]: !prev.checkedSteps[stepId],
      },
    }));
  };

  const handleResetContext = () => {
    const detected = detectInitialRepoContext(githubRepo);
    setState((prev) => ({
      ...prev,
      ...detected,
    }));
  };

  const completedCount = Object.values(state.checkedSteps).filter(Boolean).length;

  const CopyValueRow = ({
    id,
    label,
    value,
    hint,
  }: {
    id: string;
    label: string;
    value: string;
    hint?: string;
  }) => {
    const isCopied = copiedId === id;
    return (
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 border-b last:border-b-0"
        style={{ borderColor: theme.border }}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
            {label}
          </div>
          <div
            className="text-xs font-mono tabular-nums break-all select-all"
            style={{ color: theme.accent }}
          >
            {value}
          </div>
          {hint && (
            <div className="text-[11px]" style={{ color: theme.textSecondary }}>
              {hint}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => handleCopy(id, value)}
          className="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 self-start sm:self-center hover:bg-black/5 dark:hover:bg-white/5"
          style={{
            borderColor: theme.border,
            color: isCopied ? theme.accent : theme.textPrimary,
            backgroundColor: isCopied ? theme.accentTonal : 'transparent',
          }}
        >
          {isCopied ? <Check size={13} /> : <Copy size={13} />}
          <span>{isCopied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    );
  };

  const StepCheckRow = ({
    id,
    stepNum,
    title,
    description,
    actionHref,
    actionLabel,
  }: {
    id: string;
    stepNum: string;
    title: string;
    description: string;
    actionHref?: string;
    actionLabel?: string;
  }) => {
    const checked = Boolean(state.checkedSteps[id]);
    return (
      <div className="flex items-start gap-3 py-2">
        <button
          type="button"
          onClick={() => toggleStep(id)}
          aria-pressed={checked}
          className="mt-0.5 shrink-0 cursor-pointer"
          style={{ color: checked ? theme.accent : theme.textSecondary }}
        >
          {checked ? <CheckSquare size={16} /> : <Square size={16} />}
        </button>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <button
              type="button"
              onClick={() => toggleStep(id)}
              className={`text-left text-xs font-semibold cursor-pointer ${checked ? 'line-through opacity-70' : ''}`}
              style={{ color: theme.textPrimary }}
            >
              <span className="font-mono tabular-nums mr-1.5" style={{ color: theme.accent }}>
                {stepNum}.
              </span>
              {title}
            </button>
            {actionHref && actionLabel && (
              <a
                href={actionHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline whitespace-nowrap shrink-0"
                style={{ color: theme.accent }}
              >
                <span>{actionLabel}</span>
                <ExternalLink size={11} />
              </a>
            )}
          </div>
          <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
            {description}
          </p>
        </div>
      </div>
    );
  };

  const keytoolCmd =
    'keytool -genkeypair -v -keystore yapto-release.keystore -alias yapto -keyalg RSA -keysize 2048 -validity 10000';
  const base64Cmd =
    state.shell === 'windows'
      ? '[Convert]::ToBase64String([IO.File]::ReadAllBytes("yapto-release.keystore")) | Set-Clipboard'
      : "base64 -i yapto-release.keystore | tr -d '\\n'";
  const debugKeytoolCmd =
    'keytool -genkeypair -v -keystore yapto-debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"';
  const debugBase64Cmd =
    state.shell === 'windows'
      ? '[Convert]::ToBase64String([IO.File]::ReadAllBytes("yapto-debug.keystore")) | Set-Clipboard'
      : "base64 -i yapto-debug.keystore | tr -d '\\n'";
  const releaseTagCmd = 'git tag v1.0.0 && git push origin v1.0.0';

  const debugKeytoolSha1Cmd =
    state.shell === 'windows'
      ? 'keytool -list -v -keystore "$env:USERPROFILE\\.android\\debug.keystore" -alias androiddebugkey -storepass android -keypass android'
      : 'keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 pt-safe pb-safe px-safe bg-black/65 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="env-setup-guide-title"
        className="w-full max-w-2xl rounded-3xl p-5 sm:p-6 border shadow-2xl flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px))] sm:max-h-[90vh]"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-4 pb-4 border-b"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <BrandMark size={22} accentColor={theme.accent} />
            </div>
            <div className="min-w-0">
              <h2 id="env-setup-guide-title" className="text-base font-bold truncate">
                GitHub &amp; Environment Setup Guide
              </h2>
              <div
                className="flex flex-wrap items-center gap-1.5 text-xs"
                style={{ color: theme.textSecondary }}
              >
                <span>GitHub Pages</span>
                <span aria-hidden="true">·</span>
                <span>Signed APK</span>
                <span aria-hidden="true">·</span>
                <span>Dropbox PKCE</span>
                <span aria-hidden="true">·</span>
                <span>Google Drive</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="p-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Repository & Domain Personalizer */}
        <div className="py-4 border-b space-y-3" style={{ borderColor: theme.border }}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
              Personalize URLs for Your Repository
            </span>
            <button
              type="button"
              onClick={handleResetContext}
              className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap shrink-0"
              style={{ color: theme.textSecondary }}
            >
              <RotateCcw size={11} />
              <span>Auto-detect</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label
                className="text-[11px] font-medium block"
                style={{ color: theme.textSecondary }}
              >
                GitHub Username / Org
              </label>
              <input
                type="text"
                value={state.owner}
                onChange={(e) => setState((prev) => ({ ...prev, owner: e.target.value }))}
                placeholder="username"
                className="w-full px-3 py-1.5 rounded-lg border text-xs font-mono outline-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>

            <div className="space-y-1">
              <label
                className="text-[11px] font-medium block"
                style={{ color: theme.textSecondary }}
              >
                Repository Name
              </label>
              <input
                type="text"
                value={state.repo}
                onChange={(e) => setState((prev) => ({ ...prev, repo: e.target.value }))}
                placeholder="yapto"
                className="w-full px-3 py-1.5 rounded-lg border text-xs font-mono outline-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>

            <div className="space-y-1">
              <label
                className="text-[11px] font-medium block"
                style={{ color: theme.textSecondary }}
              >
                Custom Domain (Optional)
              </label>
              <input
                type="text"
                value={state.customDomain}
                onChange={(e) => setState((prev) => ({ ...prev, customDomain: e.target.value }))}
                placeholder="notes.example.com"
                className="w-full px-3 py-1.5 rounded-lg border text-xs font-mono outline-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>
          </div>

          {/* Live Runtime Probe (Unboxed Metadata) */}
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums"
            style={{ color: theme.textSecondary }}
          >
            <span>
              Dropbox Key:{' '}
              <strong style={{ color: theme.textPrimary }}>
                {DEFAULT_DROPBOX_APP_KEY ? 'Configured' : 'Not set in build'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              GitHub Client ID:{' '}
              <strong style={{ color: theme.textPrimary }}>
                {DEFAULT_GITHUB_CLIENT_ID ? 'Configured' : 'Not set in build'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              APK Relay:{' '}
              <strong className="font-mono" style={{ color: theme.textPrimary }}>
                {DEFAULT_APK_RELAY_URL ||
                  (DEFAULT_GOOGLE_BROWSER_CLIENT_ID ? 'Chrome Loopback' : 'Direct native auth')}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Firebase:{' '}
              <strong className="font-mono" style={{ color: theme.textPrimary }}>
                {firebaseConfig.projectId}
              </strong>
            </span>
            {nativeSigningInfo?.versionName && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  APK Build:{' '}
                  <strong className="font-mono tabular-nums" style={{ color: theme.textPrimary }}>
                    v{nativeSigningInfo.versionName}
                    {typeof nativeSigningInfo.versionCode === 'number'
                      ? ` (${nativeSigningInfo.versionCode})`
                      : ''}
                  </strong>
                </span>
              </>
            )}
            {completedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span style={{ color: theme.accent }}>{completedCount} steps checked</span>
              </>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className="flex items-center gap-1 p-1 rounded-xl mt-3 mb-2 overflow-x-auto"
          style={{ backgroundColor: theme.bgSurfaceContainer }}
        >
          {(
            [
              { id: 'pages', label: 'Pages & APK', icon: Globe },
              { id: 'keystore', label: 'APK Signing', icon: Shield },
              { id: 'dropbox', label: 'Dropbox PKCE', icon: Cloud },
              { id: 'google', label: 'Google Drive', icon: KeyRound },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5"
                style={{
                  backgroundColor: active ? theme.bgSurface : 'transparent',
                  color: active ? theme.accent : theme.textSecondary,
                }}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto py-3 pr-1 space-y-5">
          {activeTab === 'pages' && (
            <>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">Zero-Secret Publishing Defaults</h3>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  Basic GitHub Pages deployment, Debug APK builds, and GitHub Personal Access Token
                  sync require <strong>no repository secrets or variables</strong>. Note that{' '}
                  <strong>GitHub Pages on a Free plan requires a Public repository</strong>, whereas{' '}
                  <strong>Build Android APK</strong> runs on both Public and Private repositories
                  (and omits the default GitHub Pages relay URL when private).
                </p>
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <StepCheckRow
                  id="pages-source"
                  stepNum="01"
                  title="Ensure Pages eligibility (Public repo on Free, or Pro/Team)"
                  description="The Deploy to GitHub Pages workflow uses enablement: true to turn on GitHub Pages automatically once eligible. Switch a Private Free repo to Public (or host dist/ on Cloudflare Pages, Netlify, or Vercel and set VITE_APK_RELAY_URL below)."
                  actionHref={computed.githubPagesSettingsUrl}
                  actionLabel="Open Pages Settings"
                />
                <StepCheckRow
                  id="pages-push"
                  stepNum="02"
                  title="Push main / master branch to trigger workflows"
                  description="Deploy to GitHub Pages publishes the web PWA and Build Android APK compiles YAPTO-debug.apk (with native Notification Quick Add, Share Sheet capture, and SAF folder sync) under Actions Artifacts."
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <div className="flex items-center justify-between gap-2 pb-1">
                  <h4 className="text-xs font-bold">
                    GitHub Actions → Variables (Public, Non-Secret)
                  </h4>
                  <a
                    href={computed.githubVarsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline whitespace-nowrap shrink-0"
                    style={{ color: theme.accent }}
                  >
                    <span>Open Actions Variables</span>
                    <ExternalLink size={11} />
                  </a>
                </div>

                <CopyValueRow
                  id="pages-url"
                  label="Published GitHub Pages URL"
                  value={computed.pagesUrl}
                  hint={`Auto-detected base path: ${computed.basePath}`}
                />
                <CopyValueRow
                  id="var-dbx-key"
                  label="Variable Name: VITE_DROPBOX_APP_KEY (Optional)"
                  value="VITE_DROPBOX_APP_KEY"
                  hint="Add under Actions → Variables so Dropbox PKCE works in 1 click without pasting an App Key."
                />
                <CopyValueRow
                  id="var-gh-client-id"
                  label="Variable Name: VITE_GITHUB_CLIENT_ID (Optional)"
                  value="VITE_GITHUB_CLIENT_ID"
                  hint="Public GitHub OAuth App Client ID (with Device Flow enabled) for 1-tap APK sign-in without a PAT."
                />
                <CopyValueRow
                  id="var-google-browser-client"
                  label="Variable Name: VITE_GOOGLE_BROWSER_CLIENT_ID (Optional)"
                  value="VITE_GOOGLE_BROWSER_CLIENT_ID"
                  hint="Optional Google Desktop OAuth Client ID for Chrome 127.0.0.1 loopback sign-in fallback inside the APK."
                />
                <CopyValueRow
                  id="var-apk-relay"
                  label="Variable Name: VITE_APK_RELAY_URL (Optional Override)"
                  value="VITE_APK_RELAY_URL"
                  hint={`Leave unset on Private repos or set a hosted HTTPS origin (e.g. Cloudflare Pages or ${computed.pagesUrl}).`}
                />
              </div>
            </>
          )}

          {activeTab === 'keystore' && (
            <>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">
                    In-Place Debug APK Updates &amp; Signed Releases
                  </h3>
                  <div
                    className="flex items-center gap-1 p-0.5 rounded-lg"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, shell: 'unix' }))}
                      className="min-h-[36px] px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: state.shell === 'unix' ? theme.bgSurface : 'transparent',
                        color: state.shell === 'unix' ? theme.accent : theme.textSecondary,
                      }}
                    >
                      macOS / Linux
                    </button>
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, shell: 'windows' }))}
                      className="min-h-[36px] px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor:
                          state.shell === 'windows' ? theme.bgSurface : 'transparent',
                        color: state.shell === 'windows' ? theme.accent : theme.textSecondary,
                      }}
                    >
                      PowerShell
                    </button>
                  </div>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  GitHub Actions automatically bumps <code>versionCode</code> on every CI run. To{' '}
                  <strong>update YAPTO-debug.apk in place without uninstalling first</strong> (and
                  keep one permanent Google Play SHA-1), store a persistent debug keystore in{' '}
                  <code>ANDROID_DEBUG_KEYSTORE_BASE64</code>.
                </p>
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <div className="flex items-center justify-between gap-2 pb-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Terminal size={13} style={{ color: theme.accent }} />
                    <span>01. Persistent Debug Keystore (Enables In-Place APK Updates)</span>
                  </div>
                  <a
                    href={computed.githubSecretsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline whitespace-nowrap shrink-0"
                    style={{ color: theme.accent }}
                  >
                    <span>Open Actions Secrets</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
                <CopyValueRow
                  id="cmd-debug-keytool"
                  label="Step A: Generate persistent debug keystore once (Java JDK)"
                  value={debugKeytoolCmd}
                  hint="Or reuse an existing ~/.android/debug.keystore. Never commit *.keystore files."
                />
                <CopyValueRow
                  id="cmd-debug-base64"
                  label={`Step B: Encode debug keystore to Base64 (${state.shell === 'windows' ? 'PowerShell' : 'macOS / Linux'})`}
                  value={debugBase64Cmd}
                  hint="On GNU/Linux you can also run: base64 -w 0 yapto-debug.keystore"
                />
                <CopyValueRow
                  id="sec-debug-b64"
                  label="Step C: GitHub Actions Secret Name"
                  value="ANDROID_DEBUG_KEYSTORE_BASE64"
                  hint="Save under Settings → Secrets → Actions. Uninstall any older ephemeral-key APK once, then every future CI APK will update in place."
                />
                <StepCheckRow
                  id="debug-keystore-saved"
                  stepNum="01"
                  title="Saved ANDROID_DEBUG_KEYSTORE_BASE64 and completed one-time clean reinstall"
                  description="Future GitHub Actions runs bump versionCode automatically from github.run_number and sign with this same certificate."
                  actionHref={computed.githubSecretsUrl}
                  actionLabel="Add Debug Secret"
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <div className="flex items-center gap-1.5 text-xs font-bold pb-1">
                  <Terminal size={13} style={{ color: theme.accent }} />
                  <span>02. Optional Signed Release APK Secrets (YAPTO-release.apk)</span>
                </div>
                <p className="text-xs leading-relaxed pb-1" style={{ color: theme.textSecondary }}>
                  Required only if you also want tagged <code>YAPTO-release.apk</code> artifacts on
                  GitHub Releases.
                </p>
                <CopyValueRow
                  id="cmd-keytool"
                  label="Create Android release keystore (Java JDK)"
                  value={keytoolCmd}
                  hint="Never commit the .keystore file (.gitignore already excludes *.keystore)."
                />
                <CopyValueRow
                  id="cmd-base64"
                  label={`Encode release keystore to single-line Base64 (${state.shell === 'windows' ? 'PowerShell' : 'macOS / Linux'})`}
                  value={base64Cmd}
                  hint="On GNU/Linux you can also run: base64 -w 0 yapto-release.keystore"
                />
                <CopyValueRow
                  id="sec-b64"
                  label="Secret 1: Encoded Release Keystore File"
                  value="ANDROID_KEYSTORE_BASE64"
                />
                <CopyValueRow
                  id="sec-storepass"
                  label="Secret 2: Keystore Password"
                  value="ANDROID_KEYSTORE_PASSWORD"
                />
                <CopyValueRow
                  id="sec-alias"
                  label="Secret 3: Key Alias"
                  value="ANDROID_KEY_ALIAS"
                  hint='Matches -alias from keytool (e.g. "yapto").'
                />
                <CopyValueRow
                  id="sec-keypass"
                  label="Secret 4: Key Password"
                  value="ANDROID_KEY_PASSWORD"
                />
                <StepCheckRow
                  id="keystore-secrets"
                  stepNum="02"
                  title="Save all 4 release keystore secrets under Settings → Secrets → Actions"
                  description="Leave the 4 names exact so the workflow detects and signs release builds."
                  actionHref={computed.githubSecretsUrl}
                  actionLabel="Add Release Secrets"
                />
                <CopyValueRow
                  id="cmd-tag"
                  label="Publish a signed GitHub Release by pushing a version tag"
                  value={releaseTagCmd}
                />
              </div>
            </>
          )}

          {activeTab === 'dropbox' && (
            <>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">Dropbox 1-Click PKCE Setup (No Client Secret)</h3>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  YAPTO uses OAuth 2.0 PKCE directly from the browser and Android APK. You only need
                  your public <strong>App key</strong>—never put the Dropbox App secret into{' '}
                  <code>VITE_DROPBOX_APP_KEY</code>.
                </p>
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <StepCheckRow
                  id="dbx-create"
                  stepNum="01"
                  title="Create a Scoped App in Dropbox App Console"
                  description="Choose Scoped access, select Full Dropbox (to sync custom folders) or App folder, and name your app."
                  actionHref={computed.dropboxConsoleUrl}
                  actionLabel="Open Dropbox Console"
                />
                <StepCheckRow
                  id="dbx-perms"
                  stepNum="02"
                  title="Enable Required OAuth Scopes & Click Submit"
                  description="Under the Permissions tab, check: account_info.read, files.metadata.read, files.metadata.write, files.content.read, files.content.write."
                />
                <StepCheckRow
                  id="dbx-uris"
                  stepNum="03"
                  title="Register Both Web & Android Redirect URIs"
                  description="Under Settings → OAuth 2 → Redirect URIs, add both exact URIs copied below."
                />
                <StepCheckRow
                  id="dbx-var"
                  stepNum="04"
                  title="Save App key as VITE_DROPBOX_APP_KEY in Actions Variables"
                  description="Copy the App key from Dropbox Settings into GitHub Actions Variables (or paste it directly under Cloud Sync → Dropbox → Advanced)."
                  actionHref={computed.githubVarsUrl}
                  actionLabel="Open Actions Variables"
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <CopyValueRow
                  id="dbx-web-uri"
                  label="Dropbox Web PKCE Redirect URI (GitHub Pages)"
                  value={computed.dropboxWebRedirect}
                />
                <CopyValueRow
                  id="dbx-apk-uri"
                  label="Dropbox Android APK Redirect URI (Deep Link)"
                  value={computed.dropboxApkRedirect}
                />
                <CopyValueRow
                  id="dbx-var-name"
                  label="GitHub Actions Variable Name"
                  value="VITE_DROPBOX_APP_KEY"
                  hint="Public Dropbox App key only — do NOT add Dropbox App secret."
                />
              </div>
            </>
          )}

          {activeTab === 'google' && (
            <>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">
                  Google Drive Setup (Native Android APK &amp; Chrome Browser Fallback)
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  When tapping <strong>Sign in with Google</strong> in a debug APK, if the account
                  picker opens and immediately closes as cancelled, Google Play Services rejected
                  the APK because no <strong>Android OAuth Client ID + SHA-1</strong> matches{' '}
                  <code>app.yapto.notes</code> yet. You can either register the Android SHA-1 once
                  (steps below) or use <strong>Sign in via Browser</strong> (Chrome{' '}
                  <code>127.0.0.1</code> loopback or a custom HTTPS Hosted Relay URL) without
                  needing GitHub Pages.
                </p>
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <StepCheckRow
                  id="gcp-android-client"
                  stepNum="01"
                  title="Native Play Services: Create an Android OAuth 2.0 Client ID in Google Cloud"
                  description="Open GCP Credentials → Create Credentials → OAuth client ID → Application type: Android. Enter package app.yapto.notes and your APK SHA-1 fingerprint (copied straight from Cloud Sync in the APK). To keep the same SHA-1 across future GitHub Actions debug APKs, also add ANDROID_DEBUG_KEYSTORE_BASE64 in Actions Secrets."
                  actionHref={computed.gcpCredentialsUrl}
                  actionLabel="Open GCP Credentials"
                />
                <StepCheckRow
                  id="gcp-browser-loopback"
                  stepNum="02"
                  title="Browser Fallback (Zero SHA-1): Desktop OAuth Client or Custom HTTPS Relay"
                  description="Without registering an APK SHA-1, either create a Desktop app OAuth client in GCP and paste it under Cloud Sync → Chrome Loopback (127.0.0.1), or host dist/ on Cloudflare Pages / Netlify / Vercel and enter that URL under Hosted Web Relay."
                  actionHref={computed.gcpCredentialsUrl}
                  actionLabel="Open GCP Credentials"
                />
                <StepCheckRow
                  id="fb-domain"
                  stepNum="03"
                  title="Web / Relay Only: Authorize your relay domain in Firebase Authentication"
                  description="If using GitHub Pages or another custom HTTPS host for Hosted Web Relay, open Authentication → Settings → Authorized domains → Add domain and paste the domain copied below."
                  actionHref={computed.firebaseAuthUrl}
                  actionLabel="Open Firebase Auth"
                />
                <StepCheckRow
                  id="gcp-origin"
                  stepNum="04"
                  title="Web / Relay Only: Add Authorized JavaScript Origin in Google Cloud Console"
                  description={`Edit the Web OAuth client (${firebaseConfig.oAuthClientId || 'OAuth 2.0 Client'}) and add the exact HTTPS origin below (origin only, no subpath).`}
                  actionHref={computed.gcpCredentialsUrl}
                  actionLabel="Open GCP Credentials"
                />
                <StepCheckRow
                  id="gcp-drive"
                  stepNum="05"
                  title="Verify Google Drive API & Audience Test Users"
                  description="Ensure Google Drive API is enabled in this Google Cloud project. While OAuth consent screen Publishing Status is Testing, add your Google email under Google Auth Platform → Audience → Test users."
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <CopyValueRow
                  id="apk-package-id"
                  label="Android OAuth Client — Package Name (Step 01)"
                  value={nativeSigningInfo?.packageName || 'app.yapto.notes'}
                />
                {nativeSigningInfo?.sha1 ? (
                  <CopyValueRow
                    id="apk-runtime-sha1"
                    label="Android OAuth Client — Installed APK SHA-1 Fingerprint"
                    value={nativeSigningInfo.sha1}
                    hint="Detected directly from this APK's signing certificate."
                  />
                ) : (
                  <CopyValueRow
                    id="apk-keytool-sha1"
                    label="Find Local Debug Keystore SHA-1 Fingerprint (Terminal)"
                    value={debugKeytoolSha1Cmd}
                    hint="Or open Cloud Sync inside the installed APK — if Native Sign-In fails with DEVELOPER_ERROR, YAPTO prints the exact SHA-1 with a 1-tap Copy button."
                  />
                )}
                <CopyValueRow
                  id="fb-auth-domain"
                  label="Firebase Authorized Domain (Step 02)"
                  value={computed.authorizedDomain}
                  hint="Add under Firebase Authentication → Settings → Authorized domains."
                />
                <CopyValueRow
                  id="gcp-js-origin"
                  label="Google Cloud Authorized JavaScript Origin (Step 03)"
                  value={computed.allowedOrigin}
                  hint="Origin only — do not include repository subpath or trailing slash."
                />
                <CopyValueRow
                  id="fb-project-id"
                  label="Active Firebase Project ID (from firebase-applet-config.json)"
                  value={firebaseConfig.projectId}
                />
                {firebaseConfig.oAuthClientId && (
                  <CopyValueRow
                    id="gcp-client-id"
                    label="Active Google Web OAuth Client ID"
                    value={firebaseConfig.oAuthClientId}
                  />
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className="pt-3 border-t flex items-center justify-between gap-3 text-xs"
          style={{ borderColor: theme.border }}
        >
          <span style={{ color: theme.textSecondary }}>
            Checklist progress and repo values stay saved locally on this device.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl font-semibold cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
