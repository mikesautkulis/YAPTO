import React from 'react';
import { ChevronDown } from 'lucide-react';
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
}) => {
  return (
    <div
      id={`settings-category-${id}`}
      className="rounded-3xl border overflow-hidden transition-all shadow-xs"
      style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        className="w-full p-4 flex items-center justify-between text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: theme.accentTonal, color: theme.accent }}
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
            <p
              className="text-xs truncate opacity-70 mt-0.5"
              style={{ color: theme.textSecondary }}
            >
              {summary}
            </p>
          </div>
        </div>
        <div
          className={`p-1.5 rounded-full transition-transform duration-200 shrink-0 ml-2 ${
            isOpen ? 'rotate-180' : ''
          }`}
          style={{ color: theme.textSecondary }}
        >
          <ChevronDown size={18} />
        </div>
      </button>

      {isOpen && (
        <div
          className="p-4 pt-1 border-t space-y-4 animate-in fade-in duration-150"
          style={{ borderColor: theme.border }}
        >
          {children}
        </div>
      )}
    </div>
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
}

export const SettingSwitchRow: React.FC<SettingSwitchRowProps> = ({
  label,
  description,
  checked,
  onToggle,
  theme,
  icon,
  title,
}) => {
  return (
    <div
      className="pt-3 border-t flex items-center justify-between gap-4"
      style={{ borderColor: theme.border }}
    >
      <div className="space-y-0.5 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {icon}
          <h4 className="text-xs font-bold">{label}</h4>
        </div>
        <p className="text-[11px] leading-relaxed" style={{ color: theme.textSecondary }}>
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
        className="w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 flex items-center"
        style={{
          backgroundColor: checked ? theme.accent : theme.bgSurfaceContainer,
          border: `1px solid ${checked ? theme.accent : theme.border}`,
        }}
      >
        <span
          className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
};
