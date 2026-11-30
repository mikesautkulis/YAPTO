import React from 'react';
import { ThemeDefinition } from '../../types';
import { BrandMark } from '../BrandMark';

interface AboutSettingsSectionProps {
  theme: ThemeDefinition;
}

const ABOUT_ROWS = [
  { label: 'Formats', value: '.md · .txt · todo.txt' },
  { label: 'Markdown Tooling', value: 'Prettier · markdownlint Fix · [[Wiki-Links]]' },
  { label: 'Task Extensions', value: 'due: · t: · rec: · h:1 · status:cancelled' },
  { label: 'Daily Reminders', value: '@1300 · @13:00 · @1:00PM · date prefixes' },
  { label: 'Cloud Sync', value: 'GitHub' },
  { label: 'Exports & Restore', value: 'HTML · PDF · .zip · .json' },
];

export const AboutSettingsSection: React.FC<AboutSettingsSectionProps> = ({ theme }) => {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 pb-3 border-b" style={{ borderColor: theme.border }}>
        <BrandMark size={30} accentColor={theme.accent} />
        <div className="min-w-0">
          <div className="text-sm font-bold truncate" style={{ color: theme.textPrimary }}>
            Yet Another PlainText Organizer (YAPTO)
          </div>
          <div className="text-[11px] font-mono truncate" style={{ color: theme.textSecondary }}>
            Markdown · Daily Notes · todo.txt · GitHub Sync
          </div>
        </div>
      </div>

      <p className="text-xs leading-relaxed" style={{ color: theme.textSecondary }}>
        Offline-first plain-text Markdown notebook, Daily Notes journal, and todo.txt organizer built
        for speed with zero proprietary lock-in.
      </p>

      <div className="divide-y text-xs border-t" style={{ borderColor: theme.border }}>
        {ABOUT_ROWS.map((row) => (
          <div key={row.label} className="py-2 flex items-center justify-between gap-4">
            <span style={{ color: theme.textSecondary }}>{row.label}</span>
            <span className="font-mono font-medium text-right">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
