import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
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
      className={`rounded-[2px] border transition-colors ${
        isOpen ? 'overflow-visible' : 'overflow-hidden'
      }`}
      style={{ backgroundColor: theme.bgSurface, borderColor: theme.border }}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        className="w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors rounded-[2px]"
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
  borderBottom?: boolean;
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
  borderBottom = false,
}) => {
  const borderClass = borderBottom ? 'pb-2 border-b' : noBorderTop ? 'pt-0.5' : 'pt-2 border-t';
  return (
    <div
      className={`${borderClass} flex items-center justify-between gap-3 min-h-[40px] py-0.5`}
      style={{ borderColor: theme.border }}
    >
      <div className="space-y-0.5 min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {icon}
          <h4 className="text-xs font-semibold leading-tight truncate">{label}</h4>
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
            backgroundColor: checked ? theme.accentForeground : theme.textSecondary,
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
    className={`${noBorderTop ? '' : 'pt-2.5 border-t'} flex items-center justify-between gap-2`}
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

export interface NativeSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SettingNativeSelectProps {
  id?: string;
  label?: string;
  ariaLabel?: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  rightMeta?: React.ReactNode;
  value: string;
  options: NativeSelectOption[];
  onChange: (value: string) => void;
  theme: ThemeDefinition;
  leftAdornment?: React.ReactNode;
  layout?: 'stack' | 'row';
  compact?: boolean;
  monospace?: boolean;
  mutedLabel?: boolean;
  disabled?: boolean;
  className?: string;
  selectWidthClass?: string;
}

export const SettingNativeSelect: React.FC<SettingNativeSelectProps> = ({
  id,
  label,
  ariaLabel,
  description,
  icon,
  rightMeta,
  value,
  options,
  onChange,
  theme,
  leftAdornment,
  layout = 'stack',
  compact = false,
  monospace = false,
  mutedLabel = false,
  disabled = false,
  className = '',
  selectWidthClass,
}) => {
  const generatedId = useId();
  const selectId = id || generatedId;
  const heightClass = compact ? 'min-h-[36px]' : 'min-h-[40px]';

  const selectControl = (
    <div className={`relative flex items-center ${selectWidthClass || 'w-full'}`}>
      {leftAdornment && (
        <div className="absolute left-2.5 flex items-center gap-1 pointer-events-none z-10">
          {leftAdornment}
        </div>
      )}
      <select
        id={selectId}
        aria-label={ariaLabel || label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full ${heightClass} ${
          leftAdornment ? 'pl-12' : 'pl-2.5'
        } pr-8 py-1 rounded-[2px] text-xs font-semibold appearance-none outline-none transition-all truncate ${
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:brightness-110'
        } ${monospace ? 'font-mono tabular-nums' : ''}`}
        style={{
          backgroundColor: theme.bgSurfaceContainer,
          color: theme.textPrimary,
          colorScheme: theme.type,
        }}
      >
        {options.map((opt) => (
          <option
            key={opt.value}
            value={opt.value}
            disabled={opt.disabled}
            style={{
              backgroundColor: theme.bgSurface,
              color: opt.disabled ? theme.textSecondary : theme.textPrimary,
            }}
          >
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        className="absolute right-2.5 pointer-events-none shrink-0"
        style={{ color: theme.textSecondary }}
      />
    </div>
  );

  if (layout === 'row') {
    return (
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${className}`}
      >
        {(label || description) && (
          <div className="space-y-0.5 min-w-0 flex-1">
            {label && (
              <label
                htmlFor={selectId}
                className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{ color: mutedLabel ? theme.textSecondary : theme.textPrimary }}
              >
                {icon}
                <span className="truncate">{label}</span>
              </label>
            )}
            {description && (
              <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
                {description}
              </p>
            )}
          </div>
        )}
        <div className={selectWidthClass || 'w-full sm:w-52 shrink-0'}>{selectControl}</div>
      </div>
    );
  }

  return (
    <div className={`space-y-1 ${className}`}>
      {(label || rightMeta) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label
              htmlFor={selectId}
              className={`${
                mutedLabel ? 'text-[11px]' : 'text-xs'
              } font-semibold flex items-center gap-1.5 cursor-pointer min-w-0`}
              style={{ color: mutedLabel ? theme.textSecondary : theme.textPrimary }}
            >
              {icon}
              <span className="truncate">{label}</span>
            </label>
          )}
          {rightMeta && (
            <span
              className="text-[11px] tabular-nums shrink-0"
              style={{ color: theme.textSecondary }}
            >
              {rightMeta}
            </span>
          )}
        </div>
      )}
      {description && (
        <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
          {description}
        </p>
      )}
      {selectControl}
    </div>
  );
};

