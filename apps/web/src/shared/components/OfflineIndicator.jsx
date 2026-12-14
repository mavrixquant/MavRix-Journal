import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/shared/hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 left-4 z-[1150] flex items-center gap-2 rounded-lg border border-[#E4B45A]/50 bg-[#13161E]/95 px-3 py-1.5 text-xs font-semibold text-[#E4B45A] shadow-lg backdrop-blur lg:bottom-4"
    >
      <WifiOff size={13} />
      <span>Offline Mode — Cached journal data active</span>
    </div>
  );
}

export default OfflineIndicator;
