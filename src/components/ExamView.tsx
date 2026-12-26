import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Bookmark,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Flag,
  ImageDown,
  Loader2,
  MinusCircle,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  Swords,
  Timer,
  X,
  XCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { formatScoreBn, PUBLIC_SITE_URL, toBanglaDigits } from '../lib/bangladesh';
import {
  downloadExamResultCardBlob,
  renderExamResultCardAsset,
} from '../lib/examResultCard';
import {
  cleanExplanationText,
  countCategories,
  formatDuration,
  stableQuestionId,
} from '../lib/parser';
import {
  buildReadyModelTestSets,
  loadReadyTestShuffleSeed,
  saveReadyTestShuffleSeed,
  type ReadyModelTestSet,
  type ReadyTestCompletion,
} from '../lib/bcsFeatures';
import { buildChallengeShareUrl, type ChallengePayload } from '../lib/studyTools';
import { buildChallengeRoomUrl, type LiveChallenge } from '../lib/challengesApi';
import { CelebrationBurst } from './CelebrationBurst';
import { MathText } from './MathText';
import { SocialShareModal, type SocialSharePayload } from './SocialShareModal';
import type {
  ActiveSession,
  ExamSetup,
  Question,
  ReportMistakeTarget,
} from '../types';

interface ExamViewProps {
  questions: Question[];
  setup: ExamSetup;
  onSetupChange: (next: ExamSetup) => void;
  session: ActiveSession | null;
  timeLeft: number;
  onStartSession: (customQuestions?: Question[]) => void;
  onPickOption: (optionIdx: number) => void;
  onToggleFlag: () => void;
  onNavigate: (index: number) => void;
  onToggleExp: () => void;
  onFinishSession: () => void;
  onQuitSession: () => void;
  onResetToSetup: () => void;
  onRetryMissed: () => void;
  onGoLibrary: () => void;
  onReportMistake?: (target: ReportMistakeTarget) => void;
  bookmarkedIds?: string[];
  onToggleBookmark?: (id: string) => void;
  onStartBookmarkExam?: (mode: 'practice' | 'exam') => void;
  mistakeCount?: number;
  dueMistakeCount?: number;
  onOpenMistakeNotebook?: () => void;
  onOpenChallengeModal?: () => void;
  activeChallenge?: ChallengePayload | null;
  activeRoom?: LiveChallenge | null;
  onOpenScorecard?: (roomId: string, room?: LiveChallenge) => void;
  onClearActiveChallenge?: () => void;
  creatorName?: string;
  onToast?: (msg: string) => void;
  onStartBcs200Mock?: () => void;
  onOpenSyllabus?: () => void;
  readyCompletions?: Record<string, ReadyTestCompletion>;
  onStartReadyModelTest?: (set: ReadyModelTestSet, mode: 'practice' | 'exam') => void;
}

type ReviewFilter = 'all' | 'wrong' | 'skipped' | 'correct';

