import React from 'react';
import { ThemeDefinition } from '../types';
import { CheckboxAdmonitionSymbol, getCheckboxAdmonitionMeta } from '../utils/markdownCheckboxes';
import {
  ChecklistInlineToken,
  tokenizeChecklistInlineMarkdown,
} from '../utils/todayChecklistFormat';

interface TodayChecklistTextProps {
  body: string;
  admonitionSymbol?: CheckboxAdmonitionSymbol;
  isDone?: boolean;
  theme: ThemeDefinition;
  onWikiLinkClick?: (target: string) => void;
  onTagClick?: (tag: string) => void;
}

const ADMONITION_COLORS: Record<CheckboxAdmonitionSymbol, { color: string; bg: string }> = {
  '!': { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.14)' },
  '*': { color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
  '?': { color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.16)' },
  '"': { color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.16)' },
};

function stopAndInvoke(e: React.MouseEvent, fn: () => void): void {
  e.preventDefault();
  e.stopPropagation();
  fn();
}

export const TodayChecklistText: React.FC<TodayChecklistTextProps> = ({
  body,
  admonitionSymbol,
  isDone = false,
  theme,
  onWikiLinkClick,
  onTagClick,
}) => {
  const tokens = React.useMemo(() => tokenizeChecklistInlineMarkdown(body), [body]);
  const admonitionMeta = admonitionSymbol ? getCheckboxAdmonitionMeta(admonitionSymbol) : null;
  const admonitionPalette = admonitionSymbol ? ADMONITION_COLORS[admonitionSymbol] : null;

  const renderTokens = (list: ChecklistInlineToken[], keyPrefix: string): React.ReactNode[] =>
    list.map((token, idx) => {
      const key = `${keyPrefix}-${idx}`;
      switch (token.type) {
        case 'text':
          return <React.Fragment key={key}>{token.text}</React.Fragment>;

        case 'bold':
          return (
            <strong key={key} className="font-semibold">
              {renderTokens(token.children, key)}
            </strong>
          );

        case 'italic':
          return (
            <em key={key} className="italic">
              {renderTokens(token.children, key)}
            </em>
          );

        case 'strike':
          return (
            <del key={key} className="line-through opacity-75">
              {renderTokens(token.children, key)}
            </del>
          );

        case 'code':
          return (
            <code
              key={key}
              className="px-1 py-0.5 rounded-[2px] font-mono text-[12px] break-words"
              style={{
                backgroundColor: theme.bgSurfaceContainer,
                color: theme.textPrimary,
              }}
            >
              {token.text}
            </code>
          );

        case 'url':
          return (
            <a
              key={key}
              href={token.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="underline decoration-1 underline-offset-2 hover:opacity-80 break-all"
              style={{ color: theme.accent }}
            >
              {token.label}
            </a>
          );

        case 'link':
          if (token.isExternal) {
            return (
              <a
                key={key}
                href={token.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="underline decoration-1 underline-offset-2 hover:opacity-80"
                style={{ color: theme.accent }}
              >
                {token.label}
              </a>
            );
          }
          if (onWikiLinkClick) {
            return (
              <button
                key={key}
                type="button"
                onClick={(e) => stopAndInvoke(e, () => onWikiLinkClick(token.href))}
                className="underline decoration-1 underline-offset-2 hover:opacity-80 cursor-pointer text-left"
                style={{ color: theme.accent }}
              >
                {token.label}
              </button>
            );
          }
          return (
            <span
              key={key}
              className="underline decoration-1 underline-offset-2"
              style={{ color: theme.accent }}
            >
              {token.label}
            </span>
          );

        case 'wikilink':
          if (onWikiLinkClick) {
            return (
              <button
                key={key}
                type="button"
                onClick={(e) => stopAndInvoke(e, () => onWikiLinkClick(token.target))}
                className="underline decoration-dotted underline-offset-2 hover:opacity-80 cursor-pointer text-left"
                style={{ color: theme.accent }}
                title={`Open note: ${token.target}`}
              >
                {token.label}
              </button>
            );
          }
          return (
            <span
              key={key}
              className="underline decoration-dotted underline-offset-2"
              style={{ color: theme.accent }}
            >
              {token.label}
            </span>
          );

        case 'tag':
          if (onTagClick) {
            return (
              <button
                key={key}
                type="button"
                onClick={(e) => stopAndInvoke(e, () => onTagClick(token.tag))}
                className="inline-block px-1 py-0 rounded-[2px] font-mono text-[12px] hover:brightness-110 cursor-pointer align-baseline"
                style={{
                  backgroundColor: theme.accentTonal,
                  color: theme.accent,
                }}
                title={`Filter files by #${token.tag}`}
              >
                {token.label}
              </button>
            );
          }
          return (
            <span
              key={key}
              className="inline-block px-1 py-0 rounded-[2px] font-mono text-[12px] align-baseline"
              style={{
                backgroundColor: theme.accentTonal,
                color: theme.accent,
              }}
            >
              {token.label}
            </span>
          );
      }
    });

  return (
    <span
      className={`text-[14px] leading-snug break-words ${isDone ? 'line-through opacity-55' : ''}`}
      style={{ color: theme.textPrimary }}
    >
      {admonitionMeta && admonitionPalette && (
        <span
          className="inline-flex items-center justify-center mr-1.5 px-1.5 py-0 rounded-[2px] text-[10px] font-bold uppercase tracking-wider align-middle"
          style={{
            backgroundColor: admonitionPalette.bg,
            color: admonitionPalette.color,
          }}
          title={admonitionMeta.label}
        >
          {admonitionMeta.symbol}
        </span>
      )}
      {renderTokens(tokens, 't')}
    </span>
  );
};
