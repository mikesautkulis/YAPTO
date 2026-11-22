import React, { useState, useEffect, useCallback } from 'react';
import {
  Cloud,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  FolderDown,
  ShieldCheck,
  AlertTriangle,
  Github,
  X,
  FolderSync,
  LogOut,
  Info,
  ExternalLink,
  KeyRound,
  Smartphone,
  ChevronDown,
  ChevronUp,
  BookOpen,
} from 'lucide-react';
import { AppSettings, ThemeDefinition, RemoteCloudFile } from '../types';
import { CloudSyncService } from '../services/cloudSyncService';
import {
  signInWithGoogleDrive,
  signInWithNativeGoogleAndroid,
  signInWithGoogleLoopbackBrowser,
  cancelGoogleLoopbackBrowserSignIn,
  signOutGoogleDrive,
  getGoogleAccessToken,
  initGoogleAuth,
  classifyGoogleAuthError,
  getGoogleAuthDiagnostics,
  startGoogleSystemBrowserSignIn,
  completeGoogleAuthFromInput,
  GoogleAuthErrorInfo,
} from '../services/googleAuthService';
import {
  GitHubSyncService,
  GitHubRepoInfo,
  GitHubDeviceCodeResponse,
} from '../services/githubSyncService';
import { DropboxSyncService } from '../services/dropboxSyncService';
import { getNativeAppSigningInfo } from '../services/yaptoNativeBridge';
import {
  GITHUB_NEW_TOKEN_URL,
  getDropboxPkceRedirectUri,
  getSavedGoogleBrowserClientId,
  getSavedGoogleRelayUrl,
  isNativeAndroidApp,
  openExternalBrowserUrl,
  setSavedGoogleBrowserClientId,
  setSavedGoogleRelayUrl,
} from '../utils/nativeRuntime';
import { BrandMark } from './BrandMark';
import { SetupGuideTab } from './EnvSetupGuideModal';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onTriggerSync: () => void;
  isSyncing: boolean;
  onImportRemoteFile: (file: RemoteCloudFile) => void;
  googleNeedsAuth?: boolean;
  onGoogleSessionChange?: (needsAuth: boolean) => void;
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
  googleNeedsAuth = false,
  onGoogleSessionChange,
  onOpenSetupGuide,
}) => {
  const isNativeApk = isNativeAndroidApp();
  const [activeTab, setActiveTab] = useState<'status' | 'explorer'>('status');
  const [driveLoggingIn, setDriveLoggingIn] = useState(false);
  const [driveError, setDriveError] = useState<GoogleAuthErrorInfo | null>(null);
  const [showDriveDiagnostics, setShowDriveDiagnostics] = useState(false);
  const [hasDriveToken, setHasDriveToken] = useState<boolean>(() =>
    Boolean(getGoogleAccessToken())
  );
  const [driveRelayUrl, setDriveRelayUrl] = useState<string>(() => getSavedGoogleRelayUrl());
  const [driveBrowserClientId, setDriveBrowserClientId] = useState<string>(() =>
    getSavedGoogleBrowserClientId()
  );
  const [driveBrowserClientSecret, setDriveBrowserClientSecret] = useState<string>('');
  const [driveBrowserMode, setDriveBrowserMode] = useState<'loopback' | 'relay'>(() =>
    getSavedGoogleRelayUrl() ? 'relay' : 'loopback'
  );
  const [driveBrowserStage, setDriveBrowserStage] = useState<
    null | 'opening' | 'waiting' | 'exchanging'
  >(null);
  const [driveManualToken, setDriveManualToken] = useState<string>('');
  const [showDriveAdvanced, setShowDriveAdvanced] = useState(false);
  const [nativeSigningInfo, setNativeSigningInfo] = useState<{
    packageName: string;
    sha1: string;
    versionName?: string;
    versionCode?: number;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Dropbox state
  const [dbxConfigured, setDbxConfigured] = useState<boolean>(true);
  const [dbxSessionConnected, setDbxSessionConnected] = useState<boolean>(
    Boolean(settings.cloudSync.dropbox?.connected)
  );
  const [dbxCallbackUrl, setDbxCallbackUrl] = useState<string>('');
  const [dbxConnecting, setDbxConnecting] = useState(false);
  const [dbxError, setDbxError] = useState<string | null>(null);
  const [showDbxSetupHelp, setShowDbxSetupHelp] = useState(false);
  const [showDbxAdvanced, setShowDbxAdvanced] = useState(false);
  const [dbxAuthMethod, setDbxAuthMethod] = useState<'pkce' | 'token'>('pkce');
  const [dbxAppKey, setDbxAppKey] = useState<string>(() => DropboxSyncService.getStoredAppKey());
  const [dbxPkceCodeInput, setDbxPkceCodeInput] = useState<string>('');
  const [dbxDirectToken, setDbxDirectToken] = useState<string>('');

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

  // Real remote explorer state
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

  const loadDropboxSession = useCallback(async () => {
    try {
      const status = await DropboxSyncService.getStatus();
      setDbxConfigured(status.configured);
      setDbxCallbackUrl(status.callbackUrl || `${window.location.origin}/auth/dropbox/callback`);
      setDbxSessionConnected(status.connected);

      if (status.connected) {
        const nextEmail = status.email || status.accountName;
        if (
          !settings.cloudSync.dropbox.connected ||
          settings.cloudSync.dropbox.accountName !== status.accountName ||
          settings.cloudSync.dropbox.accountEmail !== nextEmail
        ) {
          onUpdateSettings({
            ...settings,
            cloudSync: {
              ...settings.cloudSync,
              dropbox: {
                ...settings.cloudSync.dropbox,
                connected: true,
                accountName: status.accountName,
                accountEmail: nextEmail,
                autoSync: settings.cloudSync.dropbox.autoSync ?? true,
              },
            },
          });
        }
      } else if (settings.cloudSync.dropbox.connected) {
        onUpdateSettings({
          ...settings,
          cloudSync: {
            ...settings.cloudSync,
            dropbox: {
              ...settings.cloudSync.dropbox,
              connected: false,
            },
          },
        });
      }
    } catch {
      setDbxConfigured(false);
      setDbxCallbackUrl(`${window.location.origin}/auth/dropbox/callback`);
    }
  }, [settings, onUpdateSettings]);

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
        } catch (err: any) {
          setGhError(err?.message || 'Unable to list GitHub repositories.');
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
    const driveActive = settings.cloudSync.googleDrive.connected && Boolean(getGoogleAccessToken());
    const dbxActive = Boolean(dbxSessionConnected);
    const ghActive = Boolean(ghSessionConnected && settings.cloudSync.github?.repo);
    if (!driveActive && !dbxActive && !ghActive) {
      setRemoteFiles([]);
      setExplorerError(null);
      return;
    }

    setLoadingRemote(true);
    setExplorerError(null);
    try {
      const res = await CloudSyncService.fetchAllRemoteFiles({
        googleDriveConnected: driveActive,
        dropboxConnected: dbxActive,
        dropboxFolder: settings.cloudSync.dropbox.folderPath || '',
        githubConnected: ghActive,
        githubRepo: settings.cloudSync.github?.repo,
        githubBranch: settings.cloudSync.github?.branch || 'main',
      });
      setRemoteFiles(res.files);
      if (res.driveAuthExpired) {
        setHasDriveToken(false);
        onGoogleSessionChange?.(true);
      }
      const errMsgs = [res.dropboxError, res.githubError].filter(Boolean);
      if (errMsgs.length > 0) {
        setExplorerError(errMsgs.join(' · '));
      }
    } catch (err: any) {
      setExplorerError(err?.message || 'Failed to fetch remote files.');
    } finally {
      setLoadingRemote(false);
    }
  }, [
    settings.cloudSync.googleDrive.connected,
    settings.cloudSync.dropbox.folderPath,
    settings.cloudSync.github?.repo,
    settings.cloudSync.github?.branch,
    dbxSessionConnected,
    ghSessionConnected,
    onGoogleSessionChange,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    setHasDriveToken(Boolean(getGoogleAccessToken()));
    const unsub = initGoogleAuth(
      (_user, token) => {
        setHasDriveToken(Boolean(token));
        onGoogleSessionChange?.(false);
      },
      () => {
        setHasDriveToken(Boolean(getGoogleAccessToken()));
      }
    );
    loadDropboxSession();
    loadGitHubSession();
    if (isNativeApk) {
      void getNativeAppSigningInfo().then((info) => {
        if (info) setNativeSigningInfo(info);
      });
    }
    return () => unsub();
  }, [isOpen]);

  // Keep modal state synced when Android deep-link OAuth finishes while modal is open
  useEffect(() => {
    if (!isOpen) return;
    if (settings.cloudSync.googleDrive.connected) {
      const tokenPresent = Boolean(getGoogleAccessToken());
      setHasDriveToken(tokenPresent);
      if (tokenPresent) {
        setDriveLoggingIn(false);
        setDriveError(null);
      }
    }
    if (settings.cloudSync.dropbox.connected) {
      setDbxSessionConnected(true);
      setDbxConnecting(false);
      setDbxError(null);
    }
    if (settings.cloudSync.github?.connected) {
      setGhSessionConnected(true);
    }
  }, [
    isOpen,
    settings.cloudSync.googleDrive.connected,
    settings.cloudSync.dropbox.connected,
    settings.cloudSync.github?.connected,
    googleNeedsAuth,
  ]);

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
          } catch (err: any) {
            if (cancelled) return;
            setGhDeviceFlow(null);
            setGhConnecting(false);
            setGhError(err?.message || 'GitHub Device Flow authorization failed.');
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
    loadRemoteExplorer();
  }, [isOpen, activeTab, loadRemoteExplorer]);

  // Listen for OAuth popup completion postMessage
  useEffect(() => {
    if (!isOpen) return;
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost') &&
        origin !== window.location.origin
      ) {
        return;
      }
      if (event.data?.type === 'GITHUB_OAUTH_SUCCESS') {
        setGhConnecting(false);
        setGhError(null);
        loadGitHubSession();
      } else if (event.data?.type === 'GITHUB_OAUTH_ERROR') {
        setGhConnecting(false);
        setGhError(event.data.error || 'GitHub authentication failed.');
      } else if (event.data?.type === 'DROPBOX_OAUTH_SUCCESS') {
        setDbxConnecting(false);
        setDbxError(null);
        loadDropboxSession();
      } else if (event.data?.type === 'DROPBOX_OAUTH_ERROR') {
        setDbxConnecting(false);
        setDbxError(event.data.error || 'Dropbox authentication failed.');
      } else if (event.data?.type === 'DROPBOX_PKCE_CALLBACK' && event.data?.url) {
        void (async () => {
          setDbxConnecting(true);
          setDbxError(null);
          try {
            await DropboxSyncService.completePkceFromInput(String(event.data.url));
            setShowDbxAdvanced(false);
            await loadDropboxSession();
          } catch (err: any) {
            setDbxError(err?.message || 'Dropbox PKCE authorization failed.');
          } finally {
            setDbxConnecting(false);
          }
        })();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, loadDropboxSession, loadGitHubSession]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setDriveLoggingIn(true);
    setDriveError(null);
    try {
      if (isNativeApk) {
        const session = await signInWithNativeGoogleAndroid();
        setHasDriveToken(true);
        setShowDriveDiagnostics(false);
        onGoogleSessionChange?.(false);
        onUpdateSettings({
          ...settings,
          cloudSync: {
            ...settings.cloudSync,
            googleDrive: {
              ...settings.cloudSync.googleDrive,
              connected: true,
              accountEmail: session.email || 'Google Account',
              accountName: session.displayName || undefined,
            },
          },
        });
      } else {
        const { user } = await signInWithGoogleDrive();
        setHasDriveToken(true);
        setShowDriveDiagnostics(false);
        onGoogleSessionChange?.(false);
        onUpdateSettings({
          ...settings,
          cloudSync: {
            ...settings.cloudSync,
            googleDrive: {
              ...settings.cloudSync.googleDrive,
              connected: true,
              accountEmail: user.email || 'Google Account',
              accountName: user.displayName || undefined,
            },
          },
        });
      }
    } catch (err: unknown) {
      const classified = classifyGoogleAuthError(err);
      setDriveError(classified);
      if (classified.sha1 && !nativeSigningInfo) {
        setNativeSigningInfo({
          packageName: classified.packageName || 'app.yapto.notes',
          sha1: classified.sha1,
        });
      }
    } finally {
      setDriveLoggingIn(false);
    }
  };

  const handleGoogleBrowserRelay = async () => {
    if (!driveRelayUrl.trim()) {
      setDriveBrowserMode('relay');
      setShowDriveAdvanced(true);
    }
    setDriveLoggingIn(true);
    setDriveError(null);
    try {
      setSavedGoogleRelayUrl(driveRelayUrl);
      await startGoogleSystemBrowserSignIn(driveRelayUrl);
    } catch (err: unknown) {
      setDriveError(classifyGoogleAuthError(err));
    } finally {
      setDriveLoggingIn(false);
    }
  };

  const handleGoogleLoopbackSignIn = async () => {
    if (!driveBrowserClientId.trim()) {
      setDriveBrowserMode('loopback');
      setShowDriveAdvanced(true);
    }
    setDriveLoggingIn(true);
    setDriveError(null);
    setDriveBrowserStage('opening');
    try {
      setSavedGoogleBrowserClientId(driveBrowserClientId);
      const session = await signInWithGoogleLoopbackBrowser({
        clientId: driveBrowserClientId,
        clientSecret: driveBrowserClientSecret,
        onStageChange: (stage) => setDriveBrowserStage(stage),
      });
      setDriveBrowserClientSecret('');
      setHasDriveToken(true);
      setShowDriveDiagnostics(false);
      setShowDriveAdvanced(false);
      onGoogleSessionChange?.(false);
      onUpdateSettings({
        ...settings,
        cloudSync: {
          ...settings.cloudSync,
          googleDrive: {
            ...settings.cloudSync.googleDrive,
            connected: true,
            accountEmail: session.email || 'Google Account',
            accountName: session.displayName || undefined,
          },
        },
      });
    } catch (err: unknown) {
      setDriveError(classifyGoogleAuthError(err));
    } finally {
      setDriveBrowserStage(null);
      setDriveLoggingIn(false);
    }
  };

  const handleGoogleCancelBrowserFlow = async () => {
    await cancelGoogleLoopbackBrowserSignIn();
    setDriveBrowserStage(null);
    setDriveLoggingIn(false);
  };

  const handleGoogleQuickBrowserFallback = () => {
    if (driveRelayUrl.trim()) {
      void handleGoogleBrowserRelay();
      return;
    }
    if (driveBrowserClientId.trim()) {
      void handleGoogleLoopbackSignIn();
      return;
    }
    setShowDriveAdvanced(true);
  };

  const handleGoogleApplyManualToken = async () => {
    setDriveLoggingIn(true);
    setDriveError(null);
    try {
      const session = await completeGoogleAuthFromInput(driveManualToken);
      setDriveManualToken('');
      setHasDriveToken(true);
      onGoogleSessionChange?.(false);
      onUpdateSettings({
        ...settings,
        cloudSync: {
          ...settings.cloudSync,
          googleDrive: {
            ...settings.cloudSync.googleDrive,
            connected: true,
            accountEmail: session.email || 'Google Account',
            accountName: session.displayName,
          },
        },
      });
    } catch (err: unknown) {
      setDriveError(classifyGoogleAuthError(err));
    } finally {
      setDriveLoggingIn(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    setDriveError(null);
    setShowDriveDiagnostics(false);
    try {
      await signOutGoogleDrive();
    } catch {
      // Clear local state regardless
    }
    setHasDriveToken(false);
    onGoogleSessionChange?.(false);
    onUpdateSettings({
      ...settings,
      cloudSync: {
        ...settings.cloudSync,
        googleDrive: {
          connected: false,
          autoSync: settings.cloudSync.googleDrive.autoSync,
        },
      },
    });
  };

  const handleGitHubConnect = async () => {
    setGhError(null);
    setGhConnecting(true);
    try {
      const { url } = await GitHubSyncService.getAuthUrl();
      const popup = window.open(url, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setGhConnecting(false);
        setGhError('Popup was blocked. Please allow popups for this site to connect GitHub.');
      }
    } catch (err: any) {
      setGhConnecting(false);
      setGhError(err?.message || 'Unable to start GitHub connection.');
      setShowGhSetupHelp(true);
    }
  };

  const handleGitHubStartDeviceFlow = async () => {
    setGhError(null);
    setGhConnecting(true);
    try {
      const flow = await GitHubSyncService.startDeviceFlow(ghClientId);
      setGhDeviceFlow(flow);
    } catch (err: any) {
      setGhDeviceFlow(null);
      setGhConnecting(false);
      setGhError(err?.message || 'Unable to start GitHub OAuth Device Flow.');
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
    } catch (err: any) {
      setGhError(err?.message || 'Unable to verify GitHub Personal Access Token.');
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

  const handleDropboxConnect = async () => {
    setDbxError(null);
    setDbxConnecting(true);
    try {
      const { url } = await DropboxSyncService.getAuthUrl();
      const popup = window.open(url, 'dropbox_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setDbxConnecting(false);
        setDbxError('Popup was blocked. Please allow popups for this site to connect Dropbox.');
      }
    } catch (err: any) {
      setDbxConnecting(false);
      setDbxError(err?.message || 'Unable to start Dropbox connection.');
      setShowDbxSetupHelp(true);
    }
  };

  const handleDropboxStartPkce = async () => {
    setDbxError(null);
    setDbxConnecting(true);
    try {
      await DropboxSyncService.startPkceSignIn(dbxAppKey);
    } catch (err: any) {
      setDbxError(err?.message || 'Unable to launch Dropbox PKCE sign-in.');
    } finally {
      setDbxConnecting(false);
    }
  };

  const handleDropboxCompletePkce = async () => {
    setDbxError(null);
    setDbxConnecting(true);
    try {
      await DropboxSyncService.completePkceFromInput(dbxPkceCodeInput);
      setDbxPkceCodeInput('');
      await loadDropboxSession();
    } catch (err: any) {
      setDbxError(err?.message || 'Unable to exchange Dropbox authorization code.');
    } finally {
      setDbxConnecting(false);
    }
  };

  const handleDropboxConnectToken = async () => {
    setDbxError(null);
    setDbxConnecting(true);
    try {
      await DropboxSyncService.connectWithAccessToken(dbxDirectToken);
      setDbxDirectToken('');
      await loadDropboxSession();
    } catch (err: any) {
      setDbxError(err?.message || 'Unable to verify Dropbox access token.');
    } finally {
      setDbxConnecting(false);
    }
  };

  const handleDropboxDisconnect = async () => {
    setDbxError(null);
    await DropboxSyncService.logout().catch(() => {});
    setDbxSessionConnected(false);
    onUpdateSettings({
      ...settings,
      cloudSync: {
        ...settings.cloudSync,
        dropbox: {
          connected: false,
          folderPath: settings.cloudSync.dropbox.folderPath || '',
          autoSync: settings.cloudSync.dropbox.autoSync,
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

  const driveReady = settings.cloudSync.googleDrive.connected && hasDriveToken && !googleNeedsAuth;
  const dbxReady = Boolean(dbxSessionConnected);
  const ghReady = Boolean(ghSessionConnected && settings.cloudSync.github?.repo);
  const canSyncNow = driveReady || dbxReady || ghReady;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pt-safe pb-safe px-safe bg-black/60 backdrop-blur-xs select-none">
      <div
        className="w-full max-w-lg rounded-3xl p-5 sm:p-6 border shadow-2xl flex flex-col max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px))] sm:max-h-[90vh] animate-in fade-in zoom-in-95 duration-150"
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
              className="w-10 h-10 rounded-xl flex items-center justify-center border shrink-0"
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
                <h2 className="text-base font-bold truncate">Cloud Synchronization</h2>
                <Cloud size={15} style={{ color: theme.accent }} aria-hidden="true" />
              </div>
              <p className="text-xs truncate" style={{ color: theme.textSecondary }}>
                Two-way sync via Google Drive, Dropbox &amp; GitHub
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenSetupGuide && (
              <button
                type="button"
                onClick={() => onOpenSetupGuide('pages')}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  borderColor: theme.border,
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
              className="p-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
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
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'status' ? 'ring-1' : 'opacity-70 hover:opacity-100'
            }`}
            style={{
              backgroundColor:
                activeTab === 'status' ? theme.accentTonal : theme.bgSurfaceContainer,
              color: activeTab === 'status' ? theme.accent : theme.textPrimary,
              borderColor: theme.border,
            }}
          >
            Connected Accounts
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('explorer')}
            className={`flex-1 min-h-[38px] py-1.5 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'explorer' ? 'ring-1' : 'opacity-70 hover:opacity-100'
            }`}
            style={{
              backgroundColor:
                activeTab === 'explorer' ? theme.accentTonal : theme.bgSurfaceContainer,
              color: activeTab === 'explorer' ? theme.accent : theme.textPrimary,
              borderColor: theme.border,
            }}
          >
            Cloud Files Explorer ({remoteFiles.length})
          </button>
        </div>

        {activeTab === 'status' ? (
          <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-0.5">
            {isNativeApk && (
              <div
                className="p-3 rounded-2xl border text-[11px] flex items-start gap-2.5"
                style={{
                  backgroundColor: theme.accentTonal,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              >
                <Smartphone size={15} className="shrink-0 mt-0.5" style={{ color: theme.accent }} />
                <div className="space-y-0.5">
                  <div className="font-semibold">Direct Android APK Cloud Sign-In</div>
                  <p style={{ color: theme.textSecondary }}>
                    Uses native Google Play Sign-In, Dropbox OAuth 2.0 PKCE, and GitHub OAuth Device
                    Flow or Personal Access Tokens without requiring a backend or GitHub Pages.
                  </p>
                </div>
              </div>
            )}

            {/* Google Drive Card */}
            <div
              className="p-4 rounded-2xl border transition-all space-y-2.5"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/15 flex items-center justify-center text-blue-500 font-bold text-sm shrink-0">
                    G
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold">Google Drive</h4>
                    <p className="text-xs truncate" style={{ color: theme.textSecondary }}>
                      {settings.cloudSync.googleDrive.connected
                        ? settings.cloudSync.googleDrive.accountEmail || 'Connected'
                        : isNativeApk
                          ? 'Play Services Sign-In + Chrome OAuth fallback'
                          : 'Not connected'}
                    </p>
                  </div>
                </div>

                {driveReady ? (
                  <button
                    type="button"
                    onClick={handleGoogleDisconnect}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <LogOut size={13} />
                    <span>Disconnect</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={driveLoggingIn}
                    className="gsi-material-button inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-full border shadow-xs text-xs font-semibold transition-all cursor-pointer active:scale-97 disabled:opacity-60 whitespace-nowrap shrink-0 bg-white text-[#1f1f1f] border-[#747775]/40 hover:bg-[#f8fafd]"
                  >
                    <span className="w-4 h-4 shrink-0 inline-block">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    </span>
                    <span>{driveLoggingIn ? 'Signing in...' : 'Sign in with Google'}</span>
                  </button>
                )}
              </div>

              {isNativeApk && !driveReady && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDriveAdvanced((prev) => !prev)}
                      className="inline-flex items-center gap-1 min-h-[36px] text-[11px] font-medium hover:underline cursor-pointer"
                      style={{ color: theme.textSecondary }}
                    >
                      {showDriveAdvanced ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      <span>Browser OAuth Fallback, APK SHA-1 &amp; Manual Token</span>
                    </button>
                    {settings.cloudSync.googleDrive.connected && (
                      <button
                        type="button"
                        onClick={handleGoogleDisconnect}
                        className="min-h-[36px] px-2 text-[11px] text-red-400 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  {showDriveAdvanced && (
                    <div
                      className="pt-2.5 border-t text-[11px] space-y-3"
                      style={{
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      {/* Browser OAuth Mode Switcher */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className="text-[11px] font-semibold"
                            style={{ color: theme.textPrimary }}
                          >
                            Chrome Browser OAuth Fallback (No GitHub Pages Required)
                          </span>
                        </div>

                        <div
                          className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
                          style={{
                            backgroundColor: theme.bgSurface,
                            borderColor: theme.border,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setDriveBrowserMode('loopback')}
                            className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            style={{
                              backgroundColor:
                                driveBrowserMode === 'loopback' ? theme.accentTonal : 'transparent',
                              color:
                                driveBrowserMode === 'loopback'
                                  ? theme.accent
                                  : theme.textSecondary,
                            }}
                          >
                            Chrome Loopback (127.0.0.1)
                          </button>
                          <button
                            type="button"
                            onClick={() => setDriveBrowserMode('relay')}
                            className="min-h-[40px] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            style={{
                              backgroundColor:
                                driveBrowserMode === 'relay' ? theme.accentTonal : 'transparent',
                              color:
                                driveBrowserMode === 'relay' ? theme.accent : theme.textSecondary,
                            }}
                          >
                            Hosted Web Relay URL
                          </button>
                        </div>

                        {driveBrowserMode === 'loopback' ? (
                          <div className="space-y-2">
                            <p className="text-[10px] leading-relaxed">
                              Uses Chrome Custom Tabs + a native <code>http://127.0.0.1</code>{' '}
                              callback listener inside the APK with a Google{' '}
                              <strong>Desktop app</strong> OAuth Client ID (works with zero Android
                              SHA-1 and no hosted website).
                            </p>
                            <div className="space-y-1.5">
                              <input
                                type="text"
                                value={driveBrowserClientId}
                                onChange={(e) => setDriveBrowserClientId(e.target.value)}
                                placeholder="Desktop OAuth Client ID (...apps.googleusercontent.com)"
                                className="w-full min-h-[44px] px-3 py-2 rounded-lg border text-xs font-mono outline-none"
                                style={{
                                  backgroundColor: theme.bgSurface,
                                  borderColor: theme.border,
                                  color: theme.textPrimary,
                                }}
                              />
                              <input
                                type="password"
                                value={driveBrowserClientSecret}
                                onChange={(e) => setDriveBrowserClientSecret(e.target.value)}
                                placeholder="Optional Desktop Client Secret (if required by GCP; never stored)"
                                className="w-full min-h-[44px] px-3 py-2 rounded-lg border text-xs font-mono outline-none"
                                style={{
                                  backgroundColor: theme.bgSurface,
                                  borderColor: theme.border,
                                  color: theme.textPrimary,
                                }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={handleGoogleLoopbackSignIn}
                                disabled={driveLoggingIn || !driveBrowserClientId.trim()}
                                className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 inline-flex items-center gap-1.5"
                                style={{
                                  backgroundColor: theme.accent,
                                  color: theme.type === 'dark' ? '#000000' : '#ffffff',
                                }}
                              >
                                <ExternalLink size={13} />
                                <span>
                                  {driveBrowserStage === 'opening'
                                    ? 'Opening Chrome...'
                                    : driveBrowserStage === 'waiting'
                                      ? 'Waiting for Chrome Sign-In...'
                                      : driveBrowserStage === 'exchanging'
                                        ? 'Finishing Sign-In...'
                                        : 'Sign in with Chrome'}
                                </span>
                              </button>
                              {driveBrowserStage && (
                                <button
                                  type="button"
                                  onClick={() => void handleGoogleCancelBrowserFlow()}
                                  className="min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                                  style={{
                                    backgroundColor: theme.bgSurface,
                                    borderColor: theme.border,
                                    color: theme.textPrimary,
                                  }}
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <p className="text-[10px] leading-relaxed">
                              Open any live HTTPS deployment of YAPTO (Cloudflare Pages, Netlify,
                              Vercel, GitHub Pages, or self-hosted) and hand off a Drive session via{' '}
                              <code>app.yapto.notes://auth/google</code>.
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="url"
                                value={driveRelayUrl}
                                onChange={(e) => setDriveRelayUrl(e.target.value)}
                                placeholder="https://your-yapto-host.example"
                                className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border text-xs font-mono outline-none"
                                style={{
                                  backgroundColor: theme.bgSurface,
                                  borderColor: theme.border,
                                  color: theme.textPrimary,
                                }}
                              />
                              <button
                                type="button"
                                onClick={handleGoogleBrowserRelay}
                                disabled={driveLoggingIn || !driveRelayUrl.trim()}
                                className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                                style={{
                                  backgroundColor: theme.accent,
                                  color: theme.type === 'dark' ? '#000000' : '#ffffff',
                                }}
                              >
                                <ExternalLink size={13} />
                                <span>Launch Relay</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {nativeSigningInfo && (
                        <div
                          className="pt-2.5 border-t space-y-1.5"
                          style={{ borderColor: theme.border }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-[10px] font-semibold"
                              style={{ color: theme.textPrimary }}
                            >
                              APK Android OAuth Fingerprint (for Native Play Services)
                            </span>
                            {onOpenSetupGuide && (
                              <button
                                type="button"
                                onClick={() => onOpenSetupGuide('google')}
                                className="text-[10px] font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0"
                                style={{ color: theme.accent }}
                              >
                                Android SHA-1 Guide
                              </button>
                            )}
                          </div>
                          <div
                            className="p-2 rounded-lg border space-y-1.5 font-mono text-[10px]"
                            style={{
                              backgroundColor: theme.bgSurface,
                              borderColor: theme.border,
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                Package: <strong>{nativeSigningInfo.packageName}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyValue('apk-pkg', nativeSigningInfo.packageName)
                                }
                                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded border text-[10px] cursor-pointer shrink-0"
                                style={{ borderColor: theme.border, color: theme.textPrimary }}
                              >
                                {copiedKey === 'apk-pkg' ? <Check size={11} /> : <Copy size={11} />}
                                <span>{copiedKey === 'apk-pkg' ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate" style={{ color: theme.accent }}>
                                SHA-1: {nativeSigningInfo.sha1}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyValue('apk-sha1', nativeSigningInfo.sha1)
                                }
                                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded border text-[10px] cursor-pointer shrink-0"
                                style={{ borderColor: theme.border, color: theme.textPrimary }}
                              >
                                {copiedKey === 'apk-sha1' ? (
                                  <Check size={11} />
                                ) : (
                                  <Copy size={11} />
                                )}
                                <span>{copiedKey === 'apk-sha1' ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            {nativeSigningInfo.versionName && (
                              <div className="truncate tabular-nums">
                                Build: v{nativeSigningInfo.versionName}
                                {typeof nativeSigningInfo.versionCode === 'number'
                                  ? ` (versionCode ${nativeSigningInfo.versionCode})`
                                  : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div
                        className="pt-2 border-t space-y-1.5"
                        style={{ borderColor: theme.border }}
                      >
                        <label className="text-[10px] font-semibold block">
                          Manual handoff link or OAuth access token (drive.file)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="password"
                            value={driveManualToken}
                            onChange={(e) => setDriveManualToken(e.target.value)}
                            placeholder="app.yapto.notes://auth/google#... or ya29...."
                            className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border text-xs font-mono outline-none"
                            style={{
                              backgroundColor: theme.bgSurface,
                              borderColor: theme.border,
                              color: theme.textPrimary,
                            }}
                          />
                          <button
                            type="button"
                            onClick={handleGoogleApplyManualToken}
                            disabled={driveLoggingIn || !driveManualToken.trim()}
                            className="min-h-[44px] px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                            style={{
                              backgroundColor: theme.bgSurface,
                              borderColor: theme.border,
                              color: theme.textPrimary,
                            }}
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {settings.cloudSync.googleDrive.connected && !hasDriveToken && (
                <div className="flex items-center gap-2 text-[11px] text-amber-400 pt-1">
                  <AlertTriangle size={13} className="shrink-0" />
                  <span>
                    {isNativeApk
                      ? 'Drive access token expired (~1 hour Google limit) — tap Sign in with Google or Chrome fallback to renew.'
                      : 'Session refreshed on reload — click Sign in with Google to authorize Drive sync for this session.'}
                  </span>
                </div>
              )}

              {driveError && (
                <div
                  className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 space-y-2.5 text-[11px]"
                  style={{ color: theme.textPrimary }}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={14} className="text-red-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 min-w-0">
                      <p className="font-semibold text-red-400">{driveError.message}</p>
                      {driveError.code && (
                        <p
                          className="font-mono text-[10px] opacity-75"
                          style={{ color: theme.textSecondary }}
                        >
                          Error code: {driveError.code}
                          {typeof driveError.resultCode === 'number' && driveError.resultCode !== -1
                            ? ` · resultCode=${driveError.resultCode}`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  {isNativeApk && (driveError.sha1 || nativeSigningInfo?.sha1) && (
                    <div
                      className="p-2 rounded-lg border space-y-1 font-mono text-[10px]"
                      style={{
                        backgroundColor: theme.bgSurface,
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          Package:{' '}
                          <strong style={{ color: theme.textPrimary }}>
                            {driveError.packageName ||
                              nativeSigningInfo?.packageName ||
                              'app.yapto.notes'}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyValue(
                              'err-pkg',
                              driveError.packageName ||
                                nativeSigningInfo?.packageName ||
                                'app.yapto.notes'
                            )
                          }
                          className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded border text-[10px] cursor-pointer shrink-0"
                          style={{ borderColor: theme.border, color: theme.textPrimary }}
                        >
                          {copiedKey === 'err-pkg' ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedKey === 'err-pkg' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate" style={{ color: theme.accent }}>
                          SHA-1: {driveError.sha1 || nativeSigningInfo?.sha1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyValue(
                              'err-sha1',
                              driveError.sha1 || nativeSigningInfo?.sha1 || ''
                            )
                          }
                          className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded border text-[10px] cursor-pointer shrink-0"
                          style={{ borderColor: theme.border, color: theme.textPrimary }}
                        >
                          {copiedKey === 'err-sha1' ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedKey === 'err-sha1' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {isNativeApk && driveError.suggestBrowserFallback && (
                      <button
                        type="button"
                        onClick={handleGoogleQuickBrowserFallback}
                        disabled={driveLoggingIn}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                        style={{
                          backgroundColor: theme.accent,
                          color: theme.type === 'dark' ? '#000000' : '#ffffff',
                        }}
                      >
                        <ExternalLink size={13} />
                        <span>
                          {driveRelayUrl.trim() || driveBrowserClientId.trim()
                            ? 'Sign in via Browser'
                            : 'Browser OAuth Options'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={driveLoggingIn}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                      style={{
                        backgroundColor: theme.bgSurface,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    >
                      {isNativeApk ? 'Try Native Again' : 'Try Again'}
                    </button>

                    {driveError.suggestNewTab && typeof window !== 'undefined' && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0"
                        style={{
                          backgroundColor: theme.accent,
                          color: theme.type === 'dark' ? '#000000' : '#ffffff',
                        }}
                      >
                        <ExternalLink size={13} />
                        <span>Open in New Tab</span>
                      </a>
                    )}

                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={() => onOpenSetupGuide('google')}
                        className="min-h-[44px] px-2.5 py-2 rounded-xl text-[11px] font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0"
                        style={{ color: theme.accent }}
                      >
                        {isNativeApk ? 'Android SHA-1 Guide' : 'Domain Allowlist Guide'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowDriveDiagnostics((prev) => !prev)}
                      className="min-h-[44px] px-2.5 py-2 rounded-xl text-[11px] font-medium hover:underline cursor-pointer whitespace-nowrap shrink-0"
                      style={{ color: theme.textSecondary }}
                    >
                      {showDriveDiagnostics ? 'Hide Details' : 'Details'}
                    </button>
                  </div>

                  {showDriveDiagnostics && (
                    <div
                      className="pt-2 border-t text-[10px] font-mono space-y-0.5 break-all"
                      style={{ borderColor: theme.border, color: theme.textSecondary }}
                    >
                      {(() => {
                        const diag = getGoogleAuthDiagnostics();
                        return (
                          <>
                            <div>Origin: {diag.origin}</div>
                            <div>Auth Domain: {diag.authDomain}</div>
                            <div>Firebase Project: {diag.projectId}</div>
                            <div>Embedded Frame: {diag.inIframe ? 'Yes' : 'No'}</div>
                            {nativeSigningInfo && (
                              <div>APK Package: {nativeSigningInfo.packageName}</div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {driveReady && (
                <div
                  className="flex items-center justify-between text-xs pt-2 border-t"
                  style={{ borderColor: theme.border, color: theme.textSecondary }}
                >
                  <div className="flex items-center gap-1.5 text-emerald-400">
                    <CheckCircle2 size={13} />
                    <span>Folder: YAPTO-Notes</span>
                  </div>
                  <span>
                    Last synced: {formatLastSync(settings.cloudSync.googleDrive.lastSynced)}
                  </span>
                </div>
              )}
            </div>

            {/* Dropbox Card */}
            <div
              className="p-4 rounded-2xl border transition-all space-y-3"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0061FF]/15 flex items-center justify-center text-[#0061FF] font-bold text-sm shrink-0">
                    D
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold">Dropbox</h4>
                    <p className="text-xs truncate" style={{ color: theme.textSecondary }}>
                      {dbxSessionConnected
                        ? settings.cloudSync.dropbox.accountEmail ||
                          settings.cloudSync.dropbox.accountName ||
                          'Connected'
                        : !isNativeApk && dbxConfigured
                          ? 'One-click OAuth sign-in'
                          : dbxAppKey.trim()
                            ? 'One-click PKCE sign-in'
                            : 'PKCE App Key or API token'}
                    </p>
                  </div>
                </div>

                {dbxSessionConnected ? (
                  <button
                    type="button"
                    onClick={handleDropboxDisconnect}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isNativeApk && dbxConfigured) {
                        void handleDropboxConnect();
                      } else if (dbxAppKey.trim()) {
                        void handleDropboxStartPkce();
                      } else {
                        setShowDbxAdvanced((prev) => !prev);
                      }
                    }}
                    disabled={dbxConnecting}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-white bg-[#0061FF] hover:bg-[#0052d9] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {dbxConnecting
                      ? 'Connecting...'
                      : (!isNativeApk && dbxConfigured) || dbxAppKey.trim()
                        ? 'Connect Dropbox'
                        : 'Setup Dropbox'}
                  </button>
                )}
              </div>

              {dbxSessionConnected && (
                <div className="pt-2 border-t" style={{ borderColor: theme.border }}>
                  <label className="text-[10px] font-semibold opacity-70 block mb-1">
                    Sync Folder Path (leave blank for App Folder root, or e.g. /YAPTO-Notes)
                  </label>
                  <input
                    type="text"
                    value={settings.cloudSync.dropbox.folderPath || ''}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        cloudSync: {
                          ...settings.cloudSync,
                          dropbox: {
                            ...settings.cloudSync.dropbox,
                            folderPath: e.target.value,
                          },
                        },
                      })
                    }
                    placeholder="/YAPTO-Notes or blank for App Folder root"
                    className="w-full px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
                    style={{
                      backgroundColor: theme.bgSurface,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    }}
                  />
                </div>
              )}

              {!dbxSessionConnected && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowDbxAdvanced((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer"
                    style={{ color: theme.textSecondary }}
                  >
                    {showDbxAdvanced || showDbxSetupHelp ? (
                      <ChevronUp size={13} />
                    ) : (
                      <ChevronDown size={13} />
                    )}
                    <span>
                      {isNativeApk && !dbxAppKey.trim()
                        ? 'Configure Dropbox PKCE App Key or API Token'
                        : 'Advanced (PKCE App Key, API Token, or Server OAuth)'}
                    </span>
                  </button>

                  {(showDbxAdvanced || showDbxSetupHelp || (isNativeApk && !dbxAppKey.trim())) && (
                    <div
                      className="pt-2.5 border-t text-[11px] space-y-2.5"
                      style={{
                        borderColor: theme.border,
                        color: theme.textSecondary,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className="flex items-center gap-1.5 font-semibold"
                          style={{ color: theme.textPrimary }}
                        >
                          <KeyRound size={12} />
                          <span>Client-Side Dropbox Setup</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setDbxAuthMethod('pkce')}
                            className={`px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                              dbxAuthMethod === 'pkce' ? 'ring-1' : 'opacity-65'
                            }`}
                            style={{
                              backgroundColor:
                                dbxAuthMethod === 'pkce' ? theme.accentTonal : theme.bgSurface,
                              color: dbxAuthMethod === 'pkce' ? theme.accent : theme.textPrimary,
                            }}
                          >
                            PKCE
                          </button>
                          <button
                            type="button"
                            onClick={() => setDbxAuthMethod('token')}
                            className={`px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                              dbxAuthMethod === 'token' ? 'ring-1' : 'opacity-65'
                            }`}
                            style={{
                              backgroundColor:
                                dbxAuthMethod === 'token' ? theme.accentTonal : theme.bgSurface,
                              color: dbxAuthMethod === 'token' ? theme.accent : theme.textPrimary,
                            }}
                          >
                            API Token
                          </button>
                        </div>
                      </div>

                      {dbxAuthMethod === 'pkce' ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              Add Redirect URI{' '}
                              <code className="font-mono break-all" style={{ color: theme.accent }}>
                                {getDropboxPkceRedirectUri()}
                              </code>{' '}
                              in Dropbox App Console:
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyValue('dbx-uri', getDropboxPkceRedirectUri())
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] cursor-pointer"
                                style={{ borderColor: theme.border, color: theme.textPrimary }}
                              >
                                {copiedKey === 'dbx-uri' ? <Check size={10} /> : <Copy size={10} />}
                                <span>{copiedKey === 'dbx-uri' ? 'Copied' : 'Copy URI'}</span>
                              </button>
                              {onOpenSetupGuide && (
                                <button
                                  type="button"
                                  onClick={() => onOpenSetupGuide('dropbox')}
                                  className="font-semibold hover:underline cursor-pointer text-[10px]"
                                  style={{ color: theme.accent }}
                                >
                                  Walkthrough
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={dbxAppKey}
                              onChange={(e) => {
                                setDbxAppKey(e.target.value);
                                DropboxSyncService.setStoredAppKey(e.target.value);
                              }}
                              placeholder="Dropbox App Key (public client_id)"
                              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
                              style={{
                                backgroundColor: theme.bgSurface,
                                borderColor: theme.border,
                                color: theme.textPrimary,
                              }}
                            />
                            <button
                              type="button"
                              onClick={handleDropboxStartPkce}
                              disabled={dbxConnecting || !dbxAppKey.trim()}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0061FF] hover:bg-[#0052d9] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Authorize
                            </button>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={dbxPkceCodeInput}
                              onChange={(e) => setDbxPkceCodeInput(e.target.value)}
                              placeholder="Optional manual code or redirect URL"
                              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
                              style={{
                                backgroundColor: theme.bgSurface,
                                borderColor: theme.border,
                                color: theme.textPrimary,
                              }}
                            />
                            <button
                              type="button"
                              onClick={handleDropboxCompletePkce}
                              disabled={dbxConnecting || !dbxPkceCodeInput.trim()}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                              style={{
                                backgroundColor: theme.bgSurface,
                                borderColor: theme.border,
                                color: theme.textPrimary,
                              }}
                            >
                              Finish
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <p>
                            Paste a generated Dropbox OAuth2 access token with{' '}
                            <code className="font-mono">files.content.read</code> &amp;{' '}
                            <code className="font-mono">files.content.write</code>:
                          </p>
                          <div className="flex gap-2">
                            <input
                              type="password"
                              value={dbxDirectToken}
                              onChange={(e) => setDbxDirectToken(e.target.value)}
                              placeholder="sl.B... Dropbox access token"
                              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
                              style={{
                                backgroundColor: theme.bgSurface,
                                borderColor: theme.border,
                                color: theme.textPrimary,
                              }}
                            />
                            <button
                              type="button"
                              onClick={handleDropboxConnectToken}
                              disabled={dbxConnecting || !dbxDirectToken.trim()}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0061FF] hover:bg-[#0052d9] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Connect
                            </button>
                          </div>
                        </div>
                      )}

                      {!isNativeApk && (
                        <div
                          className="pt-2 border-t space-y-1"
                          style={{ borderColor: theme.border }}
                        >
                          <div className="flex items-center gap-1.5 font-semibold">
                            <Info size={12} />
                            <span>Optional Web Server OAuth Redirect URI</span>
                          </div>
                          <code
                            className="block font-mono text-[10px] break-all opacity-90"
                            style={{ color: theme.accent }}
                          >
                            {dbxCallbackUrl || `${window.location.origin}/auth/dropbox/callback`}
                          </code>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {dbxError && <p className="text-[11px] text-red-400">{dbxError}</p>}

              {dbxSessionConnected && (
                <div
                  className="flex items-center justify-between text-xs pt-2 border-t"
                  style={{ borderColor: theme.border, color: theme.textSecondary }}
                >
                  <div className="flex items-center gap-1.5 text-emerald-400">
                    <CheckCircle2 size={13} />
                    <span>
                      Folder: {settings.cloudSync.dropbox.folderPath?.trim() || 'App Folder Root'}
                    </span>
                  </div>
                  <span>Last synced: {formatLastSync(settings.cloudSync.dropbox.lastSynced)}</span>
                </div>
              )}
            </div>

            {/* GitHub Card */}
            <div
              className="p-4 rounded-2xl border transition-all space-y-3"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-neutral-800 flex items-center justify-center text-white font-bold text-sm border border-white/10 shrink-0">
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
                            : 'Quick Personal Access Token'}
                    </p>
                  </div>
                </div>

                {ghSessionConnected ? (
                  <button
                    type="button"
                    onClick={handleGitHubDisconnect}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Disconnect
                  </button>
                ) : !isNativeApk && ghConfigured ? (
                  <button
                    type="button"
                    onClick={handleGitHubConnect}
                    disabled={ghConnecting}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {ghConnecting ? 'Connecting...' : 'Connect GitHub'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void openExternalBrowserUrl(GITHUB_NEW_TOKEN_URL)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border"
                    style={{
                      backgroundColor: theme.bgSurface,
                      borderColor: theme.border,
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
                        className="w-full px-2.5 py-2 rounded-lg border text-xs font-mono outline-none cursor-pointer"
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
                        className="w-full px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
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
                      className="w-full px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
                      style={{
                        backgroundColor: theme.bgSurface,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      }}
                    />
                  </div>
                </div>
              )}

              {ghError && <p className="text-[11px] text-red-400">{ghError}</p>}

              {!ghSessionConnected && isNativeApk && (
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
                        className={`px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                          ghApkAuthMethod === 'device' ? 'ring-1' : 'opacity-65'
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
                        className={`px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                          ghApkAuthMethod === 'pat' ? 'ring-1' : 'opacity-65'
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
                        className="p-3 rounded-xl border space-y-2.5"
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
                              className="min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              style={{ borderColor: theme.border, color: theme.textPrimary }}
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
                              className="min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              style={{
                                backgroundColor: theme.accent,
                                color: theme.type === 'dark' ? '#000000' : '#ffffff',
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
                            className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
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
                            className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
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
                          className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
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
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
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
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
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
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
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
                              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border text-xs font-mono outline-none"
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
                              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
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
              className="p-3.5 rounded-2xl border text-xs space-y-2.5"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold block">Auto-Sync Interval</span>
                  <span style={{ color: theme.textSecondary }}>
                    Sync changes in the background while connected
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
                  className="px-2.5 py-1.5 rounded-lg border outline-none font-medium cursor-pointer"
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
                  Offline-first storage. Any overwrite of an existing remote file prompts for your
                  confirmation first.
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* Real Cloud Explorer Tab */
          <div className="flex-1 overflow-y-auto space-y-2.5 py-2">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs opacity-75">
                Browse remote notes from connected Google Drive, Dropbox, or GitHub:
              </p>
              <button
                type="button"
                onClick={loadRemoteExplorer}
                disabled={loadingRemote || !canSyncNow}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-40"
                style={{ borderColor: theme.border }}
              >
                <RefreshCw size={12} className={loadingRemote ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {explorerError && (
              <div className="p-2.5 rounded-xl border border-red-500/40 text-xs text-red-400">
                {explorerError}
              </div>
            )}

            {!canSyncNow ? (
              <div className="py-12 text-center space-y-2 opacity-70">
                <FolderSync size={32} className="mx-auto opacity-60" />
                <p className="text-xs font-medium">No active cloud session</p>
                <p className="text-[11px]">
                  Sign in with Google Drive, connect Dropbox, or link a GitHub repository in
                  Connected Accounts to browse remote files.
                </p>
              </div>
            ) : loadingRemote ? (
              <div className="py-12 text-center text-xs opacity-70">Loading remote notes...</div>
            ) : remoteFiles.length === 0 ? (
              <div className="py-12 text-center space-y-2 opacity-70">
                <FolderSync size={32} className="mx-auto opacity-60" />
                <p className="text-xs font-medium">No remote notes found yet</p>
                <p className="text-[11px]">
                  Click Sync Now below to upload your workspace notes to the connected cloud folder
                  or repository.
                </p>
              </div>
            ) : (
              remoteFiles.map((rf) => (
                <div
                  key={rf.id}
                  className="p-3 rounded-2xl border flex items-center justify-between transition-colors hover:border-current"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 font-bold text-xs"
                      style={{
                        backgroundColor:
                          rf.source === 'Google Drive'
                            ? 'rgba(59,130,246,0.15)'
                            : rf.source === 'Dropbox'
                              ? 'rgba(0,97,255,0.15)'
                              : 'rgba(255,255,255,0.1)',
                        color:
                          rf.source === 'Google Drive'
                            ? '#3b82f6'
                            : rf.source === 'Dropbox'
                              ? '#0061FF'
                              : theme.textPrimary,
                      }}
                    >
                      {rf.source === 'Google Drive' ? (
                        'G'
                      ) : rf.source === 'Dropbox' ? (
                        'D'
                      ) : (
                        <Github size={15} />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-xs block truncate">
                        {rf.relativePath || rf.name}
                      </span>
                      <span className="text-[11px] opacity-70 block">
                        {rf.source} · {rf.size} · {rf.modifiedAt}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onImportRemoteFile(rf);
                      onClose();
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition-transform active:scale-95 shrink-0 ml-2 cursor-pointer"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.type === 'dark' ? '#000000' : '#ffffff',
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
            {canSyncNow
              ? `Ready: ${[
                  driveReady ? 'Google Drive' : '',
                  dbxReady ? 'Dropbox' : '',
                  ghReady ? 'GitHub' : '',
                ]
                  .filter(Boolean)
                  .join(' + ')}`
              : 'Connect Google Drive, Dropbox, or GitHub to sync'}
          </span>

          <button
            type="button"
            onClick={onTriggerSync}
            disabled={isSyncing || !canSyncNow}
            className="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.type === 'dark' ? '#000000' : '#ffffff',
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
