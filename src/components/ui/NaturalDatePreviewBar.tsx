import React from 'react';
import { ThemeDefinition } from '../../types';
import { ParsedNaturalTodoDatesResult } from '../../utils/naturalLanguageDates';

interface NaturalDatePreviewBarProps {
  parsed: ParsedNaturalTodoDatesResult;
  keepLiteral: boolean;
  onToggleKeepLiteral: () => void;
  theme: ThemeDefinition;
  labelPrefix?: string;
  docked?: boolean;
}

export const NaturalDatePreviewBar: React.FC<NaturalDatePreviewBarProps> = ({
  parsed,
  keepLiteral,
  onToggleKeepLiteral,
  theme,
  labelPrefix = 'Parsed',
  docked = false,
}) => {
  if (!parsed.changed) return null;

  const tagParts: string[] = [];
  if (parsed.dueDate) tagParts.push(`due:${parsed.dueDate}`);
  if (parsed.thresholdDate) tagParts.push(`t:${parsed.thresholdDate}`);

  return (
    <div
      className={
        docked
          ? 'px-2.5 py-1 border-b flex items-center justify-between gap-2 text-[11px]'
          : 'px-2.5 py-1.5 rounded-[2px] border flex items-center justify-between gap-2 text-[11px]'
      }
      style={{
        backgroundColor: theme.bgSurfaceContainer,
        borderColor: theme.border,
        color: theme.textSecondary,
      }}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="shrink-0">{labelPrefix}:</span>
        <span
          className={`font-mono tabular-nums truncate ${
            keepLiteral ? 'line-through opacity-55' : 'font-semibold'
          }`}
          style={{ color: keepLiteral ? theme.textSecondary : theme.accent }}
        >
          {tagParts.join(' · ')}
        </span>
      </div>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleKeepLiteral}
        className="font-semibold whitespace-nowrap shrink-0 hover:underline underline-offset-2 cursor-pointer"
        style={{ color: theme.accent }}
        title={
          keepLiteral
            ? 'Convert date phrases into due: or t: tags'
            : 'Keep typed phrase as plain text'
        }
      >
        {keepLiteral ? 'Apply dates' : 'Keep text'}
      </button>
    </div>
  );
};
