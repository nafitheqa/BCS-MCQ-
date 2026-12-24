import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  Flame,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  formatDhakaDate,
  getBangladeshDateKey,
  hashString,
  toBanglaDigits,
} from '../lib/bangladesh';
import { OPTION_LETTERS } from '../lib/constants';
import type { Question, ReportMistakeTarget } from '../types';
import { MathText } from './MathText';

interface DailyChallengeCardProps {
  questions: Question[];
  onReportMistake?: (target: ReportMistakeTarget) => void;
  bookmarkedIds?: string[];
  onToggleBookmark?: (id: string) => void;
}

interface StoredDailyState {
  dateKey: string;
  picks: Record<string, number>;
  streak: number;
  lastSolvedDate: string;
}

const DAILY_STORAGE_KEY = 'prg_daily_challenge_v2';
const LEGACY_STORAGE_KEY = 'prg_daily_challenge_v1';
const DAILY_COUNT = 10;

const FIXED_POSITION_OPTION_RE =
  /(উপরের\s*(সব|সবগুলো|সবকটি|কোনোটিই|কোনটিই|উভয়)|সব\s*গুলো|সবগুলো|সব\s*কটি|সবকটি|কোনটিই\s*নয়|কোনোটিই\s*নয়|কোনটি\s*নয়|কোনোটি\s*নয়|উভয়ই|ক\s*(ও|এবং)\s*খ|all\s+of\s+the\s+above|none\s+of\s+the\s+above|both\s+(\(?a\)?\s+and\s+\(?b\)?|of\s+the\s+above))/i;

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const copy = items.slice();
  const rng = makeSeededRng(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Deterministic option shuffle keyed by date + question ID so reloads keep picks aligned */
function seededShuffleOptions(q: Question, seed: number): Question {
  const len = q.opts.length;
  if (len < 2) return q;

  const fixed = new Set<number>();
  q.opts.forEach((opt, idx) => {
    if (FIXED_POSITION_OPTION_RE.test(opt)) fixed.add(idx);
  });

  const movable: number[] = [];
  for (let i = 0; i < len; i++) {
    if (!fixed.has(i)) movable.push(i);
  }
  if (movable.length < 2) return q;

  let shuffled = seededShuffle(movable, seed);
  if (shuffled.every((origIdx, i) => origIdx === movable[i])) {
    shuffled = [...shuffled.slice(1), shuffled[0]];
  }

  const perm = new Array<number>(len);
  let ptr = 0;
  for (let i = 0; i < len; i++) {
    perm[i] = fixed.has(i) ? i : shuffled[ptr++];
  }

  const nextAns = perm.indexOf(q.ans);
  return {
    ...q,
    opts: perm.map((origIdx) => q.opts[origIdx]),
    ans: nextAns >= 0 ? nextAns : q.ans,
  };
}

function yesterdayKeyFrom(todayKey: string): string {
  const m = todayKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function loadDailyState(todayKey: string): StoredDailyState {
  try {
    const raw = localStorage.getItem(DAILY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredDailyState>;
      const prevStreak = Math.max(0, Number(parsed.streak) || 0);
      const lastSolvedDate =
        typeof parsed.lastSolvedDate === 'string' ? parsed.lastSolvedDate : '';
      const yesterday = yesterdayKeyFrom(todayKey);
      const activeStreak =
        lastSolvedDate === todayKey || lastSolvedDate === yesterday ? prevStreak : 0;

      if (parsed.dateKey === todayKey && parsed.picks && typeof parsed.picks === 'object') {
        return {
          dateKey: todayKey,
          picks: parsed.picks,
          streak: activeStreak,
          lastSolvedDate,
        };
      }
      return {
        dateKey: todayKey,
        picks: {},
        streak: activeStreak,
        lastSolvedDate,
      };
    }

    // Carry over streak from legacy 1-question daily challenge if present
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        streak?: number;
        lastSolvedDate?: string;
      };
      const prevStreak = Math.max(0, Number(legacy.streak) || 0);
      const lastSolvedDate =
        typeof legacy.lastSolvedDate === 'string' ? legacy.lastSolvedDate : '';
      const yesterday = yesterdayKeyFrom(todayKey);
      const activeStreak =
        lastSolvedDate === todayKey || lastSolvedDate === yesterday ? prevStreak : 0;
      return {
        dateKey: todayKey,
        picks: {},
        streak: activeStreak,
        lastSolvedDate,
      };
    }
  } catch {
    // ignore storage read error
  }
  return {
    dateKey: todayKey,
    picks: {},
    streak: 0,
    lastSolvedDate: '',
  };
}

