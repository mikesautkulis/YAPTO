import React, { useEffect, useRef } from 'react';
import {
  Calendar,
  CheckSquare,
  Code2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  MessageSquareQuote,
  Table2,
  AlertCircle,
  Star,
  HelpCircle,
  AlignLeft,
  Plus,
} from 'lucide-react';
import { ThemeDefinition } from '../../types';
import { SlashCommandItem } from '../../utils/slashCommands';

interface SlashCommandMenuProps {
  items: SlashCommandItem[];
  selectedIndex: number;
  position: { left: number; top: number; placeAbove?: boolean };
  theme: ThemeDefinition;
  isDesktop?: boolean;
  onSelect: (item: SlashCommandItem) => void;
  onHoverIndex: (index: number) => void;
  onClose: () => void;
}

function getCommandIcon(item: SlashCommandItem) {
  switch (item.id) {
    case 'h1':
      return <Heading1 size={14} />;
    case 'h2':
      return <Heading2 size={14} />;
    case 'h3':
      return <Heading3 size={14} />;
    case 'todo':
      return <CheckSquare size={14} />;
    case 'admonition-important':
      return <AlertCircle size={14} />;
    case 'admonition-priority':
      return <Star size={14} />;
    case 'admonition-question':
      return <HelpCircle size={14} />;
    case 'admonition-quote':
      return <MessageSquareQuote size={14} />;
    case 'table':
      return <Table2 size={14} />;
    case 'table-add-row':
      return <Plus size={14} />;
    case 'table-cycle-align':
      return <AlignLeft size={14} />;
    case 'today':
      return <Calendar size={14} />;
    case 'code-block':
      return <Code2 size={14} />;
    default:
      return <FileText size={14} />;
  }
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  items,
  selectedIndex,
  position,
  theme,
  isDesktop = false,
  onSelect,
  onHoverIndex,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeItemRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [onClose]);

  if (items.length === 0) return null;

  const style: React.CSSProperties = isDesktop
    ? {
        position: 'fixed',
        left: `${Math.max(12, position.left)}px`,
        top: position.placeAbove ? undefined : `${Math.max(12, position.top)}px`,
        bottom: position.placeAbove
          ? `${Math.max(12, window.innerHeight - position.top)}px`
          : undefined,
        width: '280px',
        maxHeight: '280px',
      }
    : {
        position: 'fixed',
        left: '12px',
        right: '12px',
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 64px)',
        maxHeight: '240px',
      };

  return (
    <div
      ref={menuRef}
      role="listbox"
      aria-label="Slash commands"
      className="z-[90] rounded-[2px] border shadow-lg overflow-y-auto py-1"
      style={{
        ...style,
        backgroundColor: theme.bgSurface,
        borderColor: theme.border,
        color: theme.textPrimary,
      }}
    >
      {items.map((item, idx) => {
        const isActive = idx === selectedIndex;
        return (
          <button
            key={item.id}
            ref={isActive ? activeItemRef : undefined}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(item);
            }}
            onMouseEnter={() => onHoverIndex(idx)}
            className="w-full min-h-[44px] sm:min-h-[34px] px-2.5 py-1.5 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
            style={{
              backgroundColor: isActive ? theme.accentTonal : 'transparent',
              color: isActive ? theme.accent : theme.textPrimary,
            }}
          >
            <span className="shrink-0 opacity-85">{getCommandIcon(item)}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold truncate">{item.label}</span>
              <span
                className="block text-[11px] truncate"
                style={{ color: isActive ? theme.textPrimary : theme.textSecondary }}
              >
                {item.description}
              </span>
            </span>
            <span
              className="text-[10px] shrink-0 uppercase tracking-wide"
              style={{ color: theme.textSecondary }}
            >
              {item.category}
            </span>
          </button>
        );
      })}
    </div>
  );
};
