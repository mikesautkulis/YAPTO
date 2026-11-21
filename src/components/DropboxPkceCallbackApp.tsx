import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { DropboxSyncService } from '../services/dropboxSyncService';
import { getAppBasePath } from '../utils/nativeRuntime';
import { BrandMark } from './BrandMark';

export const DropboxPkceCallbackApp: React.FC = () => {
  const [status, setStatus] = useState<'processing' | 'done' | 'error'>('processing');
  const [message, setMessage] = useState<string>('Completing Dropbox connection...');

  useEffect(() => {
    const run = async () => {
      try {
        const currentUrl = window.location.href;
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(
            { type: 'DROPBOX_PKCE_CALLBACK', url: currentUrl },
            window.location.origin
          );
          setStatus('done');
          setMessage('Dropbox authorization sent back to YAPTO. Closing window...');
          setTimeout(() => {
            window.close();
          }, 250);
          return;
        }

        // Standalone tab fallback (popup blocker or redirect flow)
        const result = await DropboxSyncService.completePkceFromInput(currentUrl);
        setStatus('done');
        setMessage(`Connected Dropbox (${result.email || result.accountName || 'Authorized'}).`);
        setTimeout(() => {
          window.location.replace(getAppBasePath());
        }, 700);
      } catch (err: unknown) {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Unable to complete Dropbox PKCE sign-in.');
      }
    };

    void run();
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#0d1117] text-[#e6edf3] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-[#30363d] bg-[#161b22] p-6 shadow-2xl space-y-4 text-center">
        <div className="w-11 h-11 rounded-2xl bg-[#1f242c] border border-[#30363d] flex items-center justify-center mx-auto">
          <BrandMark size={24} accentColor="#38bdf8" />
        </div>

        <div className="flex items-center justify-center gap-2 text-sm font-semibold">
          {status === 'processing' && <Loader2 size={16} className="animate-spin text-sky-400" />}
          {status === 'done' && <CheckCircle2 size={16} className="text-emerald-400" />}
          {status === 'error' && <AlertTriangle size={16} className="text-red-400" />}
          <span>Dropbox Authorization</span>
        </div>

        <p className="text-xs text-[#8b949e] leading-relaxed">{message}</p>

        {status === 'error' && (
          <a
            href={getAppBasePath()}
            className="inline-block px-4 py-2 rounded-xl bg-[#38bdf8] text-[#0b1120] text-xs font-semibold"
          >
            Return to YAPTO
          </a>
        )}
      </div>
    </div>
  );
};
