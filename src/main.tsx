import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { StorageService } from './services/storageService';
import { getEffectiveFontSize } from './types';
import { isNativeAndroidApp } from './utils/nativeRuntime';
import {
  cleanupNativeServiceWorkersAndCaches,
  isEmbeddedPreviewFrame,
  registerDevServiceWorker,
  resolveServiceWorkerStartupAction,
  unregisterDevServiceWorkers,
} from './utils/notificationQuickAdd';

try {
  const initialSettings = StorageService.loadSettings();
  const initialFontSize = getEffectiveFontSize(initialSettings?.fontSize);
  document.documentElement.style.setProperty('--app-document-font-size', `${initialFontSize}px`);
  document.documentElement.style.setProperty('--app-editor-font-size', `${initialFontSize}px`);
  document.documentElement.style.setProperty('-webkit-text-size-adjust', '100%');
  document.documentElement.style.setProperty('-moz-text-size-adjust', 'none');
  document.documentElement.style.setProperty('text-size-adjust', 'none');
} catch {
  // Ignore fallback
}

const NATIVE_SW_CLEANUP_RELOAD_KEY = 'yapto_native_sw_cleaned';

const swAction = resolveServiceWorkerStartupAction({
  hasServiceWorker: typeof window !== 'undefined' && 'serviceWorker' in navigator,
  isEmbedded: isEmbeddedPreviewFrame(),
  isDev: import.meta.env.DEV,
  isNativeAndroid: isNativeAndroidApp(),
});

if (swAction === 'unregister-native') {
  void cleanupNativeServiceWorkersAndCaches().then(({ unregisteredCount, deletedCachesCount }) => {
    if (unregisteredCount > 0 || deletedCachesCount > 0) {
      try {
        if (window.sessionStorage.getItem(NATIVE_SW_CLEANUP_RELOAD_KEY) !== '1') {
          window.sessionStorage.setItem(NATIVE_SW_CLEANUP_RELOAD_KEY, '1');
          window.location.reload();
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }
  });
} else if (swAction === 'register-dev') {
  void registerDevServiceWorker();
} else if (swAction === 'register-prod') {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadingOnControllerChange = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadingOnControllerChange) return;
    reloadingOnControllerChange = true;
    window.location.reload();
  });
  registerSW({ immediate: true });
} else if (swAction === 'unregister-dev') {
  void unregisterDevServiceWorkers();
}

createRoot(document.getElementById('root')!).render(<App />);
