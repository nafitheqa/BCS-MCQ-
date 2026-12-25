import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  Layers,
  List,
  RotateCcw,
  Shuffle,
  X,
} from 'lucide-react';
import { toBanglaDigits } from '../lib/bangladesh';
import { OPTION_LETTERS } from '../lib/constants';
import { shuffleArray } from '../lib/parser';
import type { Question, ReportMistakeTarget } from '../types';
import { MathText } from './MathText';

interface FlashcardModalProps {
  open: boolean;
  onClose: () => void;
  questions: Question[];
  categoryLabel?: string;
  onReportMistake?: (target: ReportMistakeTarget) => void;
}

export const FlashcardModal: React.FC<FlashcardModalProps> = ({
  open,
  onClose,
  questions,
  categoryLabel,
  onReportMistake,
}) => {
  const [shuffled, setShuffled] = useState(false);
  const [viewMode, setViewMode] = useState<'card' | 'oneliner'>('card');
  const [reviewOnlyMode, setReviewOnlyMode] = useState(false);
  const [deck, setDeck] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [knownIds, setKnownIds] = useState<Record<string, true>>({});
  const [reviewIds, setReviewIds] = useState<Record<string, true>>({});
  const [finished, setFinished] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Initialize deck whenever modal opens
  useEffect(() => {
    if (!open) return;
    const initial = shuffled ? shuffleArray(questions) : questions.slice();
    setDeck(initial);
    setReviewOnlyMode(false);
    setIndex(0);
    setRevealed(false);
    setShowOptions(false);
    setKnownIds({});
    setReviewIds({});
    setFinished(false);
  }, [open, questions, shuffled]);

  const currentCard = deck[index] || null;
  const knownCount = useMemo(() => Object.keys(knownIds).length, [knownIds]);
  const reviewCount = useMemo(() => Object.keys(reviewIds).length, [reviewIds]);

  const goNext = () => {
    if (index + 1 >= deck.length) {
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
    setRevealed(false);
    setShowOptions(false);
  };

  const goPrev = () => {
    if (finished) {
      setFinished(false);
      setIndex(Math.max(0, deck.length - 1));
      setRevealed(false);
      setShowOptions(false);
      return;
    }
    if (index <= 0) return;
    setIndex((i) => i - 1);
    setRevealed(false);
    setShowOptions(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      } else if (viewMode === 'card' && e.key === 'ArrowRight') {
        goNext();
      } else if (viewMode === 'card' && e.key === 'ArrowLeft') {
        goPrev();
      } else if (viewMode === 'card' && (e.key === ' ' || e.key === 'Enter') && !finished) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON') return;
        e.preventDefault();
        setRevealed((r) => !r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  const handleMarkKnown = () => {
    if (!currentCard) return;
    setKnownIds((prev) => ({ ...prev, [currentCard.id]: true }));
    setReviewIds((prev) => {
      if (!prev[currentCard.id]) return prev;
      const copy = { ...prev };
      delete copy[currentCard.id];
      return copy;
    });
    goNext();
  };

  const handleMarkReview = () => {
    if (!currentCard) return;
    setReviewIds((prev) => ({ ...prev, [currentCard.id]: true }));
    setKnownIds((prev) => {
      if (!prev[currentCard.id]) return prev;
      const copy = { ...prev };
      delete copy[currentCard.id];
      return copy;
    });
    goNext();
  };

  const handleRestartAll = () => {
    const base = shuffled ? shuffleArray(questions) : questions.slice();
    setDeck(base);
    setReviewOnlyMode(false);
    setIndex(0);
    setRevealed(false);
    setShowOptions(false);
    setKnownIds({});
    setReviewIds({});
    setFinished(false);
  };

  const handleStartReviewOnly = () => {
    const missedDeck = questions.filter((q) => reviewIds[q.id]);
    if (!missedDeck.length) return;
    setDeck(shuffled ? shuffleArray(missedDeck) : missedDeck);
    setReviewOnlyMode(true);
    setIndex(0);
    setRevealed(false);
    setShowOptions(false);
    setFinished(false);
  };

  const progressPct =
    deck.length > 0
      ? Math.round(((finished ? deck.length : index + 1) / deck.length) * 100)
      : 0;

  const modalUi = (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#061811]/80 p-2.5 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-enter flex max-h-[calc(100dvh-20px)] sm:max-h-[calc(100dvh-40px)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-tint text-emerald-deep">
              <Layers className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-ink">
                ফ্ল্যাশকার্ড রিভিশন {reviewOnlyMode ? '(পুনরায় দেখার তালিকা)' : ''}
              </h3>
              <p className="truncate text-[11px] text-ink-muted">
                {categoryLabel || 'সকল বিষয়'} · মোট {toBanglaDigits(deck.length)}টি কার্ড
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'card' ? 'oneliner' : 'card'))}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                viewMode === 'oneliner'
                  ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                  : 'border-line bg-surface text-ink-muted hover:text-ink'
              }`}
              title="কার্ড বা ওয়ান-লাইনার মোড"
            >
              <List className="h-3.5 w-3.5" />
              {viewMode === 'oneliner' ? 'কার্ড মোড' : 'ওয়ান-লাইনার'}
            </button>
            <button
              type="button"
              onClick={() => setShuffled((s) => !s)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                shuffled
                  ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                  : 'border-line bg-surface text-ink-muted hover:text-ink'
              }`}
              title="কার্ড এলোমেলো করুন"
            >
              <Shuffle className="h-3.5 w-3.5" />
              এলোমেলো
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Status & Progress Bar (Card Mode) */}
        {deck.length > 0 && viewMode === 'card' && (
          <div className="border-b border-line bg-canvas px-4 py-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-ink tabular-nums">
                কার্ড {toBanglaDigits(Math.min(index + 1, deck.length))} /{' '}
                {toBanglaDigits(deck.length)}
              </span>
              <div className="flex items-center gap-3 text-[11.5px] font-semibold">
                <span className="text-ok">মনে আছে: {toBanglaDigits(knownCount)}</span>
                <span className="text-warn">আবার দেখবো: {toBanglaDigits(reviewCount)}</span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
              <div
                className="h-full rounded-full bg-emerald-brand transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Main Card / One-liner Stage */}
        <div className="min-h-0 overflow-auto bg-[#f6f3ea] dark:bg-canvas p-4 sm:p-5">
          {!deck.length ? (
            <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
              রিভিশনের জন্য কোনো প্রশ্ন পাওয়া যায়নি।
            </div>
          ) : viewMode === 'oneliner' ? (
            <div className="space-y-2.5">
              {deck.slice(0, 200).map((item, idx) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-line bg-surface p-3.5 sm:p-4 space-y-2 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="inline-block rounded bg-emerald-tint px-2 py-0.5 text-[10.5px] font-semibold text-emerald-deep mb-1">
                        {toBanglaDigits(idx + 1)}. {item.cat}
                      </span>
                      <h4 className="text-sm font-bold leading-snug text-ink whitespace-pre-wrap">
                        <MathText text={item.q} cat={item.cat} />
                      </h4>
                    </div>
                    {onReportMistake && (
                      <button
                        type="button"
                        onClick={() =>
                          onReportMistake({
                            questionId: item.id,
                            questionCat: item.cat,
                            questionText: item.q,
                            questionRef: `ওয়ান-লাইনার · ${item.cat} · #${idx + 1}`,
                            source: 'library',
                          })
                        }
                        className="shrink-0 rounded-md p-1 text-ink-soft hover:bg-bad-bg hover:text-bad cursor-pointer"
                        title="ভুল রিপোর্ট"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="rounded-lg border border-ok-line bg-ok-bg px-3 py-1.5 text-xs font-bold text-ok">
                    উত্তর:{' '}
                    <MathText
                      text={item.opts[item.ans] || ''}
                      cat={item.cat}
                    />
                  </div>
                  {item.exp && (
                    <div className="rounded-lg border border-brass-line bg-brass-tint px-3 py-1.5 text-xs leading-relaxed text-ink whitespace-pre-wrap">
                      <span className="font-bold text-[#7c5308] dark:text-brass">ব্যাখ্যা: </span>
                      <MathText text={item.exp} cat={item.cat} />
                    </div>
                  )}
                </article>
              ))}
              {deck.length > 200 && (
                <p className="text-center text-xs text-ink-muted py-2">
                  প্রথম {toBanglaDigits(200)}টি ওয়ান-লাইনার দেখানো হয়েছে — বিষয় ফিল্টার করে পড়ুন।
                </p>
              )}
            </div>
          ) : finished ? (
            <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8 text-center shadow-sm space-y-5">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-tint text-emerald-deep">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <h4 className="text-lg font-bold text-ink">
                  রিভিশন সেশন সম্পন্ন হয়েছে!
                </h4>
                <p className="mt-1 text-xs text-ink-muted">
                  মোট {toBanglaDigits(deck.length)}টি প্রশ্ন রিভিশন দিয়েছেন।
                </p>
              </div>

              <div className="mx-auto grid max-w-sm grid-cols-2 gap-3 text-center">
                <div className="rounded-xl border border-ok-line bg-ok-bg p-3">
                  <div className="text-[11px] font-semibold text-ok">মনে আছে</div>
                  <div className="mt-1 text-2xl font-bold text-ok">
                    {toBanglaDigits(knownCount)}
                  </div>
                </div>
                <div className="rounded-xl border border-warn-line bg-warn-bg p-3">
                  <div className="text-[11px] font-semibold text-warn">আবার দেখার বাকি</div>
                  <div className="mt-1 text-2xl font-bold text-warn">
                    {toBanglaDigits(reviewCount)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {reviewCount > 0 && (
                  <button
                    type="button"
                    onClick={handleStartReviewOnly}
                    className="btn-brass h-10 px-4 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    বাকি {toBanglaDigits(reviewCount)}টি আবার দেখুন
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRestartAll}
                  className="btn-primary h-10 px-4 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  শুরু থেকে পড়ুন
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary h-10 px-4 text-xs"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          ) : currentCard ? (
            <div
              onClick={() => setRevealed((r) => !r)}
              className="group cursor-pointer rounded-2xl border border-line bg-surface p-5 sm:p-7 shadow-[0_12px_30px_-14px_rgba(6,78,59,0.22)] transition hover:border-emerald-brand/50 space-y-5"
            >
              {/* Card Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="rounded-md bg-emerald-tint px-2.5 py-0.5 font-semibold text-emerald-deep">
                  {currentCard.cat}
                </span>

                <div className="flex items-center gap-2">
                  {knownIds[currentCard.id] && (
                    <span className="rounded-md bg-ok-bg px-2 py-0.5 text-[11px] font-bold text-ok">
                      মনে আছে ✓
                    </span>
                  )}
                  {reviewIds[currentCard.id] && (
                    <span className="rounded-md bg-warn-bg px-2 py-0.5 text-[11px] font-bold text-warn">
                      আবার দেখবো
                    </span>
                  )}
                  {onReportMistake && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReportMistake({
                          questionId: currentCard.id,
                          questionCat: currentCard.cat,
                          questionText: currentCard.q,
                          questionRef: `ফ্ল্যাশকার্ড · ${currentCard.cat} · #${index + 1}`,
                          source: 'library',
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-ink-soft hover:bg-bad-bg hover:text-bad"
                    >
                      <Flag className="h-3 w-3" />
                      রিপোর্ট
                    </button>
                  )}
                </div>
              </div>

              {/* Front Question */}
              <div className="min-h-[110px] flex flex-col justify-center">
                <h4 className="text-lg sm:text-xl font-bold leading-relaxed text-ink whitespace-pre-wrap">
                  <MathText text={currentCard.q} cat={currentCard.cat} />
                </h4>
              </div>

              {/* Flip / Reveal State */}
              {!revealed ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-brand/40 bg-emerald-tint/35 px-4 py-4 text-xs font-bold text-emerald-deep">
                  <Eye className="h-4 w-4" />
                  উত্তর ও ব্যাখ্যা দেখতে কার্ডে ট্যাপ করুন
                </div>
              ) : (
                <div
                  className="space-y-3 border-t border-line pt-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="rounded-xl border border-ok-line bg-ok-bg px-4 py-3">
                    <div className="text-[11px] font-bold text-ok/80">সঠিক উত্তর</div>
                    <div className="mt-1 flex items-baseline gap-2 text-[15.5px] font-bold text-ok">
                      <span>{OPTION_LETTERS[currentCard.ans]}.</span>
                      <span>
                        <MathText
                          text={currentCard.opts[currentCard.ans] || ''}
                          cat={currentCard.cat}
                        />
                      </span>
                    </div>
                  </div>

                  {currentCard.exp && (
                    <div className="rounded-xl border border-brass-line bg-brass-tint px-4 py-3 text-[13.5px] leading-relaxed text-ink whitespace-pre-wrap">
                      <span className="font-bold text-[#7c5308] dark:text-brass">ব্যাখ্যা: </span>
                      <MathText text={currentCard.exp} cat={currentCard.cat} />
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => setShowOptions((s) => !s)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-brand hover:text-emerald-deep"
                    >
                      {showOptions ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                      {showOptions ? 'সব অপশন লুকান' : 'সব অপশন দেখুন'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevealed(false)}
                      className="text-xs font-semibold text-ink-muted hover:text-ink"
                    >
                      উত্তর লুকান
                    </button>
                  </div>

                  {showOptions && (
                    <ul className="space-y-1.5 pt-1 text-[13.5px]">
                      {currentCard.opts.map((opt, oi) => (
                        <li
                          key={oi}
                          className={`flex items-baseline gap-2 rounded-lg px-3 py-1.5 ${
                            oi === currentCard.ans
                              ? 'bg-ok-bg font-semibold text-ok'
                              : 'bg-canvas text-ink-muted'
                          }`}
                        >
                          <span className="font-bold">{OPTION_LETTERS[oi]}.</span>
                          <span>
                            <MathText text={opt} cat={currentCard.cat} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Bottom Controls (Card Mode only) */}
        {deck.length > 0 && !finished && viewMode === 'card' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-3">
            <button
              type="button"
              disabled={index === 0}
              onClick={goPrev}
              className="btn-secondary disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              আগেরটি
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMarkReview}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-warn-line bg-warn-bg px-3.5 text-xs font-bold text-warn hover:brightness-95 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                আবার দেখবো
              </button>
              <button
                type="button"
                onClick={handleMarkKnown}
                className="btn-primary h-9 px-3.5 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                মনে আছে
              </button>
            </div>

            <button
              type="button"
              onClick={goNext}
              className="btn-secondary h-9 px-3 text-xs"
            >
              পরেরটি
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalUi, document.body) : modalUi;
};
