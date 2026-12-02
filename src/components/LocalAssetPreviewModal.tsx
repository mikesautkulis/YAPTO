import React, { useEffect, useState } from 'react';
import { AlertCircle, Download, FileText, X } from 'lucide-react';
import { ThemeDefinition } from '../types';
import { directoryStorageService } from '../services/directoryStorageService';

interface LocalAssetPreviewModalProps {
  assetRelPath: string | null;
  theme: ThemeDefinition;
  onClose: () => void;
}

export const LocalAssetPreviewModal: React.FC<LocalAssetPreviewModalProps> = ({
  assetRelPath,
  theme,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [resolved, setResolved] = useState<{
    url: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!assetRelPath) {
      setResolved(null);
      setTextPreview(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setTextPreview(null);

    void directoryStorageService
      .resolveAssetObjectUrl(assetRelPath)
      .then(async (res) => {
        if (cancelled) return;
        setResolved(res);
        if (res && (res.mimeType.startsWith('text/') || res.mimeType === 'application/json')) {
          try {
            const resp = await fetch(res.url);
            const raw = await resp.text();
            if (!cancelled) setTextPreview(raw.slice(0, 60000));
          } catch {
            // Keep basic download view
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [assetRelPath]);

  if (!assetRelPath) return null;

  const isImage = resolved?.mimeType.startsWith('image/');
  const isAudio = resolved?.mimeType.startsWith('audio/');
  const isVideo = resolved?.mimeType.startsWith('video/');
  const isPdf = resolved?.mimeType === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(0.75rem+var(--safe-area-top,0px))] pb-[calc(0.75rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4 bg-black/75 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Local Asset Preview"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-4xl rounded-[2px] border flex flex-col max-h-[calc(100dvh-1.5rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-hidden"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <div
          className="flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
          style={{ borderColor: theme.border }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <FileText size={16} style={{ color: theme.accent }} />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                {resolved?.name || assetRelPath.split('/').pop() || assetRelPath}
              </div>
              <div className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
                {assetRelPath}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {resolved && (
              <a
                href={resolved.url}
                download={resolved.name}
                className="flex items-center gap-1.5 px-3 min-h-[34px] rounded-[2px] text-xs font-semibold"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                <Download size={13} />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-[2px] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close asset preview"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div
          className="flex-1 overflow-auto p-4 flex items-center justify-center min-h-[260px]"
          style={{ backgroundColor: theme.bgCanvas }}
        >
          {loading ? (
            <div className="text-xs" style={{ color: theme.textSecondary }}>
              Loading offline asset...
            </div>
          ) : !resolved ? (
            <div
              className="text-center text-xs space-y-2 max-w-md"
              style={{ color: theme.textSecondary }}
            >
              <AlertCircle size={24} className="mx-auto text-amber-400" />
              <p className="font-semibold" style={{ color: theme.textPrimary }}>
                Asset not found inside workspace folder
              </p>
              <p>
                Expected path: <code className="font-editor-mono">{assetRelPath}</code>
              </p>
            </div>
          ) : isImage ? (
            <img
              src={resolved.url}
              alt={resolved.name}
              className="max-w-full max-h-[68vh] object-contain rounded-[2px]"
            />
          ) : isAudio ? (
            <audio controls src={resolved.url} className="w-full max-w-md" />
          ) : isVideo ? (
            <video controls src={resolved.url} className="max-w-full max-h-[68vh]" />
          ) : isPdf ? (
            <iframe
              src={resolved.url}
              title={resolved.name}
              className="w-full h-[68vh] border rounded-[2px]"
              style={{ borderColor: theme.border }}
            />
          ) : textPreview !== null ? (
            <pre
              className="w-full p-3 rounded-[2px] border text-xs font-editor-mono whitespace-pre-wrap overflow-auto max-h-[68vh]"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              {textPreview}
            </pre>
          ) : (
            <div className="text-center text-xs space-y-2" style={{ color: theme.textSecondary }}>
              <p>
                {resolved.name} ({resolved.mimeType})
              </p>
              <a
                href={resolved.url}
                download={resolved.name}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[36px] rounded-[2px] text-xs font-semibold"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.type === 'dark' ? '#000000' : '#ffffff',
                }}
              >
                <Download size={13} />
                <span>Download File</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
