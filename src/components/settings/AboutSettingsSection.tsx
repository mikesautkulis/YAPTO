import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { BookOpen, Compass, ExternalLink, Github } from 'lucide-react';
import changelogMarkdownRaw from '../../../CHANGELOG.md?raw';
import { AppSettings, ThemeDefinition } from '../../types';
import { parseLatestChangelogSection } from '../../utils/changelog';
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
  const latestRelease = useMemo(() => parseLatestChangelogSection(changelogMarkdownRaw, 4), []);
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

  const releaseLabel = useMemo(() => {
    if (!latestRelease) return '';
    if (latestRelease.isUnreleased) return 'Unreleased Highlights';
    return latestRelease.dateLabel
      ? `v${latestRelease.versionLabel} (${latestRelease.dateLabel})`
      : `v${latestRelease.versionLabel}`;
  }, [latestRelease]);

  return (
    <div className="space-y-3">
      <div
        className="flex items-center justify-between gap-3 pb-2 border-b"
        style={{ borderColor: theme.border }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size={26} accentColor={theme.accent} />
          <div className="min-w-0">
            <div className="text-sm font-bold truncate" style={{ color: theme.textPrimary }}>
              Yet Another PlainText Organizer (YAPTO)
            </div>
            <div className="text-[11px] truncate" style={{ color: theme.textSecondary }}>
              Markdown · Daily Notes · todo.txt · GitHub Sync
            </div>
          </div>
        </div>
      </div>

      <p className="text-xs leading-snug" style={{ color: theme.textSecondary }}>
        Offline-first plain-text Markdown notebook, Daily Notes journal, and todo.txt organizer
        without proprietary lock-in.
      </p>

      <div
        className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 text-xs border-t"
        style={{ borderColor: theme.border }}
      >
        {rows.map((row) => (
          <div
            key={row.label}
            className="py-1.5 flex items-center justify-between gap-3 border-b"
            style={{ borderColor: theme.border }}
          >
            <span className="shrink-0" style={{ color: theme.textSecondary }}>
              {row.label}
            </span>
            <span className="font-medium text-right tabular-nums truncate">{row.value}</span>
          </div>
        ))}
      </div>

      {latestRelease && latestRelease.highlights.length > 0 && (
        <div
          className="p-2.5 rounded-[2px] border space-y-1.5"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span
                className="font-semibold whitespace-nowrap"
                style={{ color: theme.textPrimary }}
              >
                What&apos;s New
              </span>
              {releaseLabel && (
                <>
                  <span aria-hidden="true" style={{ color: theme.textSecondary }}>
                    ·
                  </span>
                  <span className="tabular-nums truncate" style={{ color: theme.textSecondary }}>
                    {releaseLabel}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveDoc('changelog')}
              className="min-h-[32px] px-1.5 -mr-1.5 -my-1 inline-flex items-center text-xs font-semibold whitespace-nowrap shrink-0 hover:underline underline-offset-2 cursor-pointer"
              style={{ color: theme.accent }}
            >
              Full Changelog
            </button>
          </div>

          <ul className="space-y-1 text-xs leading-snug">
            {latestRelease.highlights.map((item) => (
              <li key={item.rawText} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="select-none shrink-0"
                  style={{ color: theme.accent }}
                >
                  •
                </span>
                <span style={{ color: theme.textSecondary }}>
                  {item.title ? (
                    <>
                      <strong className="font-semibold" style={{ color: theme.textPrimary }}>
                        {item.title}:
                      </strong>{' '}
                      {item.summary}
                    </>
                  ) : (
                    item.summary
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Documentation & GitHub Project Actions */}
      <div
        className="pt-2.5 border-t flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-1.5"
        style={{ borderColor: theme.border }}
      >
        <button
          type="button"
          onClick={() => setActiveDoc('quickstart')}
          className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 hover:brightness-110"
          style={{
            backgroundColor: theme.accentTonal,
            color: theme.accent,
          }}
        >
          <Compass size={13} />
          <span>Read Quick Start</span>
        </button>

        {!(latestRelease && latestRelease.highlights.length > 0) && (
          <button
            type="button"
            onClick={() => setActiveDoc('changelog')}
            className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 hover:brightness-110"
            style={{
              backgroundColor: theme.bgSurfaceContainer,
              color: theme.textPrimary,
            }}
          >
            <span>Full Changelog</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveDoc('readme')}
          className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 hover:brightness-110"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            color: theme.textPrimary,
          }}
        >
          <BookOpen size={13} />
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
          className="min-h-[38px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1.5 hover:brightness-110 transition-all whitespace-nowrap shrink-0"
          style={{
            backgroundColor: theme.bgSurfaceContainer,
            color: theme.textPrimary,
          }}
        >
          <Github size={13} />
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
            onSelectDoc={setActiveDoc}
            onClose={() => setActiveDoc(null)}
            theme={theme}
            githubProject={githubProject}
          />
        </Suspense>
      )}
    </div>
  );
};
