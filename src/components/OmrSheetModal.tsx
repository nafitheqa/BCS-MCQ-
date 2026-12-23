import React, { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type {
  Contest,
  ContestAnswerKeyItem,
  ContestAttempt,
  ContestResultEntry,
} from '../types';
import {
  canvasToPngBlob,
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

  return (
    <div className="cert-print-root fixed inset-0 z-50 flex flex-col bg-black/65 p-2 sm:p-4">
      <div className="no-print mx-auto mb-2 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-2.5 shadow-lg">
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-secondary"
            disabled={!previewUrl}
          >
            <Printer className="h-3.5 w-3.5" />
            প্রিন্ট (A4)
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadOmrSheetPng({
                contest,
                attempt,
                revealResults,
                answerKey,
                result,
                optionLists,
              })
            }
            className="btn-primary"
            disabled={rendering}
          >
            <Download className="h-3.5 w-3.5" />
            PNG ডাউনলোড
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[var(--color-surface-subtle)]"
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
