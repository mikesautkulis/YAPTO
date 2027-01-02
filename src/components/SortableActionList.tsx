import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff, GripVertical } from 'lucide-react';
import { HelperBarItemConfig, ThemeDefinition } from '../types';

export interface SortableActionItemMeta {
  label: string;
  desc: string;
  icon: React.ReactNode;
}

interface SortableActionListProps<T extends string> {
  items: HelperBarItemConfig<T>[];
  getItemMeta: (id: T) => SortableActionItemMeta;
  theme: ThemeDefinition;
  onReorder: (nextItems: HelperBarItemConfig<T>[]) => void;
  onToggleVisibility?: (id: T) => void;
  showVisibilityToggle?: boolean;
  minVisibleCount?: number;
  maxHeightClass?: string;
  moveUpTitle?: string;
  moveDownTitle?: string;
  lastVisibleTitle?: string;
  onPreviewOrderChange?: (draftItems: HelperBarItemConfig<T>[] | null) => void;
}

interface ActiveDragSession<T extends string> {
  activeId: T;
  pointerId: number;
  lastClientY: number;
  initialItems: HelperBarItemConfig<T>[];
  draftItems: HelperBarItemConfig<T>[];
}

export function SortableActionList<T extends string>({
  items,
  getItemMeta,
  theme,
  onReorder,
  onToggleVisibility,
  showVisibilityToggle = true,
  minVisibleCount = 0,
  maxHeightClass = 'max-h-[380px] overflow-y-auto pr-1',
  moveUpTitle = 'Move Up',
  moveDownTitle = 'Move Down',
  lastVisibleTitle = 'At least one item must remain visible',
  onPreviewOrderChange,
}: SortableActionListProps<T>) {
  const [activeDragId, setActiveDragId] = useState<T | null>(null);
  const [draftItems, setDraftItems] = useState<HelperBarItemConfig<T>[] | null>(null);

  const listContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragSessionRef = useRef<ActiveDragSession<T> | null>(null);
  const autoScrollRafRef = useRef<number | null>(null);
  const prevUserSelectRef = useRef<string>('');

  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const onPreviewOrderChangeRef = useRef(onPreviewOrderChange);
  onPreviewOrderChangeRef.current = onPreviewOrderChange;

  const renderedItems = draftItems ?? items;
  const visibleCount = renderedItems.filter((item) => item.visible).length;

  const stopAutoScroll = () => {
    if (autoScrollRafRef.current !== null) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  };

  const restoreUserSelect = () => {
    document.body.style.userSelect = prevUserSelectRef.current;
  };

  const reorderAtClientY = (clientY: number) => {
    const session = dragSessionRef.current;
    if (!session) return;

    const currentList = session.draftItems;
    const currentIndex = currentList.findIndex((i) => i.id === session.activeId);
    if (currentIndex === -1) return;

    let targetIndex = currentIndex;

    // Check upward targets
    for (let i = 0; i < currentIndex; i++) {
      const el = rowRefs.current.get(currentList[i].id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY < rect.top + rect.height * 0.55) {
        targetIndex = i;
        break;
      }
    }

    // Check downward targets if not moving up
    if (targetIndex === currentIndex) {
      for (let i = currentList.length - 1; i > currentIndex; i--) {
        const el = rowRefs.current.get(currentList[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientY > rect.top + rect.height * 0.45) {
          targetIndex = i;
          break;
        }
      }
    }

    if (targetIndex !== currentIndex) {
      const next = [...currentList];
      const [moved] = next.splice(currentIndex, 1);
      next.splice(targetIndex, 0, moved);
      session.draftItems = next;
      setDraftItems(next);
      onPreviewOrderChangeRef.current?.(next);
    }
  };

  const finishDrag = (pointerId?: number) => {
    const session = dragSessionRef.current;
    if (!session) return;
    if (pointerId !== undefined && session.pointerId !== pointerId) return;

    dragSessionRef.current = null;
    stopAutoScroll();
    restoreUserSelect();

    const finalItems = session.draftItems;
    const changed = finalItems.some((item, idx) => item.id !== session.initialItems[idx]?.id);

    setActiveDragId(null);
    setDraftItems(null);
    onPreviewOrderChangeRef.current?.(null);

    if (changed) {
      onReorderRef.current(finalItems);
    }
  };

  const cancelDrag = () => {
    if (!dragSessionRef.current) return;
    dragSessionRef.current = null;
    stopAutoScroll();
    restoreUserSelect();
    setActiveDragId(null);
    setDraftItems(null);
    onPreviewOrderChangeRef.current?.(null);
  };

  const startAutoScrollLoop = () => {
    stopAutoScroll();
    const step = () => {
      const session = dragSessionRef.current;
      const container = listContainerRef.current;
      if (!session) return;

      if (container && container.scrollHeight > container.clientHeight) {
        const rect = container.getBoundingClientRect();
        const edge = 44;
        const y = session.lastClientY;
        let delta = 0;

        if (y < rect.top + edge) {
          delta = -Math.max(2, Math.round(((rect.top + edge - y) / edge) * 10));
        } else if (y > rect.bottom - edge) {
          delta = Math.max(2, Math.round(((y - (rect.bottom - edge)) / edge) * 10));
        }

        if (delta !== 0) {
          const prevScrollTop = container.scrollTop;
          container.scrollTop += delta;
          if (container.scrollTop !== prevScrollTop) {
            reorderAtClientY(session.lastClientY);
          }
        }
      }

      autoScrollRafRef.current = requestAnimationFrame(step);
    };
    autoScrollRafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (activeDragId === null) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      session.lastClientY = e.clientY;
      reorderAtClientY(e.clientY);
    };

    const handleWindowPointerUp = (e: PointerEvent) => {
      finishDrag(e.pointerId);
    };

    const handleWindowPointerCancel = () => {
      cancelDrag();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelDrag();
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerCancel);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeDragId]);

  useEffect(() => {
    return () => {
      dragSessionRef.current = null;
      stopAutoScroll();
      restoreUserSelect();
      onPreviewOrderChangeRef.current?.(null);
    };
  }, []);

  const handleGripPointerDown = (e: React.PointerEvent<HTMLButtonElement>, itemId: T) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Window listeners still track pointer movement even if capture fails
    }

    prevUserSelectRef.current = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const snapshot = [...items];
    dragSessionRef.current = {
      activeId: itemId,
      pointerId: e.pointerId,
      lastClientY: e.clientY,
      initialItems: snapshot,
      draftItems: snapshot,
    };

    setActiveDragId(itemId);
    setDraftItems(snapshot);
    onPreviewOrderChangeRef.current?.(snapshot);
    startAutoScrollLoop();
  };

  const handleStepMove = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return;
    const next = [...items];
    const [removed] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, removed);
    onReorder(next);
  };

  return (
    <div ref={listContainerRef} className={`space-y-1 ${maxHeightClass}`.trim()}>
      {renderedItems.map((item, index) => {
        const meta = getItemMeta(item.id);
        const isDragging = activeDragId === item.id;
        const isLastVisible =
          minVisibleCount > 0 && item.visible && visibleCount <= minVisibleCount;

        return (
          <div
            key={item.id}
            ref={(el) => {
              if (el) {
                rowRefs.current.set(item.id, el);
              } else {
                rowRefs.current.delete(item.id);
              }
            }}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-[2px] border transition-colors ${
              item.visible ? '' : 'opacity-55'
            } ${isDragging ? 'z-10 relative' : 'hover:border-black/20 dark:hover:border-white/20'}`}
            style={{
              backgroundColor: isDragging ? theme.bgSurface : theme.bgSurfaceContainer,
              borderColor: isDragging ? theme.accent : theme.border,
            }}
          >
            {/* Pointer-capture Drag Handle (touch-none ensures touch drags reorder instead of scrolling) */}
            <button
              type="button"
              onPointerDown={(e) => handleGripPointerDown(e, item.id)}
              onPointerMove={(e) => {
                const session = dragSessionRef.current;
                if (!session || session.pointerId !== e.pointerId) return;
                session.lastClientY = e.clientY;
                reorderAtClientY(e.clientY);
              }}
              onPointerUp={(e) => finishDrag(e.pointerId)}
              onPointerCancel={() => cancelDrag()}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' && index > 0) {
                  e.preventDefault();
                  handleStepMove(index, index - 1);
                } else if (e.key === 'ArrowDown' && index < renderedItems.length - 1) {
                  e.preventDefault();
                  handleStepMove(index, index + 1);
                }
              }}
              aria-label={`Drag to reorder ${meta.label}`}
              title="Drag to reorder"
              className={`touch-none select-none min-w-[28px] min-h-[28px] flex items-center justify-center rounded-[2px] transition-opacity shrink-0 ${
                isDragging
                  ? 'cursor-grabbing opacity-100'
                  : 'cursor-grab opacity-55 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
              style={{ color: isDragging ? theme.accent : theme.textSecondary }}
            >
              <GripVertical size={14} />
            </button>

            {/* Up / Down Arrow Buttons */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => handleStepMove(index, index - 1)}
                disabled={index === 0 || Boolean(activeDragId)}
                title={moveUpTitle}
                aria-label={`Move ${meta.label} up`}
                className={`p-1 rounded-[2px] transition-colors ${
                  index === 0 || activeDragId
                    ? 'opacity-20 cursor-not-allowed'
                    : 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                }`}
                style={{ color: theme.textPrimary }}
              >
                <ChevronUp size={13} />
              </button>
              <button
                type="button"
                onClick={() => handleStepMove(index, index + 1)}
                disabled={index === renderedItems.length - 1 || Boolean(activeDragId)}
                title={moveDownTitle}
                aria-label={`Move ${meta.label} down`}
                className={`p-1 rounded-[2px] transition-colors ${
                  index === renderedItems.length - 1 || activeDragId
                    ? 'opacity-20 cursor-not-allowed'
                    : 'hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer'
                }`}
                style={{ color: theme.textPrimary }}
              >
                <ChevronDown size={13} />
              </button>
            </div>

            {/* Icon preview */}
            <div
              className="w-6 h-6 rounded-[2px] border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: theme.bgSurface,
                borderColor: theme.border,
                color: theme.accent,
              }}
            >
              {meta.icon}
            </div>

            {/* Label & Description */}
            <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-2">
              <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                <span className="text-xs font-semibold truncate">{meta.label}</span>
                <span className="text-[10px] opacity-50 tabular-nums shrink-0">#{index + 1}</span>
              </div>
              <span
                className="text-[11px] truncate opacity-60 leading-tight"
                style={{ color: theme.textSecondary }}
              >
                {meta.desc}
              </span>
            </div>

            {/* Visibility toggle button */}
            {showVisibilityToggle && onToggleVisibility && (
              <button
                type="button"
                disabled={isLastVisible || Boolean(activeDragId)}
                onClick={() => onToggleVisibility(item.id)}
                className={`min-h-[28px] flex items-center gap-1 px-2 py-1 rounded-[2px] text-[11px] font-semibold shrink-0 hover:brightness-110 transition-all whitespace-nowrap ${
                  isLastVisible || activeDragId ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                }`}
                style={{
                  backgroundColor: item.visible ? theme.accentTonal : theme.bgSurface,
                  color: item.visible ? theme.accent : theme.textSecondary,
                }}
                title={
                  isLastVisible ? lastVisibleTitle : item.visible ? 'Hide from bar' : 'Show on bar'
                }
              >
                {item.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                <span className="hidden sm:inline">{item.visible ? 'Visible' : 'Hidden'}</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
