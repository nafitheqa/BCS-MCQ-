import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flag,
  Loader2,
  LogIn,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { MistakeReportType, ReportMistakeTarget } from '../types';

interface ReportMistakeModalProps {
  target: ReportMistakeTarget | null;
  user: User | null;
  username?: string;
  onClose: () => void;
  onOpenLogin: () => void;
  onSubmit: (input: {
    target: ReportMistakeTarget;
    mistakeType: MistakeReportType;
    comment: string;
  }) => Promise<void>;
}

const MISTAKE_TYPES: { id: MistakeReportType; label: string }[] = [
  { id: 'wrong_answer', label: 'উত্তর ভুল' },
  { id: 'typo', label: 'বানান ভুল' },
  { id: 'options', label: 'অপশন সমস্যা' },
  { id: 'explanation', label: 'ব্যাখ্যা অস্পষ্ট' },
  { id: 'other', label: 'অন্যান্য' },
];

const SOURCE_LABELS: Record<ReportMistakeTarget['source'], string> = {
  library: 'প্রশ্নব্যাংক',
  practice: 'অনুশীলন',
  exam: 'চলমান পরীক্ষা',
  review: 'ফলাফল রিভিউ',
};

/**
 * Intentionally receives ONLY ReportMistakeTarget (no answer index, no explanation)
 * so correct answers can NEVER be exposed or revealed during a live exam.
 */
export const ReportMistakeModal: React.FC<ReportMistakeModalProps> = ({
  target,
  user,
  username,
  onClose,
  onOpenLogin,
  onSubmit,
}) => {
  const [mistakeType, setMistakeType] = useState<MistakeReportType>('wrong_answer');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!target) return;
    const shortQ =
      target.questionText.length > 90
        ? `${target.questionText.slice(0, 90).trim()}…`
        : target.questionText.trim();
    const prefilled = `রেফারেন্স: ${target.questionRef}\nপ্রশ্ন: "${shortQ}"\n\nসমস্যার বিবরণ: `;
    setMistakeType('wrong_answer');
    setComment(prefilled.slice(0, 1500));
    setError('');
    setSubmitted(false);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, busy, onClose]);

  if (!target) return null;

  const isLiveExam = target.source === 'exam';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = comment.trim();
    if (clean.length < 5) {
      setError('ভুলের বিবরণ অন্তত ৫ অক্ষরের হতে হবে।');
      return;
    }
    if (clean.length > 1500) {
      setError('বিবরণ সর্বোচ্চ ১৫০০ অক্ষরের মধ্যে রাখুন।');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ target, mistakeType, comment: clean });
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'রিপোর্ট পাঠানো যায়নি। আবার চেষ্টা করুন।',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071610]/55 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-mistake-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="animate-modal-enter relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-16px_rgba(7,22,16,0.42)]">
        {/* Header */}
        <div className="hero-surface relative shrink-0 px-5 pt-4 pb-3.5 text-white">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/85 hover:bg-white/20 hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3 pr-9">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brass text-[#11221c] shadow">
              <Flag className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="report-mistake-title"
                className="text-base sm:text-lg font-bold text-white leading-snug"
              >
                প্রশ্নে ভুল রিপোর্ট করুন
              </h2>
              <p className="mt-0.5 text-[11.5px] text-white/80">
                {SOURCE_LABELS[target.source]} · অ্যাডমিন যাচাই করে সংশোধন করবেন
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Question Reference Box (NO answer / NO explanation) */}
          <div className="rounded-2xl border border-line bg-canvas/70 px-3.5 py-2.5 space-y-1 text-left">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <span className="font-bold text-emerald-deep">
                {target.questionRef}
              </span>
              <span className="font-medium text-brass">{target.questionCat}</span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed line-clamp-3 whitespace-pre-wrap">
              {target.questionText}
            </p>
          </div>

          {isLiveExam && (
            <div className="flex items-start gap-2 rounded-xl border border-brass-line bg-brass-tint px-3.5 py-2 text-[11.5px] text-[#6b4d12] leading-relaxed">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                চলমান পরীক্ষায় কোনো সঠিক উত্তর বা ব্যাখ্যা দেখানো হবে না। আপনার রিপোর্ট জমা হলে পরীক্ষা শেষ হওয়ার পর অ্যাডমিন যাচাই করবেন।
              </span>
            </div>
          )}

          {!user ? (
            <div className="rounded-2xl border border-dashed border-line bg-canvas/50 p-5 text-center space-y-3">
              <p className="text-sm font-semibold text-ink">
                রিপোর্ট জমা দিতে লগইন করুন
              </p>
              <p className="text-xs text-ink-muted leading-relaxed">
                ভুল তথ্য যাচাই ও স্প্যাম প্রতিরোধে লগইন করা প্রয়োজন। আপনার ইমেইল কোথাও দেখানো হবে না।
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLogin();
                }}
                className="btn-primary h-10 px-5 text-xs inline-flex items-center gap-2"
              >
                <LogIn className="h-4 w-4" />
                <span>লগইন / একাউন্ট খুলুন</span>
              </button>
            </div>
          ) : submitted ? (
            <div className="rounded-2xl border border-ok-line bg-ok-bg px-4 py-6 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-10 w-10 text-ok" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-ok">
                  আপনার রিপোর্ট সফলভাবে জমা হয়েছে!
                </p>
                <p className="text-xs text-ink-muted leading-relaxed">
                  অ্যাডমিন প্রশ্নটি যাচাই করে দ্রুত সমাধান করবেন। ধন্যবাদ।
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="btn-primary h-9 px-5 text-xs"
              >
                {isLiveExam ? 'পরীক্ষায় ফিরে যান' : 'ঠিক আছে'}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-muted">
                <span>
                  রিপোর্টকারী:{' '}
                  <strong className="text-ink">
                    {user.displayName && !user.displayName.includes('@')
                      ? user.displayName
                      : 'শিক্ষার্থী'}
                  </strong>
                  {username ? (
                    <span className="ml-1 font-semibold text-emerald-brand">
                      @{username}
                    </span>
                  ) : null}
                </span>
                <span className="text-ink-soft">ইমেইল গোপন থাকবে</span>
              </div>

              <div>
                <p className="text-xs font-semibold text-ink-muted mb-1.5">
                  ভুলের ধরন
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {MISTAKE_TYPES.map((t) => {
                    const active = mistakeType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={busy}
                        onClick={() => setMistakeType(t.id)}
                        className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer text-center ${
                          active
                            ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                            : 'border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="mistake-report-comment"
                    className="text-xs font-semibold text-ink-muted"
                  >
                    মন্তব্য / ভুলের বিবরণ
                  </label>
                  <span className="text-[11px] text-ink-soft tabular-nums">
                    {comment.length}/1500
                  </span>
                </div>
                <textarea
                  id="mistake-report-comment"
                  rows={5}
                  maxLength={1500}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="কোন অংশে ভুল আছে এবং সঠিক তথ্য কী হওয়া উচিত লিখুন…"
                  className="w-full rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink leading-relaxed focus:border-emerald-brand focus:outline-none resize-y"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2 text-xs font-medium text-bad">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink-muted hover:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={busy || comment.trim().length < 5}
                  className="btn-primary h-9 px-5 text-xs disabled:opacity-55"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>পাঠানো হচ্ছে…</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>রিপোর্ট পাঠান</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
