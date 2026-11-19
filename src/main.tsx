import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { StorageService } from './services/storageService';
import { getEffectiveFontSize } from './types';
import { registerDevServiceWorker } from './utils/notificationQuickAdd';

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

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    void registerDevServiceWorker();
  } else {
    registerSW({ immediate: true });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
