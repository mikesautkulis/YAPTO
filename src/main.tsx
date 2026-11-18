import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { StorageService } from './services/storageService';
import { getEffectiveFontSize } from './types';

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

createRoot(document.getElementById('root')!).render(<App />);
