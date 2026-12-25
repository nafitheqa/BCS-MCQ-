import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileCheck2, Loader2, Printer, X } from 'lucide-react';
import type { Contest, ContestRegistration } from '../types';
import { toBanglaDigits, triggerBlobDownload } from '../lib/bangladesh';
import { canvasToFastBlob } from '../lib/printAssets';
import {
  downloadRegistrationFormPdf,
  renderRegistrationFormCanvas,
} from '../lib/registrationForm';

interface RegistrationFormModalProps {
  open: boolean;
  onClose: () => void;
  contest: Contest;
  /** Pass a registration for a pre-filled Admit Card; omit for a blank printable form. */
  registration?: ContestRegistration;
  onToast?: (msg: string) => void;
}

export const RegistrationFormModal: React.FC<RegistrationFormModalProps> = ({
  open,
  onClose,
  contest,
  registration,
  onToast,
}) => {
  const [dataUrl, setDataUrl] = useState('');
  const [rendering, setRendering] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const fastBlobRef = useRef<Blob | null>(null);

  const onCloseRef = useRef(onClose);
  const onToastRef = useRef(onToast);
  const contestRef = useRef(contest);
  const regRef = useRef(registration);
  onCloseRef.current = onClose;
  onToastRef.current = onToast;
  contestRef.current = contest;
  regRef.current = registration;

  const renderKey = `${contest.id}|${contest.title}|${contest.startAtMs}|${contest.endAtMs}|${registration?.roll || 'blank'}|${registration?.status || ''}|${registration?.fullName || ''}`;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let createdUrl = '';
    fastBlobRef.current = null;
    setRendering(true);
    setDataUrl('');

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      renderRegistrationFormCanvas(contestRef.current, regRef.current)
        .then((canvas) => canvasToFastBlob(canvas, 0.93))
        .then((blob) => {
          if (cancelled) return;
          fastBlobRef.current = blob;
          createdUrl = URL.createObjectURL(blob);
          setDataUrl(createdUrl);
        })
        .catch(() => {
          if (!cancelled) onToastRef.current?.('নিবন্ধন ফরম তৈরি করা যায়নি।');
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, renderKey]);

  if (!open) return null;

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      await downloadRegistrationFormPdf(contest, registration);
      onToast?.('নিবন্ধন ফরম (PDF) ডাউনলোড হয়েছে!');
    } catch {
      onToast?.('PDF তৈরি করা যায়নি।');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadImage = () => {
    if (!fastBlobRef.current) return;
    const nameTag = registration ? registration.roll : 'Blank';
    triggerBlobDownload(
      fastBlobRef.current,
      `RegistrationForm-${contest.id.slice(-5)}-${nameTag}.jpg`,
    );
    onToast?.('নিবন্ধন ফরম ডাউনলোড হয়েছে!');
  };

  const modalContent = (
    <div
      className="guide-print-root fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-2 backdrop-blur-[2px] sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="mx-auto flex max-h-[calc(100dvh-16px)] w-full max-w-3xl flex-col gap-2 sm:max-h-[calc(100dvh-32px)] print:max-h-none print:max-w-none print:gap-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar (hidden on print) */}
        <div className="no-print flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 shadow-lg">
          <div className="flex items-center gap-2 min-w-0">
            <FileCheck2 className="h-4 w-4 shrink-0 text-[var(--color-emerald-brand)]" />
            <div className="min-w-0">
              <div className="truncate text-xs sm:text-sm font-bold text-[var(--color-ink)]">
                {registration
                  ? `নিবন্ধন ফরম ও প্রবেশপত্র — রোল ${toBanglaDigits(registration.roll)}`
                  : 'খালি নিবন্ধন ফরম (A4)'}
              </div>
              <div className="truncate text-[11px] text-[var(--color-ink-muted)]">
                {contest.title}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={rendering || pdfBusy || !dataUrl}
              onClick={() => void handleDownloadPdf()}
              className="btn-primary !min-h-0 h-8 px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              {pdfBusy ? 'PDF হচ্ছে...' : 'PDF ডাউনলোড'}
            </button>
            <button
              type="button"
              disabled={rendering || !dataUrl}
              onClick={handleDownloadImage}
              className="btn-secondary !min-h-0 h-8 px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              ছবি (JPG)
            </button>
            <button
              type="button"
              disabled={rendering || !dataUrl}
              onClick={() => {
                try {
                  window.print();
                } catch {
                  onToast?.('এখানে প্রিন্ট সাপোর্ট করছে না; PDF ডাউনলোড ব্যবহার করুন।');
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
              className="rounded-lg p-1.5 text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-ink)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Preview Paper Stage */}
        <div className="flex min-h-0 items-start justify-center overflow-auto rounded-xl bg-[#e8dfcc] dark:bg-[#0d1613] p-2 sm:p-4 print:overflow-visible print:bg-white print:p-0">
          {rendering || !dataUrl ? (
            <div className="flex flex-col items-center gap-2 py-16 text-xs font-medium text-[var(--color-ink-muted)]">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--color-emerald-brand)]" />
              <span>A4 নিবন্ধন ফরম তৈরি হচ্ছে...</span>
            </div>
          ) : (
            <img
              src={dataUrl}
              alt="নিবন্ধন ফরম ও প্রবেশপত্র"
              className="h-auto w-full max-w-[700px] rounded bg-white shadow-xl print:max-w-none print:rounded-none print:shadow-none"
            />
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
