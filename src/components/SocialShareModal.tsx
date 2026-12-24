import React, { useState } from 'react';
import {
  Check,
  Copy,
  Image as ImageIcon,
  MessageCircle,
  Send,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';

export interface SocialSharePayload {
  title: string;
  text: string;
  url: string;
  imageBlob?: Blob;
  imageFilename?: string;
  imagePreviewUrl?: string;
}

interface SocialShareModalProps {
  open: boolean;
  payload: SocialSharePayload | null;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

function buildAndroidIntentUrl(
  scheme: string,
  pathWithQuery: string,
  pkg: string,
  fallbackUrl: string,
): string {
  return `intent://${pathWithQuery}#Intent;scheme=${scheme};package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`;
}

export const SocialShareModal: React.FC<SocialShareModalProps> = ({
  open,
  payload,
  onClose,
  onToast,
}) => {
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [nativeBusy, setNativeBusy] = useState(false);

  if (!open || !payload) return null;

  const { title, text, url, imageBlob, imageFilename, imagePreviewUrl } = payload;
  const fullShareText = url && !text.includes(url) ? `${text}\n${url}` : text;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMobile = isAndroid || isIos;
  const inIframe =
    typeof window !== 'undefined' && (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const canCopyImage =
    Boolean(imageBlob) &&
    typeof window !== 'undefined' &&
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function';

  // Web fallbacks
  const waWeb = `https://wa.me/?text=${encodeURIComponent(fullShareText)}`;
  const fbWeb = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(text)}`;
  const tgWeb = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const xWeb = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;

  // Direct installed-app deep links on Android (with automatic browser fallback if app not installed)
  const useAndroidIntent = isAndroid && !inIframe;

  const socialTargets = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      sub: isMobile ? 'অ্যাপে সরাসরি ওপেন হবে' : 'সরাসরি চ্যাট বা স্ট্যাটাসে',
      href: useAndroidIntent
        ? buildAndroidIntentUrl(
            'whatsapp',
            `send?text=${encodeURIComponent(fullShareText)}`,
            'com.whatsapp',
            waWeb,
          )
        : waWeb,
      cls: 'border-[#25D366]/35 bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/18',
      icon: <MessageCircle className="h-5 w-5" />,
    },
    {
      id: 'facebook',
      label: 'Facebook',
      sub: isMobile ? 'অ্যাপ বা ফিডে পোস্ট' : 'টাইমলাইন বা গ্রুপে পোস্ট',
      href: useAndroidIntent
        ? buildAndroidIntentUrl(
            'fb',
            `facewebmodal/f?href=${encodeURIComponent(fbWeb)}`,
            'com.facebook.katana',
            fbWeb,
          )
        : fbWeb,
      cls: 'border-[#1877F2]/35 bg-[#1877F2]/10 text-[#1877F2] hover:bg-[#1877F2]/18',
      icon: (
        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
          <path d="M22 12.07C22 6.51 17.52 2 12 2S2 6.51 2 12.07c0 5.02 3.66 9.18 8.44 9.93v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.77-1.63 1.57v1.89h2.77l-.44 2.9h-2.33V22c4.78-.75 8.43-4.91 8.43-9.93z" />
        </svg>
      ),
    },
    {
      id: 'messenger',
      label: 'Messenger',
      sub: isMobile ? 'মেসেঞ্জার অ্যাপে পাঠান' : 'বন্ধুকে ইনবক্স করুন',
      href: useAndroidIntent
        ? buildAndroidIntentUrl(
            'fb-messenger',
            `share/?link=${encodeURIComponent(url)}`,
            'com.facebook.orca',
            fbWeb,
          )
        : isIos && !inIframe
          ? `fb-messenger://share/?link=${encodeURIComponent(url)}`
          : fbWeb,
      cls: 'border-[#0084FF]/35 bg-[#0084FF]/10 text-[#0078E8] hover:bg-[#0084FF]/18',
      icon: (
        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
          <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.2 5.42 3.15 7.15.16.14.26.35.27.57l.05 1.78c.02.57.6.94 1.12.71l1.99-.88c.17-.08.36-.09.54-.04.9.25 1.87.38 2.88.38 5.64 0 10-4.13 10-9.7C22 6.13 17.64 2 12 2zm1 13.06l-2.55-2.72-4.97 2.72 5.47-5.8 2.61 2.72 4.91-2.72-5.47 5.8z" />
        </svg>
      ),
    },
    {
      id: 'telegram',
      label: 'Telegram',
      sub: isMobile ? 'অ্যাপে সরাসরি ওপেন হবে' : 'চ্যানেল বা বন্ধুকে পাঠান',
      href: useAndroidIntent
        ? buildAndroidIntentUrl(
            'tg',
            `msg_url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
            'org.telegram.messenger',
            tgWeb,
          )
        : tgWeb,
      cls: 'border-[#229ED9]/35 bg-[#229ED9]/10 text-[#0088cc] hover:bg-[#229ED9]/18',
      icon: <Send className="h-5 w-5" />,
    },
    {
      id: 'x',
      label: 'X / Twitter',
      sub: isMobile ? 'অ্যাপ বা পোস্ট ওপেন' : 'পোস্ট শেয়ার করুন',
      href: useAndroidIntent
        ? buildAndroidIntentUrl(
            'twitter',
            `post?message=${encodeURIComponent(fullShareText)}`,
            'com.twitter.android',
            xWeb,
          )
        : xWeb,
      cls: 'border-line bg-surface-subtle text-ink hover:bg-canvas',
      icon: (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
    },
  ];

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(fullShareText);
      setCopiedText(true);
      onToast?.('শেয়ার করার লেখা ও লিংক কপি হয়েছে!');
      window.setTimeout(() => setCopiedText(false), 2200);
    } catch {
      onToast?.('কপি করা যায়নি।');
    }
  };

  const handleCopyImage = async () => {
    if (!imageBlob || !canCopyImage) return;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': imageBlob }),
      ]);
      setCopiedImage(true);
      onToast?.('কার্ডের ছবি কপি হয়েছে — ফেসবুক/হোয়াটসঅ্যাপে পেস্ট করুন!');
      window.setTimeout(() => setCopiedImage(false), 2400);
    } catch {
      onToast?.('এই ব্রাউজারে ছবি কপি সাপোর্ট করছে না; ফোনের অ্যাপ শেয়ার বা ডাউনলোড ব্যবহার করুন।');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare || nativeBusy) return;
    setNativeBusy(true);
    try {
      if (imageBlob && imageFilename) {
        const file = new File([imageBlob], imageFilename, { type: 'image/png' });
        const supportsFileShare =
          typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
        if (supportsFileShare) {
          try {
            await navigator.share({ title, text, files: [file] });
            onToast?.('শেয়ার সম্পন্ন হয়েছে!');
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') return;
          }
        }
      }

      await navigator.share({ title, text, url });
      onToast?.('শেয়ার সম্পন্ন হয়েছে!');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      onToast?.('প্রিভিউ মোডে সরাসরি অ্যাপ শেয়ার সীমিত — লাইভ সাইটে (proggachorcha.github.io) সব ইনস্টলকৃত অ্যাপে সরাসরি খুলবে।');
    } finally {
      setNativeBusy(false);
    }
  };

  // On mobile outside iframes, avoid target="_blank" so Android/iOS opens the installed app directly instead of a blank browser tab
  const openInNewTab = !isMobile || inIframe;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="সোশ্যাল মিডিয়ায় শেয়ার"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card w-full max-w-md overflow-hidden rounded-2xl border border-line shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep">
              <Share2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h4 className="truncate text-sm font-bold text-ink">
                সোশ্যাল মিডিয়ায় শেয়ার করুন
              </h4>
              <p className="truncate text-[11px] text-ink-muted">
                {title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {/* Preview strip */}
          <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas p-3">
            {imagePreviewUrl && (
              <img
                src={imagePreviewUrl}
                alt="শেয়ার কার্ড"
                className="h-14 w-14 shrink-0 rounded-lg border border-line object-cover"
              />
            )}
            <p className="line-clamp-3 text-xs leading-relaxed text-ink-muted">
              {text}
            </p>
          </div>

          {/* Primary Native Mobile App Chooser (includes image attachment!) */}
          {canNativeShare && (
            <button
              type="button"
              disabled={nativeBusy}
              onClick={() => void handleNativeShare()}
              className="btn-primary w-full justify-center text-xs sm:text-sm disabled:opacity-60"
            >
              <Smartphone className="h-4 w-4" />
              {imageBlob
                ? 'ফোনের ইনস্টলকৃত অ্যাপে ছবিসহ শেয়ার করুন'
                : 'ফোনের ইনস্টলকৃত অ্যাপে শেয়ার করুন'}
            </button>
          )}

          {/* Direct Social Platforms */}
          <div className="grid grid-cols-2 gap-2.5">
            {socialTargets.map((item) => (
              <a
                key={item.id}
                href={item.href}
                target={openInNewTab ? '_blank' : undefined}
                rel={openInNewTab ? 'noopener noreferrer' : undefined}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${item.cls}`}
              >
                <span className="shrink-0">{item.icon}</span>
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight">{item.label}</div>
                  <div className="truncate text-[10px] opacity-80">{item.sub}</div>
                </div>
              </a>
            ))}
          </div>

          {/* Copy Image & Copy Text */}
          <div className={`grid gap-2 border-t border-line pt-3 ${canCopyImage ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {canCopyImage && (
              <button
                type="button"
                onClick={() => void handleCopyImage()}
                className="btn-brass !min-h-0 h-10 w-full justify-center px-3 text-xs"
              >
                {copiedImage ? <Check className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
                {copiedImage ? 'ছবি কপি হয়েছে!' : 'ছবি কপি করুন'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="btn-secondary !min-h-0 h-10 w-full justify-center px-3 text-xs"
            >
              {copiedText ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
              {copiedText ? 'কপি হয়েছে!' : 'লেখা ও লিংক কপি'}
            </button>
          </div>

          <p className="text-center text-[11px] leading-relaxed text-ink-soft">
            {inIframe
              ? 'টিপস: প্রিভিউ ফ্রেমে ব্রাউজারে খুলতে পারে; লাইভ সাইটে (proggachorcha.github.io) সরাসরি ফোনের অ্যাপে ওপেন হবে।'
              : imageBlob
                ? 'ছবিসহ সরাসরি WhatsApp বা Facebook অ্যাপে পাঠাতে উপরের সবুজ “ফোনের ইনস্টলকৃত অ্যাপে শেয়ার করুন” বাটন চাপুন।'
                : 'অ্যাপ ইনস্টল থাকলে সরাসরি অ্যাপে ওপেন হবে, নতুবা ব্রাউজারে খুলবে।'}
          </p>
        </div>
      </div>
    </div>
  );
};
