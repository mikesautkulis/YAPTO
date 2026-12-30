import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ActiveChecklistDragSession {
  groupKey: string;
  sourceLineIndex: number;
  pointerId: number;
  initialLineIndices: number[];
  draftLineIndices: number[];
}

export function useChecklistGroupDrag(
  onReorderDailyChecklist?: (sourceLineIndex: number, targetLineIndex: number) => void
) {
  const [activeDrag, setActiveDrag] = useState<{
    groupKey: string;
    sourceLineIndex: number;
    draftLineIndices: number[];
  } | null>(null);
  const dragSessionRef = useRef<ActiveChecklistDragSession | null>(null);
  const checklistRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const prevUserSelectRef = useRef<string>('');
  const onReorderRef = useRef(onReorderDailyChecklist);
  onReorderRef.current = onReorderDailyChecklist;

  const reorderChecklistDraftAtClientY = useCallback((clientY: number) => {
    const session = dragSessionRef.current;
    if (!session) return;

    const list = session.draftLineIndices;
    const currentIndex = list.indexOf(session.sourceLineIndex);
    if (currentIndex === -1) return;

    let targetIndex = currentIndex;

    for (let i = 0; i < currentIndex; i++) {
      const el = checklistRowRefs.current.get(list[i]);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY < rect.top + rect.height * 0.55) {
        targetIndex = i;
        break;
      }
    }

    if (targetIndex === currentIndex) {
      for (let i = list.length - 1; i > currentIndex; i--) {
        const el = checklistRowRefs.current.get(list[i]);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientY > rect.top + rect.height * 0.45) {
          targetIndex = i;
          break;
        }
      }
    }

    if (targetIndex !== currentIndex) {
      const next = [...list];
      const [moved] = next.splice(currentIndex, 1);
      next.splice(targetIndex, 0, moved);
      session.draftLineIndices = next;
      setActiveDrag({
        groupKey: session.groupKey,
        sourceLineIndex: session.sourceLineIndex,
        draftLineIndices: next,
      });
    }
  }, []);

  const finishChecklistDrag = useCallback((pointerId?: number) => {
    const session = dragSessionRef.current;
    if (!session) return;
    if (pointerId !== undefined && session.pointerId !== pointerId) return;

    dragSessionRef.current = null;
    document.body.style.userSelect = prevUserSelectRef.current;
    setActiveDrag(null);

    const sortedLineSlots = [...session.initialLineIndices].sort((a, b) => a - b);
    const initialPos = session.initialLineIndices.indexOf(session.sourceLineIndex);
    const finalPos = session.draftLineIndices.indexOf(session.sourceLineIndex);
    if (initialPos !== -1 && finalPos !== -1 && initialPos !== finalPos) {
      const targetLineIndex = sortedLineSlots[finalPos];
      if (targetLineIndex !== undefined && targetLineIndex !== session.sourceLineIndex) {
        onReorderRef.current?.(session.sourceLineIndex, targetLineIndex);
      }
    }
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      reorderChecklistDraftAtClientY(e.clientY);
    };
    const handlePointerEnd = (e: PointerEvent) => {
      finishChecklistDrag(e.pointerId);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      if (dragSessionRef.current) {
        dragSessionRef.current = null;
        document.body.style.userSelect = prevUserSelectRef.current;
      }
    };
  }, [finishChecklistDrag, reorderChecklistDraftAtClientY]);

  const handleStartChecklistDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    groupKey: string,
    item: { lineIndex: number },
    groupLineIndices: number[]
  ) => {
    if (!onReorderDailyChecklist || groupLineIndices.length < 2) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture support
    }

    prevUserSelectRef.current = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const session: ActiveChecklistDragSession = {
      groupKey,
      sourceLineIndex: item.lineIndex,
      pointerId: e.pointerId,
      initialLineIndices: [...groupLineIndices],
      draftLineIndices: [...groupLineIndices],
    };
    dragSessionRef.current = session;
    setActiveDrag({
      groupKey,
      sourceLineIndex: item.lineIndex,
      draftLineIndices: [...groupLineIndices],
    });
  };

  const registerChecklistRowRef = (lineIndex: number, el: HTMLDivElement | null) => {
    if (el) {
      checklistRowRefs.current.set(lineIndex, el);
    } else {
      checklistRowRefs.current.delete(lineIndex);
    }
  };

  return {
    activeDrag,
    handleStartChecklistDrag,
    registerChecklistRowRef,
  };
}
