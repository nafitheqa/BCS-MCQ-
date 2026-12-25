import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, Download, Loader2, Printer, ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  buildMembershipCertificateDataUrl,
  downloadMembershipCertificatePdf,
  memberSlug,
} from '../lib/membershipCert';

interface MembershipCertificateModalProps {
  open: boolean;
  user: User;
  username?: string;
  onClose: () => void;
}

export const MembershipCertificateModal: React.FC<MembershipCertificateModalProps> = ({
  open,
  user,
  username,
  onClose,
}) => {
  const [certDataUrl, setCertDataUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const memberInput = {
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0],
    username,
    memberSinceMs: user.metadata?.creationTime
      ? new Date(user.metadata.creationTime).getTime()
      : undefined,
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRendering(true);
    void buildMembershipCertificateDataUrl({
      uid: user.uid,
      displayName: user.displayName || user.email?.split('@')[0],
      username,
      memberSinceMs: user.metadata?.creationTime
        ? new Date(user.metadata.creationTime).getTime()
        : undefined,
    })
      .then((url) => {
        if (!cancelled) setCertDataUrl(url);
      })
      .catch(() => {
        // ignore render edge failure
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, user, username, onClose]);

  if (!open) return null;

  const slug = memberSlug(memberInput);

  const handleDownloadImage = () => {
    if (!certDataUrl) return;
    const a = document.createElement('a');
    a.href = certDataUrl;
    a.download = `Proggachorcha-Certificate-${slug}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadPdf = async () => {
    if (!certDataUrl) return;
    setPdfBusy(true);
    try {
      await downloadMembershipCertificatePdf(memberInput);
    } finally {
      setPdfBusy(false);
    }
  };

  const modalUi = (
    <div
      className="cert-print-root fixed inset-0 z-[80] flex items-center justify-center bg-[#071610]/70 backdrop-blur-[4px] p-2.5 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cert-modal-title"
    >
      <div className="animate-modal-enter relative flex max-h-[calc(100dvh-20px)] sm:max-h-[calc(100dvh-40px)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_28px_70px_-16px_rgba(7,22,16,0.5)]">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brass-tint border border-brass-line text-[#8a5b08]">
              <Award className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 id="cert-modal-title" className="text-sm sm:text-base font-bold text-ink truncate">
                সদস্যপদ সনদ (Membership Certificate)
              </h2>
              <p className="text-[11px] text-ink-muted truncate">
                {username ? `@${username} · ` : ''}উচ্চ রেজোলিউশনে ডাউনলোড বা প্রিন্ট করুন
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!certDataUrl || rendering || pdfBusy}
              onClick={() => void handleDownloadPdf()}
              className="btn-primary !min-h-0 h-8 px-3 text-xs"
            >
              {pdfBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              {pdfBusy ? 'PDF হচ্ছে...' : 'PDF ডাউনলোড'}
            </button>
            <button
              type="button"
              disabled={!certDataUrl || rendering}
              onClick={handleDownloadImage}
              className="btn-secondary !min-h-0 h-8 px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              ছবি (PNG)
            </button>
            <button
              type="button"
              disabled={!certDataUrl || rendering}
              onClick={() => {
                try {
                  window.print();
                } catch {
                  // Ignore iframe print block
                }
              }}
              className="hidden sm:inline-flex btn-secondary !min-h-0 h-8 px-3 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              প্রিন্ট
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 overflow-y-auto bg-[#eceae2] dark:bg-[#0d1613] p-3 sm:p-5 flex items-center justify-center">
          {rendering || !certDataUrl ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-xs font-medium text-ink-muted">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-brand" />
              <span>আপনার ব্যক্তিগত সদস্যপদ সনদ তৈরি হচ্ছে…</span>
            </div>
          ) : (
            <img
              src={certDataUrl}
              alt="প্রজ্ঞাচর্চা Membership Certificate"
              className="max-h-[calc(100dvh-175px)] w-auto max-w-full rounded-xl border border-[#d6ccb4] object-contain shadow-[0_18px_45px_-12px_rgba(6,45,34,0.32)]"
            />
          )}
        </div>

        <div className="no-print flex items-center justify-between gap-2 border-t border-line bg-canvas/80 px-5 py-2.5 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-brand shrink-0" />
            সার্টিফিকেটে আপনার ইমেইল গোপন রাখা হয়েছে (Member ID: PRG-{user.uid.slice(0, 8).toUpperCase()})
          </span>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalUi, document.body) : modalUi;
};
