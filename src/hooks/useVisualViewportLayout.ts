import { useEffect } from 'react';
import { isNativeAndroidApp } from '../utils/nativeRuntime';

export interface ViewportMetricsInput {
  isNativeAndroid: boolean;
  layoutHeight: number;
  layoutWidth: number;
  vvHeight: number | null;
  vvOffsetTop: number;
  vvScale: number;
  editableFocused: boolean;
  baselineHeight: number;
}

export interface ViewportMetricsResult {
  nextBaselineHeight: number;
  keyboardOpen: boolean;
  viewportHeightCss: string;
  viewportOffsetTopCss: string;
  keyboardOffsetBottomCss: string;
}

export function computeViewportMetrics({
  isNativeAndroid,
  layoutHeight,
  vvHeight,
  vvOffsetTop,
  vvScale,
  editableFocused,
  baselineHeight,
}: ViewportMetricsInput): ViewportMetricsResult {
  const isPinchZoomed = vvScale > 1.02;

  if (isNativeAndroid) {
    // MainActivity pads android.R.id.content by max(systemBars.bottom, ime.bottom) and
    // consumes insets once, so WebView layoutHeight (100%) already tracks the exact space
    // above the soft keyboard. Using visualViewport.height here can double-subtract IME.
    const effectiveHeight = Math.max(0, layoutHeight);
    let nextBaseline = baselineHeight;
    if (effectiveHeight > 0) {
      if (!editableFocused && !isPinchZoomed) {
        nextBaseline = effectiveHeight;
      } else if (effectiveHeight > nextBaseline) {
        nextBaseline = effectiveHeight;
      }
    }

    const baseline = nextBaseline || effectiveHeight;
    const dropFromBaseline = Math.max(0, baseline - effectiveHeight);
    const keyboardOpen = !isPinchZoomed && editableFocused && dropFromBaseline > 110;

    return {
      nextBaselineHeight: nextBaseline,
      keyboardOpen,
      viewportHeightCss: '100%',
      viewportOffsetTopCss: '0px',
      keyboardOffsetBottomCss: '0px',
    };
  }

  const rawVvHeight = vvHeight ?? layoutHeight;
  // Guard against Chromium WebView edge cases reporting an anomalously collapsed
  // visualViewport height (<110px) when the layout viewport already resized for the IME.
  const implausibleCollapse =
    vvHeight !== null && rawVvHeight > 0 && rawVvHeight < 110 && layoutHeight >= 260;
  const effectiveHeight = implausibleCollapse ? layoutHeight : rawVvHeight;

  let nextBaseline = baselineHeight;
  if (effectiveHeight > nextBaseline || !editableFocused) {
    nextBaseline = Math.max(nextBaseline, effectiveHeight, layoutHeight);
    if (!editableFocused && !isPinchZoomed) {
      nextBaseline = Math.max(effectiveHeight, layoutHeight);
    }
  }

  const baseline = nextBaseline || Math.max(effectiveHeight, layoutHeight);
  const layoutDiff = Math.max(0, layoutHeight - (effectiveHeight + vvOffsetTop));
  const dropFromBaseline = Math.max(0, baseline - effectiveHeight);
  const keyboardOpen =
    !isPinchZoomed &&
    ((dropFromBaseline > 110 && editableFocused) ||
      (vvHeight !== null && !implausibleCollapse && layoutHeight - effectiveHeight > 120));

  const shouldApplyVv =
    vvHeight !== null &&
    !implausibleCollapse &&
    !isPinchZoomed &&
    (keyboardOpen || Math.abs(layoutHeight - effectiveHeight) > 4);

  return {
    nextBaselineHeight: nextBaseline,
    keyboardOpen,
    viewportHeightCss: shouldApplyVv ? `${effectiveHeight}px` : '100dvh',
    viewportOffsetTopCss: shouldApplyVv ? `${vvOffsetTop}px` : '0px',
    keyboardOffsetBottomCss: shouldApplyVv ? `${layoutDiff}px` : '0px',
  };
}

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
 * Visual Viewport across native Android WebView, standalone browser tabs, and installed PWAs.
 */
export function useVisualViewportLayout(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const nativeAndroid = isNativeAndroidApp();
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

      const vvHeight = vv ? Math.round(vv.height) : null;
      const vvOffsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      const vvScale = vv ? vv.scale : 1;
      const editableFocused = isEditableElementFocused();

      const result = computeViewportMetrics({
        isNativeAndroid: nativeAndroid,
        layoutHeight,
        layoutWidth,
        vvHeight,
        vvOffsetTop,
        vvScale,
        editableFocused,
        baselineHeight: baselineHeights[orientation],
      });

      baselineHeights[orientation] = result.nextBaselineHeight;

      root.style.setProperty('--app-viewport-height', result.viewportHeightCss);
      root.style.setProperty('--app-viewport-offset-top', result.viewportOffsetTopCss);
      root.style.setProperty('--app-keyboard-offset-bottom', result.keyboardOffsetBottomCss);
      root.classList.toggle('keyboard-open', result.keyboardOpen);

      // Guard against iOS scrolling the outer document when focusing inputs inside a fixed shell
      if (result.keyboardOpen && window.scrollY > 0 && vvOffsetTop === 0) {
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
