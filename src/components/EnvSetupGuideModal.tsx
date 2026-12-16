import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  Github,
  Globe,
  RotateCcw,
  Shield,
  Smartphone,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { ThemeDefinition } from '../types';
import {
  DEFAULT_GITHUB_CLIENT_ID,
  DEFAULT_GITHUB_REPOSITORY,
  isNativeAndroidApp,
  openExternalBrowserUrl,
} from '../utils/nativeRuntime';
import { parseGithubRepoSlug } from '../utils/githubRepoUrl';
import { getNativeAppSigningInfo } from '../services/yaptoNativeBridge';
import {
  APP_UPDATER_APK_FILTER_REGEX,
  formatAppUpdaterConfigJson,
} from '../utils/appUpdaterConfig';
import { BrandMark } from './BrandMark';

export type SetupGuideTab = 'pages' | 'updater' | 'keystore' | 'github';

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
  shell: 'unix' | 'windows' | 'termux';
  checkedSteps: Record<string, boolean>;
}

const STORAGE_KEY = 'yapto_setup_guide_v1';

function detectInitialRepoContext(githubRepo?: string): {
  owner: string;
  repo: string;
  customDomain: string;
} {
  const buildRepo = parseGithubRepoSlug(DEFAULT_GITHUB_REPOSITORY);
  if (buildRepo) {
    return { owner: buildRepo.owner, repo: buildRepo.repo, customDomain: '' };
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

  const syncRepo = parseGithubRepoSlug(githubRepo);
  if (syncRepo) {
    return { owner: syncRepo.owner, repo: syncRepo.repo, customDomain: '' };
  }

  return { owner: 'username', repo: 'yapto', customDomain: '' };
}

function loadSavedGuideState(githubRepo?: string): GuidePersistedState {
  const detected = detectInitialRepoContext(githubRepo);
  const defaults: GuidePersistedState = {
    ...detected,
    shell: isNativeAndroidApp() ? 'termux' : 'unix',
    checkedSteps: {},
  };

  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GuidePersistedState>;
    const savedShell =
      parsed.shell === 'windows' || parsed.shell === 'termux' || parsed.shell === 'unix'
        ? parsed.shell
        : defaults.shell;
    const hasCustomSavedOwner =
      typeof parsed.owner === 'string' &&
      parsed.owner.trim().length > 0 &&
      parsed.owner.trim().toLowerCase() !== 'username';
    return {
      owner: hasCustomSavedOwner ? parsed.owner!.trim() : defaults.owner,
      repo:
        hasCustomSavedOwner && typeof parsed.repo === 'string' && parsed.repo.trim()
          ? parsed.repo.trim()
          : defaults.repo,
      customDomain:
        typeof parsed.customDomain === 'string' ? parsed.customDomain : defaults.customDomain,
      shell: savedShell,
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
    sha256?: string;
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

    const updaterConfigJson = formatAppUpdaterConfigJson(cleanOwner, cleanRepo);

    return {
      cleanOwner,
      cleanRepo,
      cleanDomain,
      pagesUrl,
      basePath,
      githubRepoUrl: `https://github.com/${cleanOwner}/${cleanRepo}`,
      githubReleasesUrl: `https://github.com/${cleanOwner}/${cleanRepo}/releases`,
      githubPagesSettingsUrl: `https://github.com/${cleanOwner}/${cleanRepo}/settings/pages`,
      githubVarsUrl: `https://github.com/${cleanOwner}/${cleanRepo}/settings/variables/actions`,
      githubSecretsUrl: `https://github.com/${cleanOwner}/${cleanRepo}/settings/secrets/actions`,
      githubDeveloperAppsUrl: 'https://github.com/settings/developers',
      githubTokensUrl:
        'https://github.com/settings/tokens/new?scopes=repo,read:user,user:email&description=YAPTO%20Notes%20Sync',
      updaterConfigJson,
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
          className="px-3 py-1.5 rounded-[2px] text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 self-start sm:self-center hover:brightness-110"
          style={{
            color: isCopied ? theme.accent : theme.textPrimary,
            backgroundColor: isCopied ? theme.accentTonal : theme.bgSurfaceContainer,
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
              <span className="tabular-nums mr-1.5" style={{ color: theme.accent }}>
                {stepNum}.
              </span>
              {title}
            </button>
            {actionHref && actionLabel && (
              <a
                href={actionHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (isNativeApk) {
                    e.preventDefault();
                    void openExternalBrowserUrl(actionHref).catch(() => {});
                  }
                }}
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

  const termuxInstallCmd = 'pkg update && pkg upgrade -y && pkg install openjdk-21 -y';
  const shellLabel =
    state.shell === 'windows'
      ? 'PowerShell'
      : state.shell === 'termux'
        ? 'Android Termux'
        : 'macOS / Linux';
  const keytoolCmd =
    'keytool -genkeypair -v -keystore yapto-release.keystore -alias yapto -keyalg RSA -keysize 2048 -validity 10000';
  const base64Cmd =
    state.shell === 'windows'
      ? '[Convert]::ToBase64String([IO.File]::ReadAllBytes("yapto-release.keystore")) | Set-Clipboard'
      : state.shell === 'termux'
        ? 'base64 -w 0 yapto-release.keystore'
        : "base64 -i yapto-release.keystore | tr -d '\\n'";
  const debugKeytoolCmd =
    'keytool -genkeypair -v -keystore yapto-debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"';
  const debugBase64Cmd =
    state.shell === 'windows'
      ? '[Convert]::ToBase64String([IO.File]::ReadAllBytes("yapto-debug.keystore")) | Set-Clipboard'
      : state.shell === 'termux'
        ? 'base64 -w 0 yapto-debug.keystore'
        : "base64 -i yapto-debug.keystore | tr -d '\\n'";
  const releaseTagCmd = 'git tag v1.0.0 && git push origin v1.0.0';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 pt-safe pb-safe px-safe bg-black/65">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="env-setup-guide-title"
        className="w-full max-w-2xl rounded-[2px] p-5 sm:p-6 border flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px))] sm:max-h-[90vh]"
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
              className="w-10 h-10 rounded-[2px] flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <BrandMark size={22} accentColor={theme.accent} />
            </div>
            <div className="min-w-0">
              <h2 id="env-setup-guide-title" className="text-base font-bold truncate">
                GitHub &amp; APK Publishing Guide
              </h2>
              <div
                className="flex flex-wrap items-center gap-1.5 text-xs"
                style={{ color: theme.textSecondary }}
              >
                <span>GitHub Pages</span>
                <span aria-hidden="true">·</span>
                <span>Signed APK</span>
                <span aria-hidden="true">·</span>
                <span>GitHub Sync</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="p-2 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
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
                className="w-full px-3 py-1.5 rounded-[2px] border text-xs outline-none"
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
                className="w-full px-3 py-1.5 rounded-[2px] border text-xs outline-none"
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
                className="w-full px-3 py-1.5 rounded-[2px] border text-xs outline-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
            </div>
          </div>

          {/* Live Runtime Probe */}
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums"
            style={{ color: theme.textSecondary }}
          >
            <span>
              GitHub Client ID:{' '}
              <strong style={{ color: theme.textPrimary }}>
                {DEFAULT_GITHUB_CLIENT_ID ? 'Configured' : 'Not set in build'}
              </strong>
            </span>
            {nativeSigningInfo?.versionName && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  APK Build:{' '}
                  <strong className="tabular-nums" style={{ color: theme.textPrimary }}>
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
          className="flex items-center gap-1 p-1 rounded-[2px] mt-3 mb-2 overflow-x-auto"
          style={{ backgroundColor: theme.bgSurfaceContainer }}
        >
          {(
            [
              { id: 'pages', label: 'Pages & Web', icon: Globe },
              { id: 'updater', label: 'App Updater', icon: Smartphone },
              { id: 'keystore', label: 'APK Signing', icon: Shield },
              { id: 'github', label: 'GitHub Sync', icon: Github },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="flex-1 px-3 py-1.5 rounded-[2px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5"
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
                  <strong>Build Android APK</strong> runs on both Public and Private repositories.
                </p>
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <StepCheckRow
                  id="pages-source"
                  stepNum="01"
                  title="Ensure Pages eligibility (Public repo on Free, or Pro/Team)"
                  description="The Deploy to GitHub Pages workflow uses enablement: true to turn on GitHub Pages automatically once eligible."
                  actionHref={computed.githubPagesSettingsUrl}
                  actionLabel="Open Pages Settings"
                />
                <StepCheckRow
                  id="pages-push"
                  stepNum="02"
                  title="Push main / master branch to trigger workflows"
                  description="Deploy to GitHub Pages publishes the web PWA and Build Android APK compiles YAPTO-debug.apk (with native Notification Quick Add, Share Sheet capture, direct SAF folder storage, and GitHub Device Flow) under Actions Artifacts."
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
                    onClick={(e) => {
                      if (isNativeApk) {
                        e.preventDefault();
                        void openExternalBrowserUrl(computed.githubVarsUrl).catch(() => {});
                      }
                    }}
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
                  id="var-gh-client-id"
                  label="Variable Name: VITE_GITHUB_CLIENT_ID (Optional)"
                  value="VITE_GITHUB_CLIENT_ID"
                  hint="Public GitHub OAuth App Client ID (with Device Flow enabled) for 1-tap APK sign-in without a PAT."
                />
              </div>
            </>
          )}

          {activeTab === 'updater' && (
            <>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">Automated In-Place Pre-Release Updates</h3>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  Track development builds and update the APK in place directly from your GitHub
                  repository using open-source Android package updaters (such as Obtainium) without
                  visiting an app store or manually side-loading files.
                </p>
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <StepCheckRow
                  id="updater-step-url"
                  stepNum="01"
                  title="Add GitHub Repository to your package updater"
                  description="Add your repository as an app source in your package updater. It automatically monitors the GitHub Releases API."
                  actionHref={computed.githubReleasesUrl}
                  actionLabel="Open GitHub Releases"
                />
                <CopyValueRow
                  id="updater-repo-url"
                  label="App Source URL"
                  value={computed.githubRepoUrl}
                  hint="Paste this URL when adding YAPTO in Obtainium or compatible package updaters."
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <StepCheckRow
                  id="updater-step-prerelease"
                  stepNum="02"
                  title="Enable 'Include pre-releases' in app settings"
                  description="GitHub Actions tags each branch push as a unique pre-release (v1.0.0-pre.<build>). This toggle allows your updater to detect and notify you of newer pre-releases."
                />
                <StepCheckRow
                  id="updater-step-filter"
                  stepNum="03"
                  title="Filter APKs by Regular Expression (targets primary versioned APK)"
                  description="Prevents multi-asset prompts by matching the single versioned installation APK."
                />
                <CopyValueRow
                  id="updater-filter-regex"
                  label="Filter APKs by Regular Expression"
                  value={APP_UPDATER_APK_FILTER_REGEX}
                  hint="Ensures your updater downloads YAPTO-v1.0.0-pre.N.apk automatically."
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <div className="flex items-center justify-between gap-2 pb-1">
                  <h4 className="text-xs font-bold">1-Tap Import Configuration</h4>
                  <span className="text-[11px]" style={{ color: theme.textSecondary }}>
                    Paste into Obtainium Import
                  </span>
                </div>
                <CopyValueRow
                  id="updater-json-config"
                  label="Obtainium App Config (JSON)"
                  value={computed.updaterConfigJson}
                  hint="Copy and paste into your package updater's Import menu to configure all settings automatically."
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <div className="flex items-center justify-between gap-2 pb-1">
                  <h4 className="text-xs font-bold">Certificate Continuity &amp; Current Build</h4>
                  <button
                    type="button"
                    onClick={() => setActiveTab('keystore')}
                    className="text-[11px] font-medium hover:underline cursor-pointer"
                    style={{ color: theme.accent }}
                  >
                    Configure Keystore Secret →
                  </button>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  Android requires in-place updates to match the existing certificate signature. To
                  update without uninstalling first, save a persistent keystore under Actions secret{' '}
                  <code>ANDROID_DEBUG_KEYSTORE_BASE64</code>.
                </p>
                {nativeSigningInfo && (
                  <div
                    className="p-2.5 rounded-[2px] font-mono text-xs space-y-1 mt-2"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    <div className="flex justify-between gap-2">
                      <span style={{ color: theme.textSecondary }}>Installed Package:</span>
                      <span className="select-all">{nativeSigningInfo.packageName}</span>
                    </div>
                    {nativeSigningInfo.versionName && (
                      <div className="flex justify-between gap-2">
                        <span style={{ color: theme.textSecondary }}>Installed Version:</span>
                        <span className="select-all">{nativeSigningInfo.versionName}</span>
                      </div>
                    )}
                    {nativeSigningInfo.versionCode !== undefined && (
                      <div className="flex justify-between gap-2">
                        <span style={{ color: theme.textSecondary }}>Version Code:</span>
                        <span className="select-all">{nativeSigningInfo.versionCode}</span>
                      </div>
                    )}
                    {nativeSigningInfo.sha256 && (
                      <div
                        className="flex flex-col sm:flex-row sm:justify-between gap-1 pt-1 border-t"
                        style={{ borderColor: theme.border }}
                      >
                        <span style={{ color: theme.textSecondary }}>
                          Signing SHA-256 (Obtainium):
                        </span>
                        <span
                          className="select-all text-[11px] break-all"
                          style={{ color: theme.accent }}
                        >
                          {nativeSigningInfo.sha256}
                        </span>
                      </div>
                    )}
                    <div
                      className="flex flex-col sm:flex-row sm:justify-between gap-1 pt-1 border-t"
                      style={{ borderColor: theme.border }}
                    >
                      <span style={{ color: theme.textSecondary }}>Signing SHA-1:</span>
                      <span
                        className="select-all text-[11px] break-all"
                        style={{ color: theme.accent }}
                      >
                        {nativeSigningInfo.sha1 || 'None (Unsigned)'}
                      </span>
                    </div>
                  </div>
                )}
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
                    className="flex items-center gap-1 p-0.5 rounded-[2px]"
                    style={{ backgroundColor: theme.bgSurfaceContainer }}
                  >
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, shell: 'unix' }))}
                      className="min-h-[36px] px-2.5 py-1 rounded-[2px] text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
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
                      className="min-h-[36px] px-2.5 py-1 rounded-[2px] text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor:
                          state.shell === 'windows' ? theme.bgSurface : 'transparent',
                        color: state.shell === 'windows' ? theme.accent : theme.textSecondary,
                      }}
                    >
                      PowerShell
                    </button>
                    <button
                      type="button"
                      onClick={() => setState((prev) => ({ ...prev, shell: 'termux' }))}
                      className="min-h-[36px] px-2.5 py-1 rounded-[2px] text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: state.shell === 'termux' ? theme.bgSurface : 'transparent',
                        color: state.shell === 'termux' ? theme.accent : theme.textSecondary,
                      }}
                    >
                      Android (Termux)
                    </button>
                  </div>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  GitHub Actions automatically bumps <code>versionCode</code> on every CI run and
                  publishes a unique versioned pre-release (<code>v1.0.0-pre.N</code>) on{' '}
                  <strong>GitHub Releases</strong>. To{' '}
                  <strong>update the APK in place without uninstalling first</strong>, store a
                  persistent debug keystore in <code>ANDROID_DEBUG_KEYSTORE_BASE64</code>.
                </p>
                {state.shell === 'termux' && (
                  <div className="pt-1">
                    <CopyValueRow
                      id="cmd-termux-jdk"
                      label="Termux Prerequisite: Install OpenJDK (keytool) on Android"
                      value={termuxInstallCmd}
                      hint="Use Termux from F-Droid or GitHub Releases (not Play Store). Install Termux:API too if you want clipboard piping."
                    />
                  </div>
                )}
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
                    onClick={(e) => {
                      if (isNativeApk) {
                        e.preventDefault();
                        void openExternalBrowserUrl(computed.githubSecretsUrl).catch(() => {});
                      }
                    }}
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
                  hint={
                    state.shell === 'termux'
                      ? 'Keep yapto-debug.keystore backed up privately on your device; never commit *.keystore files.'
                      : 'Or reuse an existing ~/.android/debug.keystore. Never commit *.keystore files.'
                  }
                />
                <CopyValueRow
                  id="cmd-debug-base64"
                  label={`Step B: Encode debug keystore to Base64 (${shellLabel})`}
                  value={debugBase64Cmd}
                  hint={
                    state.shell === 'termux'
                      ? 'With Termux:API installed, pipe to | termux-clipboard-set (or redirect > b64.txt to copy and delete afterwards).'
                      : 'On GNU/Linux you can also run: base64 -w 0 yapto-debug.keystore'
                  }
                />
                <CopyValueRow
                  id="sec-debug-b64"
                  label="Step C: GitHub Actions Secret Name"
                  value="ANDROID_DEBUG_KEYSTORE_BASE64"
                  hint="Save under Settings → Secrets → Actions. Uninstall any older ephemeral-key APK once, then every future CI APK updates in place."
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
                  Required only if you also want signed <code>YAPTO-release.apk</code> builds
                  attached alongside <code>YAPTO-debug.apk</code> on GitHub Releases.
                </p>
                <CopyValueRow
                  id="cmd-keytool"
                  label="Create Android release keystore (Java JDK)"
                  value={keytoolCmd}
                  hint="Never commit the .keystore file (.gitignore already excludes *.keystore)."
                />
                <CopyValueRow
                  id="cmd-base64"
                  label={`Encode release keystore to single-line Base64 (${shellLabel})`}
                  value={base64Cmd}
                  hint={
                    state.shell === 'termux'
                      ? 'With Termux:API installed, append | termux-clipboard-set (or redirect > b64.txt to copy and remove afterwards).'
                      : 'On GNU/Linux you can also run: base64 -w 0 yapto-release.keystore'
                  }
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

          {activeTab === 'github' && (
            <>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">
                  GitHub Sync Setup (Personal Access Token or Device Flow)
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
                  Notes live directly in your chosen device folder while syncing cleanly to any
                  GitHub repository on Web, GitHub Pages, or Android APK—with zero backend secrets
                  required.
                </p>
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <StepCheckRow
                  id="gh-pat-option"
                  stepNum="01"
                  title="Quickest Setup: Personal Access Token (Web & APK)"
                  description="Generate a classic GitHub token with repo scope and paste it directly inside GitHub Cloud Sync. Works immediately everywhere."
                  actionHref={computed.githubTokensUrl}
                  actionLabel="Create GitHub Token"
                />
                <StepCheckRow
                  id="gh-oauth-device"
                  stepNum="02"
                  title="Optional APK 1-Tap Sign-In: Enable Device Flow on a GitHub OAuth App"
                  description="In GitHub Developer Settings → OAuth Apps, create an app, check Enable Device Flow, and copy the public Client ID into VITE_GITHUB_CLIENT_ID under Actions Variables (no Client Secret needed for Device Flow)."
                  actionHref={computed.githubDeveloperAppsUrl}
                  actionLabel="Open Developer Settings"
                />
                <StepCheckRow
                  id="gh-server-oauth"
                  stepNum="03"
                  title="Optional Self-Hosted Node Server OAuth"
                  description="If running server.ts on your own host, set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in .env and register the callback URL below in your GitHub OAuth App."
                />
              </div>

              <div className="space-y-1 border-t pt-3" style={{ borderColor: theme.border }}>
                <CopyValueRow
                  id="gh-var-client-id"
                  label="GitHub Actions Variable (Public Client ID)"
                  value="VITE_GITHUB_CLIENT_ID"
                  hint="Safe public identifier when Device Flow is enabled."
                />
                <CopyValueRow
                  id="gh-callback-url"
                  label="Self-Hosted Express OAuth Callback URL (Optional)"
                  value={
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/auth/callback`
                      : 'http://localhost:3000/auth/callback'
                  }
                  hint="Only required when hosting server.ts yourself."
                />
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
            className="px-4 py-2 rounded-[2px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