export interface ChecklistDropdownOption {
  id: string;
  label: string;
  token?: string;
  iconHtml?: string;
  checked: boolean;
  disabled?: boolean;
  disabledReason?: string;
  accentColor: string;
  bgTint: string;
  borderTint?: string;
}

interface SettingChecklistDropdownProps {
  label: string;
  ariaLabel?: string;
  summaryText: string;
  rightMeta?: React.ReactNode;
  description?: React.ReactNode;
  options: ChecklistDropdownOption[];
  onToggle: (id: string) => void;
  theme: ThemeDefinition;
}

export const SettingChecklistDropdown: React.FC<SettingChecklistDropdownProps> = ({
  label,
  ariaLabel,
  summaryText,
  rightMeta,
  description,
  options,
  onToggle,
  theme,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggleOpen = () => {
    if (!isOpen && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 260 && rect.top > spaceBelow);
    }
    setIsOpen((prev) => !prev);
  };

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold" style={{ color: theme.textPrimary }}>
          {label}
        </span>
        {rightMeta && (
          <span className="tabular-nums opacity-70" style={{ color: theme.textSecondary }}>
            {rightMeta}
          </span>
        )}
      </div>

      {description && (
        <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
          {description}
        </p>
      )}

      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={ariaLabel || label}
        className="w-full min-h-[44px] px-3 py-2 rounded-[2px] flex items-center justify-between gap-2 text-xs font-semibold text-left hover:brightness-110 transition-all cursor-pointer"
        style={{
          backgroundColor: theme.bgSurfaceContainer,
          color: theme.textPrimary,
        }}
      >
        <span className="truncate">{summaryText}</span>
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
          style={{ color: theme.textSecondary }}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-multiselectable="true"
          aria-label={ariaLabel || label}
          className={`absolute left-0 right-0 z-30 rounded-[2px] border p-1.5 space-y-1 max-h-64 overflow-y-auto ${
            openUpward ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
          style={{
            backgroundColor: theme.bgSurface,
            borderColor: theme.border,
          }}
        >
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="option"
              aria-selected={opt.checked}
              aria-disabled={opt.disabled}
              disabled={opt.disabled}
              title={opt.disabled ? opt.disabledReason : undefined}
              onClick={() => {
                if (!opt.disabled) onToggle(opt.id);
              }}
              className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-[2px] flex items-center gap-2 text-left transition-all ${
                opt.disabled
                  ? 'opacity-40 cursor-not-allowed'
                  : 'hover:brightness-110 cursor-pointer'
              }`}
              style={{
                backgroundColor: opt.checked ? opt.bgTint : theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              {opt.iconHtml && (
                <span
                  className="w-5 h-5 rounded-[2px] border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: opt.checked ? opt.bgTint : 'rgba(148, 163, 184, 0.08)',
                    borderColor: opt.checked ? opt.borderTint || theme.border : theme.border,
                    color: opt.checked ? opt.accentColor : theme.textSecondary,
                  }}
                  dangerouslySetInnerHTML={{ __html: opt.iconHtml }}
                />
              )}
              <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold truncate">{opt.label}</span>
                {opt.token && (
                  <span
                    className="text-[11px] font-mono tabular-nums shrink-0 opacity-75"
                    style={{ color: theme.textSecondary }}
                  >
                    {opt.token}
                  </span>
                )}
              </div>
              <span
                className="w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: opt.checked ? opt.accentColor : 'transparent',
                  borderColor: opt.checked ? opt.accentColor : theme.border,
                  color: '#ffffff',
                }}
              >
                {opt.checked && <Check size={10} strokeWidth={3} />}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
