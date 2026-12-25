import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Zap, Clock, Trophy, CheckCircle2, XCircle, X, Award, RotateCcw } from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { toBanglaDigits, formatScoreBn } from '../lib/bangladesh';
import { shuffleArray } from '../lib/parser';
import { MathText } from './MathText';
import type { Question } from '../types';

interface SpeedBlitzModalProps {
  open: boolean;
  onClose: () => void;
  questions: Question[];
  onToast: (msg: string) => void;
}

export const SpeedBlitzModal: React.FC<SpeedBlitzModalProps> = ({
  open,
  onClose,
  questions,
  onToast,
}) => {
  const [active, setActive] = useState(false);
  const [qs, setQs] = useState<Question[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(60);
  const [done, setDone] = useState(false);

  const activeQuestions = useMemo(() => {
    return questions.filter((q) => q.opts && q.opts.length >= 2 && q.ans >= 0 && q.ans < q.opts.length);
  }, [questions]);

  const startBlitz = () => {
    if (activeQuestions.length < 5) {
      onToast('স্পিড ব্লিটজ খেলার জন্য পর্যাপ্ত প্রশ্ন নেই।');
      return;
    }
    const selected = shuffleArray([...activeQuestions]).slice(0, 10);
    setQs(selected);
    setCurrentIndex(0);
    setPicks(new Array(selected.length).fill(-1));
    setTimeLeft(60);
    setDone(false);
    setActive(true);
  };

  useEffect(() => {
    if (!active || done) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setDone(true);
          onToast('সময় শেষ! স্পিড ব্লিটজ সমাপ্ত হয়েছে।');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [active, done, onToast]);

  const handlePick = (optionIdx: number) => {
    if (done) return;
    const updated = [...picks];
    updated[currentIndex] = optionIdx;
    setPicks(updated);

    if (currentIndex + 1 < qs.length) {
      setCurrentIndex((i) => i + 1);
    } else {
      setDone(true);
      onToast('অভিনন্দন! আপনি ১০টি প্রশ্নের উত্তর সম্পন্ন করেছেন।');
    }
  };

  if (!open) return null;

  const currentQ = qs[currentIndex];
  const pickedOpt = picks[currentIndex];

  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  if (done) {
    qs.forEach((q, idx) => {
      const p = picks[idx];
      if (p === -1) skippedCount++;
      else if (p === q.ans) correctCount++;
      else wrongCount++;
    });
  }

  const score = correctCount * 10 - wrongCount * 2 + Math.max(0, timeLeft);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#061811]/82 p-3 sm:p-5 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-enter flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-brass-line bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line bg-emerald-deep px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brass text-[#11221c]">
              <Zap className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold">স্পিড ব্লিটজ: ৬০ সেকেন্ড ১০ প্রশ্ন</h3>
              <p className="text-[11.5px] text-white/80">ঝটপট সঠিক উত্তর দিয়ে সর্বোচ্চ স্কোর গড়ুন!</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {!active ? (
            <div className="space-y-5 text-center py-6">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-brass-tint text-brass">
                <Clock className="h-8 w-8" />
              </div>
              <div className="space-y-2">
                <h4 className="text-lg font-bold text-ink">নিয়মাবলী</h4>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-ink-muted">
                  আপনার সামনে এলোমেলো ১০টি প্রশ্ন আসবে। সময় মাত্র **৬০ সেকেন্ড**। প্রতিটি সঠিক উত্তরে ১০ পয়েন্ট, ভুল উত্তরে ২ পয়েন্ট কাটা যাবে এবং বাঁচানো প্রতি সেকেন্ড ১ পয়েন্ট বোনাস যোগ হবে!
                </p>
              </div>
              <button
                type="button"
                onClick={startBlitz}
                className="btn-primary mx-auto h-11 px-8 text-sm font-bold shadow-lg"
              >
                <Zap className="h-4 w-4" />
                ব্লিটজ শুরু করুন
              </button>
            </div>
          ) : !done && currentQ ? (
            <div className="space-y-5">
              {/* Status Bar */}
              <div className="flex items-center justify-between rounded-xl border border-line bg-canvas px-4 py-2.5">
                <span className="font-mono text-xs font-bold text-emerald-deep">
                  প্রশ্ন {toBanglaDigits(currentIndex + 1)} / {toBanglaDigits(qs.length)}
                </span>
                <div
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-mono font-bold tabular-nums ${
                    timeLeft <= 15
                      ? 'border-bad-line bg-bad-bg text-bad animate-pulse'
                      : 'border-brass-line bg-brass-tint text-warn'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>{toBanglaDigits(timeLeft)} সেকেন্ড</span>
                </div>
              </div>

              {/* Question */}
              <h2 className="text-[17px] sm:text-[19px] font-semibold leading-relaxed text-ink">
                <MathText text={currentQ.q} cat={currentQ.cat} />
              </h2>

              {/* Options */}
              <div className="space-y-2.5">
                {currentQ.opts.map((opt, idx) => {
                  const selected = pickedOpt === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handlePick(idx)}
                      className={`flex w-full min-h-[50px] items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all ${
                        selected
                          ? 'border-emerald-brand bg-emerald-tint font-bold text-emerald-deep shadow-sm'
                          : 'border-line bg-surface text-ink hover:border-emerald-brand/50 hover:bg-emerald-tint/25'
                      }`}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-canvas text-xs font-bold text-ink-muted">
                        {OPTION_LETTERS[idx]}
                      </span>
                      <span className="flex-1 text-sm leading-snug">
                        <MathText text={opt} cat={currentQ.cat} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-6 text-center py-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-ok-bg text-ok">
                <Trophy className="h-8 w-8" />
              </div>
              <div>
                <h4 className="text-xl font-bold text-ink">স্পিড ব্লিটজ সম্পন্ন হয়েছে!</h4>
                <p className="mt-1 text-xs text-ink-muted">আপনার ঝটপট পারফরম্যান্সের সারাংশ</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-line bg-canvas p-3 text-center">
                  <div className="text-[11px] text-ink-muted">মোট স্কোর</div>
                  <div className="font-mono text-xl font-bold text-emerald-deep">{toBanglaDigits(score)}</div>
                </div>
                <div className="rounded-xl border border-line bg-canvas p-3 text-center">
                  <div className="text-[11px] text-ink-muted">সঠিক উত্তর</div>
                  <div className="font-mono text-xl font-bold text-ok">{toBanglaDigits(correctCount)}</div>
                </div>
                <div className="rounded-xl border border-line bg-canvas p-3 text-center">
                  <div className="text-[11px] text-ink-muted">ভুল উত্তর</div>
                  <div className="font-mono text-xl font-bold text-bad">{toBanglaDigits(wrongCount)}</div>
                </div>
                <div className="rounded-xl border border-line bg-canvas p-3 text-center">
                  <div className="text-[11px] text-ink-muted">অবশিষ্ট সময়</div>
                  <div className="font-mono text-xl font-bold text-warn">{toBanglaDigits(timeLeft)} সে.</div>
                </div>
              </div>

              <div className="flex justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={startBlitz}
                  className="btn-primary h-10 px-6 text-xs font-bold"
                >
                  <RotateCcw className="h-4 w-4" />
                  পুনরায় খেলুন
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary h-10 px-6 text-xs font-bold"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
