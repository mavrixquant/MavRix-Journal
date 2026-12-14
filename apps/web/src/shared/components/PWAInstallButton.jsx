import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/shared/hooks/usePWAInstall';
import Portal from '@/shared/components/Portal';

export function PWAInstallButton({ compact = false }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E4B45A]/40 bg-[#E4B45A]/10 px-3 py-2 text-xs font-semibold text-[#E4B45A] transition hover:bg-[#E4B45A]/20"
        title="Install MavRix Pocket Desk App"
      >
        <Download size={14} />
        {!compact && <span>Install Pocket Desk</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-[#C7CEDB] transition hover:border-[#E4B45A]/40 hover:text-white"
          title="Install on iPhone or iPad"
        >
          <Smartphone size={14} />
          {!compact && <span>Install on iOS</span>}
        </button>

        {showIOSGuide && (
          <Portal>
            <div
              className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/75 p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowIOSGuide(false);
              }}
            >
              <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#101217] p-5 text-[#F2F4F8] shadow-2xl">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">Install MavRix on iPhone / iPad</h3>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    className="rounded p-1 text-[#9098A9] hover:text-white"
                    aria-label="Close"
                  >
                    <X size={15} />
                  </button>
                </div>
                <ol className="mt-3 space-y-2 text-xs text-[#C7CEDB]">
                  <li>1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
                  <li>2. Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>3. Launch MavRix from your home screen in standalone mode.</li>
                </ol>
              </div>
            </div>
          </Portal>
        )}
      </>
    );
  }

  return null;
}

export default PWAInstallButton;
