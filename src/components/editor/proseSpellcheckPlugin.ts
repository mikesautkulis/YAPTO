import { EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';

function refreshContentDomSpellcheck(contentDOM: HTMLElement): void {
  if (contentDOM.getAttribute('spellcheck') === 'false') return;
  contentDOM.spellcheck = false;
  contentDOM.setAttribute('spellcheck', 'false');
  void contentDOM.offsetHeight;
  contentDOM.spellcheck = true;
  contentDOM.setAttribute('spellcheck', 'true');
}

/**
 * Stabilizes native browser/WebView prose spellcheck underlines after focus,
 * swipe-typing composition commits, and viewport scroll settling.
 */
export const proseSpellcheckStabilizerPlugin = ViewPlugin.fromClass(
  class {
    timer: ReturnType<typeof setTimeout> | null = null;
    rafId: number | null = null;
    lastDocChangeAt = 0;
    wasComposing = false;
    destroyed = false;

    constructor(view: EditorView) {
      this.wasComposing = view.composing;
    }

    scheduleRefresh(view: EditorView, delayMs: number, minIdleSinceTypeMs: number) {
      if (this.timer) {
        clearTimeout(this.timer);
      }
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.destroyed || !view.hasFocus || view.composing) return;
        if (Date.now() - this.lastDocChangeAt < minIdleSinceTypeMs) return;
        if (this.rafId !== null) {
          cancelAnimationFrame(this.rafId);
        }
        this.rafId = requestAnimationFrame(() => {
          this.rafId = null;
          if (this.destroyed || !view.hasFocus || view.composing) return;
          refreshContentDomSpellcheck(view.contentDOM);
        });
      }, delayMs);
    }

    update(update: ViewUpdate) {
      const now = Date.now();
      if (update.docChanged) {
        this.lastDocChangeAt = now;
        if (this.timer) {
          clearTimeout(this.timer);
          this.timer = null;
        }
      }

      const isComposing = update.view.composing;
      const compositionEnded = this.wasComposing && !isComposing;
      this.wasComposing = isComposing;

      if (update.focusChanged && update.view.hasFocus) {
        this.scheduleRefresh(update.view, 160, 0);
        return;
      }

      if (compositionEnded && update.view.hasFocus) {
        this.scheduleRefresh(update.view, 680, 600);
        return;
      }

      if (update.viewportChanged && update.view.hasFocus && !isComposing) {
        this.scheduleRefresh(update.view, 320, 750);
      }
    }

    destroy() {
      this.destroyed = true;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }
  }
);
