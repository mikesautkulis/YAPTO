import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { ThemeDefinition } from '../types';
import { getCheckboxIconSvg, MARKDOWN_CHECKBOX_STATES } from '../utils/markdownCheckboxes';
import type { MarkdownCheckboxMarker } from '../utils/markdownCheckboxes';

const CHECKBOX_STATE_BY_MARKER = new Map(MARKDOWN_CHECKBOX_STATES.map((s) => [s.marker, s]));

export interface CheckboxSplitButtonProps {
  marker: MarkdownCheckboxMarker;
  theme: ThemeDefinition;
  primaryAriaLabel: string;
  primaryTitle?: string;
  primaryDisabled?: boolean;
  onPrimaryClick: () => void;
  menuAriaLabel: string;
  menuTitle?: string;
  menuOpen: boolean;
  onMenuTrigger: (
    rect: { top: number; bottom: number; left: number; right: number },
    triggerEl: HTMLElement
  ) => void;
  /** Narrower left button width when a drag handle already sits immediately to its left. */
  compactLeading?: boolean;
  iconSize?: number;
}

/**
 * Shared checkbox square + status-caret split trigger used across Today, Previous Days,
 * and Review Incomplete Items so hit areas, icons, and open states stay consistent.
 */
export const CheckboxSplitButton: React.FC<CheckboxSplitButtonProps> = ({
  marker,
  theme,
  primaryAriaLabel,
  primaryTitle,
  primaryDisabled = false,
  onPrimaryClick,
  menuAriaLabel,
  menuTitle = 'Choose checkbox status or admonition',
  menuOpen,
  onMenuTrigger,
  compactLeading = false,
  iconSize = 13,
}) => {
  const stateMeta = CHECKBOX_STATE_BY_MARKER.get(marker) ?? CHECKBOX_STATE_BY_MARKER.get(' ');

  return (
    <div className="flex items-center shrink-0">
      <button
        type="button"
        disabled={primaryDisabled}
        onClick={onPrimaryClick}
        title={primaryTitle}
        aria-label={primaryAriaLabel}
        className={`${compactLeading ? 'w-8' : 'w-9'} min-h-[44px] shrink-0 flex items-center justify-center rounded-[2px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-1`}
      >
        <span
          className="w-5 h-5 rounded-[2px] border flex items-center justify-center shrink-0"
          style={{
            backgroundColor: stateMeta?.bgTint ?? 'transparent',
            borderColor: stateMeta?.borderTint ?? theme.border,
            color: stateMeta?.accentColor ?? theme.textSecondary,
          }}
          dangerouslySetInnerHTML={{
            __html: getCheckboxIconSvg(marker, iconSize),
          }}
        />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          onMenuTrigger(
            {
              top: rect.top,
              bottom: rect.bottom,
              left: rect.left,
              right: rect.right,
            },
            e.currentTarget
          );
        }}
        aria-label={menuAriaLabel}
        aria-expanded={menuOpen}
        title={menuTitle}
        className="w-5 min-h-[44px] rounded-[2px] flex items-center justify-center shrink-0 transition-colors cursor-pointer hover:bg-black/[0.06] dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-1"
        style={{
          color: menuOpen ? theme.accent : theme.textSecondary,
          backgroundColor: menuOpen ? theme.accentTonal : 'transparent',
        }}
      >
        <ChevronDown size={12} aria-hidden="true" />
      </button>
    </div>
  );
};
