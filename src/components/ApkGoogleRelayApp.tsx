import React, { useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, AlertTriangle } from 'lucide-react';
import {
  classifyGoogleAuthError,
  GoogleAuthErrorInfo,
  signInWithGoogleDrive,
} from '../services/googleAuthService';
import { getApkAuthRedirectUri } from '../utils/nativeRuntime';
import { BrandMark } from './BrandMark';

export const ApkGoogleRelayApp: React.FC = () => {
  const [signingIn, setSigningIn] = useState(false);
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [errorInfo, setErrorInfo] = useState<GoogleAuthErrorInfo | null>(null);

  const handleStartSignIn = async () => {
    setSigningIn(true);
    setErrorInfo(null);
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      const baseUri = getApkAuthRedirectUri('google');
      const fragment = new URLSearchParams({
        access_token: accessToken,
        email: user.email || '',
        name: user.displayName || '',
        expires_in: '3300',
      }).toString();
      const targetUrl = `${baseUri}#${fragment}`;
      setAccountEmail(user.email || 'Google Account');
      setDeepLinkUrl(targetUrl);
      // Hand off immediately back to the installed Android APK
      window.location.href = targetUrl;
    } catch (err) {
      setErrorInfo(classifyGoogleAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleCopyLink = async () => {
    if (!deepLinkUrl) return;
    try {
      await navigator.clipboard.writeText(deepLinkUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#0d1117] text-[#e6edf3] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#30363d] bg-[#161b22] p-6 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#1f242c] border border-[#30363d] flex items-center justify-center shrink-0">
            <BrandMark size={26} accentColor="#38bdf8" />
          </div>
          <div>
            <h1 className="text-base font-bold">YAPTO Android Sign-In</h1>
            <p className="text-xs text-[#8b949e]">
              Authorize Google Drive in Chrome, then return to the APK
            </p>
          </div>
        </div>

        {!deepLinkUrl ? (
          <div className="space-y-4">
            <p className="text-xs text-[#8b949e] leading-relaxed">
              Google blocks OAuth sign-in inside embedded Android WebViews. Signing in here via your
              device browser securely hands off a Drive session back to your installed YAPTO APK.
            </p>

            {errorInfo && (
              <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-300 flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-400" />
                <span>{errorInfo.message}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleStartSignIn}
              disabled={signingIn}
              className="w-full py-3 px-4 rounded-2xl bg-white text-[#1f1f1f] font-semibold text-sm flex items-center justify-center gap-2.5 shadow-sm hover:bg-[#f1f5f9] disabled:opacity-60 cursor-pointer"
            >
              <span>{signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
              <span>
                Signed in as {accountEmail}. Tap below if Android did not switch back automatically.
              </span>
            </div>

            <a
              href={deepLinkUrl}
              className="w-full py-3 px-4 rounded-2xl bg-[#38bdf8] text-[#0b1120] font-semibold text-sm flex items-center justify-center gap-2"
            >
              <ExternalLink size={15} />
              <span>Return to YAPTO APK</span>
            </a>

            <button
              type="button"
              onClick={handleCopyLink}
              className="w-full py-2.5 px-4 rounded-xl border border-[#30363d] bg-[#1f242c] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Copy size={14} />
              <span>{copied ? 'Handoff Link Copied' : 'Copy Handoff Link (Manual Fallback)'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
