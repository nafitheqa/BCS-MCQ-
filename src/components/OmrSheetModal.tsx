import React, { useEffect, useState } from 'react';
import { Download, Loader2, Printer, X } from 'lucide-react';
import type {
  Contest,
  ContestAnswerKeyItem,
  ContestAttempt,
  ContestResultEntry,
} from '../types';
import {
  canvasToPngBlob,
  downloadOmrSheetPdf,
  downloadOmrSheetPng,
  renderOmrSheetCanvas,
} from '../lib/printAssets';
import { toBanglaDigits } from '../lib/bangladesh';

interface OmrSheetModalProps {
  open: boolean;
  onClose: () => void;
  contest: Contest;
  attempt: ContestAttempt;
  revealResults: boolean;
  answerKey?: ContestAnswerKeyItem[];
  result?: ContestResultEntry;
  optionLists?: string[][];
}

export const OmrSheetModal: React.FC<OmrSheetModalProps> = ({
  open,
  onClose,
  contest,
  attempt,
  revealResults,
  answerKey,
  result,
  optionLists,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pngBusy, setPngBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let createdUrl = '';
    setRendering(true);
    renderOmrSheetCanvas({
      contest,
      attempt,
      revealResults,
      answerKey,
      result,
      optionLists,
    })
      .then((canvas) => canvasToPngBlob(canvas))
      .then((blob) => {
        if (!active) return;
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
  }, [open, contest, attempt, revealResults, answerKey, result, optionLists]);

  if (!open) return null;

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      await downloadOmrSheetPdf({
        contest,
        attempt,
        revealResults,
        answerKey,
        result,
        optionLists,
      });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadPng = async () => {
    setPngBusy(true);
    try {
      await downloadOmrSheetPng({
        contest,
        attempt,
        revealResults,
        answerKey,
        result,
        optionLists,
      });
    } finally {
      setPngBusy(false);
    }
  };

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      // Ignore iframe print restrictions
    }
  };

  return (
    <div className="cert-print-root fixed inset-0 z-50 flex flex-col bg-black/65 p-2 sm:p-4">
      <div className="no-print mx-auto mb-2 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 shadow-lg">
        <div>
          <h3 className="text-sm font-bold text-[var(--color-ink)]">
            OMR উত্তরপত্র — রোল {toBanglaDigits(attempt.roll)} ({attempt.fullName})
          </h3>
          <p className="text-[11px] text-[var(--color-ink-muted)]">
            {revealResults
              ? 'ফলাফল প্রকাশিত: সবুজ বৃত্ত সঠিক উত্তর নির্দেশ করে'
              : 'শুধুমাত্র আপনার জমাকৃত উত্তর দেখানো হচ্ছে'}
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
            onClick={() => void handleDownloadPng()}
            className="btn-secondary !min-h-0 h-8 px-3 text-xs"
            disabled={rendering || pngBusy}
          >
            <Download className="h-3.5 w-3.5" />
            {pngBusy ? 'হচ্ছে...' : 'PNG'}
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

      <div className="mx-auto flex w-full max-w-4xl flex-1 items-start justify-center overflow-auto rounded-xl bg-[#2c2c2c] p-3 sm:p-5 print:max-w-none print:bg-white print:p-0">
        {rendering || !previewUrl ? (
          <div className="py-20 text-center text-sm font-semibold text-white">
            OMR উত্তরপত্র তৈরি হচ্ছে...
          </div>
        ) : (
          <img
            src={previewUrl}
            alt="OMR উত্তরপত্র"
            className="h-auto w-full max-w-[780px] rounded bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none"
          />
        )}
      </div>
    </div>
  );
};
