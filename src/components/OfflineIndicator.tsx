import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-[2px] border flex items-center gap-2 text-xs font-semibold bg-amber-950 text-amber-100 border-amber-700 pointer-events-none select-none"
    >
      <WifiOff size={14} className="shrink-0 text-amber-300" />
      <span className="whitespace-nowrap">Offline — changes saved locally</span>
    </div>
  );
}
