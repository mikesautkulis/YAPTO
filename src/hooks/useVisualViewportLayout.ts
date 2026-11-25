import { useEffect } from 'react';

function isEditableElementFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  if (active.isContentEditable) return true;
  const tag = active.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((active as HTMLInputElement).type || 'text').toLowerCase();
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color'].includes(
      type
    );
  }
  return Boolean(active.closest('[contenteditable="true"], .cm-editor'));
}

/**
 * Keeps root viewport CSS variables (--app-viewport-height, --app-viewport-offset-top,
 * --app-keyboard-offset-bottom) and `html.keyboard-open` synchronized with the active
 * Visual Viewport across standalone browser tabs and installed PWAs on Android and iOS.
 */
export function useVisualViewportLayout(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const root = document.documentElement;
    const baselineHeights: { portrait: number; landscape: number } = {
      portrait: 0,
      landscape: 0,
    };

    let rafId: number | null = null;
    let settleTimerId: number | null = null;

    const syncViewportMetrics = () => {
      const vv = window.visualViewport;
      const layoutHeight = Math.max(window.innerHeight || 0, root.clientHeight || 0);
      const layoutWidth = Math.max(window.innerWidth || 0, root.clientWidth || 0);
      const orientation: 'portrait' | 'landscape' =
        layoutWidth > layoutHeight ? 'landscape' : 'portrait';

      const vvHeight = vv ? Math.round(vv.height) : layoutHeight;
      const vvOffsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      const isPinchZoomed = vv ? vv.scale > 1.02 : false;
      const editableFocused = isEditableElementFocused();

      if (vvHeight > baselineHeights[orientation] || !editableFocused) {
        baselineHeights[orientation] = Math.max(
          baselineHeights[orientation],
          vvHeight,
          layoutHeight
        );
        if (!editableFocused && !isPinchZoomed) {
          baselineHeights[orientation] = Math.max(vvHeight, layoutHeight);
        }
      }

      const baseline = baselineHeights[orientation] || Math.max(vvHeight, layoutHeight);
      const layoutDiff = Math.max(0, layoutHeight - (vvHeight + vvOffsetTop));
      const dropFromBaseline = Math.max(0, baseline - vvHeight);
      const keyboardOpen =
        !isPinchZoomed &&
        ((dropFromBaseline > 110 && editableFocused) ||
          (vv !== null && vv !== undefined && layoutHeight - vvHeight > 120));

      if (vv && !isPinchZoomed && (keyboardOpen || Math.abs(layoutHeight - vvHeight) > 4)) {
        root.style.setProperty('--app-viewport-height', `${vvHeight}px`);
        root.style.setProperty('--app-viewport-offset-top', `${vvOffsetTop}px`);
        root.style.setProperty('--app-keyboard-offset-bottom', `${layoutDiff}px`);
      } else {
        root.style.setProperty('--app-viewport-height', '100dvh');
        root.style.setProperty('--app-viewport-offset-top', '0px');
        root.style.setProperty('--app-keyboard-offset-bottom', '0px');
      }

      root.classList.toggle('keyboard-open', keyboardOpen);

      // Guard against iOS scrolling the outer document when focusing inputs inside a fixed shell
      if (keyboardOpen && window.scrollY > 0 && vvOffsetTop === 0) {
        window.scrollTo(0, 0);
      }
    };

    const scheduleSync = (withSettle = false) => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncViewportMetrics();
      });

      if (withSettle) {
        if (settleTimerId !== null) window.clearTimeout(settleTimerId);
        settleTimerId = window.setTimeout(() => {
          settleTimerId = null;
          syncViewportMetrics();
        }, 280);
      }
    };

    const handleOrientationReset = () => {
      baselineHeights.portrait = 0;
      baselineHeights.landscape = 0;
      scheduleSync(true);
    };

    const handleFocusChange = () => {
      scheduleSync(true);
    };

    const handleViewportChange = () => {
      scheduleSync(false);
    };

    syncViewportMetrics();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleViewportChange);
    vv?.addEventListener('scroll', handleViewportChange);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleOrientationReset);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (settleTimerId !== null) window.clearTimeout(settleTimerId);
      vv?.removeEventListener('resize', handleViewportChange);
      vv?.removeEventListener('scroll', handleViewportChange);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleOrientationReset);
      document.removeEventListener('focusin', handleFocusChange);
      document.removeEventListener('focusout', handleFocusChange);
      root.classList.remove('keyboard-open');
      root.style.removeProperty('--app-viewport-height');
      root.style.removeProperty('--app-viewport-offset-top');
      root.style.removeProperty('--app-keyboard-offset-bottom');
    };
  }, []);
}
