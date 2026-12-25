import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, Loader2, Printer, X } from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { toBanglaDigits } from '../lib/bangladesh';
import { countCategories } from '../lib/parser';
import { downloadGuideBookPdf } from '../lib/guideBookPdf';
import { MathText } from './MathText';
import type { Question } from '../types';

interface GuideBookModalProps {
  open: boolean;
  initialCategory: string;
  questions: Question[];
  onClose: () => void;
  onToast: (msg: string) => void;
}

const BOOK_SITE_URL = 'proggachorcha.github.io/BCS-MCQ-';
const PREVIEW_PAGE_SIZE = 25;

export const GuideBookModal: React.FC<GuideBookModalProps> = ({
  open,
  initialCategory,
  questions,
  onClose,
  onToast,
}) => {
  const [selectedCat, setSelectedCat] = useState(initialCategory);
  const [answerKeyMode, setAnswerKeyMode] = useState(false);
  const [showExp, setShowExp] = useState(true);
  const [previewPage, setPreviewPage] = useState(1);

  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfStatus, setPdfStatus] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  React.useEffect(() => {
    if (open) {
      setSelectedCat(initialCategory);
      setPreviewPage(1);
    } else {
      abortRef.current?.abort();
      abortRef.current = null;
      setPdfBusy(false);
      setPdfStatus('');
    }
  }, [open, initialCategory]);

  React.useEffect(() => {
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

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );

  const effectiveCat = selectedCat && catCounts[selectedCat] ? selectedCat : '';

  const sections = useMemo(() => {
    const names = effectiveCat ? [effectiveCat] : catNames;
    return names.map((name) => ({
      name,
      items: questions.filter((q) => q.cat === name),
    }));
  }, [effectiveCat, catNames, questions]);

  const totalCount = useMemo(
    () => sections.reduce((sum, sec) => sum + sec.items.length, 0),
    [sections],
  );

  // Flatten items for instant non-freezing preview pagination (PDF exports ALL questions cleanly)
  const flatItems = useMemo(() => {
    const rows: Array<{
      secIdx: number;
      secName: string;
      secTotal: number;
      qIdxInSec: number;
      q: Question;
    }> = [];
    sections.forEach((sec, secIdx) => {
      sec.items.forEach((q, qIdxInSec) => {
        rows.push({
          secIdx,
          secName: sec.name,
          secTotal: sec.items.length,
          qIdxInSec,
          q,
        });
      });
    });
    return rows;
  }, [sections]);

  const totalPreviewPages = Math.max(1, Math.ceil(flatItems.length / PREVIEW_PAGE_SIZE));
  const safePreviewPage = Math.min(previewPage, totalPreviewPages);

  const visibleSections = useMemo(() => {
    const start = (safePreviewPage - 1) * PREVIEW_PAGE_SIZE;
    const slice = flatItems.slice(start, start + PREVIEW_PAGE_SIZE);
    const grouped: Array<{
      secIdx: number;
      name: string;
      total: number;
      items: Array<{ qIdxInSec: number; q: Question }>;
    }> = [];
    for (const row of slice) {
      let last = grouped[grouped.length - 1];
      if (!last || last.secIdx !== row.secIdx) {
        last = {
          secIdx: row.secIdx,
          name: row.secName,
          total: row.secTotal,
          items: [],
        };
        grouped.push(last);
      }
      last.items.push({ qIdxInSec: row.qIdxInSec, q: row.q });
    }
    return grouped;
  }, [flatItems, safePreviewPage]);

  if (!open) return null;

  const handleDownloadPdf = async () => {
    if (pdfBusy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPdfBusy(true);
    setPdfStatus('PDF প্রস্তুত হচ্ছে...');
    try {
      await downloadGuideBookPdf({
        sections,
        categoryLabel: effectiveCat || 'সকল বিষয়',
        answerKeyMode,
        showExp,
        signal: controller.signal,
        onProgress: (_page, text) => setPdfStatus(text),
      });
      onToast('গাইড বই (PDF) ডাউনলোড হয়েছে!');
    } catch (err) {
      if (err instanceof Error && err.message === 'cancelled') {
        onToast('PDF তৈরি বাতিল করা হয়েছে।');
      } else {
        onToast(err instanceof Error ? err.message : 'PDF তৈরি করা যায়নি।');
      }
    } finally {
      abortRef.current = null;
      setPdfBusy(false);
      setPdfStatus('');
    }
  };

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      onToast('এখানে প্রিন্ট সাপোর্ট করছে না; অনুগ্রহ করে PDF ডাউনলোড ব্যবহার করুন।');
    }
  };

  const modalUi = (
    <div
      className="guide-print-root fixed inset-0 z-[80] overflow-y-auto bg-[#d8d0be] dark:bg-[#0d1613]"
      role="dialog"
      aria-modal="true"
      aria-label="Guide Book Preview"
    >
      {/* Compact Toolbar */}
      <div className="no-print sticky top-0 z-10 border-b border-white/15 bg-emerald-deep text-white shadow-md">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center gap-2 px-3 py-2.5 sm:px-4">
          <button
            type="button"
            disabled={pdfBusy || totalCount === 0}
            onClick={() => void handleDownloadPdf()}
            className="btn-brass !min-h-0 h-8 px-3 text-xs"
          >
            {pdfBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{pdfBusy ? pdfStatus || 'PDF হচ্ছে...' : 'PDF ডাউনলোড'}</span>
          </button>

          {pdfBusy && (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex h-8 items-center rounded-lg border border-white/25 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              বাতিল
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="hidden sm:inline-flex h-8 items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
            title="প্রিন্ট (ব্রাউজার)"
          >
            <Printer className="h-3.5 w-3.5" />
            প্রিন্ট
          </button>

          <select
            value={effectiveCat}
            onChange={(e) => {
              setSelectedCat(e.target.value);
              setPreviewPage(1);
            }}
            aria-label="বিষয় নির্বাচন"
            className="h-8 max-w-[200px] sm:max-w-[240px] rounded-lg border border-white/25 bg-[#0a3c2d] px-2.5 text-xs font-medium text-white outline-none focus:border-[#f5d27b]"
          >
            <option value="" className="bg-[#0a3c2d] text-white">
              সব বিষয় ({toBanglaDigits(questions.length)})
            </option>
            {catNames.map((name) => (
              <option key={name} value={name} className="bg-[#0a3c2d] text-white">
                {name} ({toBanglaDigits(catCounts[name])})
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white/95 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={answerKeyMode}
              onChange={(e) => setAnswerKeyMode(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#deb054] cursor-pointer"
            />
            উত্তরমালা শেষে
          </label>

          {!answerKeyMode && (
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white/95 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showExp}
                onChange={(e) => setShowExp(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#deb054] cursor-pointer"
              />
              ব্যাখ্যা সহ
            </label>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-white/25 px-2.5 text-xs font-medium text-white hover:bg-white/15 transition-colors whitespace-nowrap cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            বন্ধ করুন
          </button>
        </div>
      </div>

      {/* Authentic Cream Book Paper Container */}
      <div className="guide-print-page guide-book-paper relative mx-auto my-5 max-w-[980px] rounded-sm border border-[#cbbd9d] px-5 py-6 sm:px-12 sm:py-10 shadow-[0_14px_38px_-12px_rgba(28,25,23,0.34)]">
        {/* Running Book Header */}
        <header className="guide-running-header mb-6 flex items-center justify-between border-b border-[#cfc3a4] pb-1.5 text-[10.5px] font-medium text-[#57534e]">
          <span className="font-semibold tracking-tight text-[#292524]">
            প্রজ্ঞাচর্চা বিসিএস প্রিলিমিনারি গাইড বই
          </span>
          <span className="truncate max-w-[55%]">
            {effectiveCat || 'সকল বিষয়'} · {toBanglaDigits(totalCount)}টি প্রশ্ন
          </span>
        </header>

        {/* Classic Printed Guidebook Cover Page (shown on page 1) */}
        {safePreviewPage === 1 && (
          <div className="guide-cover relative mb-10 border-2 border-[#27272a] bg-[#f4eedc]/75 p-2 text-center">
            <div className="border border-[#8c6419]/60 px-6 py-14 sm:py-18">
              <p className="font-cert-display text-[11px] font-semibold tracking-[0.22em] text-[#785312] uppercase">
                Proggachorcha · BCS Preliminary Digest
              </p>
              <h1 className="mt-4 text-3xl sm:text-5xl font-bold tracking-tight text-[#111827]">
                প্রজ্ঞাচর্চা গাইড বই
              </h1>
              <p className="mt-2.5 text-base sm:text-lg font-medium text-[#44403c]">
                বিষয়ভিত্তিক বহুনির্বাচনি প্রশ্ন, সঠিক উত্তর ও ব্যাখ্যামূলক সংকলন
              </p>

              <div className="mx-auto my-7 flex items-center justify-center gap-3">
                <span className="h-px w-16 bg-[#8c6419]/60" />
                <span className="h-1.5 w-1.5 rotate-45 bg-[#8c6419]" />
                <span className="h-px w-16 bg-[#8c6419]/60" />
              </div>

              <p className="text-base font-bold text-[#1c1917] tabular-nums">
                {effectiveCat || 'সকল বিষয়'} · {toBanglaDigits(totalCount)}টি প্রশ্ন
              </p>
              <p className="mt-1 text-xs font-medium text-[#57534e]">
                প্রকাশকাল: {new Date().toLocaleDateString('bn-BD')}
              </p>
              <p className="mt-5 inline-block border-y border-[#cfc3a4] px-4 py-1 text-xs font-semibold text-[#0b4634]">
                {answerKeyMode
                  ? 'অনুশীলন সংস্করণ (উত্তরমালা পরিশিষ্টে সংযুক্ত)'
                  : 'পাঠ ও প্রস্তুতি সংস্করণ (সঠিক উত্তর চিহ্নিত)'}
              </p>

              <div className="mt-10 space-y-1">
                <p className="font-cert-script text-3xl text-[#1c1917]">Nafi</p>
                <p className="text-[11px] font-semibold text-[#44403c]">
                  সংকলন ও সম্পাদনা: Nafi · প্রজ্ঞাচর্চা
                </p>
                <p className="pt-2 font-cert-serif text-[13px] font-semibold tracking-[0.03em] text-[#0b4634]">
                  {BOOK_SITE_URL}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Paginated Preview Banner (non-print) */}
        {totalPreviewPages > 1 && (
          <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#cfc3a4] bg-[#efe8d3]/90 px-3 py-2 text-xs text-[#292524]">
            <span className="font-semibold">
              প্রিভিউ পৃষ্ঠা {toBanglaDigits(safePreviewPage)} / {toBanglaDigits(totalPreviewPages)}{' '}
              <span className="font-normal text-[#57534e]">
                (PDF ডাউনলোডে সম্পূর্ণ {toBanglaDigits(totalCount)}টি প্রশ্নই থাকবে)
              </span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePreviewPage <= 1}
                onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-7 items-center gap-1 rounded border border-[#b9ab8a] bg-[#fbf7ec] px-2.5 text-xs font-semibold text-[#1c1917] disabled:opacity-45 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                আগে
              </button>
              <button
                type="button"
                disabled={safePreviewPage >= totalPreviewPages}
                onClick={() => setPreviewPage((p) => Math.min(totalPreviewPages, p + 1))}
                className="inline-flex h-7 items-center gap-1 rounded border border-[#b9ab8a] bg-[#fbf7ec] px-2.5 text-xs font-semibold text-[#1c1917] disabled:opacity-45 cursor-pointer"
              >
                পরে
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Question Chapters (Two-Column Book Typesetting) */}
        {visibleSections.map((section) => (
          <section key={`${section.secIdx}-${safePreviewPage}`} className="guide-section mb-10">
            <h2 className="mb-4 flex items-baseline justify-between gap-3 border-b-2 border-[#1c1917] pb-1.5">
              <span className="text-lg sm:text-xl font-bold text-[#1c1917]">
                <span className="mr-2 text-sm font-semibold text-[#785312]">
                  অধ্যায় {toBanglaDigits(section.secIdx + 1)} ·
                </span>
                {section.name}
              </span>
              <span className="text-xs font-semibold text-[#57534e] tabular-nums shrink-0">
                {toBanglaDigits(section.total)}টি প্রশ্ন
              </span>
            </h2>

            <div className="guide-columns">
              {section.items.map(({ qIdxInSec, q }) => {
                const useTwoColOpts = q.opts.every((opt) => (opt || '').trim().length <= 24);
                return (
                  <article key={q.id} className="guide-question mb-4 text-[#1c1917]">
                    <div className="text-[14.5px] font-bold leading-[1.58] text-[#111827]">
                      <span className="tabular-nums mr-1.5 text-[#0b4634]">
                        {toBanglaDigits(qIdxInSec + 1)}.
                      </span>
                      <MathText text={q.q} cat={q.cat} />
                    </div>

                    <div
                      className={`mt-1.5 pl-1 text-[13.5px] leading-[1.52] ${
                        useTwoColOpts ? 'grid grid-cols-2 gap-x-3 gap-y-1' : 'space-y-1'
                      }`}
                    >
                      {q.opts.map((opt, optIdx) => {
                        const isCorrect = !answerKeyMode && optIdx === q.ans;
                        return (
                          <div
                            key={optIdx}
                            className={`flex items-start gap-1.5 ${
                              isCorrect
                                ? 'font-bold text-[#0b4634]'
                                : 'text-[#292524]'
                            }`}
                          >
                            <span
                              className={`mt-0.5 inline-flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none ${
                                isCorrect
                                  ? 'bg-[#0b4634] text-white'
                                  : 'border border-[#1c1917] text-[#1c1917]'
                              }`}
                            >
                              {OPTION_LETTERS[optIdx]}
                            </span>
                            <span className="min-w-0">
                              <MathText text={opt} cat={q.cat} />
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {!answerKeyMode && (
                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] font-bold text-[#1c1917]">
                        <span>উত্তর:</span>
                        <span className="inline-flex h-[17px] w-[17px] items-center justify-center rounded-full bg-[#1c1917] text-[10px] font-bold text-[#f7f2e3]">
                          {OPTION_LETTERS[q.ans] || '—'}
                        </span>
                      </div>
                    )}

                    {!answerKeyMode && showExp && q.exp && (
                      <div className="mt-1.5 ml-2 rounded border border-[#c8ba98] border-l-[3px] border-l-[#1c1917] bg-[#efe8d3]/90 px-2.5 py-1.5 text-[12px] leading-[1.55] text-[#292524]">
                        <span className="mr-1.5 inline-block bg-[#1c1917] px-1.5 py-0.5 text-[10px] font-bold text-[#f7f2e3]">
                          ব্যাখ্যা
                        </span>
                        <MathText text={q.exp} cat={q.cat} />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}

        {/* Answer Key Appendix (shown on final preview page when enabled) */}
        {answerKeyMode && safePreviewPage === totalPreviewPages && (
          <section className="guide-section mb-6">
            <h2 className="mb-5 border-b-2 border-[#1c1917] pb-1.5 text-xl font-bold text-[#1c1917]">
              উত্তরমালা পরিশিষ্ট (Answer Key)
            </h2>
            <div className="space-y-5">
              {sections.map((section) => (
                <div key={section.name}>
                  <h3 className="mb-2 text-sm font-bold text-[#0b4634]">
                    {section.name}
                  </h3>
                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5">
                    {section.items.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded border border-[#cfc3a4] bg-[#fbf7ec]/70 px-1.5 py-1 text-center text-xs tabular-nums"
                      >
                        <span className="text-[#57534e] mr-1">
                          {toBanglaDigits(idx + 1)}.
                        </span>
                        <span className="font-bold text-[#1c1917]">
                          {OPTION_LETTERS[q.ans]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Bottom Preview Pagination */}
        {totalPreviewPages > 1 && (
          <div className="no-print mt-4 mb-4 flex items-center justify-between border-t border-[#cfc3a4] pt-3 text-xs">
            <button
              type="button"
              disabled={safePreviewPage <= 1}
              onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded border border-[#b9ab8a] bg-[#fbf7ec] px-3 font-semibold text-[#1c1917] disabled:opacity-45 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              পূর্ববর্তী পৃষ্ঠা
            </button>
            <span className="font-semibold text-[#57534e] tabular-nums">
              {toBanglaDigits(safePreviewPage)} / {toBanglaDigits(totalPreviewPages)}
            </span>
            <button
              type="button"
              disabled={safePreviewPage >= totalPreviewPages}
              onClick={() => setPreviewPage((p) => Math.min(totalPreviewPages, p + 1))}
              className="inline-flex h-8 items-center gap-1 rounded border border-[#b9ab8a] bg-[#fbf7ec] px-3 font-semibold text-[#1c1917] disabled:opacity-45 cursor-pointer"
            >
              পরবর্তী পৃষ্ঠা
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Running Book Footer */}
        <footer className="guide-running-footer mt-8 flex items-center justify-between border-t border-[#cfc3a4] pt-2 text-[10.5px] text-[#57534e]">
          <span>
            সংকলন ও স্বত্বাধিকার: <strong className="font-semibold text-[#1c1917]">Nafi</strong>
          </span>
          <span className="font-cert-serif text-[12px] font-semibold tracking-[0.02em] text-[#0b4634]">
            {BOOK_SITE_URL}
          </span>
        </footer>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalUi, document.body) : modalUi;
};