export const ExamView: React.FC<ExamViewProps> = ({
  questions,
  setup,
  onSetupChange,
  session,
  timeLeft,
  onStartSession,
  onPickOption,
  onToggleFlag,
  onNavigate,
  onToggleExp,
  onFinishSession,
  onQuitSession,
  onResetToSetup,
  onRetryMissed,
  onGoLibrary,
  onReportMistake,
  bookmarkedIds = [],
  onToggleBookmark,
  onStartBookmarkExam,
  mistakeCount = 0,
  dueMistakeCount = 0,
  onOpenMistakeNotebook,
  onOpenChallengeModal,
  activeChallenge,
  activeRoom,
  onOpenScorecard,
  onClearActiveChallenge,
  creatorName = 'বন্ধু',
  onToast,
  onStartBcs200Mock,
  onOpenSyllabus,
  readyCompletions = {},
  onStartReadyModelTest,
}) => {
  const [readyShuffleSeed, setReadyShuffleSeed] = useState<number>(() =>
    loadReadyTestShuffleSeed(),
  );
  const readyModelTests = useMemo(
    () => buildReadyModelTestSets(questions, readyShuffleSeed),
    [questions, readyShuffleSeed],
  );
  const [setupError, setSetupError] = useState('');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [openReviewExp, setOpenReviewExp] = useState<Record<string, boolean>>({});
  const [celebrate, setCelebrate] = useState(false);
  const [savingCard, setSavingCard] = useState(false);
  const [cardPreview, setCardPreview] = useState<{
    url: string;
    blob: Blob;
    filename: string;
  } | null>(null);
  const [shareModalPayload, setShareModalPayload] = useState<SocialSharePayload | null>(null);
  const bookmarkedSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );

  // Selected pool size
  const poolCount = useMemo(() => {
    const selectedSet = new Set(setup.cats);
    return questions.filter((q) => selectedSet.has(q.cat)).length;
  }, [questions, setup.cats]);

  useEffect(() => {
    if (!session) setSetupError('');
  }, [session]);

  useEffect(() => {
    if (session?.done) {
      setReviewFilter('all');
      setOpenReviewExp({});
      const pct = session.max ? Math.round((session.c / session.max) * 100) : 0;
      if (pct >= 80 && session.max >= 5) {
        setCelebrate(true);
        const timer = window.setTimeout(() => setCelebrate(false), 3200);
        return () => window.clearTimeout(timer);
      }
    } else {
      setCelebrate(false);
    }
    return undefined;
  }, [session?.done, session?.c, session?.max]);

  useEffect(() => {
    const url = cardPreview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [cardPreview?.url]);

  // Empty question bank state
  if (!questions.length) {
    return (
      <div className="animate-soft-enter rounded-2xl border border-line bg-surface p-8 sm:p-10 text-center shadow-sm">
        <h2 className="text-xl font-bold text-ink">আগে প্রশ্নব্যাংক লোড করুন</h2>
        <p className="mt-2 text-sm text-ink-muted">
          পরীক্ষা বা অনুশীলন শুরু করতে লাইব্রেরি থেকে প্রশ্ন সিঙ্ক হওয়া পর্যন্ত অপেক্ষা করুন।
        </p>
        <button
          type="button"
          onClick={onGoLibrary}
          className="mt-5 rounded-xl bg-emerald-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-hover transition-colors"
        >
          প্রশ্নব্যাংকে যান
        </button>
      </div>
    );
  }

  // ==================== 1. RUNNING SESSION ====================
  if (session && !session.done) {
    const q = session.qs[session.i];
    const picked = session.pick[session.i];
    const isFlagged = Boolean(session.flagged[session.i]);
    const isLast = session.i === session.qs.length - 1;
    const answeredCount = session.pick.filter((x) => x >= 0).length;
    const flaggedCount = session.flagged.filter(Boolean).length;
    const reveal = !session.exam && picked >= 0;
    const isLowTime = session.exam && timeLeft <= 60;
    const isMath = /গণিত|math/i.test(q.cat);
    const progressPct = ((session.i + 1) / session.qs.length) * 100;

    return (
      <div
        className={`animate-soft-enter ${
          session.exam
            ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_296px] gap-6 items-start'
            : 'mx-auto max-w-3xl space-y-4'
        }`}
      >
        {/* Main Question Stage */}
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7 shadow-sm">
          {/* Top Metadata Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2 text-ink-muted min-w-0">
              <span className="font-semibold text-brass truncate">{q.cat}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs tabular-nums text-ink-soft">
                প্রশ্ন {session.i + 1} / {session.qs.length}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {session.exam && (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono font-semibold tabular-nums ${
                    isLowTime
                      ? 'border-bad-line bg-bad-bg text-bad'
                      : 'border-brass-line bg-brass-tint text-warn'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>{formatDuration(timeLeft)}</span>
                  {isLowTime && <span className="font-sans">কম সময়</span>}
                </div>
              )}

              {onToggleBookmark && (
                <button
                  type="button"
                  onClick={() => onToggleBookmark(q.id)}
                  aria-pressed={bookmarkedSet.has(q.id)}
                  aria-label={bookmarkedSet.has(q.id) ? 'বুকমার্ক সরান' : 'বুকমার্ক করুন'}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    bookmarkedSet.has(q.id)
                      ? 'border-brass bg-brass-tint text-warn'
                      : 'border-line bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  <Bookmark
                    className={`h-3.5 w-3.5 ${
                      bookmarkedSet.has(q.id) ? 'fill-current text-brass' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {bookmarkedSet.has(q.id) ? 'বুকমার্কড' : 'বুকমার্ক'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleFlag}
                aria-pressed={isFlagged}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isFlagged
                    ? 'border-brass bg-brass-tint text-warn'
                    : 'border-line bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                {isFlagged ? 'চিহ্নিত' : 'রিভিউ'}
              </button>
            </div>
          </div>

          {/* Hairline Progress Bar */}
          <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className="h-full rounded-full bg-emerald-brand transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${progressPct / 100})` }}
            />
          </div>

          {/* Question Text */}
          <h2 className="mt-6 text-[19px] sm:text-[21px] font-semibold leading-relaxed text-ink whitespace-pre-wrap">
            <MathText text={q.q} cat={q.cat} />
          </h2>

          {/* Options */}
          <div className="mt-6 space-y-2.5">
            {q.opts.map((opt, idx) => {
              let containerCls =
                'border-line bg-surface text-ink hover:border-emerald-brand/50 hover:bg-emerald-tint/35';
              let badgeCls =
                'border-line-strong text-ink-muted bg-canvas';

              if (reveal) {
                if (idx === q.ans) {
                  containerCls = 'border-ok bg-ok-bg text-ink';
                  badgeCls = 'border-ok bg-ok text-white';
                } else if (idx === picked) {
                  containerCls = 'border-bad bg-bad-bg text-ink';
                  badgeCls = 'border-bad bg-bad text-white';
                } else {
                  containerCls = 'border-line bg-surface text-ink-muted opacity-75';
                }
              } else if (idx === picked) {
                containerCls = 'border-emerald-brand bg-emerald-tint text-ink';
                badgeCls = 'border-emerald-brand bg-emerald-brand text-white';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={reveal}
                  onClick={() => onPickOption(idx)}
                  className={`flex w-full min-h-[54px] items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition-colors duration-150 ${containerCls} ${
                    reveal && idx === q.ans && picked === q.ans ? 'animate-pop-correct' : ''
                  } ${
                    reveal && idx === picked && idx !== q.ans ? 'animate-shake-wrong' : ''
                  } ${
                    reveal ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold transition-colors ${badgeCls}`}
                  >
                    {OPTION_LETTERS[idx]}
                  </span>
                  <span className="flex-1 min-w-0 text-[15.5px] leading-[1.6]">
                    <MathText text={opt} cat={q.cat} />
                  </span>
                  {reveal && idx === q.ans && (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-ok" />
                  )}
                  {reveal && idx === picked && idx !== q.ans && (
                    <XCircle className="h-5 w-5 shrink-0 text-bad" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Instant Feedback (Practice Mode) */}
          {reveal && (
            <div
              className={`mt-4 flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold ${
                picked === q.ans
                  ? 'border-ok-line bg-ok-bg text-ok'
                  : 'border-bad-line bg-bad-bg text-bad'
              }`}
            >
              {picked === q.ans ? (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>সঠিক উত্তর! দারুণ হয়েছে।</span>
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 shrink-0" />
                  <span>
                    ভুল উত্তর — সঠিক উত্তর {OPTION_LETTERS[q.ans]}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Expandable Explanation (Practice Mode) */}
          {(() => {
            const cleanExp = cleanExplanationText(q.exp);
            if (!reveal || !cleanExp) return null;
            return (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={onToggleExp}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-emerald-brand hover:bg-emerald-tint transition-colors"
                >
                  {session.showExp ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  {session.showExp
                    ? isMath
                      ? 'সমাধান লুকান'
                      : 'ব্যাখ্যা লুকান'
                    : isMath
                      ? 'সমাধান দেখুন'
                      : 'ব্যাখ্যা দেখুন'}
                </button>
                {session.showExp && (
                  <div className="mt-2.5 rounded-xl border border-brass-line bg-brass-tint px-4 py-3 text-[15px] leading-relaxed text-ink whitespace-pre-wrap">
                    <MathText text={cleanExp} cat={q.cat} />
                  </div>
                )}
              </div>
            );
          })()}

          {/* Clear Selection (Exam) & Report Mistake Button (No answers revealed in live exam) */}
          {((session.exam && picked >= 0) || onReportMistake) && (
            <div className="mt-4 pt-3 border-t border-line/60 flex flex-wrap items-center justify-between gap-2">
              {session.exam && picked >= 0 ? (
                <button
                  type="button"
                  onClick={() => onPickOption(-1)}
                  className="text-xs font-semibold text-ink-soft hover:text-bad transition-colors cursor-pointer"
                >
                  উত্তর মুছুন
                </button>
              ) : (
                <span />
              )}

              {onReportMistake && (
                <button
                  type="button"
                  onClick={() =>
                    onReportMistake({
                      questionId: q.id,
                      questionCat: q.cat,
                      questionText: q.q,
                      questionRef: `${session.exam ? 'চলমান পরীক্ষা' : 'অনুশীলন'} · ${q.cat} · প্রশ্ন #${session.i + 1}`,
                      source: session.exam ? 'exam' : 'practice',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:border-bad-line hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                >
                  <Flag className="h-3 w-3" />
                  <span>ভুল রিপোর্ট</span>
                </button>
              )}
            </div>
          )}

          {/* Desktop Keyboard Hints */}
          <div className="hidden lg:flex items-center gap-4 mt-6 pt-4 border-t border-line/70 text-xs text-ink-soft">
            <span>
              <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                A
              </kbd>
              –
              <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                {OPTION_LETTERS[q.opts.length - 1]}
              </kbd>{' '}
              উত্তর নির্বাচন
            </span>
            <span>
              <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                ←
              </kbd>{' '}
              <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                →
              </kbd>{' '}
              আগের / পরের
            </span>
            <span>
              <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                F
              </kbd>{' '}
              রিভিউ চিহ্ন
            </span>
          </div>

          {/* Navigation Controls */}
          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={session.i === 0}
              onClick={() => onNavigate(session.i - 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              আগের
            </button>

            {isLast ? (
              <button
                type="button"
                onClick={onFinishSession}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-hover transition-colors whitespace-nowrap"
              >
                {session.exam ? 'জমা দিন (Submit)' : 'শেষ করুন (Finish)'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate(session.i + 1)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-hover transition-colors whitespace-nowrap"
              >
                {!session.exam && picked < 0 ? 'বাদ দিন (Skip)' : 'পরের'}
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </section>

        {/* Exam Mode Sticky Navigator Palette OR Practice Quit Action */}
        {session.exam ? (
          <aside className="lg:sticky lg:top-6 rounded-2xl border border-line bg-surface p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">প্রশ্ন ন্যাভিগেটর</h3>
                <p className="text-xs text-ink-muted tabular-nums mt-0.5">
                  {answeredCount} / {session.qs.length} উত্তর দেওয়া
                  {flaggedCount > 0 ? ` · ${flaggedCount} চিহ্নিত` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onFinishSession}
                className="rounded-xl bg-emerald-deep px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-hover transition-colors whitespace-nowrap"
              >
                জমা দিন
              </button>
            </div>

            {/* Number Grid */}
            <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-5 gap-2">
              {session.qs.map((_, idx) => {
                const isCurrent = idx === session.i;
                const isAns = session.pick[idx] >= 0;
                const fl = session.flagged[idx];
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onNavigate(idx)}
                    aria-label={`প্রশ্ন ${idx + 1}${isAns ? ' (উত্তর দেওয়া)' : ''}${fl ? ' (চিহ্নিত)' : ''}`}
                    className={`relative h-10 rounded-xl border font-mono text-xs font-semibold tabular-nums transition-colors ${
                      isAns
                        ? 'border-emerald-brand bg-emerald-brand text-white'
                        : 'border-line bg-canvas/50 text-ink hover:border-line-strong'
                    } ${
                      isCurrent
                        ? 'ring-2 ring-brass ring-offset-1'
                        : ''
                    }`}
                  >
                    {idx + 1}
                    {fl && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-brass border border-white"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Explicit Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 border-t border-line/70 text-[11.5px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-emerald-brand" />
                উত্তর দেওয়া
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-line bg-canvas" />
                বাকি
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-brass" />
                রিভিউ
              </span>
            </div>

            <button
              type="button"
              onClick={onQuitSession}
              className="w-full rounded-xl border border-bad-line bg-surface py-2 text-xs font-semibold text-bad hover:bg-bad-bg transition-colors"
            >
              পরীক্ষা বাতিল করুন
            </button>
          </aside>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onQuitSession}
              className="rounded-xl border border-bad-line bg-surface px-4 py-2 text-xs font-semibold text-bad hover:bg-bad-bg transition-colors"
            >
              সেশন বন্ধ করুন (End session)
            </button>
          </div>
        )}
      </div>
    );
  }

  // ==================== 2. RESULT SCREEN ====================
  if (session && session.done) {
    const pct = session.max ? Math.round((session.c / session.max) * 100) : 0;
    const filteredReview = session.qs
      .map((q, idx) => ({ q, idx, pick: session.pick[idx] }))
      .filter(({ q, pick }) => {
        if (reviewFilter === 'correct') return pick === q.ans;
        if (reviewFilter === 'wrong') return pick >= 0 && pick !== q.ans;
        if (reviewFilter === 'skipped') return pick < 0;
        return true;
      });

    const shareChallengeWithScore = async () => {
      const label = activeRoom?.label || activeChallenge?.l || '১-বনাম-১ কুইজ';
      const payload: ChallengePayload = {
        c: creatorName || 'বন্ধু',
        ids: session.qs.map((q) => stableQuestionId(q.cat, q.q)),
        sc: session.score,
        cr: session.c,
        t: session.max,
        l: label,
      };
      const url = activeRoom
        ? buildChallengeRoomUrl(activeRoom.id, payload)
        : buildChallengeShareUrl(payload);
      const text = activeRoom
        ? `প্রজ্ঞাচর্চা ১-বনাম-১ লাইভ চ্যালেঞ্জ (${label}, কোড: #${activeRoom.code}) — আমার স্কোর ${Number(session.score.toFixed(2))}! লাইভ স্কোরকার্ডে খেলুন: ${url}`
        : `প্রজ্ঞাচর্চায় আমি ${toBanglaDigits(session.max)}টি প্রশ্নে ${toBanglaDigits(session.c)}টি সঠিক (স্কোর ${Number(session.score.toFixed(2))}) পেয়েছি! পারলে হারিয়ে দেখাও: ${url}`;
      if (navigator.share) {
        try {
          await navigator.share({ title: '১-বনাম-১ বিসিএস চ্যালেঞ্জ', text, url });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
      setShareModalPayload({
        title: '১-বনাম-১ বিসিএস চ্যালেঞ্জ',
        text,
        url,
      });
    };

    const handleDownloadResultCard = async () => {
      if (savingCard) return;
      setSavingCard(true);
      try {
        const asset = await renderExamResultCardAsset({
          session,
          learnerName: creatorName || 'শিক্ষার্থী',
          challengeTitle: activeRoom?.label || activeChallenge?.l,
        });
        setCardPreview({
          url: asset.previewUrl,
          blob: asset.blob,
          filename: asset.filename,
        });
      } catch {
        onToast?.('রেজাল্ট কার্ড তৈরি করা যায়নি।');
      } finally {
        setSavingCard(false);
      }
    };

    const handleSharePreviewedCard = () => {
      if (!cardPreview) return;
      const pct = session.max ? Math.round((session.c / session.max) * 100) : 0;
      setShareModalPayload({
        title: 'প্রজ্ঞাচর্চা রেজাল্ট কার্ড',
        text: `প্রজ্ঞাচর্চায় আমার স্কোর: ${formatScoreBn(session.score)}/${toBanglaDigits(session.max)} (সঠিক ${toBanglaDigits(session.c)}টি, নির্ভুলতা ${toBanglaDigits(pct)}%)! প্রিলিমিনারি অনুশীলন ও মডেল টেস্ট দিন প্রজ্ঞাচর্চায়:`,
        url: PUBLIC_SITE_URL,
        imageBlob: cardPreview.blob,
        imageFilename: cardPreview.filename,
        imagePreviewUrl: cardPreview.url,
      });
    };

    const wonChallenge =
      activeChallenge && typeof activeChallenge.sc === 'number'
        ? session.score >= activeChallenge.sc
        : null;

    return (
      <div className="animate-soft-enter space-y-6">
        <CelebrationBurst active={celebrate} />

        {/* Live 1v1 Scorecard Banner */}
        {activeRoom && onOpenScorecard && (
          <section className="hero-surface rounded-2xl p-4 sm:p-5 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f5d27b]">
                <Swords className="h-4 w-4" />
                লাইভ ১-বনাম-১ রুম · #{activeRoom.code}
              </div>
              <h3 className="mt-1 text-base font-bold">
                {activeRoom.label} · {toBanglaDigits(activeRoom.questionCount)} প্রশ্ন
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenScorecard(activeRoom.id, activeRoom)}
                className="btn-brass !min-h-0 h-9 px-3.5 text-xs font-bold"
              >
                <BarChart3 className="h-4 w-4" />
                লাইভ স্কোরকার্ড দেখুন
              </button>
              {onClearActiveChallenge && (
                <button
                  type="button"
                  onClick={onClearActiveChallenge}
                  className="rounded-xl border border-white/25 bg-white/10 px-3 h-9 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  বন্ধ করুন
                </button>
              )}
            </div>
          </section>
        )}

        {/* Legacy URL-only 1v1 Comparison Card */}
        {!activeRoom && activeChallenge && typeof activeChallenge.sc === 'number' && (
          <section className="hero-surface rounded-2xl p-5 text-white flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f5d27b]">
                <Swords className="h-4 w-4" />
                ১-বনাম-১ চ্যালেঞ্জ ফলাফল
              </div>
              <h3 className="mt-1 text-lg font-bold">
                {session.score > activeChallenge.sc
                  ? `অভিনন্দন! আপনি ${activeChallenge.c}-কে হারিয়েছেন`
                  : session.score === activeChallenge.sc
                    ? `${activeChallenge.c}-এর সাথে সমান স্কোর (ড্র)!`
                    : `${activeChallenge.c} এগিয়ে আছেন — আবার চেষ্টা করুন!`}
              </h3>
              <p className="mt-0.5 text-xs text-white/80 tabular-nums">
                আপনি: {Number(session.score.toFixed(2))} · {activeChallenge.c}: {activeChallenge.sc} ({toBanglaDigits(session.max)}টি প্রশ্ন)
              </p>
            </div>
            <div className="flex items-center gap-2">
              {wonChallenge !== null && onClearActiveChallenge && (
                <button
                  type="button"
                  onClick={onClearActiveChallenge}
                  className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  বন্ধ করুন
                </button>
              )}
            </div>
          </section>
        )}

        {/* Summary Card */}
        <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <p className="text-xs font-semibold text-ink-muted">
                {session.exam ? 'মডেল টেস্টের ফলাফল' : 'অনুশীলনের ফলাফল'}
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-5xl font-bold tracking-tight text-emerald-deep tabular-nums">
                  {Number(session.score.toFixed(2))}
                </span>
                <span className="text-xl font-medium text-ink-soft tabular-nums">
                  / {session.max}
                </span>
              </div>
              <p className="mt-2 text-sm text-ink-muted tabular-nums">
                {pct}% নির্ভুলতা · সময় {formatDuration(session.secs)}
                {session.neg > 0 ? ` · প্রতি ভুলে −${session.neg}` : ''}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:min-w-[330px]">
              <div className="rounded-xl border border-ok-line bg-ok-bg px-3 py-3.5 text-center">
                <CheckCircle2 className="mx-auto h-4 w-4 text-ok mb-1" />
                <div className="text-2xl font-bold text-ok tabular-nums">
                  {session.c}
                </div>
                <div className="text-xs font-medium text-ok">সঠিক</div>
              </div>
              <div className="rounded-xl border border-bad-line bg-bad-bg px-3 py-3.5 text-center">
                <XCircle className="mx-auto h-4 w-4 text-bad mb-1" />
                <div className="text-2xl font-bold text-bad tabular-nums">
                  {session.w}
                </div>
                <div className="text-xs font-medium text-bad">ভুল</div>
              </div>
              <div className="rounded-xl border border-warn-line bg-warn-bg px-3 py-3.5 text-center">
                <MinusCircle className="mx-auto h-4 w-4 text-warn mb-1" />
                <div className="text-2xl font-bold text-warn tabular-nums">
                  {session.s}
                </div>
                <div className="text-xs font-medium text-warn">বাদ</div>
              </div>
            </div>
          </div>

          {/* Category Breakdown */}
          <div className="mt-7 pt-6 border-t border-line">
            <h3 className="text-sm font-bold text-ink mb-4">বিষয়ভিত্তিক ফলাফল</h3>
            <div className="space-y-3.5">
              {Object.entries(session.cm).map(([cat, [correct, total]]) => {
                const ratio = total ? Math.round((correct / total) * 100) : 0;
                return (
                  <div key={cat}>
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="font-medium text-ink">{cat}</span>
                      <span className="font-mono text-xs font-semibold text-ink-muted tabular-nums">
                        {correct}/{total} ({ratio}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="h-full rounded-full bg-emerald-brand transition-transform duration-300 origin-left"
                        style={{ transform: `scaleX(${ratio / 100})` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Result Actions */}
          <div className="mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={session.w + session.s === 0}
              onClick={onRetryMissed}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-hover disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              ভুল ও বাদ প্রশ্ন আবার অনুশীলন
            </button>
            <button
              type="button"
              onClick={() => void shareChallengeWithScore()}
              className="btn-brass h-[42px] px-4 text-xs sm:text-sm"
            >
              <Share2 className="h-4 w-4" />
              বন্ধুকে চ্যালেঞ্জ পাঠান
            </button>
            <button
              type="button"
              disabled={savingCard}
              onClick={() => void handleDownloadResultCard()}
              className="inline-flex h-[42px] items-center gap-2 rounded-xl border border-emerald-brand/40 bg-emerald-tint px-4 text-xs sm:text-sm font-semibold text-emerald-deep hover:bg-emerald-brand/15 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              {savingCard ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ImageDown className="h-4 w-4" />
              )}
              {savingCard ? 'তৈরি হচ্ছে…' : 'রেজাল্ট কার্ড (PNG)'}
            </button>
            <button
              type="button"
              onClick={onResetToSetup}
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-semibold text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap cursor-pointer"
            >
              নতুন পরীক্ষা সাজান
            </button>
          </div>
        </section>

        {/* Detailed Question Review */}
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <h3 className="text-lg font-bold text-ink">প্রশ্ন ধরে ধরে পর্যালোচনা</h3>
            <div className="flex flex-wrap gap-1 rounded-xl bg-surface-subtle p-1">
              {(
                [
                  ['all', `সব (${session.qs.length})`],
                  ['wrong', `ভুল (${session.w})`],
                  ['skipped', `বাদ (${session.s})`],
                  ['correct', `সঠিক (${session.c})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setReviewFilter(key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                    reviewFilter === key
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredReview.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-muted">
              এই বিভাগে কোনো প্রশ্ন নেই।
            </p>
          ) : (
            <div className="divide-y divide-line">
              {filteredReview.map(({ q, idx, pick }) => {
                const isSkipped = pick < 0;
                const isCorrect = pick === q.ans;
                const isExpOpen = Boolean(openReviewExp[q.id]);
                const isMath = /গণিত|math/i.test(q.cat);

                return (
                  <article key={`${q.id}-${idx}`} className="py-5 first:pt-1 last:pb-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-brass">{q.cat}</span>
                      <div className="flex items-center gap-2">
                        {onToggleBookmark && (
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(q.id)}
                            aria-label="বুকমার্ক টগল"
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                              bookmarkedSet.has(q.id)
                                ? 'bg-brass-tint text-brass'
                                : 'text-ink-soft hover:bg-surface-subtle hover:text-brass'
                            }`}
                          >
                            <Bookmark
                              className={`h-3.5 w-3.5 ${bookmarkedSet.has(q.id) ? 'fill-current' : ''}`}
                            />
                          </button>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isSkipped
                              ? 'text-warn'
                              : isCorrect
                                ? 'text-ok'
                                : 'text-bad'
                          }`}
                        >
                          {isSkipped ? (
                            <>
                              <MinusCircle className="h-3.5 w-3.5" />
                              বাদ
                            </>
                          ) : isCorrect ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              সঠিক
                            </>
                          ) : (
                            <>
                              <XCircle className="h-3.5 w-3.5" />
                              ভুল
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <p className="mt-2 text-[16.5px] font-semibold leading-[1.65] text-ink whitespace-pre-wrap">
                      <span className="text-[15px] text-ink-soft mr-1.5 tabular-nums">
                        {idx + 1}.
                      </span>
                      <MathText text={q.q} cat={q.cat} />
                    </p>

                    <ul className="mt-3 space-y-1.5 text-[15px]">
                      {q.opts.map((opt, optIdx) => {
                        const ansOpt = optIdx === q.ans;
                        const wrongPick = optIdx === pick && !isCorrect;
                        return (
                          <li
                            key={optIdx}
                            className={`flex items-baseline gap-2.5 rounded-lg px-3 py-1.5 ${
                              ansOpt
                                ? 'bg-ok-bg text-ok font-semibold'
                                : wrongPick
                                  ? 'bg-bad-bg text-bad font-semibold'
                                  : 'text-ink-muted'
                            }`}
                          >
                            <span className="text-[14.5px] font-semibold shrink-0 w-5">
                              {OPTION_LETTERS[optIdx]}.
                            </span>
                            <span className="flex-1 min-w-0 leading-[1.6]">
                              <MathText text={opt} cat={q.cat} />
                              {wrongPick && (
                                <span className="ml-2 text-xs font-normal">
                                  (আপনার উত্তর)
                                </span>
                              )}
                            </span>
                            {ansOpt && <Check className="h-4 w-4 shrink-0 self-center" />}
                          </li>
                        );
                      })}
                    </ul>

                    {(() => {
                      const cleanExp = cleanExplanationText(q.exp);
                      if (!cleanExp && !onReportMistake) return null;
                      return (
                        <div className="mt-3 pt-2.5 border-t border-line/60 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {cleanExp ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenReviewExp((prev) => ({
                                    ...prev,
                                    [q.id]: !prev[q.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-emerald-brand hover:underline cursor-pointer"
                              >
                                {isExpOpen ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                                {isMath ? 'সমাধান দেখুন' : 'ব্যাখ্যা দেখুন'}
                              </button>
                            ) : (
                              <span />
                            )}

                            {onReportMistake && (
                              <button
                                type="button"
                                onClick={() =>
                                  onReportMistake({
                                    questionId: q.id,
                                    questionCat: q.cat,
                                    questionText: q.q,
                                    questionRef: `ফলাফল রিভিউ · ${q.cat} · প্রশ্ন #${idx + 1}`,
                                    source: 'review',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-soft hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                              >
                                <Flag className="h-3 w-3" />
                                <span>ভুল রিপোর্ট</span>
                              </button>
                            )}
                          </div>
                          {cleanExp && isExpOpen && (
                            <div className="rounded-xl border border-brass-line bg-brass-tint px-3.5 py-2.5 text-sm leading-relaxed text-ink whitespace-pre-wrap">
                              <MathText text={cleanExp} cat={q.cat} />
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Result Card Preview Modal */}
        {cardPreview && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-2.5 sm:p-5 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label="রেজাল্ট কার্ড প্রিভিউ"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCardPreview(null);
            }}
          >
            <div className="animate-modal-enter surface-card flex max-h-[calc(100dvh-20px)] sm:max-h-[calc(100dvh-40px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
                <div className="min-w-0">
                  <h4 className="truncate text-sm font-bold text-ink">
                    রেজাল্ট কার্ড প্রিভিউ (৪:৪ HD PNG)
                  </h4>
                  <p className="text-[11px] text-ink-muted">
                    ডাউনলোড বা শেয়ার করার আগে কার্ডটি দেখে নিন
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadExamResultCardBlob(cardPreview.blob, cardPreview.filename);
                      onToast?.('রেজাল্ট কার্ড PNG ডাউনলোড হয়েছে!');
                    }}
                    className="btn-primary !min-h-0 h-8 px-3 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    ডাউনলোড (PNG)
                  </button>
                  <button
                    type="button"
                    onClick={handleSharePreviewedCard}
                    className="btn-brass !min-h-0 h-8 px-3 text-xs"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    শেয়ার
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardPreview(null)}
                    aria-label="বন্ধ করুন"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="min-h-0 overflow-y-auto bg-[#eceae2] dark:bg-[#0d1613] p-3 sm:p-5 flex items-center justify-center">
                <img
                  src={cardPreview.url}
                  alt="রেজাল্ট কার্ড প্রিভিউ"
                  className="max-h-[calc(100dvh-165px)] w-auto max-w-[540px] object-contain rounded-xl border border-line shadow-lg"
                />
              </div>
            </div>
          </div>,
          document.body,
        )}

        <SocialShareModal
          open={Boolean(shareModalPayload)}
          payload={shareModalPayload}
          onClose={() => setShareModalPayload(null)}
          onToast={onToast}
        />
      </div>
    );
  }

  // ==================== 3. SETUP SCREEN ====================
  const toggleCat = (name: string) => {
    const exists = setup.cats.includes(name);
    const nextCats = exists
      ? setup.cats.filter((c) => c !== name)
      : [...setup.cats, name];
    onSetupChange({ ...setup, cats: nextCats });
    setSetupError('');
  };

  const handleLaunch = () => {
    if (!poolCount) {
      setSetupError('অন্তত একটি বিষয় (Category) নির্বাচন করুন।');
      return;
    }
    setSetupError('');
    onStartSession();
  };

  return (
    <div className="animate-soft-enter max-w-4xl space-y-6">
      <section className="surface-card rounded-3xl overflow-hidden">
        <div className="editorial-banner relative overflow-hidden p-5 sm:p-6 space-y-4 border-0 border-b border-emerald-brand/15 rounded-none">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-emerald-brand/10 dark:bg-emerald-brand/15"
          />
          <div className="relative space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-deep dark:text-[#7de0b7]">
              <ClipboardCheck className="h-3.5 w-3.5 text-emerald-brand dark:text-[#7de0b7] shrink-0" />
              <span>বিসিএস ও প্রিলিমিনারি পরীক্ষা</span>
            </div>
            <h2 className="inline-block text-xl sm:text-2xl font-bold tracking-tight text-emerald-deep dark:text-ink">
              পরীক্ষা ও অনুশীলন সাজান
              <span className="editorial-underline" />
            </h2>
            <p className="text-xs sm:text-[13px] text-ink-muted max-w-xl">
              বিষয়, প্রশ্নের সংখ্যা ও সময় নির্ধারণ করে নিজের মতো অনুশীলন বা মডেল টেস্ট দিন
            </p>
          </div>

          <div className={`relative grid w-full ${onOpenSyllabus ? 'grid-cols-2 sm:flex' : 'grid-cols-3 sm:flex'} gap-2 sm:w-auto sm:flex-wrap sm:items-center pt-1`}>
            {onStartBookmarkExam && (
              <button
                type="button"
                onClick={() => onStartBookmarkExam(setup.mode)}
                className="flex min-h-[40px] flex-row items-center justify-center gap-1.5 rounded-full border border-brass-line/80 bg-brass-tint/65 px-3.5 py-2 text-ink transition-all hover:border-brass hover:bg-surface active:scale-[0.97] cursor-pointer dark:bg-brass/15 dark:border-brass/35 dark:hover:bg-brass/25"
              >
                <Bookmark className={`h-3.5 w-3.5 text-brass shrink-0 ${bookmarkedIds.length ? 'fill-current' : ''}`} />
                <span className="truncate text-[12px] font-semibold leading-tight">
                  বুকমার্ক
                  <span className="ml-1 text-[11px] font-medium text-ink-muted tabular-nums">
                    ({toBanglaDigits(bookmarkedIds.length)})
                  </span>
                </span>
              </button>
            )}
            {onOpenMistakeNotebook && (
              <button
                type="button"
                onClick={onOpenMistakeNotebook}
                className="flex min-h-[40px] flex-row items-center justify-center gap-1.5 rounded-full border border-bad/25 bg-surface/90 px-3.5 py-2 text-ink transition-all hover:border-bad/55 hover:bg-bad-bg/60 active:scale-[0.97] cursor-pointer dark:bg-surface"
              >
                <BookOpenCheck className="h-3.5 w-3.5 text-bad shrink-0" />
                <span className="truncate text-[12px] font-semibold leading-tight">
                  ভুল খাতা
                  <span className="ml-1 text-[11px] font-medium text-ink-muted tabular-nums">
                    {dueMistakeCount > 0
                      ? `(আজ ${toBanglaDigits(dueMistakeCount)})`
                      : `(${toBanglaDigits(mistakeCount)})`}
                  </span>
                </span>
              </button>
            )}
            {onOpenChallengeModal && (
              <button
                type="button"
                onClick={onOpenChallengeModal}
                className="flex min-h-[40px] flex-row items-center justify-center gap-1.5 rounded-full border border-brass-line/80 bg-brass-tint/65 px-3.5 py-2 text-ink transition-all hover:border-brass hover:bg-surface active:scale-[0.97] cursor-pointer dark:bg-brass/15 dark:border-brass/35 dark:hover:bg-brass/25"
              >
                <Swords className="h-3.5 w-3.5 text-brass shrink-0" />
                <span className="truncate text-[12px] font-semibold leading-tight sm:whitespace-nowrap">
                  <span className="sm:hidden">চ্যালেঞ্জ</span>
                  <span className="hidden sm:inline">লাইভ চ্যালেঞ্জ</span>
                </span>
              </button>
            )}
            {onOpenSyllabus && (
              <button
                type="button"
                onClick={onOpenSyllabus}
                className="flex min-h-[40px] flex-row items-center justify-center gap-1.5 rounded-full border border-emerald-brand/25 bg-surface/90 px-3.5 py-2 text-ink transition-all hover:border-emerald-brand/60 hover:bg-emerald-tint/60 active:scale-[0.97] cursor-pointer dark:bg-surface"
              >
                <ClipboardCheck className="h-3.5 w-3.5 text-emerald-brand shrink-0" />
                <span className="truncate text-[12px] font-semibold leading-tight">সিলেবাস</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5 sm:space-y-6">
        {/* Full 200-Mark BCS Prelim Mock Test Card */}
        {onStartBcs200Mock && questions.length > 0 && (
          <div className="hero-surface relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-2xl p-4 sm:p-5 text-white">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/12 ring-1 ring-white/18">
                <Award className="h-5 w-5 text-[#f0d07a]" />
              </div>
              <div className="min-w-0">
                <div className="text-[14.5px] sm:text-[15.5px] font-bold text-white leading-snug">
                  ২০০ নম্বরের পূর্ণাঙ্গ বিসিএস প্রিলি মক
                </div>
                <p className="mt-0.5 text-xs text-white/80 tabular-nums">
                  {toBanglaDigits(Math.min(200, questions.length))} প্রশ্ন · ১২০ মিনিট · নেগেটিভ ০.৫০
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onStartBcs200Mock}
              className="btn-brass w-full sm:w-auto min-h-[42px] px-5 text-xs sm:text-[13px] font-bold shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              মক শুরু করুন
            </button>
          </div>
        )}

        {/* Automatic Mixed Ready Model Tests (AI-Free, Bank-Verified) */}
        {onStartReadyModelTest && readyModelTests.length > 0 && (
          <div className="space-y-3.5 rounded-2xl border border-brass-line/80 bg-gradient-to-br from-brass-tint/55 via-surface to-surface p-4 sm:p-5 dark:from-brass/10 dark:via-surface dark:to-surface dark:border-brass/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-emerald-deep dark:text-ink">
                  অটো রেডি মডেল টেস্ট
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  প্রতিদিন সব বিষয় মিলিয়ে ডুপ্লিকেট-মুক্ত মিক্সড সেট স্বয়ংক্রিয়ভাবে প্রস্তুত থাকে
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = readyShuffleSeed + 1;
                  setReadyShuffleSeed(next);
                  saveReadyTestShuffleSeed(next);
                  onToast?.('নতুন মিক্সড মডেল টেস্ট সেট তৈরি হয়েছে!');
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-brand/25 bg-surface px-3.5 text-xs font-semibold text-emerald-deep dark:text-ink-soft hover:border-emerald-brand/60 hover:bg-emerald-tint/40 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5 text-emerald-brand" />
                নতুন মিক্স
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {readyModelTests.map((set) => {
                const done = readyCompletions[set.id];
                return (
                  <div
                    key={set.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4 transition hover:border-emerald-brand/45 hover:shadow-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-[13.5px] font-bold text-ink leading-snug">
                          {set.title}
                        </h4>
                        {done && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-ok tabular-nums">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {formatScoreBn(done.score)}/{toBanglaDigits(done.max)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11.5px] text-ink-muted leading-snug">
                        {set.subtitle}
                      </p>
                      <p className="text-[11px] font-semibold text-emerald-brand tabular-nums">
                        {toBanglaDigits(set.questionCount)} প্রশ্ন · {toBanglaDigits(set.durationMin)} মি. · {set.subjectsSummary}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onStartReadyModelTest(set, 'practice')}
                        className="btn-secondary h-9 px-3 text-xs"
                      >
                        অনুশীলন
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartReadyModelTest(set, 'exam')}
                        className="btn-primary h-9 px-3 text-xs"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        পরীক্ষা দিন
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Dedicated Bookmark Exam Card */}
        {onStartBookmarkExam && bookmarkedIds.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brass-line bg-brass-tint/45 p-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                <Bookmark className="h-4 w-4 text-brass fill-current shrink-0" />
                <span>বুকমার্ক করা {toBanglaDigits(bookmarkedIds.length)}টি প্রশ্ন</span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onStartBookmarkExam('practice')}
                className="btn-secondary w-full sm:w-auto min-h-[40px] px-3.5 text-xs sm:text-[13px]"
              >
                <BookOpenCheck className="h-4 w-4 text-emerald-brand shrink-0" />
                অনুশীলন
              </button>
              <button
                type="button"
                onClick={() => onStartBookmarkExam('exam')}
                className="btn-primary w-full sm:w-auto min-h-[40px] px-4 text-xs sm:text-[13px]"
              >
                <Timer className="h-4 w-4 shrink-0" />
                পরীক্ষা দিন
              </button>
            </div>
          </div>
        )}

        {/* Mode Selection */}
        <div>
          <label className="block text-xs font-semibold text-ink-muted mb-2.5">
            মোড নির্বাচন করুন
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => onSetupChange({ ...setup, mode: 'practice' })}
              className={`rounded-2xl border-2 px-4 py-3.5 sm:p-4 text-left transition-all duration-150 cursor-pointer ${
                setup.mode === 'practice'
                  ? 'border-emerald-brand bg-emerald-tint/60 shadow-[0_6px_18px_-8px_rgba(4,108,78,0.28)]'
                  : 'border-line bg-surface hover:border-line-strong hover:shadow-[var(--shadow-card)]'
              }`}
            >
              <div className="flex items-center gap-2 text-[15px] font-bold text-ink">
                <BookOpenCheck
                  className={`h-4 w-4 ${
                    setup.mode === 'practice'
                      ? 'text-emerald-brand'
                      : 'text-ink-soft'
                  }`}
                />
                Practice · অনুশীলন
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSetupChange({ ...setup, mode: 'exam' })}
              className={`rounded-2xl border-2 px-4 py-3.5 sm:p-4 text-left transition-all duration-150 cursor-pointer ${
                setup.mode === 'exam'
                  ? 'border-emerald-brand bg-emerald-tint/60 shadow-[0_6px_18px_-8px_rgba(4,108,78,0.28)]'
                  : 'border-line bg-surface hover:border-line-strong hover:shadow-[var(--shadow-card)]'
              }`}
            >
              <div className="flex items-center gap-2 text-[15px] font-bold text-ink">
                <Timer
                  className={`h-4 w-4 ${
                    setup.mode === 'exam' ? 'text-emerald-brand' : 'text-ink-soft'
                  }`}
                />
                Exam · মডেল টেস্ট
              </div>
            </button>
          </div>
        </div>

        {/* Categories */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <label className="text-xs font-semibold text-ink-muted">
              বিষয়সমূহ (নির্বাচিত: {poolCount}টি প্রশ্ন)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSetupChange({ ...setup, cats: catNames })}
                className="text-xs font-semibold text-emerald-brand hover:underline"
              >
                সব বাছুন
              </button>
              <span aria-hidden="true" className="text-line-strong">
                ·
              </span>
              <button
                type="button"
                onClick={() => onSetupChange({ ...setup, cats: [] })}
                className="text-xs font-semibold text-ink-muted hover:text-ink hover:underline"
              >
                সব বাদ
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {catNames.map((name) => {
              const checked = setup.cats.includes(name);
              return (
                <label
                  key={name}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
                    checked
                      ? 'border-emerald-brand/40 bg-emerald-tint/40'
                      : 'border-line bg-surface hover:bg-canvas'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCat(name)}
                    className="h-4 w-4 accent-emerald-brand shrink-0"
                  />
                  <span className="flex-1 min-w-0 truncate text-sm font-medium text-ink">
                    {name}
                  </span>
                  <span className="font-mono text-xs text-ink-muted tabular-nums shrink-0">
                    {catCounts[name]}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Numeric Settings */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="exam-n"
              className="block text-xs font-semibold text-ink-muted mb-1.5"
            >
              প্রশ্ন সংখ্যা (খালি = সব)
            </label>
            <input
              id="exam-n"
              type="number"
              min={1}
              max={poolCount || undefined}
              placeholder={String(poolCount || 'সব')}
              value={setup.n}
              onChange={(e) => onSetupChange({ ...setup, n: e.target.value })}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] tabular-nums text-ink focus:border-emerald-brand focus:outline-none"
            />
          </div>

          {setup.mode === 'exam' && (
            <>
              <div>
                <label
                  htmlFor="exam-min"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  সময়সীমা (মিনিট, খালি = প্রশ্ন×১)
                </label>
                <input
                  id="exam-min"
                  type="number"
                  min={1}
                  placeholder="যেমন: 25"
                  value={setup.min}
                  onChange={(e) =>
                    onSetupChange({ ...setup, min: e.target.value })
                  }
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] tabular-nums text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="exam-neg"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  নেগেটিভ মার্ক (প্রতি ভুলে)
                </label>
                <input
                  id="exam-neg"
                  type="number"
                  min={0}
                  step={0.05}
                  value={setup.neg}
                  onChange={(e) =>
                    onSetupChange({ ...setup, neg: e.target.value })
                  }
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] tabular-nums text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>
            </>
          )}
        </div>

        {/* Always-on shuffle policy notice */}
        <div className="flex items-center gap-2 text-xs font-medium text-emerald-brand">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>প্রশ্ন ও অপশন স্বয়ংক্রিয়ভাবে এলোমেলো থাকে।</span>
        </div>

        {setupError && (
          <p className="rounded-xl border border-bad-line bg-bad-bg px-4 py-2.5 text-sm font-medium text-bad">
            {setupError}
          </p>
        )}

        <button
          type="button"
          onClick={handleLaunch}
          className="btn-primary h-14 w-full px-6 text-base font-bold"
        >
          <Play className="h-4 w-4 fill-current" />
          এখনই শুরু করুন · Start Now
        </button>
        </div>
      </section>
    </div>
  );
};
