import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CalendarClock,
  Flame,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import type { Contest } from '../types';
import type { UserStats } from '../lib/gamification';
import { formatDhakaDateTime, toBanglaDigits } from '../lib/bangladesh';
import { fetchContests } from '../lib/contestsApi';

interface ContestCountdownBannerProps {
  userStats: UserStats;
  userRank: number | null;
  dailyQuestionGoal?: number;
  todayQuestionCount?: number;
  onChangeDailyGoal?: (goal: number) => void;
  onGoContest: (contestId?: string) => void;
}

const DAILY_GOAL_OPTIONS = [10, 20, 30, 50];

function splitCountdown(ms: number) {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
  };
}

export const ContestCountdownBanner: React.FC<ContestCountdownBannerProps> = ({
  userStats,
  userRank,
  dailyQuestionGoal = 20,
  todayQuestionCount = 0,
  onChangeDailyGoal,
  onGoContest,
}) => {
  const [editingGoal, setEditingGoal] = useState(false);
  const [contests, setContests] = useState<Contest[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Fetch published contests once on mount (zero Firestore polling)
  useEffect(() => {
    let active = true;
    fetchContests(false)
      .then((list) => {
        if (active) setContests(list);
      })
      .catch(() => {
        // Non-fatal: dashboard still displays daily goals cleanly
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const targetContest = useMemo(() => {
    const published = contests.filter((c) => c.status === 'published');
    if (!published.length) return null;
    const activeOrUpcoming = published
      .filter((c) => c.endAtMs > now)
      .sort((a, b) => a.startAtMs - b.startAtMs);
    if (activeOrUpcoming.length > 0) return activeOrUpcoming[0];
    return [...published].sort((a, b) => b.startAtMs - a.startAtMs)[0];
  }, [contests, now]);

  const needsTick = Boolean(targetContest && targetContest.endAtMs > now);

  useEffect(() => {
    if (!needsTick) return;
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [needsTick]);

  const todayCount = todayQuestionCount;
  const goalPct = Math.min(100, Math.round((todayCount / Math.max(1, dailyQuestionGoal)) * 100));
  const goalDone = todayCount >= dailyQuestionGoal;

  const isLive = Boolean(
    targetContest && now >= targetContest.startAtMs && now <= targetContest.endAtMs,
  );
  const isUpcoming = Boolean(targetContest && now < targetContest.startAtMs);
  const remainingMs = targetContest
    ? isLive
      ? targetContest.endAtMs - now
      : isUpcoming
        ? targetContest.startAtMs - now
        : 0
    : 0;
  const cd = splitCountdown(remainingMs);
  const isRegOpen = Boolean(targetContest && now <= targetContest.regDeadlineMs);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      {/* Left: Today's Goal & Streak */}
      <div className="surface-card lg:col-span-5 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep">
              <Target className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-ink leading-snug">
                আজকের প্রস্তুতি লক্ষ্য
              </h3>
              <p className="text-[11.5px] text-ink-muted truncate">
                {userStats.levelTitle} · {toBanglaDigits(userStats.xp)} XP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 rounded-lg bg-warn-bg border border-warn-line px-2 py-1 text-[11px] font-bold text-warn tabular-nums">
              <Flame className="h-3.5 w-3.5" />
              {toBanglaDigits(userStats.streak)} দিন
            </span>
            {userRank !== null && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-brass-tint border border-brass-line px-2 py-1 text-[11px] font-bold text-brass tabular-nums">
                <Trophy className="h-3.5 w-3.5" />#{toBanglaDigits(userRank)}
              </span>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
            <span className="font-medium text-ink-muted">
              আজকের লক্ষ্য:{' '}
              <strong className="text-ink tabular-nums">
                {toBanglaDigits(dailyQuestionGoal)}টি প্রশ্ন ({toBanglaDigits(todayCount)}/{toBanglaDigits(dailyQuestionGoal)})
              </strong>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {onChangeDailyGoal && (
                <button
                  type="button"
                  onClick={() => setEditingGoal((v) => !v)}
                  className="text-[11px] font-semibold text-ink-soft hover:text-emerald-brand cursor-pointer"
                >
                  {editingGoal ? 'বন্ধ' : 'লক্ষ্য'}
                </button>
              )}
              <span
                className={`font-bold tabular-nums ${
                  goalDone ? 'text-ok' : 'text-emerald-brand'
                }`}
              >
                {goalDone ? 'পূর্ণ!' : `${toBanglaDigits(goalPct)}%`}
              </span>
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                goalDone
                  ? 'bg-gradient-to-r from-emerald-brand to-ok'
                  : 'bg-gradient-to-r from-emerald-deep via-emerald-brand to-brass'
              }`}
              style={{ width: `${goalPct}%` }}
            />
          </div>
          {editingGoal && onChangeDailyGoal && (
            <div className="mt-2.5 flex items-center gap-1.5">
              {DAILY_GOAL_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onChangeDailyGoal(opt);
                    setEditingGoal(false);
                  }}
                  className={`flex-1 rounded-lg border py-1 text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                    dailyQuestionGoal === opt
                      ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                      : 'border-line bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  {toBanglaDigits(opt)}টি
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-line text-[11.5px] text-ink-muted">
          <span>
            সঠিকতা:{' '}
            <strong className="text-ink tabular-nums">
              {toBanglaDigits(userStats.accuracy)}%
            </strong>
          </span>
          <span>
            মোট সেশন:{' '}
            <strong className="text-ink tabular-nums">
              {toBanglaDigits(userStats.sessionsCount)}টি
            </strong>
          </span>
        </div>
      </div>

      {/* Right: Live / Next Published Contest Countdown */}
      <div className="hero-surface lg:col-span-7 rounded-2xl p-4 sm:p-5 text-white flex flex-col justify-between gap-3.5">
        {targetContest && (isLive || isUpcoming) ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {isLive ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#c93b3b] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                      এখন লাইভ পরীক্ষা চলছে!
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-white/14 px-2.5 py-0.5 text-[11px] font-semibold text-[#f5d27b]">
                      <CalendarClock className="h-3.5 w-3.5" />
                      পরবর্তী প্রতিযোগিতা
                    </span>
                  )}
                  {isUpcoming && (
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                        isRegOpen
                          ? 'bg-emerald-400/20 text-emerald-100 border border-emerald-300/30'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {isRegOpen ? 'নিবন্ধন চলছে' : 'নিবন্ধন শেষ'}
                    </span>
                  )}
                </div>
                <h3 className="mt-2 truncate text-base sm:text-lg font-bold text-white leading-snug">
                  {targetContest.title}
                </h3>
                <p className="mt-0.5 text-xs text-white/80">
                  {isLive
                    ? `শেষ হবে: ${formatDhakaDateTime(targetContest.endAtMs)}`
                    : `শুরু: ${formatDhakaDateTime(targetContest.startAtMs)} · ${toBanglaDigits(targetContest.questionCount)}টি প্রশ্ন`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onGoContest(targetContest.id)}
                className="btn-brass shrink-0"
              >
                <Award className="h-4 w-4" />
                {isLive ? 'পরীক্ষায় প্রবেশ' : 'প্রতিযোগিতায় যান'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/20 px-3 py-2.5">
              <span className="text-[11px] font-semibold text-white/85">
                {isLive ? 'শেষ হতে বাকি:' : 'শুরু হতে বাকি:'}
              </span>
              <div className="flex items-center gap-1.5 sm:gap-2 font-mono">
                {[
                  { val: cd.days, label: 'দিন' },
                  { val: cd.hours, label: 'ঘণ্টা' },
                  { val: cd.minutes, label: 'মিনিট' },
                  { val: cd.seconds, label: 'সেকেন্ড' },
                ].map((unit, idx) => (
                  <React.Fragment key={unit.label}>
                    {idx > 0 && (
                      <span className="text-sm font-bold text-[#f0d07a]/80">:</span>
                    )}
                    <div className="flex flex-col items-center rounded-lg bg-white/12 px-2 py-1 min-w-[42px]">
                      <span className="text-sm sm:text-base font-bold leading-none text-[#f5d27b] tabular-nums">
                        {toBanglaDigits(unit.val)}
                      </span>
                      <span className="mt-0.5 font-sans text-[9.5px] text-white/75">
                        {unit.label}
                      </span>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 h-full">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-white/14 px-2.5 py-0.5 text-[11px] font-semibold text-[#f5d27b]">
                <Sparkles className="h-3.5 w-3.5" />
                জাতীয় ভিত্তিক লাইভ প্রতিযোগিতা
              </div>
              <h3 className="mt-2 text-base font-bold text-white">
                {targetContest
                  ? `${targetContest.title} — ${targetContest.paperPublished ? 'ফলাফল ও প্রশ্নপত্র দেখুন' : 'ফলাফল দেখুন'}`
                  : loaded
                    ? 'সাপ্তাহিক ও বিশেষ প্রতিযোগিতায় অংশ নিন'
                    : 'প্রতিযোগিতার সময়সূচি লোড হচ্ছে…'}
              </h3>
              <p className="mt-1 text-xs text-white/80">
                স্থায়ী ৬-অঙ্কের রোল নম্বর, OMR শিট, মেধাতালিকা এবং সনদপত্র সংগ্রহ করুন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => onGoContest(targetContest?.id)}
              className="btn-brass shrink-0"
            >
              <Trophy className="h-4 w-4" />
              প্রতিযোগিতা দেখুন
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
