import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  Play,
  RotateCcw,
  Trash2,
  X,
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

  const nowMs = open ? Date.now() : 0;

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

  useEffect(() => {
    if (!open) return;
    if (dueQuestions.length > 0) {
      setActiveTab('due');
    } else if (upcomingQuestions.length > 0) {
      setActiveTab('upcoming');
    } else {
      setActiveTab('all');
    }
  }, [open, dueQuestions.length, upcomingQuestions.length]);

  const visibleQuestions = useMemo(() => {
    if (activeTab === 'due') return dueQuestions;
    if (activeTab === 'upcoming') return upcomingQuestions;
    return mistakeQuestions;
  }, [activeTab, dueQuestions, upcomingQuestions, mistakeQuestions]);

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="ভুল খাতা ও স্মার্ট রিভিশন"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="hero-surface flex items-center justify-between gap-3 px-5 py-4 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              <BookOpenCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold leading-tight">
                ভুল খাতা ও স্মার্ট রিভিশন
              </h3>
              <p className="text-xs text-white/80 tabular-nums">
                {dueQuestions.length > 0
                  ? `আজকের রিভিশন ${toBanglaDigits(dueQuestions.length)}টি · মোট জমা ${toBanglaDigits(mistakeQuestions.length)}টি`
                  : `${toBanglaDigits(mistakeQuestions.length)}টি প্রশ্ন ৩, ৭ ও ১৪ দিনের রিভিশন সূচিতে আছে`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Spaced Repetition Segment Bar */}
        {mistakeQuestions.length > 0 && (
          <div className="border-b border-line bg-surface-subtle/50 px-4 sm:px-5 py-2.5">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto overflow-y-hidden">
              <button
                type="button"
                onClick={() => setActiveTab('due')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  activeTab === 'due'
                    ? 'border-emerald-deep bg-emerald-deep text-white shadow-xs'
                    : 'border-line bg-surface text-ink-soft hover:text-ink'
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
                onClick={() => setActiveTab('upcoming')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  activeTab === 'upcoming'
                    ? 'border-emerald-deep bg-emerald-deep text-white shadow-xs'
                    : 'border-line bg-surface text-ink-soft hover:text-ink'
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
                onClick={() => setActiveTab('all')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  activeTab === 'all'
                    ? 'border-emerald-deep bg-emerald-deep text-white shadow-xs'
                    : 'border-line bg-surface text-ink-soft hover:text-ink'
                }`}
              >
                <span>সব প্রশ্ন</span>
                <span className="tabular-nums opacity-85">
                  ({toBanglaDigits(mistakeQuestions.length)})
                </span>
              </button>
            </div>
            <p className="mt-2 text-[11px] text-ink-muted">
              রিভিশন সূচি: ভুল প্রশ্ন প্রথমবার আজ, এরপর সঠিক হলে স্বয়ংক্রিয়ভাবে ৩ দিন, ৭ দিন ও ১৪ দিন পর সামনে আসবে।
            </p>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {mistakeQuestions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong bg-canvas/50 p-10 text-center">
              <p className="text-sm font-semibold text-ink">
                আপনার ভুল খাতা এখন ফাঁকা
              </p>
              <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                অনুশীলন বা মডেল টেস্টে যে প্রশ্নগুলো ভুল হবে, সেগুলো স্বয়ংক্রিয়ভাবে এখানে ৩, ৭ ও ১৪ দিনের স্মার্ট রিভিশন সূচিতে জমা হবে।
              </p>
            </div>
          ) : visibleQuestions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong bg-canvas/50 p-8 text-center space-y-2.5">
              <CheckCircle2 className="mx-auto h-7 w-7 text-ok" />
              <p className="text-sm font-bold text-ink">
                {activeTab === 'due'
                  ? 'আজকের সব রিভিশন সম্পন্ন হয়েছে'
                  : 'পরবর্তী সূচিতে এখনো কোনো প্রশ্ন নেই'}
              </p>
              <p className="text-xs text-ink-muted leading-relaxed">
                {activeTab === 'due' && upcomingQuestions.length > 0
                  ? `${toBanglaDigits(upcomingQuestions.length)}টি প্রশ্ন পরবর্তী ৩/৭/১৪ দিনের সূচিতে অপেক্ষমাণ আছে। চাইলে "পরবর্তী সূচি" বা "সব প্রশ্ন" ট্যাব থেকে এখনই ঝালিয়ে নিতে পারেন।`
                  : 'যে প্রশ্নগুলো আজ রিভিশন করবেন, সেগুলো পরবর্তী ৩ ও ৭ দিনের সূচিতে চলে যাবে।'}
              </p>
            </div>
          ) : (
            visibleQuestions.map((q, idx) => {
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
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    due
                      ? 'border-brass-line bg-canvas/70'
                      : 'border-line bg-canvas/45'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 text-ink-muted min-w-0">
                      <span className="tabular-nums text-ink-soft font-semibold">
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

                    <div className="flex items-center gap-1.5 shrink-0">
                      {due && (
                        <button
                          type="button"
                          onClick={() => onAdvanceMistake(q.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-brand/35 bg-emerald-tint/60 px-2.5 py-1 text-[11px] font-bold text-emerald-deep hover:bg-emerald-tint transition-colors cursor-pointer whitespace-nowrap"
                          title={
                            nextStepDays
                              ? `সঠিক মনে আছে — ${toBanglaDigits(nextStepDays)} দিন পর আবার আসবে`
                              : 'সম্পূর্ণ আয়ত্ত হয়েছে — তালিকা থেকে সরবে'
                          }
                        >
                          <Check className="h-3 w-3" />
                          {nextStepDays
                            ? `পেরেছি (${toBanglaDigits(nextStepDays)} দিন পর)`
                            : 'আয়ত্ত হয়েছে'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveMistake(q.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-ok hover:bg-ok-bg transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        <Check className="h-3 w-3" />
                        সরান
                      </button>
                    </div>
                  </div>

                  <p className="text-[14.5px] font-semibold leading-relaxed text-ink whitespace-pre-wrap">
                    <MathText text={q.q} cat={q.cat} />
                  </p>

                  <div className="rounded-lg border border-ok-line bg-ok-bg px-3 py-2 text-xs font-semibold text-ok">
                    সঠিক উত্তর ({OPTION_LETTERS[q.ans]}):{' '}
                    <MathText text={q.opts[q.ans] || ''} cat={q.cat} />
                  </div>

                  {q.exp && (
                    <p className="text-xs leading-relaxed text-ink-muted whitespace-pre-wrap">
                      <MathText text={q.exp} cat={q.cat} />
                    </p>
                  )}
                </article>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        {mistakeQuestions.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line bg-surface px-4 py-3.5 sm:px-5">
            <button
              type="button"
              onClick={onClearAll}
              className="btn-danger h-9 px-3 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              সব মুছুন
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
                    className="btn-secondary h-10 px-3.5 text-xs"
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
                <Play className="h-3.5 w-3.5 fill-current" />
                {dueQuestions.length > 0
                  ? `আজকের রিভিশন পরীক্ষা (${toBanglaDigits(dueQuestions.length)})`
                  : `সব প্রশ্নে রিভিশন (${toBanglaDigits(startTarget.length)})`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

