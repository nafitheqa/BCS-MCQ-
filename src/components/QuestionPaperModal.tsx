import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import type { Contest, ContestQuestionFull } from '../types';
import {
  BN_OPTION_LABELS,
  formatDurationBn,
  formatScoreBn,
  getContestDurationMinutes,
  toBanglaDigits,
  triggerBlobDownload,
} from '../lib/bangladesh';
import {
  downloadQuestionPaperPdf,
  renderQuestionPaperPngs,
} from '../lib/printAssets';
import JSZip from 'jszip';

interface QuestionPaperModalProps {
  open: boolean;
  onClose: () => void;
  contest: Contest;
  questions: ContestQuestionFull[];
}

/**
 * Admin-only printable A4 black-on-white Question Paper modal.
 * Two versions:
 *  - question: Without answers
 *  - answerKey: With bold correct answers and explanations
 * Strictly zero app buttons/cards inside the printed paper container.
 */
export const QuestionPaperModal: React.FC<QuestionPaperModalProps> = ({
  open,
  onClose,
  contest,
  questions,
}) => {
  const [mode, setMode] = useState<'question' | 'answerKey'>('question');
  const [downloading, setDownloading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfErr, setPdfErr] = useState('');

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

  if (!open) return null;

  const fullMarks = contest.questionCount * contest.marksPerQuestion;
  const durationLabel = formatDurationBn(getContestDurationMinutes(contest));
  const includeAnswers = mode === 'answerKey';

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      const blobs = await renderQuestionPaperPngs(contest, questions, includeAnswers);
      if (blobs.length === 1) {
        triggerBlobDownload(
          blobs[0],
          `${mode === 'answerKey' ? 'AnswerKey' : 'QuestionPaper'}-${contest.id.slice(-5)}.png`,
        );
      } else {
        const zip = new JSZip();
        blobs.forEach((b, i) => {
          zip.file(`Page_${i + 1}.png`, b);
        });
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        triggerBlobDownload(
          zipBlob,
          `${mode === 'answerKey' ? 'AnswerKey' : 'QuestionPaper'}-${contest.id.slice(-5)}.zip`,
        );
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    setPdfErr('');
    try {
      await downloadQuestionPaperPdf(contest, questions, includeAnswers);
    } catch (err) {
      setPdfErr(err instanceof Error ? err.message : 'PDF তৈরি করা যায়নি।');
    } finally {
      setPdfBusy(false);
    }
  };

  const modalContent = (
    <div
      className="guide-print-root fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-2 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="mx-auto flex max-h-[calc(100dvh-16px)] w-full max-w-4xl flex-col gap-2 sm:max-h-[calc(100dvh-32px)] print:max-h-none print:max-w-none print:gap-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar (hidden when printing) */}
        <div className="no-print flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 shadow-lg">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('question')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
              mode === 'question'
                ? 'bg-[var(--color-emerald-deep)] text-white'
                : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink)]'
            }`}
          >
            প্রশ্নপত্র (উত্তরবিহীন)
          </button>
          <button
            type="button"
            onClick={() => setMode('answerKey')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
              mode === 'answerKey'
                ? 'bg-[var(--color-emerald-deep)] text-white'
                : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink)]'
            }`}
          >
            উত্তরমালা ও ব্যাখ্যা
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={pdfBusy}
            className="btn-primary !min-h-0 h-8 px-3 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            {pdfBusy ? 'PDF হচ্ছে...' : 'PDF ডাউনলোড'}
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={downloading}
            className="btn-secondary !min-h-0 h-8 px-3 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading ? 'তৈরি হচ্ছে...' : 'PNG'}
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                window.print();
              } catch {
                // Ignore iframe print restrictions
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
            className="rounded-lg p-1.5 text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-ink)] cursor-pointer"
            aria-label="বন্ধ করুন"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {pdfErr && (
          <div className="w-full rounded-lg bg-[var(--color-bad-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--color-bad)]">
            {pdfErr}
          </div>
        )}
      </div>

      {/* Warm Cream Board/Guide Book A4 Exam Paper Preview */}
      <div className="min-h-0 w-full overflow-auto rounded-xl bg-[#d8d0be] dark:bg-[#0d1613] p-2 sm:p-4 print:overflow-visible print:bg-[#f7f2e3] print:p-0">
        <div className="guide-print-page guide-book-paper mx-auto max-w-[210mm] rounded-sm border border-[#cbbd9d] px-5 py-6 text-[#111827] shadow-[0_14px_38px_-12px_rgba(28,25,23,0.34)] sm:px-9 sm:py-8 print:border-0 print:px-0 print:py-0 print:shadow-none">
          {/* Top corner metadata */}
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#57534e]">
            <span>প্রজ্ঞাচর্চা</span>
            <span>{includeAnswers ? 'গুরুত্বপূর্ণ MCQ প্রশ্নোত্তর ও সমাধান' : 'বহুনির্বাচনী অভীক্ষা'}</span>
            <span className="tabular-nums">
              {toBanglaDigits(new Date(contest.startAtMs || Date.now()).getFullYear())} · {contest.id.slice(-4).toUpperCase()}
            </span>
          </div>

          {includeAnswers ? (
            <div className="border-t-[6px] border-[#1c1917] pt-3 pb-2.5 text-center border-b-2">
              <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827]">
                {contest.title}
              </div>
              <div className="mt-1.5 inline-block bg-[#1c1917] px-4 py-1 text-xs font-bold text-[#f7f2e3]">
                উত্তরমালা ও ব্যাখ্যাসহ সমাধান
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#44403c]">
                <span>মোট প্রশ্ন: {toBanglaDigits(contest.questionCount)}টি • সময়: {durationLabel}</span>
                <span>পূর্ণমান: {formatScoreBn(fullMarks)} • নেগেটিভ: {formatScoreBn(contest.negativeMark)}</span>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#1c1917] pb-3">
                <div className="min-w-0 flex-1 text-center">
                  <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827]">
                    {contest.title}
                  </div>
                  <div className="mt-1 text-xs sm:text-sm font-semibold text-[#44403c]">
                    সময়—{durationLabel} · পূর্ণমান—{formatScoreBn(fullMarks)}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-[#57534e]">
                    বহুনির্বাচনী অভীক্ষা · প্রজ্ঞাচর্চা
                  </div>
                </div>
                <div className="shrink-0 border-2 border-[#1c1917] bg-[#f7f2e3] px-3 py-2 text-xs font-semibold">
                  <div className="flex items-center justify-between gap-3">
                    <span>প্রশ্ন:</span>
                    <div className="flex gap-1">
                      {String(contest.questionCount)
                        .padStart(2, '0')
                        .split('')
                        .map((d, di) => (
                          <span
                            key={di}
                            className="inline-flex h-5 w-5 items-center justify-center border border-[#1c1917] font-bold"
                          >
                            {toBanglaDigits(d)}
                          </span>
                        ))}
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <span>সেট:</span>
                    <span className="inline-flex h-5 w-6 items-center justify-center border border-[#1c1917] font-bold">
                      ক
                    </span>
                  </div>
                </div>
              </div>

              <div className="border-b border-[#bfb191] py-1.5 text-[11px] leading-snug text-[#1c1917]">
                <p>
                  <strong>[বিশেষ দ্রষ্টব্য]:</strong> সরবরাহকৃত উত্তরপত্রে প্রশ্নের ক্রমিক নম্বরের বিপরীতে সঠিক উত্তরের বৃত্তটি সম্পূর্ণ ভরাট কর। প্রতিটি প্রশ্নের মান {formatScoreBn(contest.marksPerQuestion)} (ভুল উত্তরে {formatScoreBn(contest.negativeMark)} নম্বর কাটা যাবে)।
                </p>
                <p className="mt-1 text-center font-bold">
                  প্রশ্নপত্রে কোনো প্রকার দাগ/চিহ্ন দেয়া যাবে না।
                </p>
              </div>
            </>
          )}

          {/* 2-Column Body with Vertical Middle Divider */}
          <div className="guide-columns mt-5 text-[13.5px] leading-relaxed">
            {questions.map((item, idx) => {
              const useTwoColOpts = item.opts.slice(0, 4).every((o) => (o || '').trim().length <= 16);
              return (
                <div key={idx} className="guide-question mb-4">
                  <div className="font-bold text-[#111827]">
                    {toBanglaDigits(idx + 1)}. {item.q}
                  </div>
                  <div
                    className={`mt-1.5 pl-1 ${
                      useTwoColOpts ? 'grid grid-cols-2 gap-x-3 gap-y-1' : 'space-y-1'
                    }`}
                  >
                    {item.opts.slice(0, 4).map((opt, oi) => {
                      const isRight = includeAnswers && oi === item.ans;
                      return (
                        <div
                          key={oi}
                          className={`flex items-start gap-1.5 ${
                            isRight ? 'font-bold text-[#0b4634]' : 'text-[#1c1917]'
                          }`}
                        >
                          <span
                            className={`mt-0.5 inline-flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none ${
                              isRight
                                ? 'bg-[#0b4634] text-white'
                                : 'border border-[#1c1917] text-[#1c1917]'
                            }`}
                          >
                            {BN_OPTION_LABELS[oi]}
                          </span>
                          <span className="min-w-0">{opt}</span>
                        </div>
                      );
                    })}
                  </div>
                  {includeAnswers && (
                    <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] font-bold text-[#1c1917]">
                      <span>উত্তর:</span>
                      <span className="inline-flex h-[17px] w-[17px] items-center justify-center rounded-full bg-[#1c1917] text-[10px] font-bold text-[#f7f2e3]">
                        {BN_OPTION_LABELS[item.ans] || '—'}
                      </span>
                    </div>
                  )}
                  {includeAnswers && item.exp && (
                    <div className="mt-1.5 border border-[#bfb191] border-l-[3px] border-l-[#1c1917] bg-[#efe8d3] px-2.5 py-1.5 text-[11.5px] leading-snug text-[#292524]">
                      <span className="mr-1.5 inline-block bg-[#1c1917] px-1.5 py-0.5 text-[10px] font-bold text-[#f7f2e3]">
                        ব্যাখ্যা
                      </span>
                      <span>{item.exp}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
