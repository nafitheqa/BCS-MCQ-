import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    } else {
      setShowGuideModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className="group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-ink-muted transition-all duration-150 hover:bg-emerald-tint hover:text-emerald-deep cursor-pointer border border-emerald-brand/20 bg-emerald-tint/30 shadow-xs"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-brand text-white shadow-xs">
          <Download className="h-[17px] w-[17px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold leading-tight text-emerald-deep">
            অ্যাপ ডাউনলোড
          </span>
          <span className="block text-[11.5px] leading-normal mt-0.5 text-ink-muted">
            হোম স্ক্রিনে ইন্সটল করুন
          </span>
        </span>
      </button>

      {showGuideModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#071610]/60 backdrop-blur-[3px] p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="animate-modal-enter relative w-full max-w-sm rounded-2xl bg-surface p-6 text-ink shadow-2xl space-y-4 border border-line"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              aria-label="বন্ধ করুন"
              className="absolute right-3.5 top-3.5 flex h-7 w-7 items-center justify-center rounded-lg text-ink-soft hover:bg-canvas hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep">
                <Download className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-ink leading-snug">
                  অ্যাপ ইনস্টল করার নিয়ম
                </h3>
                <p className="text-[11.5px] text-ink-muted">
                  আপনার ডিভাইস থেকে সহজেই হোম স্ক্রিনে যুক্ত করুন
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-canvas/70 p-3.5 text-xs text-ink-muted space-y-2 leading-relaxed">
              {isIOS ? (
                <>
                  <p>
                    ১. Safari ব্রাউজারের নিচের <strong>Share (শেয়ার)</strong> আইকনে ট্যাপ করুন।
                  </p>
                  <p>
                    ২. মেনু থেকে স্ক্রোল করে <strong>Add to Home Screen</strong> সিলেক্ট করুন।
                  </p>
                </>
              ) : (
                <>
                  <p>
                    ১. ব্রাউজারের ডান পাশের উপরে তিন বিন্দু মেনু (<strong>⋮</strong>) অথবা শেয়ার অপশনে ক্লিক করুন।
                  </p>
                  <p>
                    ২. <strong>Install app</strong> অথবা <strong>Add to Home screen</strong> এ ক্লিক করুন।
                  </p>
                  <p className="text-[11px] text-ink-soft">
                    *(কিছু ব্রাউজারে সাইটটি ওপেন করার সাথে সাথেই এড্রেসবারে বা মেনুতে সরাসরি ইনস্টল অপশন চলে আসে)*
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="btn-primary h-10 w-full text-xs"
            >
              বুঝেছি
            </button>
          </div>
        </div>
      )}
    </>
  );
};
