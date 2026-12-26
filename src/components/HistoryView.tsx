import React, { useMemo } from 'react';
import { ArrowLeft, Cloud, Clock, History, Trash2 } from 'lucide-react';
import { formatDuration } from '../lib/parser';
import type { HistoryEntry } from '../types';
import type { UserStats } from '../lib/gamification';

interface HistoryViewProps {
  history: HistoryEntry[];
  lifetimeStats?: UserStats;
  signedIn: boolean;
  userEmail?: string | null;
  cloudLoading?: boolean;
  onClearHistory: () => void;
  onStartExam: () => void;
  onBack?: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  lifetimeStats,
  signedIn,
  userEmail,
  cloudLoading,
  onClearHistory,
  onStartExam,
  onBack,
}) => {
  const stats = useMemo(() => {
    if (lifetimeStats && lifetimeStats.sessionsCount > 0) {
      return {
        sessions: lifetimeStats.sessionsCount,
        totalQuestions: lifetimeStats.totalQuestions,
        avgPct: lifetimeStats.accuracy,
        bestPct: lifetimeStats.bestPct,
      };
    }
    if (!history.length) return null;
    const totalQuestions = history.reduce((acc, h) => acc + h.total, 0);
    const totalCorrect = history.reduce((acc, h) => acc + h.c, 0);
    const avgPct = totalQuestions
      ? Math.round((totalCorrect / totalQuestions) * 100)
      : 0;
    const bestPct = Math.max(
      ...history.map((h) => (h.total ? Math.round((h.c / h.total) * 100) : 0)),
    );
    return {
      sessions: history.length,
      totalQuestions,
      avgPct,
      bestPct,
    };
  }, [history, lifetimeStats]);

  const headerBar = (
    <section className="editorial-banner relative overflow-hidden rounded-3xl p-5 sm:p-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-emerald-brand/10 dark:bg-emerald-brand/15"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="প্রোফাইলে ফিরুন"
              className="editorial-back-btn"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="inline-block text-xl sm:text-2xl font-bold text-emerald-deep dark:text-ink leading-tight">
              পরীক্ষার ইতিহাস
              <span className="editorial-underline" />
            </h2>
            <p className="mt-1 text-xs sm:text-[13px] text-ink-muted">
              {signedIn && userEmail
                ? `ক্লাউডে সংরক্ষিত · ${userEmail}`
                : 'এই ব্রাউজারে সংরক্ষিত পূর্ববর্তী সেশনসমূহ'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onStartExam}
          className="btn-primary h-10 rounded-full px-4 text-xs sm:text-[13px] shrink-0"
        >
          নতুন পরীক্ষা
        </button>
      </div>
    </section>
  );

  const syncNotice = null;

  if (cloudLoading) {
    return (
      <div className="animate-slide-in-right space-y-4">
        {headerBar}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-2xl skeleton-shimmer" />
          ))}
        </div>
        <div className="h-48 rounded-2xl skeleton-shimmer" />
      </div>
    );
  }

  if (!history.length) {
    const hasPreserved = Boolean(lifetimeStats && lifetimeStats.sessionsCount > 0);
    return (
      <div className="animate-slide-in-right space-y-4">
        {headerBar}
        {syncNotice}
        {stats && hasPreserved && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="animate-card-rise stagger-1 rounded-2xl border border-line bg-surface p-5 shadow-xs">
              <div className="text-xs font-medium text-ink-muted">মোট সেশন</div>
              <div className="mt-1 text-3xl font-bold text-ink tabular-nums">
                {stats.sessions}
              </div>
            </div>
            <div className="animate-card-rise stagger-2 rounded-2xl border border-emerald-brand/25 bg-gradient-to-br from-emerald-tint/60 to-surface p-5 shadow-xs dark:from-emerald-brand/12 dark:to-surface">
              <div className="text-xs font-medium text-ink-muted">গড় নির্ভুলতা</div>
              <div className="mt-1 text-3xl font-bold text-emerald-deep dark:text-[#7de0b7] tabular-nums">
                {stats.avgPct}%
              </div>
            </div>
            <div className="animate-card-rise stagger-3 rounded-2xl border border-brass-line/80 bg-gradient-to-br from-brass-tint/65 to-surface p-5 shadow-xs dark:from-brass/12 dark:to-surface dark:border-brass/30">
              <div className="text-xs font-medium text-ink-muted">সর্বোচ্চ নির্ভুলতা</div>
              <div className="mt-1 text-3xl font-bold text-brass tabular-nums">
                {stats.bestPct}%
              </div>
            </div>
            <div className="animate-card-rise stagger-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
              <div className="text-xs font-medium text-ink-muted">মোট প্রশ্ন চর্চা</div>
              <div className="mt-1 text-3xl font-bold text-ink tabular-nums">
                {stats.totalQuestions}
              </div>
            </div>
          </section>
        )}
        <div className="editorial-banner animate-card-rise stagger-2 rounded-3xl p-8 sm:p-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-emerald-brand border border-emerald-brand/20 shadow-xs">
            <History className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-emerald-deep dark:text-ink">
            {hasPreserved ? 'ইতিহাসের তালিকা খালি রাখা হয়েছে' : 'ইতিহাস এখনো খালি'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
            {hasPreserved && lifetimeStats
              ? `স্টোরেজ বাঁচাতে পুরোনো সেশন তালিকা মুছে ফেলা হলেও আপনার মোট ${lifetimeStats.sessionsCount}টি সেশন, ${lifetimeStats.xp} XP ও পদ (${lifetimeStats.levelTitle}) সম্পূর্ণ সুরক্ষিত আছে।`
              : 'পরীক্ষা বা অনুশীলন শেষ করলে আপনার প্রতিটি সেশনের স্কোর, সময় ও বিষয়ভিত্তিক ফলাফল এখানে সংরক্ষিত থাকবে।'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="btn-secondary h-11 rounded-full px-5 text-sm"
              >
                <ArrowLeft className="h-4 w-4" />
                ফিরে যান
              </button>
            )}
            <button
              type="button"
              onClick={onStartExam}
              className="btn-primary h-11 rounded-full px-6 text-sm"
            >
              নতুন পরীক্ষা শুরু করুন
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-slide-in-right space-y-5">
      {headerBar}
      {syncNotice}

      {/* Performance Summary Strip */}
      {stats && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="animate-card-rise stagger-1 rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="text-xs font-medium text-ink-muted">মোট সেশন</div>
            <div className="mt-1 text-3xl font-bold text-ink tabular-nums">
              {stats.sessions}
            </div>
          </div>
          <div className="animate-card-rise stagger-2 rounded-2xl border border-emerald-brand/25 bg-gradient-to-br from-emerald-tint/60 to-surface p-5 shadow-xs dark:from-emerald-brand/12 dark:to-surface">
            <div className="text-xs font-medium text-ink-muted">গড় নির্ভুলতা</div>
            <div className="mt-1 text-3xl font-bold text-emerald-deep dark:text-[#7de0b7] tabular-nums">
              {stats.avgPct}%
            </div>
          </div>
          <div className="animate-card-rise stagger-3 rounded-2xl border border-brass-line/80 bg-gradient-to-br from-brass-tint/65 to-surface p-5 shadow-xs dark:from-brass/12 dark:to-surface dark:border-brass/30">
            <div className="text-xs font-medium text-ink-muted">সর্বোচ্চ নির্ভুলতা</div>
            <div className="mt-1 text-3xl font-bold text-brass tabular-nums">
              {stats.bestPct}%
            </div>
          </div>
          <div className="animate-card-rise stagger-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <div className="text-xs font-medium text-ink-muted">মোট প্রশ্ন চর্চা</div>
            <div className="mt-1 text-3xl font-bold text-ink tabular-nums">
              {stats.totalQuestions}
            </div>
          </div>
        </section>
      )}

      {/* History List */}
      <section className="surface-card animate-card-rise stagger-2 rounded-3xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/40 px-5 sm:px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-emerald-deep dark:text-ink">আগের ফলাফল</h2>
            <p className="text-xs text-ink-muted tabular-nums">
              সর্বশেষ {history.length}টি সেশন ({signedIn ? 'ক্লাউডে সংরক্ষিত' : 'এই browser-এ সংরক্ষিত'})
            </p>
          </div>
          <button
            type="button"
            onClick={onClearHistory}
            className="btn-danger h-9 rounded-full px-3.5 text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            ইতিহাস মুছুন
          </button>
        </div>

        <div className="divide-y divide-line">
          {history.map((h, idx) => {
            const pct = h.total ? Math.round((h.c / h.total) * 100) : 0;
            return (
              <div
                key={h.id || `${h.d}-${idx}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-4 hover:bg-canvas/50 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    <span className="font-bold text-ink tabular-nums">
                      {Number(h.score.toFixed(2))} / {h.total}
                    </span>
                    <span aria-hidden="true" className="text-line-strong">
                      ·
                    </span>
                    <span className="font-semibold text-emerald-brand tabular-nums">
                      {pct}%
                    </span>
                    <span aria-hidden="true" className="text-line-strong">
                      ·
                    </span>
                    <span className="text-xs font-medium text-brass">
                      {h.mode === 'exam' ? 'Model Test' : 'Practice'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted tabular-nums">
                    <span>{new Date(h.d).toLocaleString('bn-BD')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDuration(h.secs)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-ok font-medium">সঠিক {h.c}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-bad font-medium">ভুল {h.w}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-warn font-medium">বাদ {h.s}</span>
                  </div>

                  {h.cm && Object.keys(h.cm).length > 0 && (
                    <p className="text-xs text-ink-soft leading-relaxed">
                      {Object.entries(h.cm)
                        .map(([cat, [a, b]]) => `${cat} ${a}/${b}`)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                <div className="w-full sm:w-28 shrink-0">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className="h-full rounded-full bg-emerald-brand origin-left"
                      style={{ transform: `scaleX(${pct / 100})` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
