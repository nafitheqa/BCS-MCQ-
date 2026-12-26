import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpenCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { toBanglaDigits } from '../lib/bangladesh';
import {
  formatMistakeNextReviewBn,
  getMistakeDaysUntil,
  getNextStepDaysAfterPass,
  isMistakeDue,
  type MistakeSrsMap,
} from '../lib/studyTools';
import { MathText } from './MathText';
import type { Question } from '../types';

type MistakeTab = 'due' | 'upcoming' | 'all';

const PAGE_STEP = 20;

interface MistakeNotebookModalProps {
  open: boolean;
  onClose: () => void;
  mistakeIds: string[];
  mistakeSrs: MistakeSrsMap;
  questions: Question[];
  onStartRevision: (items: Question[], isDueRevision?: boolean) => void;
  onAdvanceMistake: (id: string) => void;
  onRemoveMistake: (id: string) => void;
  onClearAll: () => void;
}

export const MistakeNotebookModal: React.FC<MistakeNotebookModalProps> = ({
  open,
  onClose,
  mistakeIds,
  mistakeSrs,
  questions,
  onStartRevision,
  onAdvanceMistake,
  onRemoveMistake,
  onClearAll,
}) => {
  const [activeTab, setActiveTab] = useState<MistakeTab>('due');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
  const wasOpenRef = useRef(false);

  const nowMs = useMemo(() => (open ? Date.now() : 0), [open]);

  // Close cleanly on Escape key
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const mistakeQuestions = useMemo(() => {
    if (!open || !mistakeIds.length) return [];
    const byId = new Map(questions.map((q) => [q.id, q]));
    return mistakeIds
      .map((id) => byId.get(id))
      .filter((q): q is Question => Boolean(q));
  }, [open, mistakeIds, questions]);

  const dueQuestions = useMemo(
    () => mistakeQuestions.filter((q) => isMistakeDue(mistakeSrs[q.id], nowMs)),
    [mistakeQuestions, mistakeSrs, nowMs],
  );

  const upcomingQuestions = useMemo(
    () =>
      mistakeQuestions
        .filter((q) => !isMistakeDue(mistakeSrs[q.id], nowMs))
        .sort(
          (a, b) =>
            (mistakeSrs[a.id]?.nextReviewAt ?? 0) -
            (mistakeSrs[b.id]?.nextReviewAt ?? 0),
        ),
    [mistakeQuestions, mistakeSrs, nowMs],
  );

  // Pick initial tab & scroll to top ONLY when opening (never jump tabs while user interacts)
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      if (dueQuestions.length > 0) {
        setActiveTab('due');
      } else if (upcomingQuestions.length > 0) {
        setActiveTab('upcoming');
      } else {
        setActiveTab('all');
      }
      setVisibleLimit(PAGE_STEP);
      window.scrollTo({ top: 0 });
    }
    wasOpenRef.current = open;
  }, [open, dueQuestions.length, upcomingQuestions.length]);

  const handleTabChange = (tab: MistakeTab) => {
    setActiveTab(tab);
    setVisibleLimit(PAGE_STEP);
    window.scrollTo({ top: 0 });
  };

  const visibleQuestions = useMemo(() => {
    if (activeTab === 'due') return dueQuestions;
    if (activeTab === 'upcoming') return upcomingQuestions;
    return mistakeQuestions;
  }, [activeTab, dueQuestions, upcomingQuestions, mistakeQuestions]);

  const renderedQuestions = useMemo(
    () => visibleQuestions.slice(0, visibleLimit),
    [visibleQuestions, visibleLimit],
  );

  const remainingCount = Math.max(0, visibleQuestions.length - renderedQuestions.length);

  if (!open) return null;

  const startTarget =
    activeTab === 'due' && dueQuestions.length > 0
      ? dueQuestions
      : dueQuestions.length > 0
        ? dueQuestions
        : visibleQuestions.length > 0
          ? visibleQuestions
          : mistakeQuestions;

  const isStartingDue =
    activeTab === 'due' ? dueQuestions.length > 0 : dueQuestions.length > 0;

  return (
    <div className="space-y-4 pb-8">
      {/* Full-Page Header */}
      <section className="editorial-banner relative overflow-hidden rounded-3xl p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-emerald-brand/10 dark:bg-emerald-brand/15"
        />
        <div className="relative flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="ফিরে যান"
              className="editorial-back-btn mt-0.5"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-bad">
                <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                <span>স্মার্ট স্পেসড রিভিশন</span>
              </div>
              <h1 className="mt-0.5 inline-block text-xl sm:text-2xl font-bold text-emerald-deep dark:text-ink leading-snug">
                ভুল খাতা ও স্মার্ট রিভিশন
                <span className="editorial-underline" />
              </h1>
              <p className="mt-1 text-[13px] text-ink-muted leading-relaxed tabular-nums">
                {dueQuestions.length > 0
                  ? `আজকের রিভিশন ${toBanglaDigits(dueQuestions.length)}টি · মোট জমা ${toBanglaDigits(mistakeQuestions.length)}টি`
                  : mistakeQuestions.length > 0
                    ? `${toBanglaDigits(mistakeQuestions.length)}টি প্রশ্ন ৩, ৭ ও ১৪ দিনের রিভিশন সূচিতে আছে`
                    : 'অনুশীলন বা মডেল টেস্টের ভুল প্রশ্নগুলো এখানে স্বয়ংক্রিয়ভাবে জমা হবে'}
              </p>
            </div>
          </div>

          {mistakeQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartRevision(startTarget, isStartingDue);
              }}
              className="btn-primary h-10 rounded-full px-5 text-sm whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {dueQuestions.length > 0
                  ? `রিভিশন শুরু (${toBanglaDigits(dueQuestions.length)})`
                  : `সব প্রশ্নে পরীক্ষা (${toBanglaDigits(startTarget.length)})`}
              </span>
            </button>
          )}
        </div>

        {/* Spaced Repetition Segment Bar */}
        {mistakeQuestions.length > 0 && (
          <div className="relative mt-4 pt-4 border-t border-emerald-brand/15 space-y-2.5">
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => handleTabChange('due')}
                className={`inline-flex shrink-0 min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'due'
                    ? 'hero-surface border-emerald-deep text-white shadow-xs'
                    : 'border-brass-line/80 bg-brass-tint/55 text-ink hover:border-emerald-brand/50 hover:bg-surface dark:bg-brass/12 dark:border-brass/30'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>আজকের রিভিশন</span>
                <span className="tabular-nums opacity-85">
                  ({toBanglaDigits(dueQuestions.length)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('upcoming')}
                className={`inline-flex shrink-0 min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'upcoming'
                    ? 'hero-surface border-emerald-deep text-white shadow-xs'
                    : 'border-brass-line/80 bg-brass-tint/55 text-ink hover:border-emerald-brand/50 hover:bg-surface dark:bg-brass/12 dark:border-brass/30'
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                <span>পরবর্তী সূচি</span>
                <span className="tabular-nums opacity-85">
                  ({toBanglaDigits(upcomingQuestions.length)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange('all')}
                className={`inline-flex shrink-0 min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  activeTab === 'all'
                    ? 'hero-surface border-emerald-deep text-white shadow-xs'
                    : 'border-brass-line/80 bg-brass-tint/55 text-ink hover:border-emerald-brand/50 hover:bg-surface dark:bg-brass/12 dark:border-brass/30'
                }`}
              >
                <span>সব প্রশ্ন</span>
                <span className="tabular-nums opacity-85">
                  ({toBanglaDigits(mistakeQuestions.length)})
                </span>
              </button>
            </div>
            <p className="text-[12.5px] text-ink-muted leading-relaxed">
              রিভিশন সূচি: ভুল প্রশ্ন প্রথমবার আজ, এরপর সঠিক হলে স্বয়ংক্রিয়ভাবে ৩ দিন, ৭ দিন ও ১৪ দিন পর সামনে আসবে।
            </p>
          </div>
        )}
      </section>

      {/* Native Full-Page Question List (zero nested scroll box) */}
      {mistakeQuestions.length === 0 ? (
        <section className="editorial-banner rounded-3xl p-10 text-center space-y-2.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-emerald-brand border border-emerald-brand/20 shadow-xs">
            <BookOpenCheck className="h-6 w-6" />
          </div>
          <p className="text-base font-bold text-emerald-deep dark:text-ink">
            আপনার ভুল খাতা এখন ফাঁকা
          </p>
          <p className="mt-1 text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
            অনুশীলন বা মডেল টেস্টে যে প্রশ্নগুলো ভুল হবে, সেগুলো স্বয়ংক্রিয়ভাবে এখানে ৩, ৭ ও ১৪ দিনের স্মার্ট রিভিশন সূচিতে জমা হবে।
          </p>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary mt-4 h-10 rounded-full px-5 text-sm mx-auto"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>ফিরে যান</span>
          </button>
        </section>
      ) : visibleQuestions.length === 0 ? (
        <section className="surface-card rounded-2xl border border-dashed border-line-strong bg-surface p-10 text-center space-y-2.5">
          <CheckCircle2 className="mx-auto h-8 w-8 text-ok" />
          <p className="text-base font-bold text-ink">
            {activeTab === 'due'
              ? 'আজকের সব রিভিশন সম্পন্ন হয়েছে'
              : 'পরবর্তী সূচিতে এখনো কোনো প্রশ্ন নেই'}
          </p>
          <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
            {activeTab === 'due' && upcomingQuestions.length > 0
              ? `${toBanglaDigits(upcomingQuestions.length)}টি প্রশ্ন পরবর্তী ৩/৭/১৪ দিনের সূচিতে অপেক্ষমাণ আছে। চাইলে "পরবর্তী সূচি" বা "সব প্রশ্ন" ট্যাব থেকে এখনই ঝালিয়ে নিতে পারেন।`
              : 'যে প্রশ্নগুলো আজ রিভিশন করবেন, সেগুলো পরবর্তী ৩ ও ৭ দিনের সূচিতে চলে যাবে।'}
          </p>
        </section>
      ) : (
        <section className="space-y-3.5">
          {renderedQuestions.map((q, idx) => {
            const entry = mistakeSrs[q.id];
            const due = isMistakeDue(entry, nowMs);
            const boxStep = (entry?.box ?? 0) + 1;
            const scheduleLabel = due
              ? 'আজকের রিভিশন'
              : toBanglaDigits(formatMistakeNextReviewBn(entry, nowMs));
            const daysUntil = getMistakeDaysUntil(entry, nowMs);
            const nextStepDays = getNextStepDaysAfterPass(entry);

            return (
              <article
                key={q.id}
                className={`surface-card rounded-2xl border bg-surface p-4 sm:p-5 space-y-3.5 ${
                  due ? 'border-brass-line' : 'border-line'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] sm:text-[13px] text-ink-muted min-w-0">
                    <span className="tabular-nums text-ink font-bold">
                      #{toBanglaDigits(idx + 1)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-brass truncate">
                      {q.cat}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        due ? 'text-warn' : 'text-emerald-brand'
                      }`}
                    >
                      {due
                        ? `আজ রিভিশন (ধাপ ${toBanglaDigits(boxStep)}/৪)`
                        : daysUntil > 0
                          ? `${scheduleLabel} (ধাপ ${toBanglaDigits(boxStep)}/৪)`
                          : scheduleLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {due && (
                      <button
                        type="button"
                        onClick={() => onAdvanceMistake(q.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-brand/35 bg-emerald-tint/65 px-3 text-xs font-bold text-emerald-deep hover:bg-emerald-tint transition-colors cursor-pointer whitespace-nowrap"
                        title={
                          nextStepDays
                            ? `সঠিক মনে আছে — ${toBanglaDigits(nextStepDays)} দিন পর আবার আসবে`
                            : 'সম্পূর্ণ আয়ত্ত হয়েছে — তালিকা থেকে সরবে'
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>
                          {nextStepDays
                            ? `পেরেছি (${toBanglaDigits(nextStepDays)} দিন পর)`
                            : 'আয়ত্ত হয়েছে'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveMistake(q.id)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-ok-line/60 px-2.5 text-xs font-semibold text-ok hover:bg-ok-bg transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>সরান</span>
                    </button>
                  </div>
                </div>

                <p className="text-[16px] sm:text-[17.5px] font-bold leading-[1.68] text-ink whitespace-pre-wrap">
                  <MathText text={q.q} cat={q.cat} />
                </p>

                <div className="rounded-xl border border-ok-line bg-ok-bg px-3.5 py-2.5 text-[14px] sm:text-[15px] font-semibold leading-[1.6] text-ok">
                  সঠিক উত্তর ({OPTION_LETTERS[q.ans]}):{' '}
                  <MathText text={q.opts[q.ans] || ''} cat={q.cat} />
                </div>

                {q.exp && (
                  <p className="text-[14px] sm:text-[15px] leading-[1.72] text-ink-soft whitespace-pre-wrap">
                    <MathText text={q.exp} cat={q.cat} />
                  </p>
                )}
              </article>
            );
          })}

          {remainingCount > 0 && (
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + PAGE_STEP)}
              className="btn-secondary w-full h-11 text-sm font-bold"
            >
              <ChevronDown className="h-4 w-4" />
              <span>
                আরও {toBanglaDigits(Math.min(PAGE_STEP, remainingCount))}টি প্রশ্ন দেখুন
                {' '}(বাকি {toBanglaDigits(remainingCount)}টি)
              </span>
            </button>
          )}
        </section>
      )}

      {/* Bottom Actions */}
      {mistakeQuestions.length > 0 && (
        <section className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 sm:px-5">
          <button
            type="button"
            onClick={onClearAll}
            className="btn-danger h-10 px-3.5 text-xs sm:text-sm"
          >
            <Trash2 className="h-4 w-4" />
            <span>সব মুছুন</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {dueQuestions.length > 0 &&
              mistakeQuestions.length > dueQuestions.length && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartRevision(mistakeQuestions, false);
                  }}
                  className="btn-secondary h-10 px-4 text-xs sm:text-sm"
                >
                  সব ({toBanglaDigits(mistakeQuestions.length)})
                </button>
              )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onStartRevision(startTarget, isStartingDue);
              }}
              className="btn-primary h-10 px-4 text-xs sm:text-sm"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {dueQuestions.length > 0
                  ? `আজকের রিভিশন পরীক্ষা (${toBanglaDigits(dueQuestions.length)})`
                  : `সব প্রশ্নে রিভিশন (${toBanglaDigits(startTarget.length)})`}
              </span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
};

