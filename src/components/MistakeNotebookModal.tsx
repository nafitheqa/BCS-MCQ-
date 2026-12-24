import React, { useMemo } from 'react';
import { BookOpenCheck, Check, Play, Trash2, X } from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { toBanglaDigits } from '../lib/bangladesh';
import { MathText } from './MathText';
import type { Question } from '../types';

interface MistakeNotebookModalProps {
  open: boolean;
  onClose: () => void;
  mistakeIds: string[];
  questions: Question[];
  onStartRevision: (items: Question[]) => void;
  onRemoveMistake: (id: string) => void;
  onClearAll: () => void;
}

export const MistakeNotebookModal: React.FC<MistakeNotebookModalProps> = ({
  open,
  onClose,
  mistakeIds,
  questions,
  onStartRevision,
  onRemoveMistake,
  onClearAll,
}) => {
  const mistakeQuestions = useMemo(() => {
    if (!open || !mistakeIds.length) return [];
    const byId = new Map(questions.map((q) => [q.id, q]));
    return mistakeIds
      .map((id) => byId.get(id))
      .filter((q): q is Question => Boolean(q));
  }, [open, mistakeIds, questions]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="ভুল খাতা"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
        <div className="hero-surface flex items-center justify-between gap-3 px-5 py-4 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              <BookOpenCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold leading-tight">
                ভুল খাতা (Mistake Notebook)
              </h3>
              <p className="text-xs text-white/80 tabular-nums">
                {toBanglaDigits(mistakeQuestions.length)}টি ভুল প্রশ্ন রিভিশনের জন্য জমা আছে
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {mistakeQuestions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong bg-canvas/50 p-10 text-center">
              <p className="text-sm font-semibold text-ink">
                আপনার ভুল খাতা এখন ফাঁকা
              </p>
              <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                অনুশীলন বা মডেল টেস্টে যে প্রশ্নগুলো ভুল হবে, সেগুলো স্বয়ংক্রিয়ভাবে এখানে জমা হবে।
              </p>
            </div>
          ) : (
            mistakeQuestions.map((q, idx) => (
              <article
                key={q.id}
                className="rounded-xl border border-line bg-canvas/55 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-ink-muted min-w-0">
                    <span className="tabular-nums text-ink-soft">#{toBanglaDigits(idx + 1)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-brass truncate">{q.cat}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveMistake(q.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-ok hover:bg-ok-bg transition-colors shrink-0 cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                    শিখেছি
                  </button>
                </div>

                <p className="text-[14.5px] font-semibold leading-relaxed text-ink whitespace-pre-wrap">
                  <MathText text={q.q} cat={q.cat} />
                </p>

                <div className="rounded-lg border border-ok-line bg-ok-bg px-3 py-2 text-xs font-semibold text-ok">
                  সঠিক উত্তর ({OPTION_LETTERS[q.ans]}): <MathText text={q.opts[q.ans] || ''} cat={q.cat} />
                </div>

                {q.exp && (
                  <p className="text-xs leading-relaxed text-ink-muted whitespace-pre-wrap">
                    <MathText text={q.exp} cat={q.cat} />
                  </p>
                )}
              </article>
            ))
          )}
        </div>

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
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartRevision(mistakeQuestions);
              }}
              className="btn-primary h-10 px-4 text-xs sm:text-sm"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              ভুল প্রশ্নে রিভিশন পরীক্ষা ({toBanglaDigits(mistakeQuestions.length)})
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
