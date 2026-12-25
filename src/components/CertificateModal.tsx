import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Loader2, Printer, X } from 'lucide-react';
import type { Contest, ContestResultEntry } from '../types';
import {
  downloadCertificatePdf,
  renderCertificateCanvas,
} from '../lib/certificateGenerator';
import { formatPositionBn, toBanglaDigits, triggerBlobDownload } from '../lib/bangladesh';
import { canvasToFastBlob } from '../lib/printAssets';

interface CertificateModalProps {
  open: boolean;
  onClose: () => void;
  contest: Contest;
  entry: ContestResultEntry;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  open,
  onClose,
  contest,
  entry,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const fastBlobRef = useRef<Blob | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let createdUrl = '';
    fastBlobRef.current = null;
    setRendering(true);
    renderCertificateCanvas(contest, entry)
      .then((canvas) => canvasToFastBlob(canvas, 0.93))
      .then((blob) => {
        if (!active) return;
        fastBlobRef.current = blob;
        createdUrl = URL.createObjectURL(blob);
        setPreviewUrl(createdUrl);
      })
      .finally(() => {
        if (active) setRendering(false);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, contest, entry]);

  if (!open) return null;

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      await downloadCertificatePdf(contest, entry);
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadImage = () => {
    if (!fastBlobRef.current) return;
    triggerBlobDownload(
      fastBlobRef.current,
      `Certificate-${entry.roll}-${contest.id.slice(-5)}.jpg`,
    );
  };

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      // Ignore iframe print restrictions
    }
  };

  const modalContent = (
    <div
      className="cert-print-root fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-2 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="mx-auto flex max-h-[calc(100dvh-16px)] w-full max-w-5xl flex-col gap-2 sm:max-h-[calc(100dvh-32px)] print:max-h-none print:max-w-none print:gap-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 shadow-lg">
          <div>
            <h3 className="text-sm font-bold text-[var(--color-ink)]">
              সনদপত্র — {entry.fullName} (রোল {toBanglaDigits(entry.roll)})
            </h3>
            <p className="text-[11px] text-[var(--color-ink-muted)]">
              {formatPositionBn(entry.rank)} • সিরিয়াল: {entry.certSerial} • A4 Landscape
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              className="btn-primary !min-h-0 h-8 px-3 text-xs"
              disabled={rendering || pdfBusy}
            >
              {pdfBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              {pdfBusy ? 'PDF হচ্ছে...' : 'PDF ডাউনলোড'}
            </button>
            <button
              type="button"
              onClick={handleDownloadImage}
              className="btn-secondary !min-h-0 h-8 px-3 text-xs"
              disabled={rendering || !previewUrl}
            >
              <Download className="h-3.5 w-3.5" />
              ছবি (JPG)
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="hidden sm:inline-flex btn-secondary !min-h-0 h-8 px-3 text-xs"
              disabled={!previewUrl}
            >
              <Printer className="h-3.5 w-3.5" />
              প্রিন্ট
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-ink)] cursor-pointer"
              aria-label="বন্ধ করুন"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 items-center justify-center overflow-auto rounded-xl bg-[#262626] p-2 sm:p-4 print:bg-white print:p-0">
          {rendering || !previewUrl ? (
            <div className="py-16 text-center text-sm font-semibold text-white">
              সনদপত্র তৈরি হচ্ছে...
            </div>
          ) : (
            <img
              src={previewUrl}
              alt="সনদপত্র"
              className="h-auto max-h-[calc(100dvh-130px)] w-auto max-w-full rounded bg-white object-contain shadow-2xl print:max-h-none print:rounded-none print:shadow-none"
            />
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
