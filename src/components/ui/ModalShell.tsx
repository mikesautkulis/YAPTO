import React, { useEffect } from 'react';
import { ThemeDefinition } from '../../types';

/**
 * Attaches a global `Escape` key handler while `enabled` is true.
 */
export function useEscapeKey(enabled: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onEscape();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onEscape]);
}

export interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeDefinition;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  maxWidthClassName?: string;
  maxHeightClassName?: string;
  panelClassName?: string;
  backdropClassName?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

/**
 * Shared accessible modal container providing consistent backdrop, safe-area &
 * virtual-keyboard spacing, dialog ARIA attributes, and Escape dismissal.
 */
export const ModalShell: React.FC<ModalShellProps> = ({
  isOpen,
  onClose,
  theme,
  ariaLabel,
  ariaLabelledBy,
  maxWidthClassName = 'max-w-md',
  maxHeightClassName = 'max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))]',
  panelClassName = '',
  backdropClassName = 'items-center bg-black/60 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] px-safe sm:px-4',
  closeOnBackdrop = true,
  closeOnEscape = true,
  onKeyDown,
  children,
}) => {
  useEscapeKey(isOpen && closeOnEscape, onClose);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center select-none ${backdropClassName}`}
      onClick={closeOnBackdrop ? onClose : undefined}
      onKeyDown={onKeyDown}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
    >
      <div
        className={`w-full ${maxWidthClassName} ${maxHeightClassName} rounded-[2px] border ${panelClassName}`}
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};