export const DailyChallengeCard: React.FC<DailyChallengeCardProps> = ({
  questions,
  onReportMistake,
  bookmarkedIds = [],
  onToggleBookmark,
}) => {
  const todayKey = getBangladeshDateKey();
  const todayDateLabel = useMemo(() => formatDhakaDate(Date.now()), []);
  const bookmarkedSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  const dailyQuestions = useMemo(() => {
    if (!questions.length) return [];
    const withExp = questions.filter((q) => q.exp && q.exp.trim().length > 10);
    const withoutExp = questions.filter((q) => !q.exp || q.exp.trim().length <= 10);
    const orderedPool = [
      ...seededShuffle(withExp, hashString(`daily-exp:${todayKey}`)),
      ...seededShuffle(withoutExp, hashString(`daily-rest:${todayKey}`)),
    ];
    const targetCount = Math.min(DAILY_COUNT, orderedPool.length);
    const picked = orderedPool.slice(0, targetCount);
    return picked.map((q) =>
      seededShuffleOptions(q, hashString(`daily-opt:${todayKey}:${q.id}`)),
    );
  }, [questions, todayKey]);

  const [state, setState] = useState<StoredDailyState>(() => loadDailyState(todayKey));
  const [activeIdx, setActiveIdx] = useState(0);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setState(loadDailyState(todayKey));
    setActiveIdx(0);
  }, [todayKey]);

  useEffect(() => {
    if (activeIdx >= dailyQuestions.length && dailyQuestions.length > 0) {
      setActiveIdx(0);
    }
  }, [activeIdx, dailyQuestions.length]);

  if (!dailyQuestions.length) return null;

  const currentQ = dailyQuestions[activeIdx] || dailyQuestions[0];
  const pickedForCurrent =
    typeof state.picks[currentQ.id] === 'number' ? state.picks[currentQ.id] : null;
  const answeredCurrent = pickedForCurrent !== null;
  const isCurrentCorrect = answeredCurrent && pickedForCurrent === currentQ.ans;
  const isBookmarked = bookmarkedSet.has(currentQ.id);

  const answeredCount = dailyQuestions.reduce(
    (acc, q) => acc + (typeof state.picks[q.id] === 'number' ? 1 : 0),
    0,
  );
  const correctCount = dailyQuestions.reduce(
    (acc, q) => acc + (state.picks[q.id] === q.ans ? 1 : 0),
    0,
  );
  const allCompleted = answeredCount === dailyQuestions.length;
  const scorePct = dailyQuestions.length
    ? Math.round((correctCount / dailyQuestions.length) * 100)
    : 0;
  const progressPct = (answeredCount / dailyQuestions.length) * 100;

  const handlePick = (optIdx: number) => {
    if (answeredCurrent) return;
    const yesterday = yesterdayKeyFrom(todayKey);
    const nextStreak =
      state.lastSolvedDate === todayKey
        ? Math.max(1, state.streak)
        : state.lastSolvedDate === yesterday
          ? state.streak + 1
          : 1;

    const next: StoredDailyState = {
      dateKey: todayKey,
      picks: { ...state.picks, [currentQ.id]: optIdx },
      streak: nextStreak,
      lastSolvedDate: todayKey,
    };
    setState(next);
    try {
      localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage write error
    }
  };

  return (
    <section className="surface-card overflow-hidden rounded-2xl border border-brass-line/80 bg-surface">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/80 bg-gradient-to-r from-emerald-tint/65 via-surface to-brass-tint/55 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-deep text-[#f0d07a]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-ink">
                আজকের ডেইলি চ্যালেঞ্জ
              </h3>
              <span className="rounded-md bg-emerald-tint px-2 py-0.5 text-[11px] font-semibold text-emerald-deep tabular-nums">
                {toBanglaDigits(answeredCount)}/{toBanglaDigits(dailyQuestions.length)}
              </span>
            </div>
            <p className="text-[11px] text-ink-muted truncate">
              {todayDateLabel} · প্রতিদিন {toBanglaDigits(dailyQuestions.length)}টি বাছাইকৃত প্রশ্ন
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {state.streak > 0 && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-brass-line bg-brass-tint px-2.5 py-1 text-xs font-bold text-[#7c5308] dark:text-brass tabular-nums">
              <Flame className="h-3.5 w-3.5 text-brass" />
              {toBanglaDigits(state.streak)} দিন
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'বিস্তারিত দেখুন' : 'সংক্ষিপ্ত করুন'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink cursor-pointer"
          >
            {collapsed ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Hairline progress bar */}
      <div className="h-1 w-full bg-surface-subtle">
        <div
          className="h-full bg-emerald-brand transition-transform duration-300 origin-left"
          style={{ transform: `scaleX(${progressPct / 100})` }}
        />
      </div>

      {!collapsed && (
        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Completion summary banner */}
          {allCompleted && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brass-line bg-brass-tint px-3.5 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="h-4 w-4 text-brass shrink-0" />
                <span className="text-xs sm:text-[13px] font-bold text-ink tabular-nums">
                  আজকের চ্যালেঞ্জ সম্পন্ন! স্কোর: {toBanglaDigits(correctCount)} / {toBanglaDigits(dailyQuestions.length)} ({toBanglaDigits(scorePct)}%)
                </span>
              </div>
              <span className="text-[11px] font-medium text-ink-muted">
                যেকোনো নম্বরে চাপ দিয়ে ব্যাখ্যা দেখুন
              </span>
            </div>
          )}

          {/* 1–10 Question Number Strip */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {dailyQuestions.map((dq, idx) => {
              const p = state.picks[dq.id];
              const isDone = typeof p === 'number';
              const isRight = isDone && p === dq.ans;
              const isCurrent = idx === activeIdx;

              let cls =
                'border-line bg-surface-subtle/60 text-ink-muted hover:border-line-strong hover:text-ink';
              if (isCurrent) {
                cls = isDone
                  ? isRight
                    ? 'border-ok bg-ok text-white shadow-sm'
                    : 'border-bad bg-bad text-white shadow-sm'
                  : 'border-emerald-deep bg-emerald-deep text-white shadow-sm';
              } else if (isDone) {
                cls = isRight
                  ? 'border-ok-line bg-ok-bg text-ok'
                  : 'border-bad-line bg-bad-bg text-bad';
              }

              return (
                <button
                  key={dq.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  aria-label={`প্রশ্ন ${idx + 1}`}
                  className={`flex h-8 min-w-[32px] shrink-0 items-center justify-center rounded-lg border px-2 text-xs font-bold tabular-nums transition-all cursor-pointer active:scale-95 ${cls}`}
                >
                  {toBanglaDigits(idx + 1)}
                </button>
              );
            })}
          </div>

          {/* Active Question Meta & Bookmark */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-ink-muted min-w-0">
              <span className="font-bold text-ink tabular-nums">
                প্রশ্ন {toBanglaDigits(activeIdx + 1)}/{toBanglaDigits(dailyQuestions.length)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-brass truncate">{currentQ.cat}</span>
            </div>

            {onToggleBookmark && (
              <button
                type="button"
                onClick={() => onToggleBookmark(currentQ.id)}
                aria-pressed={isBookmarked}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  isBookmarked
                    ? 'border-brass bg-brass-tint text-warn'
                    : 'border-line bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                <Bookmark
                  className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-current text-brass' : ''}`}
                />
                {isBookmarked ? 'বুকমার্কড' : 'বুকমার্ক'}
              </button>
            )}
          </div>

          {/* Question Stem */}
          <h4 className="text-[15.5px] sm:text-base font-semibold leading-relaxed text-ink whitespace-pre-wrap">
            <MathText text={currentQ.q} cat={currentQ.cat} />
          </h4>

          {/* Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {currentQ.opts.map((opt, idx) => {
              const isPicked = pickedForCurrent === idx;
              const isRight = idx === currentQ.ans;

              let btnClass =
                'border-line bg-canvas/55 text-ink hover:border-emerald-brand/60 hover:bg-emerald-tint/35 cursor-pointer';
              if (answeredCurrent) {
                if (isRight) {
                  btnClass = 'border-ok-line bg-ok-bg text-ok font-semibold';
                } else if (isPicked) {
                  btnClass = 'border-bad-line bg-bad-bg text-bad font-semibold';
                } else {
                  btnClass = 'border-line bg-surface-subtle/50 text-ink-muted opacity-75';
                }
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={answeredCurrent}
                  onClick={() => handlePick(idx)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-[14px] transition ${btnClass}`}
                >
                  <span className="flex items-baseline gap-2 min-w-0">
                    <span className="font-bold shrink-0">{OPTION_LETTERS[idx]}.</span>
                    <span className="min-w-0 leading-snug">
                      <MathText text={opt} cat={currentQ.cat} />
                    </span>
                  </span>
                  {answeredCurrent && isRight && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" />
                  )}
                  {answeredCurrent && isPicked && !isRight && (
                    <XCircle className="h-4 w-4 shrink-0 text-bad" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Instant Feedback & Explanation */}
          {answeredCurrent && (
            <div className="space-y-2.5 pt-0.5">
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                  isCurrentCorrect
                    ? 'border-ok-line bg-ok-bg text-ok'
                    : 'border-bad-line bg-bad-bg text-bad'
                }`}
              >
                <span>
                  {isCurrentCorrect
                    ? 'চমৎকার! সঠিক উত্তর দিয়েছেন।'
                    : `সঠিক উত্তর: ${OPTION_LETTERS[currentQ.ans]}. ${currentQ.opts[currentQ.ans]}`}
                </span>
                {onReportMistake && (
                  <button
                    type="button"
                    onClick={() =>
                      onReportMistake({
                        questionId: currentQ.id,
                        questionCat: currentQ.cat,
                        questionText: currentQ.q,
                        questionRef: `ডেইলি চ্যালেঞ্জ (${todayKey}) #${activeIdx + 1} · ${currentQ.cat}`,
                        source: 'library',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold text-ink-soft hover:bg-surface hover:text-bad cursor-pointer"
                  >
                    <Flag className="h-3 w-3" />
                    ভুল রিপোর্ট
                  </button>
                )}
              </div>

              {currentQ.exp && (
                <div className="rounded-xl border border-brass-line bg-brass-tint px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink whitespace-pre-wrap">
                  <span className="font-bold text-[#7c5308] dark:text-brass">ব্যাখ্যা: </span>
                  <MathText text={currentQ.exp} cat={currentQ.cat} />
                </div>
              )}
            </div>
          )}

          {/* Previous / Next Navigation */}
          <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3">
            <button
              type="button"
              disabled={activeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
              className="btn-secondary min-h-[38px] px-3.5 text-xs disabled:opacity-45"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              পূর্ববর্তী
            </button>

            <span className="text-xs font-medium text-ink-muted tabular-nums">
              সঠিক: {toBanglaDigits(correctCount)} / {toBanglaDigits(answeredCount)}
            </span>

            <button
              type="button"
              disabled={activeIdx >= dailyQuestions.length - 1}
              onClick={() =>
                setActiveIdx((i) => Math.min(dailyQuestions.length - 1, i + 1))
              }
              className="btn-primary min-h-[38px] px-3.5 text-xs disabled:opacity-45"
            >
              পরবর্তী
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
