import { WifiOff } from 'lucide-react';
import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="nv-offline fixed top-3 left-1/2 -translate-x-1/2 z-[65] flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-lg print:hidden">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">Modo offline — alterações salvas localmente</span>
    </div>
  );
};
