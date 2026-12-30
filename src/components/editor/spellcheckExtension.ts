import { Facet, StateEffect } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import {
  OfflineSpellEngine,
  extractMarkdownSpellTokensFromState,
  extractTodoOrPlainSpellTokensFromState,
} from '../../utils/offlineSpellcheck';
import {
  getLoadedOfflineSpellEngine,
  loadOfflineSpellEngine,
} from '../../utils/spellDictionaryLoader';

export interface SpellCheckConfig {
  enabled: boolean;
  mode: 'markdown' | 'plain' | 'todo';
  customWords: ReadonlySet<string>;
  ignoredWords: ReadonlySet<string>;
}

export interface ClickedSpellError {
  word: string;
  from: number;
  to: number;
  anchorRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

const DEFAULT_SPELL_CONFIG: SpellCheckConfig = {
  enabled: false,
  mode: 'markdown',
  customWords: new Set<string>(),
  ignoredWords: new Set<string>(),
};

export const spellCheckConfigFacet = Facet.define<SpellCheckConfig, SpellCheckConfig>({
  combine(values) {
    return values.length > 0 ? values[values.length - 1] : DEFAULT_SPELL_CONFIG;
  },
});

const recomputeSpellcheckEffect = StateEffect.define<void>();

function buildSpellDecorations(
  view: EditorView,
  config: SpellCheckConfig,
  engine: OfflineSpellEngine | null
): DecorationSet {
  if (!config.enabled || !engine) {
    return Decoration.none;
  }

  const visibleRanges = view.visibleRanges;
  if (visibleRanges.length === 0) {
    return Decoration.none;
  }

  const tokens =
    config.mode === 'markdown'
      ? extractMarkdownSpellTokensFromState(view.state, visibleRanges)
      : extractTodoOrPlainSpellTokensFromState(view.state, visibleRanges, config.mode);

  if (tokens.length === 0) {
    return Decoration.none;
  }

  const ranges = [];
  const checkOpts = {
    customWords: config.customWords,
    ignoredWords: config.ignoredWords,
  };

  for (const token of tokens) {
    if (!engine.isWordCorrect(token.word, checkOpts)) {
      ranges.push(
        Decoration.mark({
          class: 'cm-spell-error',
          attributes: {
            'data-spell-word': token.word,
          },
        }).range(token.from, token.to)
      );
    }
  }

  return ranges.length > 0 ? Decoration.set(ranges, true) : Decoration.none;
}

const offlineSpellcheckPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet = Decoration.none;
    private view: EditorView;
    private destroyed = false;
    private debounceTimer: ReturnType<typeof setTimeout> | null = null;
    private engine: OfflineSpellEngine | null = null;
    private loadRequested = false;

    constructor(view: EditorView) {
      this.view = view;
      this.engine = getLoadedOfflineSpellEngine();
      const config = view.state.facet(spellCheckConfigFacet);

      if (config.enabled) {
        if (this.engine) {
          this.decorations = buildSpellDecorations(view, config, this.engine);
        } else {
          this.ensureEngineLoaded();
        }
      }
    }

    private ensureEngineLoaded() {
      if (this.engine || this.loadRequested || this.destroyed) return;
      this.loadRequested = true;
      void loadOfflineSpellEngine().then((loaded) => {
        this.loadRequested = false;
        if (this.destroyed || !loaded) return;
        this.engine = loaded;
        this.scheduleRecompute(0);
      });
    }

    private clearTimer() {
      if (this.debounceTimer !== null) {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = null;
      }
    }

    private scheduleRecompute(delayMs: number) {
      this.clearTimer();
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        if (this.destroyed) return;
        if (this.view.composing) {
          this.scheduleRecompute(220);
          return;
        }
        const config = this.view.state.facet(spellCheckConfigFacet);
        if (!config.enabled) return;
        if (!this.engine) {
          this.engine = getLoadedOfflineSpellEngine();
          if (!this.engine) {
            this.ensureEngineLoaded();
            return;
          }
        }
        this.view.dispatch({
          effects: recomputeSpellcheckEffect.of(undefined),
        });
      }, delayMs);
    }

    update(update: ViewUpdate) {
      const prevConfig = update.startState.facet(spellCheckConfigFacet);
      const nextConfig = update.state.facet(spellCheckConfigFacet);
      const configChanged = prevConfig !== nextConfig;
      const forceRecompute = update.transactions.some((tr) =>
        tr.effects.some((effect) => effect.is(recomputeSpellcheckEffect))
      );

      if (!nextConfig.enabled) {
        this.clearTimer();
        this.decorations = Decoration.none;
        return;
      }

      if (!this.engine) {
        this.engine = getLoadedOfflineSpellEngine();
        if (!this.engine) {
          this.ensureEngineLoaded();
          if (update.docChanged) {
            this.decorations = this.decorations.map(update.changes);
          }
          return;
        }
      }

      if (update.docChanged) {
        this.decorations = this.decorations.map(update.changes);
      }

      if (update.view.composing) {
        this.scheduleRecompute(220);
        return;
      }

      if (forceRecompute || configChanged) {
        this.clearTimer();
        this.decorations = buildSpellDecorations(update.view, nextConfig, this.engine);
        return;
      }

      if (update.docChanged) {
        this.scheduleRecompute(220);
      } else if (update.viewportChanged) {
        this.scheduleRecompute(60);
      }
    }

    destroy() {
      this.destroyed = true;
      this.clearTimer();
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
  }
);

export function createEditorSpellcheckExtension(config: SpellCheckConfig) {
  if (!config.enabled) {
    return [spellCheckConfigFacet.of(config)];
  }
  return [spellCheckConfigFacet.of(config), offlineSpellcheckPlugin];
}

export function findClickedSpellError(
  view: EditorView,
  target: EventTarget | null
): ClickedSpellError | null {
  const el = target instanceof HTMLElement ? target : (target as Node | null)?.parentElement;
  const spellEl = el?.closest?.('.cm-spell-error') as HTMLElement | null;
  if (!spellEl) return null;

  let from = -1;
  try {
    from = view.posAtDOM(spellEl);
  } catch {
    return null;
  }

  const domText = spellEl.textContent ?? '';
  const to = from + domText.length;
  if (from < 0 || to <= from || to > view.state.doc.length) {
    return null;
  }

  const docWord = view.state.doc.sliceString(from, to);
  if (!docWord || docWord !== domText) {
    return null;
  }

  const rect = spellEl.getBoundingClientRect();
  return {
    word: docWord,
    from,
    to,
    anchorRect: {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
    },
  };
}
