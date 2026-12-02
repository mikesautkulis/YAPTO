import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { ThemeDefinition } from '../types';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  theme?: ThemeDefinition;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  resetKey?: string | number;
  compact?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('YAPTO ErrorBoundary caught render error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onAction?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { theme, title, description, actionLabel, compact } = this.props;
    const bgCanvas = theme?.bgCanvas || 'var(--yapto-canvas, #1e222a)';
    const bgSurface = theme?.bgSurface || 'var(--yapto-surface, #282c34)';
    const borderColor = theme?.border || 'var(--yapto-border, #3e4451)';
    const textPrimary = theme?.textPrimary || 'var(--yapto-text, #abb2bf)';
    const textSecondary = theme?.textSecondary || 'var(--yapto-muted, #7f848e)';
    const accent = theme?.accent || 'var(--yapto-accent, #61afef)';
    const accentTonal = theme?.accentTonal || 'var(--yapto-accent-tint, rgba(97,175,239,0.14))';

    return (
      <div
        className={`flex-1 flex items-center justify-center p-4 ${compact ? 'min-h-[160px]' : 'h-full min-h-[240px]'}`}
        style={{ backgroundColor: bgCanvas, color: textPrimary }}
        role="alert"
      >
        <div
          className="w-full max-w-md rounded-[2px] border p-4 space-y-3"
          style={{ backgroundColor: bgSurface, borderColor }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} style={{ color: accent }} className="shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-semibold">
                {title || 'Unable to render this view cleanly'}
              </div>
              <p className="text-xs leading-relaxed" style={{ color: textSecondary }}>
                {description ||
                  'Your plain-text files on disk are safe. Try recovering this view or switching to raw editing.'}
              </p>
              {this.state.errorMessage && (
                <div
                  className="text-[11px] font-mono px-2 py-1 rounded-[2px] border break-words"
                  style={{ borderColor, color: textSecondary, backgroundColor: bgCanvas }}
                >
                  {this.state.errorMessage}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="min-h-[36px] px-3 py-1.5 rounded-[2px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:brightness-110 transition-all"
              style={{ backgroundColor: accentTonal, color: accent }}
            >
              <RotateCcw size={13} />
              <span>{actionLabel || 'Recover View'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
