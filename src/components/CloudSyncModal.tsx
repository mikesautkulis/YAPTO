import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Cloud,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  FolderDown,
  ShieldCheck,
  Github,
  X,
  FolderSync,
  Info,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  BookOpen,
} from 'lucide-react';
import { AppSettings, ThemeDefinition, RemoteCloudFile } from '../types';
import { CloudSyncService } from '../services/cloudSyncService';
import {
  GitHubSyncService,
  GitHubRepoInfo,
  GitHubDeviceCodeResponse,
} from '../services/githubSyncService';
import {
  GITHUB_NEW_TOKEN_URL,
  isNativeAndroidApp,
  openExternalBrowserUrl,
} from '../utils/nativeRuntime';
import { BrandMark } from './BrandMark';
import { SetupGuideTab } from './EnvSetupGuideModal';
import { getErrorMessage } from '../utils/errorUtils';
import { isTrustedOAuthOrigin } from '../utils/oauthOrigin';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onTriggerSync: () => void;
  isSyncing: boolean;
  onImportRemoteFile: (file: RemoteCloudFile) => void;
  onOpenSetupGuide?: (tab?: SetupGuideTab) => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  isOpen,
  onClose,
  settings,
  theme,
  onUpdateSettings,
  onTriggerSync,
  isSyncing,
  onImportRemoteFile,
  onOpenSetupGuide,
}) => {
  const isNativeApk = isNativeAndroidApp();
  const [activeTab, setActiveTab] = useState<'status' | 'explorer'>('status');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // GitHub state
  const [ghConfigured, setGhConfigured] = useState<boolean>(true);
  const [ghSessionConnected, setGhSessionConnected] = useState<boolean>(
    Boolean(settings.cloudSync.github?.connected)
  );
  const [ghCallbackUrl, setGhCallbackUrl] = useState<string>('');
  const [ghRepos, setGhRepos] = useState<GitHubRepoInfo[]>([]);
  const [ghLoadingRepos, setGhLoadingRepos] = useState(false);
  const [ghConnecting, setGhConnecting] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [showGhSetupHelp, setShowGhSetupHelp] = useState(false);
  const [showGhAdvanced, setShowGhAdvanced] = useState(false);
  const [ghPatInput, setGhPatInput] = useState<string>('');
  const [ghClientId, setGhClientId] = useState<string>(() => GitHubSyncService.getStoredClientId());
  const [ghApkAuthMethod, setGhApkAuthMethod] = useState<'device' | 'pat'>(() =>
    GitHubSyncService.getStoredClientId() ? 'device' : 'pat'
  );
  const [ghDeviceFlow, setGhDeviceFlow] = useState<GitHubDeviceCodeResponse | null>(null);
  const [ghPopupFallbackSuggested, setGhPopupFallbackSuggested] = useState(false);
  const oauthPopupRef = useRef<Window | null>(null);
  const oauthPopupTimerRef = useRef<number | null>(null);

  const clearOAuthPopupWatcher = useCallback(() => {
    if (oauthPopupTimerRef.current !== null) {
      window.clearInterval(oauthPopupTimerRef.current);
      oauthPopupTimerRef.current = null;
    }
    oauthPopupRef.current = null;
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearOAuthPopupWatcher();
    }
    return () => clearOAuthPopupWatcher();
  }, [isOpen, clearOAuthPopupWatcher]);

  // Remote Explorer state
  const [remoteFiles, setRemoteFiles] = useState<RemoteCloudFile[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [explorerError, setExplorerError] = useState<string | null>(null);

  const handleCopyValue = useCallback(async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  }, []);

  const loadGitHubSession = useCallback(async () => {
    try {
      const status = await GitHubSyncService.getStatus();
      setGhConfigured(status.configured);
      setGhCallbackUrl(status.callbackUrl || `${window.location.origin}/auth/callback`);
      setGhSessionConnected(status.connected);

      if (status.connected) {
        setGhLoadingRepos(true);
        try {
          const repos = await GitHubSyncService.listRepos();
          setGhRepos(repos);
          const currentRepo = settings.cloudSync.github?.repo;
          const fallbackRepo = currentRepo || repos[0]?.fullName || '';
          const matched = repos.find((r) => r.fullName === fallbackRepo);
          const nextBranch = settings.cloudSync.github?.branch || matched?.defaultBranch || 'main';
          if (
            !settings.cloudSync.github?.connected ||
            settings.cloudSync.github?.accountName !== status.login ||
            settings.cloudSync.github?.repo !== fallbackRepo ||
            settings.cloudSync.github?.branch !== nextBranch
          ) {
            onUpdateSettings({
              ...settings,
              cloudSync: {
                ...settings.cloudSync,
                github: {
                  connected: true,
                  accountName: status.login,
                  accountEmail: status.email,
                  repo: fallbackRepo,
                  branch: nextBranch,
                  autoSync: settings.cloudSync.github?.autoSync ?? true,
                  lastSynced: settings.cloudSync.github?.lastSynced,
                },
              },
            });
          }
        } catch (err: unknown) {
          setGhError(getErrorMessage(err, 'Unable to list GitHub repositories.'));
        } finally {
          setGhLoadingRepos(false);
        }
      } else if (settings.cloudSync.github?.connected) {
        onUpdateSettings({
          ...settings,
          cloudSync: {
            ...settings.cloudSync,
            github: {
              ...settings.cloudSync.github,
              connected: false,
            },
          },
        });
      }
    } catch {
      setGhConfigured(false);
      setGhCallbackUrl(`${window.location.origin}/auth/callback`);
    }
  }, [settings, onUpdateSettings]);

  const loadRemoteExplorer = useCallback(async () => {
    const ghActive = Boolean(ghSessionConnected && settings.cloudSync.github?.repo);
    if (!ghActive) {
      setRemoteFiles([]);
      setExplorerError(null);
      return;
    }

    setLoadingRemote(true);
    setExplorerError(null);
    try {
      const res = await CloudSyncService.fetchAllRemoteFiles({
        githubConnected: ghActive,
        githubRepo: settings.cloudSync.github?.repo,
        githubBranch: settings.cloudSync.github?.branch || 'main',
      });
      setRemoteFiles(res.files);
      if (res.githubError) {
        setExplorerError(res.githubError);
      }
    } catch (err: unknown) {
      setExplorerError(getErrorMessage(err, 'Failed to fetch GitHub repository files.'));
    } finally {
      setLoadingRemote(false);
    }
  }, [settings.cloudSync.github?.repo, settings.cloudSync.github?.branch, ghSessionConnected]);

  useEffect(() => {
    if (!isOpen) return;
    void loadGitHubSession();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (settings.cloudSync.github?.connected) {
      setGhSessionConnected(true);
    }
  }, [isOpen, settings.cloudSync.github?.connected]);

  // Cancellable background polling for GitHub OAuth Device Flow in Android APK
  useEffect(() => {
    if (!isOpen || !ghDeviceFlow || ghSessionConnected) return;
    let cancelled = false;
    let timerId: number | undefined;
    let currentIntervalMs = Math.max(5, ghDeviceFlow.interval) * 1000;

    const schedulePoll = (delayMs: number) => {
      if (cancelled) return;
      timerId = window.setTimeout(() => {
        void (async () => {
          if (cancelled) return;
          try {
            const res = await GitHubSyncService.pollDeviceTokenOnce(
              ghClientId,
              ghDeviceFlow.deviceCode
            );
            if (cancelled) return;
            if (res.status === 'authorized') {
              setGhDeviceFlow(null);
              setGhConnecting(false);
              setGhError(null);
              await loadGitHubSession();
              return;
            }
            if (res.interval) {
              currentIntervalMs = Math.max(5, res.interval) * 1000;
            }
            schedulePoll(currentIntervalMs);
          } catch (err: unknown) {
            if (cancelled) return;
            setGhDeviceFlow(null);
            setGhConnecting(false);
            setGhError(getErrorMessage(err, 'GitHub Device Flow authorization failed.'));
          }
        })();
      }, delayMs);
    };

    schedulePoll(currentIntervalMs);
    return () => {
      cancelled = true;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [isOpen, ghDeviceFlow, ghSessionConnected, ghClientId, loadGitHubSession]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'explorer') return;
    void loadRemoteExplorer();
  }, [isOpen, activeTab, loadRemoteExplorer]);

  // Listen for OAuth popup completion postMessage with strict exact-origin validation
  useEffect(() => {
    if (!isOpen) return;
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin, window.location.origin)) {
        return;
      }
      if (event.data?.type === 'GITHUB_OAUTH_SUCCESS') {
        clearOAuthPopupWatcher();
        setGhConnecting(false);
        setGhError(null);
        setGhPopupFallbackSuggested(false);
        void loadGitHubSession();
      } else if (event.data?.type === 'GITHUB_OAUTH_ERROR') {
        clearOAuthPopupWatcher();
        setGhConnecting(false);
        setGhError(event.data.error || 'GitHub authentication failed.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, loadGitHubSession, clearOAuthPopupWatcher]);

  if (!isOpen) return null;

  const handleGitHubConnect = async () => {
    clearOAuthPopupWatcher();
    setGhError(null);
    setGhPopupFallbackSuggested(false);
    setGhConnecting(true);
    try {
      const { url } = await GitHubSyncService.getAuthUrl();
      const popup = window.open(url, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setGhConnecting(false);
        setGhPopupFallbackSuggested(true);
        setGhError('Popup was blocked by your browser. Allow popups or use Device Flow instead.');
        return;
      }
      oauthPopupRef.current = popup;
      const startedAt = Date.now();
      oauthPopupTimerRef.current = window.setInterval(() => {
        const activePopup = oauthPopupRef.current;
        if (!activePopup || activePopup.closed) {
          clearOAuthPopupWatcher();
          setGhConnecting(false);
          setGhPopupFallbackSuggested(true);
          setGhError('Sign-in window closed before completion. Retry or use Device Flow.');
        } else if (Date.now() - startedAt > 5 * 60 * 1000) {
          clearOAuthPopupWatcher();
          setGhConnecting(false);
          setGhPopupFallbackSuggested(true);
          setGhError('Sign-in timed out. Please retry or use Device Flow.');
        }
      }, 600);
    } catch (err: unknown) {
      clearOAuthPopupWatcher();
      setGhConnecting(false);
      setGhError(getErrorMessage(err, 'Unable to start GitHub connection.'));
      setShowGhSetupHelp(true);
    }
  };

  const handleGitHubStartDeviceFlow = async () => {
    setGhError(null);
    setGhConnecting(true);
    try {
      const flow = await GitHubSyncService.startDeviceFlow(ghClientId);
      setGhDeviceFlow(flow);
    } catch (err: unknown) {
      setGhDeviceFlow(null);
      setGhConnecting(false);
      setGhError(getErrorMessage(err, 'Unable to start GitHub OAuth Device Flow.'));
    }
  };

  const handleGitHubCancelDeviceFlow = () => {
    setGhDeviceFlow(null);
    setGhConnecting(false);
    setGhError(null);
  };

  const handleGitHubConnectPat = async () => {
    setGhError(null);
    setGhConnecting(true);
    try {
      await GitHubSyncService.connectWithToken(ghPatInput);
      setGhPatInput('');
      setGhDeviceFlow(null);
      await loadGitHubSession();
    } catch (err: unknown) {
      setGhError(getErrorMessage(err, 'Unable to verify GitHub Personal Access Token.'));
    } finally {
      setGhConnecting(false);
    }
  };

  const handleGitHubDisconnect = async () => {
    setGhError(null);
    setGhDeviceFlow(null);
    setGhConnecting(false);
    await GitHubSyncService.logout().catch(() => {});
    setGhSessionConnected(false);
    setGhRepos([]);
    onUpdateSettings({
      ...settings,
      cloudSync: {
        ...settings.cloudSync,
        github: {
          connected: false,
          repo: settings.cloudSync.github?.repo || '',
          branch: settings.cloudSync.github?.branch || 'main',
          autoSync: true,
        },
      },
    });
  };

  const formatLastSync = (timestamp?: number) => {
    if (!timestamp) return 'Never';
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const ghReady = Boolean(ghSessionConnected && settings.cloudSync.github?.repo);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pt-safe pb-safe px-safe bg-black/60 select-none">
      <div
        className="w-full max-w-lg rounded-[2px] p-5 sm:p-6 border flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px))] sm:max-h-[90vh] animate-in fade-in zoom-in-95 duration-150"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between pb-3 border-b gap-2"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-10 h-10 rounded-[2px] flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <BrandMark size={24} accentColor={theme.accent} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-bold truncate">GitHub Cloud Sync</h2>
                <Cloud size={15} style={{ color: theme.accent }} aria-hidden="true" />
              </div>
              <p className="text-xs truncate" style={{ color: theme.textSecondary }}>
                Two-way repository sync alongside your local notebook folder
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenSetupGuide && (
              <button
                type="button"
                onClick={() => onOpenSetupGuide('github')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textPrimary,
                }}
              >
                <BookOpen size={13} style={{ color: theme.accent }} />
                <span>Setup Guide</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cloud sync modal"
              className="p-2 rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-2 mt-4 mb-2">
          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-[2px] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap hover:brightness-110 ${
              activeTab === 'status' ? '' : 'opacity-75 hover:opacity-100'
            }`}
            style={{
              backgroundColor:
                activeTab === 'status' ? theme.accentTonal : theme.bgSurfaceContainer,
              color: activeTab === 'status' ? theme.accent : theme.textPrimary,
            }}
          >
            GitHub Repository
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('explorer')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-[2px] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap hover:brightness-110 ${
              activeTab === 'explorer' ? '' : 'opacity-75 hover:opacity-100'
            }`}
            style={{
              backgroundColor:
                activeTab === 'explorer' ? theme.accentTonal : theme.bgSurfaceContainer,
              color: activeTab === 'explorer' ? theme.accent : theme.textPrimary,
            }}
          >
            Repository Files
          </button>
        </div>

        {/* Content body */}
        {activeTab === 'status' ? (
          <div className="flex-1 overflow-y-auto space-y-3 py-2">
            {/* GitHub Card */}
            <div
              className="p-4 rounded-[2px] border transition-all space-y-3"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-[2px] bg-neutral-800 flex items-center justify-center text-white font-bold text-sm border border-white/10 shrink-0">
                    <Github size={18} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold">GitHub</h4>
                    <p className="text-xs truncate" style={{ color: theme.textSecondary }}>
                      {ghSessionConnected
                        ? [
                            settings.cloudSync.github?.accountName ||
                              settings.cloudSync.github?.accountEmail ||
                              'Connected',
                            settings.cloudSync.github?.repo
                              ? `${settings.cloudSync.github.repo} (${settings.cloudSync.github.branch || 'main'})`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : !isNativeApk && ghConfigured
                          ? 'One-click OAuth sign-in'
                          : isNativeApk
                            ? 'OAuth Device Flow or PAT'
                            : 'Personal Access Token'}
                    </p>
                  </div>
                </div>

                {ghSessionConnected ? (
                  <button
                    type="button"
                    onClick={handleGitHubDisconnect}
                    className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Disconnect
                  </button>
                ) : !isNativeApk && ghConfigured ? (
                  <button
                    type="button"
                    onClick={handleGitHubConnect}
                    disabled={ghConnecting}
                    className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold transition-all cursor-pointer text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {ghConnecting ? 'Connecting...' : 'Connect GitHub'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void openExternalBrowserUrl(GITHUB_NEW_TOKEN_URL)}
                    className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-110"
                    style={{
                      backgroundColor: theme.bgSurface,
                      color: theme.accent,
                    }}
                  >
                    <ExternalLink size={12} />
                    <span>Create Token</span>
                  </button>
                )}
              </div>

              {ghSessionConnected && (
                <div
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t"
                  style={{ borderColor: theme.border }}
                >
                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-semibold opacity-70 block mb-1">
                      Repository (owner/repo)
                    </label>
                    {ghRepos.length > 0 ? (
                      <select
                        value={settings.cloudSync.github?.repo || ''}
                        onChange={(e) => {
                          const nextRepo = e.target.value;
                          const matched = ghRepos.find((r) => r.fullName === nextRepo);
                          onUpdateSettings({
                            ...settings,
                            cloudSync: {
                              ...settings.cloudSync,
                              github: {
                                ...settings.cloudSync.github,
                                connected: true,
                                autoSync: true,
                                repo: nextRepo,
                                branch:
                                  matched?.defaultBranch ||
                                  settings.cloudSync.github?.branch ||
                                  'main',
                              },
                            },
                          });
                        }}
                        className="w-full px-2.5 py-2 rounded-[2px] border text-xs outline-none cursor-pointer"
                        style={{
                          backgroundColor: theme.bgSurface,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        }}
                      >
                        <option value="">Select repository...</option>
                        {ghRepos.map((r) => (
                          <option key={r.fullName} value={r.fullName}>
                            {r.fullName} {r.private ? '(Private)' : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={settings.cloudSync.github?.repo || ''}
                        onChange={(e) => {
                          onUpdateSettings({
                            ...settings,
                            cloudSync: {
                              ...settings.cloudSync,
                              github: {
                                ...settings.cloudSync.github,
                                connected: true,
                                autoSync: true,
                                repo: e.target.value,
                              },
                            },
                          });
                        }}
                        placeholder={ghLoadingRepos ? 'Loading repositories...' : 'owner/my-notes'}
                        className="w-full px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                        style={{
                          backgroundColor: theme.bgSurface,
                          borderColor: theme.border,
                          color: theme.textPrimary,
                        }}
                      />
                    )}
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold opacity-70 block mb-1">
                      Branch
                    </label>
                    <input
                      type="text"
                      value={settings.cloudSync.github?.branch || 'main'}
                      onChange={(e) => {
                        onUpdateSettings({
                          ...settings,
                          cloudSync: {
                            ...settings.cloudSync,
                            github: {
                              ...settings.cloudSync.github,
                              connected: true,
                              autoSync: true,
                              branch: e.target.value,
                            },
                          },
                        });
                      }}
                      placeholder="main"
                      className="w-full px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                      style={{
                        backgroundColor: theme.bgSurface,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    />
                  </div>
                </div>
              )}

              {ghError && (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-red-400">{ghError}</p>
                  {!isNativeApk && !ghSessionConnected && ghPopupFallbackSuggested && (
                    <button
                      type="button"
                      onClick={() => {
                        setGhApkAuthMethod('device');
                        void handleGitHubStartDeviceFlow();
                      }}
                      className="min-h-[38px] px-3 py-1 rounded-[2px] border text-xs font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                      style={{
                        borderColor: theme.accent,
                        color: theme.accent,
                      }}
                    >
                      Use Device Flow instead
                    </button>
                  )}
                </div>
              )}

              {!ghSessionConnected && (isNativeApk || ghPopupFallbackSuggested || ghDeviceFlow) && (
                <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: theme.border }}>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: theme.textPrimary }}
                    >
                      Sign-In Method
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setGhApkAuthMethod('device')}
                        className={`px-2.5 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap hover:brightness-110 transition-all ${
                          ghApkAuthMethod === 'device' ? '' : 'opacity-75'
                        }`}
                        style={{
                          backgroundColor:
                            ghApkAuthMethod === 'device' ? theme.accentTonal : theme.bgSurface,
                          color: ghApkAuthMethod === 'device' ? theme.accent : theme.textPrimary,
                        }}
                      >
                        OAuth Device Flow
                      </button>
                      <button
                        type="button"
                        onClick={() => setGhApkAuthMethod('pat')}
                        className={`px-2.5 py-1 rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap hover:brightness-110 transition-all ${
                          ghApkAuthMethod === 'pat' ? '' : 'opacity-75'
                        }`}
                        style={{
                          backgroundColor:
                            ghApkAuthMethod === 'pat' ? theme.accentTonal : theme.bgSurface,
                          color: ghApkAuthMethod === 'pat' ? theme.accent : theme.textPrimary,
                        }}
                      >
                        Access Token
                      </button>
                    </div>
                  </div>

                  {ghApkAuthMethod === 'device' ? (
                    ghDeviceFlow ? (
                      <div
                        className="p-3 rounded-[2px] border space-y-2.5"
                        style={{
                          backgroundColor: theme.bgSurface,
                          borderColor: theme.border,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px]" style={{ color: theme.textSecondary }}>
                            Enter this one-time code on GitHub:
                          </span>
                          <button
                            type="button"
                            onClick={handleGitHubCancelDeviceFlow}
                            className="text-[11px] text-red-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Cancel
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <code
                            className="text-base font-mono font-bold tracking-widest select-all"
                            style={{ color: theme.accent }}
                          >
                            {ghDeviceFlow.userCode}
                          </code>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleCopyValue('gh-code', ghDeviceFlow.userCode)}
                              className="min-h-[36px] px-2.5 py-1 rounded-[2px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110 transition-all"
                              style={{
                                backgroundColor: theme.bgSurfaceContainer,
                                color: theme.textPrimary,
                              }}
                            >
                              {copiedKey === 'gh-code' ? <Check size={12} /> : <Copy size={12} />}
                              <span>{copiedKey === 'gh-code' ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void handleCopyValue('gh-code', ghDeviceFlow.userCode);
                                void openExternalBrowserUrl(ghDeviceFlow.verificationUri);
                              }}
                              className="min-h-[36px] px-3 py-1 rounded-[2px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              style={{
                                backgroundColor: theme.accent,
                                color: theme.accentForeground,
                              }}
                            >
                              <ExternalLink size={12} />
                              <span>Open GitHub</span>
                            </button>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2 text-[11px]"
                          style={{ color: theme.textSecondary }}
                        >
                          <RefreshCw size={12} className="animate-spin shrink-0" />
                          <span>
                            Waiting for authorization at {ghDeviceFlow.verificationUri}...
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={ghClientId}
                            onChange={(e) => {
                              setGhClientId(e.target.value);
                              GitHubSyncService.setStoredClientId(e.target.value);
                            }}
                            placeholder="GitHub OAuth App Client ID (Iv1. / Ov23li...)"
                            className="flex-1 min-w-0 px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                            style={{
                              backgroundColor: theme.bgSurface,
                              borderColor: theme.border,
                              color: theme.textPrimary,
                            }}
                          />
                          <button
                            type="button"
                            onClick={handleGitHubStartDeviceFlow}
                            disabled={ghConnecting || !ghClientId.trim()}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-[2px] text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Sign in with GitHub
                          </button>
                        </div>
                        <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                          No Client Secret needed. Enable <strong>Device Flow</strong> in your
                          GitHub OAuth App settings (or set{' '}
                          <code className="font-mono">VITE_GITHUB_CLIENT_ID</code> in Actions
                          Variables).
                        </p>
                      </div>
                    )
                  ) : (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={ghPatInput}
                          onChange={(e) => setGhPatInput(e.target.value)}
                          placeholder="Paste token (ghp_... or github_pat_...)"
                          className="flex-1 min-w-0 px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                          style={{
                            backgroundColor: theme.bgSurface,
                            borderColor: theme.border,
                            color: theme.textPrimary,
                          }}
                        />
                        <button
                          type="button"
                          onClick={handleGitHubConnectPat}
                          disabled={ghConnecting || !ghPatInput.trim()}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-[2px] text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {ghConnecting ? 'Verifying...' : 'Connect'}
                        </button>
                      </div>
                      <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                        Tap <strong>Create Token</strong> above to generate a token with{' '}
                        <code className="font-mono">repo</code> access—no OAuth App required.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {!ghSessionConnected && !isNativeApk && !ghConfigured && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={ghPatInput}
                      onChange={(e) => setGhPatInput(e.target.value)}
                      placeholder="Paste token (ghp_... or github_pat_...)"
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                      style={{
                        backgroundColor: theme.bgSurface,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleGitHubConnectPat}
                      disabled={ghConnecting || !ghPatInput.trim()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-[2px] text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {ghConnecting ? 'Verifying...' : 'Connect'}
                    </button>
                  </div>
                  <p className="text-[11px]" style={{ color: theme.textSecondary }}>
                    Tap <strong>Create Token</strong> above to generate a token with{' '}
                    <code className="font-mono">repo</code> access in seconds—no server secrets
                    needed.
                  </p>
                </div>
              )}

              {!ghSessionConnected && !isNativeApk && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowGhAdvanced((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer"
                    style={{ color: theme.textSecondary }}
                  >
                    {showGhAdvanced || showGhSetupHelp ? (
                      <ChevronUp size={13} />
                    ) : (
                      <ChevronDown size={13} />
                    )}
                    <span>
                      {ghConfigured
                        ? 'Advanced (Use Personal Access Token Instead)'
                        : 'Advanced (Self-Hosted Server OAuth Info)'}
                    </span>
                  </button>

                  {(showGhAdvanced || showGhSetupHelp) && (
                    <div
                      className="pt-2.5 border-t text-[11px] space-y-2"
                      style={{
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      {ghConfigured && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold" style={{ color: theme.textPrimary }}>
                              Personal Access Token
                            </span>
                            <button
                              type="button"
                              onClick={() => void openExternalBrowserUrl(GITHUB_NEW_TOKEN_URL)}
                              className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                              style={{ color: theme.accent }}
                            >
                              <ExternalLink size={11} />
                              <span>Create Token</span>
                            </button>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="password"
                              value={ghPatInput}
                              onChange={(e) => setGhPatInput(e.target.value)}
                              placeholder="ghp_... or github_pat_..."
                              className="flex-1 min-w-0 px-2.5 py-2 rounded-[2px] border text-xs outline-none"
                              style={{
                                backgroundColor: theme.bgSurface,
                                borderColor: theme.border,
                                color: theme.textPrimary,
                              }}
                            />
                            <button
                              type="button"
                              onClick={handleGitHubConnectPat}
                              disabled={ghConnecting || !ghPatInput.trim()}
                              className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              {ghConnecting ? 'Verifying...' : 'Connect PAT'}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Info size={12} />
                          <span>Optional Web Server OAuth Callback URL</span>
                        </div>
                        <code
                          className="block font-mono text-[10px] break-all opacity-90"
                          style={{ color: theme.accent }}
                        >
                          {ghCallbackUrl || `${window.location.origin}/auth/callback`}
                        </code>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {ghSessionConnected && (
                <div
                  className="pt-2.5 border-t space-y-2"
                  style={{ borderColor: theme.border, color: theme.textSecondary }}
                >
                  <div className="flex items-center gap-2 text-xs">
                    <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                    <span className="text-emerald-400">Repository linked</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">
                      Last synced: {formatLastSync(settings.cloudSync.github?.lastSynced)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Sync Settings */}
            <div
              className="p-3.5 rounded-[2px] border text-xs space-y-2.5"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold block">Auto-Sync Interval</span>
                  <span style={{ color: theme.textSecondary }}>
                    Sync changes with GitHub in the background while connected
                  </span>
                </div>
                <select
                  value={settings.cloudSync.autoSyncIntervalMinutes}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      cloudSync: {
                        ...settings.cloudSync,
                        autoSyncIntervalMinutes: Number(e.target.value),
                      },
                    })
                  }
                  className="px-2.5 py-1.5 rounded-[2px] border outline-none font-medium cursor-pointer"
                  style={{
                    backgroundColor: theme.bgSurface,
                    borderColor: theme.border,
                    color: theme.accent,
                  }}
                >
                  <option value={0}>Manual Only</option>
                  <option value={5}>Every 5 minutes</option>
                  <option value={15}>Every 15 minutes</option>
                  <option value={60}>Every 1 hour</option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1 text-[11px] opacity-85">
                <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
                <span>
                  Notes live directly in your chosen folder. Any overwrite of an existing remote
                  GitHub file prompts for confirmation first.
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* Real GitHub Repository Files Explorer Tab */
          <div className="flex-1 overflow-y-auto space-y-2.5 py-2">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs opacity-75">
                Browse remote notes in your connected GitHub repository:
              </p>
              <button
                type="button"
                onClick={loadRemoteExplorer}
                disabled={loadingRemote || !ghReady}
                className="flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-[11px] font-semibold hover:brightness-110 transition-all cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                <RefreshCw size={12} className={loadingRemote ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {explorerError && (
              <div className="p-2.5 rounded-[2px] border border-red-500/40 text-xs text-red-400">
                {explorerError}
              </div>
            )}

            {!ghReady ? (
              <div className="py-12 text-center space-y-2 opacity-70">
                <FolderSync size={32} className="mx-auto opacity-60" />
                <p className="text-xs font-medium">No active GitHub repository selected</p>
                <p className="text-[11px]">
                  Connect GitHub and select a repository under GitHub Repository to browse remote
                  notes.
                </p>
              </div>
            ) : loadingRemote ? (
              <div className="py-12 text-center text-xs opacity-70">
                Loading GitHub repository notes...
              </div>
            ) : remoteFiles.length === 0 ? (
              <div className="py-12 text-center space-y-2 opacity-70">
                <FolderSync size={32} className="mx-auto opacity-60" />
                <p className="text-xs font-medium">No remote notes found yet</p>
                <p className="text-[11px]">
                  Click Sync Now below to upload your notebook notes to GitHub.
                </p>
              </div>
            ) : (
              remoteFiles.map((rf) => (
                <div
                  key={rf.id}
                  className="p-3 rounded-[2px] border flex items-center justify-between transition-colors hover:border-current"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className="w-8 h-8 rounded-[2px] flex items-center justify-center shrink-0 font-bold text-xs"
                      style={{
                        backgroundColor: 'rgba(255,255,255,0.1)',
                        color: theme.textPrimary,
                      }}
                    >
                      <Github size={15} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-xs block truncate">
                        {rf.relativePath || rf.name}
                      </span>
                      <span className="text-[11px] opacity-70 block">
                        GitHub · {rf.size} · {rf.modifiedAt}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onImportRemoteFile(rf);
                      onClose();
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-[2px] text-xs font-semibold transition-colors shrink-0 ml-2 cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentForeground,
                    }}
                  >
                    <FolderDown size={14} />
                    <span>Import</span>
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div
          className="pt-4 border-t flex items-center justify-between"
          style={{ borderColor: theme.border }}
        >
          <span className="text-xs opacity-65">
            {ghReady
              ? `Ready: GitHub (${settings.cloudSync.github?.repo})`
              : 'Connect GitHub and select a repository to sync'}
          </span>

          <button
            type="button"
            onClick={onTriggerSync}
            disabled={isSyncing || !ghReady}
            className="flex items-center gap-2 px-4 py-2 rounded-[2px] text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentForeground,
            }}
          >
            <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />
            <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
