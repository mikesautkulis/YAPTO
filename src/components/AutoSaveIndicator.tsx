import React from 'react';
import { Check, Loader2, CircleDot } from 'lucide-react';
import { AutoSaveStatus, ThemeDefinition } from '../types';

interface AutoSaveIndicatorProps {
  status: AutoSaveStatus;
  lastSavedAt?: number;
  theme: ThemeDefinition;
  compact?: boolean;
}

export const AutoSaveIndicator: React.FC<AutoSaveIndicatorProps> = ({
  status,
  lastSavedAt,
  theme,
  compact = false,
}) => {
  const formattedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  if (status === 'saving') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] tabular-nums shrink-0 select-none"
        style={{ color: '#f59e0b' }}
        title="Auto-saving changes..."
      >
        <Loader2 size={10} className="animate-spin shrink-0" />
        <span>Saving</span>
      </span>
    );
  }

  if (status === 'unsaved') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] tabular-nums shrink-0 select-none"
        style={{ color: '#f87171' }}
        title="Unsaved changes pending"
      >
        <CircleDot size={10} className="shrink-0" />
        <span>Unsaved</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] tabular-nums shrink-0 select-none opacity-75 hover:opacity-100 transition-opacity"
      style={{ color: theme.textSecondary }}
      title={formattedTime ? `All changes saved at ${formattedTime}` : 'All changes saved'}
    >
      <Check size={10} strokeWidth={2.25} style={{ color: '#10b981' }} className="shrink-0" />
      <span>Saved</span>
      {!compact && formattedTime && (
        <span className="text-[10px] font-mono tabular-nums opacity-70 hidden xl:inline">
          {formattedTime}
        </span>
      )}
    </span>
  );
};
