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

  if (compact) {
    if (status === 'saving') {
      return (
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold animate-pulse shrink-0"
          style={{
            backgroundColor: 'rgba(245, 158, 11, 0.15)',
            color: '#f59e0b',
          }}
          title="Auto-saving changes..."
        >
          <Loader2 size={10} className="animate-spin" />
          <span>Saving</span>
        </span>
      );
    }

    if (status === 'unsaved') {
      return (
        <span
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            color: '#f87171',
          }}
          title="Unsaved changes pending"
        >
          <CircleDot size={10} />
          <span>Unsaved</span>
        </span>
      );
    }

    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium shrink-0 transition-opacity opacity-80 hover:opacity-100"
        style={{
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          color: '#10b981',
        }}
        title={
          formattedTime ? `All changes auto-saved at ${formattedTime}` : 'All changes auto-saved'
        }
      >
        <Check size={10} />
        <span>Saved</span>
      </span>
    );
  }

  // Full Desktop Header Indicator
  if (status === 'saving') {
    return (
      <div
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-medium shrink-0 animate-pulse transition-all select-none"
        style={{
          backgroundColor: 'rgba(245, 158, 11, 0.12)',
          color: '#f59e0b',
          border: '1px solid rgba(245, 158, 11, 0.25)',
        }}
        title="Auto-saving changes to disk/storage..."
      >
        <Loader2 size={12} className="animate-spin" />
        <span>Saving...</span>
      </div>
    );
  }

  if (status === 'unsaved') {
    return (
      <div
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-medium shrink-0 transition-all select-none"
        style={{
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          color: '#f87171',
          border: '1px solid rgba(239, 68, 68, 0.2)',
        }}
        title="Pending auto-save"
      >
        <CircleDot size={12} />
        <span>Unsaved</span>
      </div>
    );
  }

  return (
    <div
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-medium shrink-0 transition-all select-none opacity-85 hover:opacity-100"
      style={{
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        color: '#10b981',
        border: '1px solid rgba(16, 185, 129, 0.2)',
      }}
      title={formattedTime ? `Auto-saved at ${formattedTime}` : 'All changes saved automatically'}
    >
      <Check size={12} strokeWidth={2.5} />
      <span>Saved</span>
      {formattedTime && (
        <span className="text-[10px] opacity-75 font-mono ml-0.5 hidden lg:inline">
          {formattedTime}
        </span>
      )}
    </div>
  );
};
