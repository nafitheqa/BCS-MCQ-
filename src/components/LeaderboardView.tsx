import React from 'react';
import { Crown, Flame, LogIn, RefreshCw, Target, Trophy, Zap } from 'lucide-react';
import { getInitials } from '../lib/gamification';
import { getRankBadgeMeta } from '../lib/studyTools';
import type { LeaderboardEntry } from '../types';

interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  loading: boolean;
  currentUserId?: string | null;
  currentUserXp: number;
  isSignedIn: boolean;
  onRefresh: () => void;
  onOpenLogin: () => void;
}

/**
 * Clean, motivating public leaderboard displaying non-PII learner progress
 * (no emails or private contact info are ever stored or rendered here).
 */
export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  entries,
  loading,
  currentUserId,
  currentUserXp,
  isSignedIn,
  onRefresh,
  onOpenLogin,
}) => {
  const myIndex = currentUserId
    ? entries.findIndex((e) => e.uid === currentUserId)
    : -1;
  const myRank = myIndex >= 0 ? myIndex + 1 : null;
  const myXp = myIndex >= 0 ? entries[myIndex].xp : currentUserXp;
  const entryAbove = myIndex > 0 ? entries[myIndex - 1] : null;
  const gapToAbove =
    entryAbove && myIndex >= 0
      ? Math.max(0, entryAbove.xp - entries[myIndex].xp)
      : 0;

  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  const renderPodiumCard = (
    entry: LeaderboardEntry | undefined,
    rank: 1 | 2 | 3,
  ) => {
    if (!entry) return <div key={`empty-${rank}`} className="hidden sm:block" />;
    const isMe = Boolean(currentUserId && entry.uid === currentUserId);
    const isFirst = rank === 1;
    const styleMap = {
      1: {
        wrap: 'border-brass-line bg-gradient-to-b from-[#fffaf0] to-[#faf1d8] dark:from-[#262012] dark:to-[#1a150b] sm:-mt-4 shadow-[0_14px_30px_-14px_rgba(176,125,34,0.45)] dark:shadow-none',
        avatar: 'bg-brass text-[#11221c] border-[#fff3c9] dark:border-[#6a5220]',
        badge: 'bg-brass text-[#11221c]',
      },
      2: {
        wrap: 'border-slate-200 dark:border-line bg-gradient-to-b from-white to-slate-50 dark:from-[#192923] dark:to-[#14211c]',
        avatar: 'bg-slate-200 text-slate-800 border-white dark:bg-[#243931] dark:text-ink dark:border-line-strong',
        badge: 'bg-slate-200 text-slate-800 dark:bg-[#243931] dark:text-ink',
      },
      3: {
        wrap: 'border-orange-200/80 dark:border-amber-800/50 bg-gradient-to-b from-white to-orange-50/70 dark:from-[#221a14] dark:to-[#17120e]',
        avatar: 'bg-amber-700/90 text-white border-orange-100 dark:border-amber-800/60',
        badge: 'bg-amber-700/90 text-white',
      },
    }[rank];

    return (
      <div
        key={entry.uid}
        className={`relative flex flex-col items-center rounded-2xl border p-4 text-center transition-transform ${styleMap.wrap} ${
          isMe ? 'ring-2 ring-emerald-brand ring-offset-2' : ''
        }`}
      >
        {isFirst && (
          <Crown className="h-5 w-5 text-brass mb-1" />
        )}
        <div className="relative mb-2.5">
          <div
            className={`flex ${isFirst ? 'h-16 w-16 text-lg' : 'h-14 w-14 text-base'} items-center justify-center rounded-2xl border-2 font-bold shadow-sm ${styleMap.avatar}`}
          >
            {getInitials(entry.displayName)}
          </div>
          <span
            className={`absolute -bottom-2 left-1/2 -translate-x-1/2 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold tabular-nums shadow ${styleMap.badge}`}
          >
            #{rank}
          </span>
        </div>

        <p className="mt-1 max-w-full truncate text-sm font-bold text-ink">
          {entry.displayName}
          {isMe ? ' (আপনি)' : ''}
        </p>
        {entry.username && (
          <p className="max-w-full truncate text-[11px] font-semibold text-emerald-brand">
            @{entry.username}
          </p>
        )}
        <p className="mt-0.5 text-[10.5px] font-semibold text-brass">
          {getRankBadgeMeta(entry, rank).title}
        </p>

        <p className="mt-1 inline-flex items-center gap-1 text-base font-extrabold text-emerald-deep tabular-nums">
          <Zap className="h-3.5 w-3.5 text-brass" />
          {entry.xp} XP
        </p>

        <div className="mt-2 flex items-center justify-center gap-3 text-[11.5px] font-semibold text-ink-muted tabular-nums">
          <span className="inline-flex items-center gap-0.5">
            <Flame className="h-3.5 w-3.5 text-amber-500" />
            {entry.streak}d
          </span>
          <span className="inline-flex items-center gap-0.5">
            <Target className="h-3.5 w-3.5 text-emerald-brand" />
            {entry.accuracy}%
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="animate-soft-enter space-y-5 max-w-4xl">
      {/* Hero Banner */}
      <section className="hero-surface rounded-3xl p-6 sm:p-7 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brass text-[#11221c] shadow-[inset_0_1px_0_rgba(255,248,224,0.6),0_6px_16px_rgba(0,0,0,0.22)]">
              <Trophy className="h-7 w-7" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white leading-tight">
                লিডারবোর্ড
              </h2>
              <p className="mt-0.5 text-[13px] text-white/80">
                {myRank
                  ? `আপনার অবস্থান #${myRank} · ${myXp} XP${
                      entryAbove
                        ? ` · পরের ধাপে উঠতে আর ${gapToAbove} XP`
                        : ' · আপনি এখন শীর্ষে!'
                    }`
                  : isSignedIn
                    ? 'একটি অনুশীলন শেষ করলেই আপনার নাম র‍্যাংকিংয়ে যুক্ত হবে।'
                    : 'লগইন করে র‍্যাংকিংয়ে নিজের অবস্থান দেখুন।'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isSignedIn && (
              <button
                type="button"
                onClick={onOpenLogin}
                className="btn-brass h-10 px-4 text-xs sm:text-[13px]"
              >
                <LogIn className="h-4 w-4" />
                যুক্ত হোন
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              রিফ্রেশ
            </button>
          </div>
        </div>
      </section>

      {loading && entries.length === 0 ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-44 rounded-2xl skeleton-shimmer" />
            ))}
          </div>
          <div className="space-y-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-16 rounded-2xl skeleton-shimmer" />
            ))}
          </div>
        </div>
      ) : entries.length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center space-y-2">
          <Trophy className="mx-auto h-10 w-10 text-ink-soft" />
          <h3 className="text-base font-bold text-ink">এখনও কেউ র‍্যাংকিংয়ে যুক্ত হয়নি</h3>
          <p className="text-xs text-ink-muted">
            লগইন করে প্রথম একটি অনুশীলন বা পরীক্ষা সম্পন্ন করে শীর্ষে জায়গা করে নিন!
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Podium */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 sm:items-end">
            <div className="order-2 sm:order-1">
              {renderPodiumCard(top3[1], 2)}
            </div>
            <div className="order-1 sm:order-2">
              {renderPodiumCard(top3[0], 1)}
            </div>
            <div className="order-3">
              {renderPodiumCard(top3[2], 3)}
            </div>
          </section>

          {/* Ranked List (#4+) */}
          {rest.length > 0 && (
            <section className="surface-card rounded-2xl overflow-hidden divide-y divide-line">
              {rest.map((entry, idx) => {
                const rank = idx + 4;
                const isMe = Boolean(currentUserId && entry.uid === currentUserId);
                return (
                  <div
                    key={entry.uid}
                    className={`flex items-center gap-3.5 px-4 sm:px-5 py-3.5 transition-colors ${
                      isMe ? 'bg-emerald-tint/65' : 'hover:bg-canvas/70'
                    }`}
                  >
                    <span className="w-8 shrink-0 text-center text-sm font-bold text-ink-muted tabular-nums">
                      #{rank}
                    </span>

                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                        isMe
                          ? 'bg-emerald-deep text-[#f0d07a]'
                          : 'bg-surface-subtle text-ink'
                      }`}
                    >
                      {getInitials(entry.displayName)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                        <p className="text-sm font-bold text-ink truncate">
                          {entry.displayName}
                        </p>
                        {entry.username && (
                          <span className="truncate text-[11.5px] font-semibold text-emerald-brand">
                            @{entry.username}
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-brass">
                          · {getRankBadgeMeta(entry, rank).title}
                        </span>
                        {isMe && (
                          <span className="inline-flex items-center rounded-md bg-emerald-deep px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            আপনি
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[11.5px] text-ink-muted tabular-nums mt-0.5">
                        <span className="inline-flex items-center gap-0.5">
                          <Flame className="h-3 w-3 text-amber-500" />
                          {entry.streak} দিন স্ট্রিক
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Target className="h-3 w-3 text-emerald-brand" />
                          {entry.accuracy}%
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-sm font-extrabold text-emerald-deep tabular-nums">
                        {entry.xp} XP
                      </p>
                      <p className="text-[11px] text-ink-soft tabular-nums">
                        {entry.sessionsCount} সেশন
                      </p>
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </div>
  );
};
