import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type {
  Contest,
  ContestAttempt,
  ContestQuestionPublic,
  ContestRegistration,
  ContestSubmitReason,
  ReportMistakeTarget,
} from '../types';
import {
  BN_OPTION_LABELS,
  buildContestLayout,
  formatDurationBn,
  formatScoreBn,
  getContestDurationMinutes,
  toBanglaDigits,
} from '../lib/bangladesh';
import {
  fetchContestExamBundle,
  recordTabWarning,
  saveContestAnswerInstant,
  startContestAttempt,
  submitContestAttempt,
} from '../lib/contestsApi';

interface ContestExamRunnerProps {
  contest: Contest;
  registration: ContestRegistration;
  existingAttempt: ContestAttempt | null;
  onFinished: (submitted: ContestAttempt) => void;
  onExit: () => void;
  onReportMistake?: (target: ReportMistakeTarget) => void;
  onToast: (msg: string) => void;
}

export const ContestExamRunner: React.FC<ContestExamRunnerProps> = ({
  contest,
  registration,
  existingAttempt,
  onFinished,
  onExit,
  onReportMistake,
  onToast,
}) => {
  const [agreed, setAgreed] = useState(Boolean(existingAttempt?.agreedToRules));
  const [attempt, setAttempt] = useState<ContestAttempt | null>(existingAttempt);
  const [questions, setQuestions] = useState<ContestQuestionPublic[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>(
    existingAttempt?.answers || {},
  );
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const durationMinutes = getContestDurationMinutes(contest);
  const getAttemptDeadlineMs = useCallback(
    (att?: ContestAttempt | null) => {
      if (att?.startedAtMs) {
        return Math.min(contest.endAtMs, att.startedAtMs + durationMinutes * 60_000);
      }
      return Math.min(contest.endAtMs, Date.now() + durationMinutes * 60_000);
    },
    [contest.endAtMs, durationMinutes],
  );
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.floor((getAttemptDeadlineMs(existingAttempt) - Date.now()) / 1000)),
  );
  const [warnings, setWarnings] = useState(existingAttempt?.tabWarnings || 0);
  const [warningModalOpen, setWarningModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [error, setError] = useState('');

  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  const warningsRef = useRef(warnings);
  const lastLeaveAtRef = useRef(0);

  answersRef.current = answers;
  warningsRef.current = warnings;

  const layout = useMemo(() => {
    if (questions.length === 0) return null;
    return buildContestLayout(
      contest.id,
      registration.uid,
      questions.map((q) => q.opts),
    );
  }, [contest.id, registration.uid, questions]);

  const doSubmit = useCallback(
    async (reason: ContestSubmitReason) => {
      if (submittedRef.current || !attempt) return;
      submittedRef.current = true;
      setSubmitting(true);
      setWarningModalOpen(false);
      setConfirmSubmit(false);
      try {
        await submitContestAttempt(
          contest.id,
          registration.uid,
          answersRef.current,
          reason,
          warningsRef.current,
        );
        const done: ContestAttempt = {
          ...attempt,
          answers: { ...answersRef.current },
          status: 'submitted',
          tabWarnings: warningsRef.current,
          submitReason: reason,
          submittedAtMs: Date.now(),
        };
        if (reason === 'auto_tab_leave') {
          onToast('দ্বিতীয়বার ট্যাব/অ্যাপ ত্যাগ করার কারণে পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হয়েছে।');
        } else if (reason === 'auto_timeout') {
          onToast('নির্ধারিত সময় শেষ হওয়ায় উত্তরপত্র স্বয়ংক্রিয়ভাবে জমা হয়েছে।');
        } else {
          onToast('আপনার উত্তরপত্র সফলভাবে জমা হয়েছে।');
        }
        onFinished(done);
      } catch (err) {
        submittedRef.current = false;
        setSubmitting(false);
        setError(err instanceof Error ? err.message : 'জমা দিতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
      }
    },
    [attempt, contest.id, registration.uid, onFinished, onToast],
  );

  // Resume automatically if already in progress
  useEffect(() => {
    if (existingAttempt?.status === 'in_progress' && questions.length === 0) {
      setLoading(true);
      fetchContestExamBundle(contest.id)
        .then((bundle) => setQuestions(bundle))
        .catch(() => setError('প্রশ্নপত্র লোড করা যায়নি।'))
        .finally(() => setLoading(false));
    }
  }, [contest.id, existingAttempt, questions.length]);

  // Countdown timer
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress') return;
    const deadlineMs = getAttemptDeadlineMs(attempt);
    const updateLeft = () => {
      const left = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 && !submittedRef.current) {
        void doSubmit('auto_timeout');
      }
    };
    updateLeft();
    const id = window.setInterval(updateLeft, 1000);
    return () => window.clearInterval(id);
  }, [attempt, getAttemptDeadlineMs, doSubmit]);

  // Anti-cheat tab / app leave detection: warn once, auto-submit on 2nd leave
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress' || questions.length === 0) return;

    const handleLeave = () => {
      if (submittedRef.current) return;
      const now = Date.now();
      if (now - lastLeaveAtRef.current < 1500) return; // Debounce blur+visibilitychange double-fire
      lastLeaveAtRef.current = now;

      const nextWarnings = warningsRef.current + 1;
      warningsRef.current = nextWarnings;
      setWarnings(nextWarnings);

      if (nextWarnings === 1) {
        setWarningModalOpen(true);
        void recordTabWarning(contest.id, registration.uid, 1);
      } else {
        void doSubmit('auto_tab_leave');
      }
    };

    const onVisibility = () => {
      if (document.hidden) handleLeave();
    };
    const onBlur = () => {
      // Ignore blur caused by clicking inside the same document/iframe
      window.setTimeout(() => {
        if (!document.hasFocus() && !submittedRef.current) {
          handleLeave();
        }
      }, 150);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
    };
  }, [attempt, contest.id, registration.uid, questions.length, doSubmit]);

  const handleStart = async () => {
    if (!agreed) return;
    if (Date.now() > contest.endAtMs) {
      setError('পরীক্ষার নির্ধারিত সময় শেষ হয়ে গেছে।');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [started, bundle] = await Promise.all([
        startContestAttempt(contest.id, registration),
        fetchContestExamBundle(contest.id),
      ]);
      if (bundle.length === 0) {
        throw new Error('প্রশ্নপত্র এখনো প্রস্তুত হয়নি।');
      }
      setAttempt(started);
      setAnswers(started.answers || {});
      setWarnings(started.tabWarnings || 0);
      setQuestions(bundle);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পরীক্ষা শুরু করা যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  const handlePick = async (origIdx: number, origOptIdx: number) => {
    if (!attempt || submittedRef.current) return;
    const key = String(origIdx);
    const next = { ...answers, [key]: origOptIdx };
    setAnswers(next);
    setSavingKey(key);
    try {
      await saveContestAnswerInstant(contest.id, registration.uid, next);
    } catch {
      onToast('উত্তর সেভ করতে নেটওয়ার্ক সমস্যা হচ্ছে — আবার চেষ্টা করুন।');
    } finally {
      setSavingKey((prev) => (prev === key ? null : prev));
    }
  };

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n: number) => toBanglaDigits(String(n).padStart(2, '0'));
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const answeredCount = Object.keys(answers).length;

  // Rules Gate before entering live exam
  if (!attempt || questions.length === 0) {
    const gateUi = (
      <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-[var(--color-canvas)] p-4">
        <div className="surface-card my-auto w-full max-w-lg overflow-hidden rounded-2xl">
          <div className="hero-surface px-5 py-4 text-white">
            <h2 className="text-lg font-bold">{contest.title}</h2>
            <p className="mt-0.5 text-xs text-white/80">
              রোল নম্বর: {toBanglaDigits(registration.roll)} • {registration.fullName}
            </p>
          </div>
          <div className="space-y-4 p-5 text-sm">
            <div className="rounded-xl border border-[var(--color-warn-line)] bg-[var(--color-warn-bg)] p-3.5 text-xs leading-relaxed text-[var(--color-warn)]">
              <div className="mb-1.5 flex items-center gap-1.5 text-sm font-bold">
                <ShieldAlert className="h-4 w-4" />
                গুরুত্বপূর্ণ পরীক্ষার নিয়মাবলি
              </div>
              <ul className="list-disc space-y-1 pl-4">
                <li>একজন পরীক্ষার্থী মাত্র একবার অংশগ্রহণ করতে পারবেন।</li>
                <li>পরীক্ষার নির্ধারিত সময়: <strong>{formatDurationBn(durationMinutes)}</strong> ({toBanglaDigits(contest.questionCount)}টি প্রশ্ন)।</li>
                <li>প্রতিটি প্রশ্নের মান {formatScoreBn(contest.marksPerQuestion)} ও ভুল উত্তরে কাটা যাবে {formatScoreBn(contest.negativeMark)} নম্বর।</li>
                <li>প্রতিটি উত্তর ক্লিক করার সাথে সাথে স্বয়ংক্রিয়ভাবে সংরক্ষিত হবে।</li>
                <li>
                  <strong>পরীক্ষা চলাকালীন ট্যাব বা অ্যাপ ত্যাগ করলে প্রথমবার সতর্কবার্তা পাবেন; দ্বিতীয়বার ত্যাগ করলে পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হয়ে যাবে।</strong>
                </li>
                <li>সঠিক উত্তর ও অন্যদের স্কোর ফলাফল প্রকাশের আগ পর্যন্ত গোপন থাকবে।</li>
              </ul>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-3 text-xs font-semibold text-[var(--color-ink)]">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--color-emerald-brand)]"
              />
              <span>আমি উপরোক্ত সকল নিয়মাবলি পড়েছি এবং মেনে পরীক্ষা দিতে সম্মত (I agree)।</span>
            </label>

            {error && (
              <p className="rounded-lg bg-[var(--color-bad-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-bad)]">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={onExit} className="btn-secondary">
                ফিরে যান
              </button>
              <button
                type="button"
                disabled={!agreed || loading}
                onClick={() => void handleStart()}
                className="btn-primary"
              >
                {loading ? 'শুরু হচ্ছে...' : 'পরীক্ষা শুরু করুন'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
    return typeof document !== 'undefined' ? createPortal(gateUi, document.body) : gateUi;
  }

  const examUi = (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[var(--color-canvas)]">
      {/* Sticky Exam Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--color-line)] bg-surface/95 px-3 py-2.5 shadow-sm backdrop-blur sm:px-5">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-[var(--color-ink)]">
              {contest.title}
            </div>
            <div className="text-[11px] text-[var(--color-ink-muted)]">
              রোল: {toBanglaDigits(attempt.roll)} • সেট: {attempt.setCode} • উত্তর: {toBanglaDigits(answeredCount)}/{toBanglaDigits(questions.length)}
              {savingKey ? ' • সেভ হচ্ছে...' : ' • সংরক্ষিত ✓'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${
                remainingSec < 120
                  ? 'bg-[var(--color-bad-bg)] text-[var(--color-bad)]'
                  : 'bg-[var(--color-emerald-tint)] text-[var(--color-emerald-deep)]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {formatTimer(remainingSec)}
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              disabled={submitting}
              className="btn-primary"
            >
              <Send className="h-3.5 w-3.5" />
              জমা দিন
            </button>
          </div>
        </div>
      </header>

      {/* Warning banner if already warned once */}
      {warnings > 0 && (
        <div className="bg-[var(--color-bad)] px-3 py-1.5 text-center text-xs font-bold text-white">
          সতর্কতা ({toBanglaDigits(warnings)}/১): পুনরায় ট্যাব বা অ্যাপ ত্যাগ করলে পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হয়ে যাবে!
        </div>
      )}

      {/* Question List */}
      <main className="flex-1 overflow-y-auto px-3 py-4 sm:px-5">
        <div className="mx-auto max-w-3xl space-y-3.5 pb-16">
          {error && (
            <div className="rounded-xl bg-[var(--color-bad-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--color-bad)]">
              {error}
            </div>
          )}

          {layout?.questionOrder.map((origIdx, dispIdx) => {
            const q = questions[origIdx];
            if (!q) return null;
            const optPerm = layout.optionOrders[dispIdx] || q.opts.map((_, i) => i);
            const pickedOrigOpt = answers[String(origIdx)];
            return (
              <div
                key={origIdx}
                className="surface-card rounded-2xl p-4 sm:p-5"
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="text-[14.5px] font-bold leading-snug text-[var(--color-ink)]">
                    <span className="mr-1.5 text-[var(--color-emerald-deep)]">
                      {toBanglaDigits(dispIdx + 1)}.
                    </span>
                    {q.q}
                  </div>
                  <span className="shrink-0 rounded-md bg-[var(--color-surface-subtle)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                    {q.cat}
                  </span>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {optPerm.map((origOptIdx, dispOptIdx) => {
                    const selected = pickedOrigOpt === origOptIdx;
                    return (
                      <button
                        key={dispOptIdx}
                        type="button"
                        onClick={() => void handlePick(origIdx, origOptIdx)}
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                          selected
                            ? 'border-[var(--color-emerald-brand)] bg-[var(--color-emerald-tint)] font-bold text-[var(--color-emerald-deep)] shadow-sm'
                            : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-line-strong)] hover:bg-[var(--color-canvas)]'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                            selected
                              ? 'border-[var(--color-emerald-brand)] bg-[var(--color-emerald-brand)] text-white'
                              : 'border-[var(--color-line-strong)] text-[var(--color-ink-muted)]'
                          }`}
                        >
                          {BN_OPTION_LABELS[dispOptIdx]}
                        </span>
                        <span className="leading-snug">{q.opts[origOptIdx]}</span>
                      </button>
                    );
                  })}
                </div>

                {onReportMistake && (
                  <div className="mt-2.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        onReportMistake({
                          questionId: `${contest.id}_q${origIdx}`,
                          questionCat: q.cat,
                          questionText: q.q,
                          questionRef: `${contest.title} — প্রশ্ন #${toBanglaDigits(dispIdx + 1)}`,
                          source: 'exam',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-subtle)] hover:text-[var(--color-warn)]"
                    >
                      <Flag className="h-3 w-3" />
                      ভুল রিপোর্ট
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>

      {/* First Tab-Leave Warning Modal */}
      {warningModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="surface-card w-full max-w-sm rounded-2xl p-5 text-center">
            <AlertTriangle className="mx-auto mb-2 h-11 w-11 text-[var(--color-warn)]" />
            <h3 className="text-base font-bold text-[var(--color-ink)]">
              চূড়ান্ত সতর্কবার্তা!
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-ink-muted)]">
              আপনি পরীক্ষা চলাকালীন ট্যাব বা অ্যাপ ত্যাগ করেছেন। পুনরায় এটি করলে আপনার এখন পর্যন্ত দেওয়া উত্তরসহ পরীক্ষাটি স্বয়ংক্রিয়ভাবে জমা হয়ে যাবে।
            </p>
            <button
              type="button"
              onClick={() => setWarningModalOpen(false)}
              className="btn-primary mt-4 w-full justify-center"
            >
              বুঝেছি, পরীক্ষায় ফিরে যান
            </button>
          </div>
        </div>
      )}

      {/* Confirm Manual Submit */}
      {confirmSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="surface-card w-full max-w-sm rounded-2xl p-5 text-center">
            <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-[var(--color-emerald-brand)]" />
            <h3 className="text-base font-bold text-[var(--color-ink)]">
              উত্তরপত্র জমা দিতে চান?
            </h3>
            <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
              আপনি {toBanglaDigits(questions.length)}টি প্রশ্নের মধ্যে{' '}
              <strong>{toBanglaDigits(answeredCount)}টি</strong> উত্তর দিয়েছেন। জমা দেওয়ার পর আর পরিবর্তন করা যাবে না।
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmSubmit(false)}
                className="btn-secondary"
              >
                ফিরে যান
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void doSubmit('manual')}
                className="btn-primary"
              >
                {submitting ? 'জমা হচ্ছে...' : 'হ্যাঁ, জমা দিন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(examUi, document.body) : examUi;
};
