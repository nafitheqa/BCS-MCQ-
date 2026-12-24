import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  Flame,
  Sparkles,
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
}

interface StoredDailyState {
  dateKey: string;
  questionId: string;
  pickedIndex: number | null;
  streak: number;
  lastSolvedDate: string;
}

const DAILY_STORAGE_KEY = 'prg_daily_challenge_v1';

function yesterdayKeyFrom(todayKey: string): string {
  const m = todayKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function loadDailyState(todayKey: string, questionId: string): StoredDailyState {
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

      if (parsed.dateKey === todayKey && parsed.questionId === questionId) {
        return {
          dateKey: todayKey,
          questionId,
          pickedIndex:
            typeof parsed.pickedIndex === 'number' ? parsed.pickedIndex : null,
          streak: activeStreak,
          lastSolvedDate,
        };
      }
      return {
        dateKey: todayKey,
        questionId,
        pickedIndex: null,
        streak: activeStreak,
        lastSolvedDate,
      };
    }
  } catch {
    // ignore storage read error
  }
  return {
    dateKey: todayKey,
    questionId,
    pickedIndex: null,
    streak: 0,
    lastSolvedDate: '',
  };
}

export const DailyChallengeCard: React.FC<DailyChallengeCardProps> = ({
  questions,
  onReportMistake,
}) => {
  const todayKey = getBangladeshDateKey();
  const todayDateLabel = useMemo(() => formatDhakaDate(Date.now()), []);

  const dailyQuestion = useMemo(() => {
    if (!questions.length) return null;
    const withExp = questions.filter((q) => q.exp && q.exp.trim().length > 10);
    const pool = withExp.length >= 10 ? withExp : questions;
    const idx = hashString(`daily:${todayKey}`) % pool.length;
    return pool[idx] || questions[0];
  }, [questions, todayKey]);

  const [state, setState] = useState<StoredDailyState>(() =>
    loadDailyState(todayKey, dailyQuestion?.id || ''),
  );
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!dailyQuestion) return;
    setState(loadDailyState(todayKey, dailyQuestion.id));
  }, [todayKey, dailyQuestion]);

  if (!dailyQuestion) return null;

  const answered = state.pickedIndex !== null;
  const isCorrect = answered && state.pickedIndex === dailyQuestion.ans;

  const handlePick = (optIdx: number) => {
    if (answered) return;
    const yesterday = yesterdayKeyFrom(todayKey);
    const nextStreak =
      state.lastSolvedDate === todayKey
        ? Math.max(1, state.streak)
        : state.lastSolvedDate === yesterday
          ? state.streak + 1
          : 1;

    const next: StoredDailyState = {
      dateKey: todayKey,
      questionId: dailyQuestion.id,
      pickedIndex: optIdx,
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
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-deep text-[#f0d07a]">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-ink">আজকের প্রশ্ন (Daily Challenge)</h3>
              <span className="rounded-md bg-emerald-tint px-2 py-0.5 text-[11px] font-semibold text-emerald-deep">
                {dailyQuestion.cat}
              </span>
            </div>
            <p className="text-[11px] text-ink-muted">{todayDateLabel} · প্রতিদিন ১টি বাছাইকৃত প্রশ্ন</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {state.streak > 0 && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-brass-line bg-brass-tint px-2.5 py-1 text-xs font-bold text-[#7c5308] dark:text-brass">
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

      {!collapsed && (
        <div className="p-4 sm:p-5 space-y-3.5">
          <h4 className="text-[15.5px] sm:text-base font-semibold leading-relaxed text-ink whitespace-pre-wrap">
            <MathText text={dailyQuestion.q} cat={dailyQuestion.cat} />
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {dailyQuestion.opts.map((opt, idx) => {
              const isPicked = state.pickedIndex === idx;
              const isRight = idx === dailyQuestion.ans;

              let btnClass =
                'border-line bg-canvas/50 text-ink hover:border-emerald-brand/60 hover:bg-emerald-tint/35 cursor-pointer';
              if (answered) {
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
                  disabled={answered}
                  onClick={() => handlePick(idx)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-[14px] transition ${btnClass}`}
                >
                  <span className="flex items-baseline gap-2 min-w-0">
                    <span className="font-bold shrink-0">{OPTION_LETTERS[idx]}.</span>
                    <span className="min-w-0 leading-snug">
                      <MathText text={opt} cat={dailyQuestion.cat} />
                    </span>
                  </span>
                  {answered && isRight && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" />
                  )}
                  {answered && isPicked && !isRight && (
                    <XCircle className="h-4 w-4 shrink-0 text-bad" />
                  )}
                </button>
              );
            })}
          </div>

          {answered && (
            <div className="space-y-2.5 pt-1">
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                  isCorrect
                    ? 'border-ok-line bg-ok-bg text-ok'
                    : 'border-bad-line bg-bad-bg text-bad'
                }`}
              >
                <span>
                  {isCorrect
                    ? 'চমৎকার! আজকের চ্যালেঞ্জের সঠিক উত্তর দিয়েছেন।'
                    : `সঠিক উত্তর: ${OPTION_LETTERS[dailyQuestion.ans]}. ${dailyQuestion.opts[dailyQuestion.ans]}`}
                </span>
                {onReportMistake && (
                  <button
                    type="button"
                    onClick={() =>
                      onReportMistake({
                        questionId: dailyQuestion.id,
                        questionCat: dailyQuestion.cat,
                        questionText: dailyQuestion.q,
                        questionRef: `আজকের প্রশ্ন (${todayKey}) · ${dailyQuestion.cat}`,
                        source: 'library',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold text-ink-soft hover:bg-surface hover:text-bad"
                  >
                    <Flag className="h-3 w-3" />
                    ভুল রিপোর্ট
                  </button>
                )}
              </div>

              {dailyQuestion.exp && (
                <div className="rounded-xl border border-brass-line bg-brass-tint px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink whitespace-pre-wrap">
                  <span className="font-bold text-[#7c5308] dark:text-brass">ব্যাখ্যা: </span>
                  <MathText text={dailyQuestion.exp} cat={dailyQuestion.cat} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
