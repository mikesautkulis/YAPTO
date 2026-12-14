import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { ThemeDefinition } from '../types';
import {
  claimTaskRowTouchEvent,
  isWithinSafeDrawerEdgeZone,
  prefersReducedMotion,
} from '../utils/mobileGestures';

export interface SwipeableRowAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: 'accent' | 'default' | 'amber';
}

interface SwipeableTaskRowProps {
  rowId: string;
  enabled: boolean;
  swipeDrawerEnabled: boolean;
  isRevealed: boolean;
  onRevealChange: (open: boolean) => void;
  onSwipeRightComplete: () => void;
  completeLabel?: string;
  actions: SwipeableRowAction[];
  theme: ThemeDefinition;
  children: React.ReactNode;
}

const ACTION_BUTTON_WIDTH = 56;
const COMPLETE_THRESHOLD_PX = 68;

export const SwipeableTaskRow: React.FC<SwipeableTaskRowProps> = ({
  enabled,
  swipeDrawerEnabled,
  isRevealed,
  onRevealChange,
  onSwipeRightComplete,
  completeLabel = 'Complete',
  actions,
  theme,
  children,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const gestureRef = useRef<{
    active: boolean;
    locked: boolean;
    startX: number;
    startY: number;
    startOffset: number;
    startTime: number;
    lastDx: number;
  }>({
    active: false,
    locked: false,
    startX: 0,
    startY: 0,
    startOffset: 0,
    startTime: 0,
    lastDx: 0,
  });

  const maxTrayWidth = Math.max(56, actions.length * ACTION_BUTTON_WIDTH);
  const reducedMotion = prefersReducedMotion();

  useEffect(() => {
    if (!isRevealed && dragOffset !== null) {
      setDragOffset(null);
    }
  }, [isRevealed]);

  const effectiveOffset = dragOffset !== null ? dragOffset : isRevealed ? -maxTrayWidth : 0;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!enabled || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const shellEl = e.currentTarget.closest('[data-yapto-shell="true"]') as HTMLElement | null;
    const containerLeft = shellEl?.getBoundingClientRect().left ?? 0;

    if (swipeDrawerEnabled && isWithinSafeDrawerEdgeZone(touch.clientX, containerLeft)) {
      return;
    }

    claimTaskRowTouchEvent(e.nativeEvent);

    const startOffset = isRevealed ? -maxTrayWidth : 0;
    gestureRef.current = {
      active: true,
      locked: false,
      startX: touch.clientX,
      startY: touch.clientY,
      startOffset,
      startTime: Date.now(),
      lastDx: 0,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    g.lastDx = dx;

    if (!g.locked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx) * 0.9) {
        g.active = false;
        setDragOffset(null);
        return;
      }
      if (Math.abs(dx) >= 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        g.locked = true;
      } else {
        return;
      }
    }

    if (g.locked) {
      const raw = g.startOffset + dx;
      const clamped = Math.max(-maxTrayWidth - 18, Math.min(108, raw));
      setDragOffset(reducedMotion ? (clamped > 0 ? 40 : -maxTrayWidth) : clamped);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active) return;

    const changedTouch = e.changedTouches[0];
    const dx = changedTouch ? changedTouch.clientX - g.startX : g.lastDx;
    const finalOffset = g.startOffset + dx;
    const elapsed = Math.max(1, Date.now() - g.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const wasLocked = g.locked;

    g.active = false;
    g.locked = false;
    setDragOffset(null);

    if (!wasLocked) return;

    if (
      finalOffset >= COMPLETE_THRESHOLD_PX ||
      (dx >= 40 && velocity >= 0.38 && g.startOffset === 0)
    ) {
      if (isRevealed) {
        onRevealChange(false);
      } else {
        onRevealChange(false);
        onSwipeRightComplete();
      }
      return;
    }

    if (actions.length > 0 && (finalOffset <= -48 || (dx <= -32 && velocity >= 0.35))) {
      onRevealChange(true);
      return;
    }

    if (isRevealed && dx > 24) {
      onRevealChange(false);
      return;
    }

    onRevealChange(false);
  };

  const handleTouchCancel = () => {
    gestureRef.current.active = false;
    gestureRef.current.locked = false;
    setDragOffset(null);
  };

  const isDraggingRight = effectiveOffset > 0;
  const isTrayVisible = effectiveOffset < 0;
  const rightProgress = Math.min(1, Math.max(0, effectiveOffset / COMPLETE_THRESHOLD_PX));

  return (
    <div
      ref={rowRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      className="relative overflow-hidden"
      style={{ touchAction: 'pan-y' }}
    >
      {/* Left-edge reveal background when swiping right to complete */}
      {isDraggingRight && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center pl-4 pointer-events-none motion-reduce:transition-none"
          style={{
            backgroundColor: theme.accentTonal,
            color: theme.accent,
            opacity: Math.max(0.25, rightProgress),
          }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Check size={15} strokeWidth={2.75} />
            <span>{completeLabel}</span>
          </div>
        </div>
      )}

      {/* Right-edge quick action tray when swiping left */}
      {isTrayVisible && actions.length > 0 && (
        <div
          className="absolute inset-y-0 right-0 flex items-stretch border-b"
          style={{
            width: `${maxTrayWidth}px`,
            backgroundColor: theme.bgSurfaceContainer,
            borderColor: theme.border,
          }}
        >
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                onRevealChange(false);
                action.onClick();
              }}
              className="flex-1 min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer hover:brightness-110 transition-colors border-l"
              style={{
                borderColor: theme.border,
                backgroundColor:
                  action.tone === 'accent' ? theme.accentTonal : theme.bgSurfaceContainer,
                color:
                  action.tone === 'accent'
                    ? theme.accent
                    : action.tone === 'amber'
                      ? '#f59e0b'
                      : theme.textPrimary,
              }}
              aria-label={action.label}
              title={action.label}
            >
              {action.icon}
              <span className="leading-none truncate max-w-[52px]">{action.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Sliding foreground row surface */}
      <div
        className="relative motion-reduce:transition-none"
        style={{
          backgroundColor: theme.bgCanvas,
          transform: effectiveOffset !== 0 ? `translate3d(${effectiveOffset}px, 0, 0)` : undefined,
          transition:
            dragOffset === null && !reducedMotion
              ? 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)'
              : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
};
