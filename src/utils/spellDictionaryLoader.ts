import type { OfflineSpellEngine } from './offlineSpellcheck';

let cachedEngine: OfflineSpellEngine | null = null;
let pendingLoad: Promise<OfflineSpellEngine | null> | null = null;

export function getLoadedOfflineSpellEngine(): OfflineSpellEngine | null {
  return cachedEngine;
}

/**
 * Lazily loads `nspell` and the bundled English Hunspell dictionary into a dedicated
 * async Vite chunk so app startup stays fast and offline PWA / Android builds bundle cleanly.
 */
export async function loadOfflineSpellEngine(): Promise<OfflineSpellEngine | null> {
  if (cachedEngine) return cachedEngine;
  if (!pendingLoad) {
    pendingLoad = Promise.all([
      import('nspell'),
      import('../../node_modules/dictionary-en/index.aff?raw'),
      import('../../node_modules/dictionary-en/index.dic?raw'),
      import('./offlineSpellcheck'),
    ])
      .then(([nspellMod, affMod, dicMod, engineMod]) => {
        const nspellFactory = (nspellMod.default ?? nspellMod) as typeof import('nspell').default;
        const engine = engineMod.createOfflineSpellEngine(
          nspellFactory,
          affMod.default,
          dicMod.default
        );
        cachedEngine = engine;
        return engine;
      })
      .catch(() => {
        pendingLoad = null;
        return null;
      });
  }
  return pendingLoad;
}
