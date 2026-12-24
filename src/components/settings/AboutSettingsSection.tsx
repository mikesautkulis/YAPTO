import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { BookOpen, Compass, ExternalLink, Github } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../../types';
import { resolveGithubProjectInfo } from '../../utils/githubRepoUrl';
import {
  APP_BUILD_SHA,
  APP_BUILD_VERSION,
  APP_BUILD_VERSION_CODE,
  isNativeAndroidApp,
  openExternalBrowserUrl,
} from '../../utils/nativeRuntime';
import { getNativeAppSigningInfo } from '../../services/yaptoNativeBridge';
import { BrandMark } from '../BrandMark';

import type { DocReaderTarget } from './ReadmeModal';

const ReadmeModal = lazy(() => import('./ReadmeModal').then((m) => ({ default: m.ReadmeModal })));

interface AboutSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

const ABOUT_ROWS = [
  { label: 'Formats', value: '.md · .txt · todo.txt' },
  { label: 'Markdown Tooling', value: 'Unified Format (Prettier + Lint) · [[Wiki-Links]]' },
  { label: 'Task Extensions', value: 'due: · t: · rec: · h:1 · Saved Views · done.txt' },
  { label: 'Daily Reminders', value: '@1300 · @13:00 · @1:00PM · Review Triage' },
  { label: 'Cloud Sync', value: 'GitHub' },
  { label: 'Exports & Restore', value: 'HTML · PDF · .zip · .json' },
];

export const AboutSettingsSection: React.FC<AboutSettingsSectionProps> = ({
  settings: _settings,
  theme,
  onRegisterBackHandler,
}) => {
  const [activeDoc, setActiveDoc] = useState<DocReaderTarget | null>(null);
  const [nativeVersionInfo, setNativeVersionInfo] = useState<{
    versionName?: string;
    versionCode?: number;
  } | null>(null);

  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    let cancelled = false;
    void getNativeAppSigningInfo()
      .then((info) => {
        if (!cancelled && info) {
          setNativeVersionInfo({
            versionName: info.versionName,
            versionCode: info.versionCode,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!onRegisterBackHandler) return;
    if (!activeDoc) {
      onRegisterBackHandler(null);
      return;
    }
    onRegisterBackHandler(() => {
      setActiveDoc(null);
      return true;
    });
    return () => onRegisterBackHandler(null);
  }, [activeDoc, onRegisterBackHandler]);

  const githubProject = useMemo(() => resolveGithubProjectInfo(), []);
  const buildLabel = useMemo(() => {
    const version = APP_BUILD_VERSION || nativeVersionInfo?.versionName || '';
    const code =
      APP_BUILD_VERSION_CODE ||
      (typeof nativeVersionInfo?.versionCode === 'number'
        ? String(nativeVersionInfo.versionCode)
        : '');
    const parts: string[] = [];
    if (version) {
      parts.push(code ? `v${version} (${code})` : `v${version}`);
    } else if (code) {
      parts.push(`Build ${code}`);
    }
    if (APP_BUILD_SHA) {
      parts.push(APP_BUILD_SHA);
    }
    return parts.join(' · ');
  }, [nativeVersionInfo]);

  const rows = useMemo(() => {
    if (!buildLabel) return ABOUT_ROWS;
    return [{ label: 'Build', value: buildLabel }, ...ABOUT_ROWS];
  }, [buildLabel]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 pb-3 border-b" style={{ borderColor: theme.border }}>
        <BrandMark size={30} accentColor={theme.accent} />
        <div className="min-w-0">
          <div className="text-sm font-bold truncate" style={{ color: theme.textPrimary }}>
            Yet Another PlainText Organizer (YAPTO)
          </div>
          <div className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
            Markdown · Daily Notes · todo.txt · GitHub Sync
          </div>
        </div>
      </div>

      <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
        Fast offline-first plain-text Markdown notebook, Daily Notes journal, and todo.txt organizer
        built for everyday notes and tasks without second-brain bloat or proprietary lock-in.
      </p>

      <div className="divide-y text-xs border-t" style={{ borderColor: theme.border }}>
        {rows.map((row) => (
          <div key={row.label} className="py-2 flex items-center justify-between gap-4">
            <span style={{ color: theme.textSecondary }}>{row.label}</span>
            <span className="font-medium text-right">{row.value}</span>
          </div>
        ))}
      </div>

      {/* Documentation & GitHub Project Actions */}
      <div
        className="pt-3 border-t flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2"
        style={{ borderColor: theme.border }}
      >
        <button
          type="button"
          onClick={() => setActiveDoc('quickstart')}
          className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap hover:brightness-110"
          style={{
            backgroundColor: theme.accentTonal,
            color: theme.accent,
          }}
        >
          <Compass size={14} />
          <span>Read Quick Start</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveDoc('readme')}
          className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap hover:brightness-110"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            color: theme.textPrimary,
          }}
        >
          <BookOpen size={14} />
          <span>Read Full README</span>
        </button>

        <a
          href={githubProject.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (isNativeAndroidApp()) {
              e.preventDefault();
              void openExternalBrowserUrl(githubProject.url).catch(() => {});
            }
          }}
          className="min-h-[44px] px-3.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-2 hover:brightness-110 transition-all whitespace-nowrap"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            color: theme.textPrimary,
          }}
        >
          <Github size={14} />
          <span>
            {githubProject.repoSlug ? `GitHub (${githubProject.repoSlug})` : 'GitHub Project'}
          </span>
          <ExternalLink size={12} style={{ color: theme.textSecondary }} />
        </a>
      </div>

      {activeDoc && (
        <Suspense fallback={null}>
          <ReadmeModal
            isOpen={Boolean(activeDoc)}
            doc={activeDoc}
            onClose={() => setActiveDoc(null)}
            theme={theme}
            githubProject={githubProject}
          />
        </Suspense>
      )}
    </div>
  );
};
