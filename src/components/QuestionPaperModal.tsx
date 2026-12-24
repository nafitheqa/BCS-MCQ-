import React, { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { Contest, ContestQuestionFull } from '../types';
import {
  BN_OPTION_LABELS,
  formatScoreBn,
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

  if (!open) return null;

  const fullMarks = contest.questionCount * contest.marksPerQuestion;
  const durationMin = Math.max(
    1,
    Math.round((contest.endAtMs - contest.startAtMs) / 60000),
  );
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

  return (
    <div className="guide-print-root fixed inset-0 z-50 flex flex-col bg-black/70 p-2 sm:p-4">
      {/* Toolbar (hidden when printing) */}
      <div className="no-print mx-auto mb-2 flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 shadow-lg">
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

      {/* Pure black-on-white A4 Exam Paper */}
      <div className="mx-auto w-full max-w-4xl flex-1 overflow-auto rounded-lg bg-[#e8dfcc] dark:bg-[#0d1613] p-2 sm:p-5 print:max-w-none print:overflow-visible print:bg-white print:p-0">
        <div className="guide-print-page mx-auto min-h-[260mm] max-w-[210mm] bg-white px-7 py-8 text-black shadow-xl sm:px-10 print:min-h-0 print:px-0 print:py-0 print:shadow-none">
          {/* Paper Header */}
          <div className="border-b-2 border-black pb-2.5 text-center">
            <div className="text-2xl font-bold tracking-tight">প্রজ্ঞাচর্চা</div>
            <div className="mt-0.5 text-lg font-bold">
              {contest.title}
              {includeAnswers ? ' — উত্তরমালা ও ব্যাখ্যা' : ''}
            </div>
            <div className="mt-2 flex items-center justify-between text-sm font-semibold">
              <span>সময়: {toBanglaDigits(durationMin)} মিনিট</span>
              <span>পূর্ণমান: {formatScoreBn(fullMarks)}</span>
            </div>
          </div>

          <div className="border-b border-black py-1.5 text-center text-xs">
            [নির্দেশনা: প্রতিটি প্রশ্নের মান {formatScoreBn(contest.marksPerQuestion)}। ভুল উত্তরের জন্য{' '}
            {formatScoreBn(contest.negativeMark)} নম্বর কাটা যাবে।]
          </div>

          {/* 2-Column Body with Vertical Middle Divider */}
          <div className="guide-columns mt-5 text-[13.5px] leading-relaxed">
            {questions.map((item, idx) => (
              <div key={idx} className="guide-question mb-4">
                <div className="font-bold">
                  {toBanglaDigits(idx + 1)}. {item.q}
                </div>
                <div className="mt-1 space-y-0.5 pl-4">
                  {item.opts.slice(0, 4).map((opt, oi) => (
                    <div
                      key={oi}
                      className={
                        includeAnswers && oi === item.ans ? 'font-bold underline' : ''
                      }
                    >
                      {BN_OPTION_LABELS[oi]}) {opt}
                    </div>
                  ))}
                </div>
                {includeAnswers && (
                  <div className="mt-1 border-l-2 border-black pl-2.5 text-xs">
                    <strong>উত্তর: {BN_OPTION_LABELS[item.ans] || '—'}</strong>
                    {item.exp ? <span> — {item.exp}</span> : null}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
