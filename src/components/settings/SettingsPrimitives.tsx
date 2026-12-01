import React from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { ThemeDefinition } from '../../types';

interface CollapsibleCardProps {
  id: string;
  title: string;
  summary: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: (id: string) => void;
  theme: ThemeDefinition;
  children: React.ReactNode;
  onReset?: () => void;
  resetLabel?: string;
  matchHint?: string;
}

export const CollapsibleCard: React.FC<CollapsibleCardProps> = ({
  id,
  title,
  summary,
  icon,
  isOpen,
  onToggle,
  theme,
  children,
  onReset,
  resetLabel = 'Reset defaults',
  matchHint,
}) => {
  return (
    <section
      id={`settings-category-${id}`}
      className="rounded-[2px] border overflow-hidden transition-colors"
      style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        className="w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className="w-8 h-8 rounded-[2px] border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: theme.accentTonal,
              borderColor: theme.border,
              color: theme.accent,
            }}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <h3
              className="text-sm font-bold truncate leading-tight"
              style={{ color: theme.textPrimary }}
            >
              {title}
            </h3>
            <p className="text-xs truncate mt-0.5" style={{ color: theme.textSecondary }}>
              {matchHint ? (
                <span>
                  Matches <span style={{ color: theme.accent }}>{matchHint}</span>
                </span>
              ) : (
                summary
              )}
            </p>
          </div>
        </div>
        <div
          className={`p-1 rounded-[2px] transition-transform duration-150 shrink-0 ml-2 ${
            isOpen ? 'rotate-180' : ''
          }`}
          style={{ color: theme.textSecondary }}
        >
          <ChevronDown size={17} />
        </div>
      </button>

      {isOpen && (
        <div className="px-3.5 pb-4 pt-3 border-t space-y-4" style={{ borderColor: theme.border }}>
          {onReset && (
            <div className="flex items-center justify-end -mt-1">
              <button
                type="button"
                onClick={onReset}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] text-[11px] font-semibold transition-all hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  color: theme.textSecondary,
                }}
              >
                <RotateCcw size={12} />
                <span>{resetLabel}</span>
              </button>
            </div>
          )}
          {children}
        </div>
      )}
    </section>
  );
};

interface SettingSwitchRowProps {
  label: string;
  description: React.ReactNode;
  checked: boolean;
  onToggle: () => void;
  theme: ThemeDefinition;
  icon?: React.ReactNode;
  title?: string;
  noBorderTop?: boolean;
}

export const SettingSwitchRow: React.FC<SettingSwitchRowProps> = ({
  label,
  description,
  checked,
  onToggle,
  theme,
  icon,
  title,
  noBorderTop = false,
}) => {
  return (
    <div
      className={`${noBorderTop ? 'pt-1' : 'pt-3 border-t'} flex items-center justify-between gap-4 min-h-[48px]`}
      style={{ borderColor: theme.border }}
    >
      <div className="space-y-0.5 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {icon}
          <h4 className="text-xs font-semibold">{label}</h4>
        </div>
        <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        title={title || label}
        onClick={onToggle}
        className="w-10 h-5 rounded-[2px] transition-colors p-0.5 cursor-pointer shrink-0 flex items-center hover:brightness-110"
        style={{
          backgroundColor: checked ? theme.accent : theme.bgSurfaceContainer,
        }}
      >
        <span
          className={`w-3.5 h-3.5 rounded-[1px] transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
          style={{
            backgroundColor: checked
              ? theme.type === 'dark'
                ? '#000000'
                : '#ffffff'
              : theme.textSecondary,
          }}
        />
      </button>
    </div>
  );
};

interface SectionSubheaderProps {
  title: string;
  icon?: React.ReactNode;
  rightMeta?: React.ReactNode;
  theme: ThemeDefinition;
  noBorderTop?: boolean;
}

export const SectionSubheader: React.FC<SectionSubheaderProps> = ({
  title,
  icon,
  rightMeta,
  theme,
  noBorderTop = false,
}) => (
  <div
    className={`${noBorderTop ? '' : 'pt-3.5 border-t'} flex items-center justify-between gap-2`}
    style={{ borderColor: theme.border }}
  >
    <div className="flex items-center gap-1.5 min-w-0">
      {icon}
      <h4 className="text-xs font-bold truncate" style={{ color: theme.textPrimary }}>
        {title}
      </h4>
    </div>
    {rightMeta && (
      <div className="text-[11px] tabular-nums shrink-0" style={{ color: theme.textSecondary }}>
        {rightMeta}
      </div>
    )}
  </div>
);
