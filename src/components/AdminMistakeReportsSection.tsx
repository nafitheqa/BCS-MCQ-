import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flag,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { formatBangladeshDateTime } from '../lib/parser';
import type {
  MistakeReport,
  MistakeReportSource,
  MistakeReportStatus,
  MistakeReportType,
} from '../types';

interface AdminMistakeReportsSectionProps {
  reports: MistakeReport[];
  loading: boolean;
  onRefresh: () => void;
  onJumpToQuestion: (report: MistakeReport) => void;
  onUpdateStatus: (
    report: MistakeReport,
    status: MistakeReportStatus,
    adminNote?: string,
  ) => Promise<void>;
}

const TYPE_LABELS: Record<MistakeReportType, string> = {
  wrong_answer: 'উত্তর ভুল',
  typo: 'বানান ভুল',
  options: 'অপশন সমস্যা',
  explanation: 'ব্যাখ্যা অস্পষ্ট',
  other: 'অন্যান্য',
};

const SOURCE_LABELS: Record<MistakeReportSource, string> = {
  library: 'প্রশ্নব্যাংক',
  practice: 'অনুশীলন',
  exam: 'লাইভ পরীক্ষা',
  review: 'ফলাফল রিভিউ',
};

export const AdminMistakeReportsSection: React.FC<AdminMistakeReportsSectionProps> = ({
  reports,
  loading,
  onRefresh,
  onJumpToQuestion,
  onUpdateStatus,
}) => {
  const [open, setOpen] = useState(
    () => reports.some((r) => r.status === 'open'),
  );
  const [filter, setFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const openCount = useMemo(
    () => reports.filter((r) => r.status === 'open').length,
    [reports],
  );
  const resolvedCount = useMemo(
    () => reports.filter((r) => r.status === 'resolved').length,
    [reports],
  );

  const visibleReports = useMemo(() => {
    if (filter === 'open') return reports.filter((r) => r.status === 'open');
    if (filter === 'resolved') return reports.filter((r) => r.status === 'resolved');
    return reports;
  }, [reports, filter]);

  const handleStatusChange = async (
    report: MistakeReport,
    status: MistakeReportStatus,
  ) => {
    setBusyId(report.id);
    try {
      const note =
        status === 'resolved'
          ? (noteDrafts[report.id] ?? report.adminNote ?? '').trim()
          : report.adminNote;
      await onUpdateStatus(report, status, note);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="surface-card rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-3.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bad-bg text-bad border border-bad-line/60">
            <Flag className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-[15px] font-bold text-ink leading-snug">
                প্রশ্নে ভুলের রিপোর্ট
              </h3>
              <span className="text-xs font-medium text-ink-soft tabular-nums">
                {openCount > 0 ? (
                  <span className="font-bold text-bad">{openCount}টি অপেক্ষমান</span>
                ) : (
                  'কোনো অপেক্ষমান নেই'
                )}
                {resolvedCount > 0 && (
                  <span className="ml-1 text-ink-soft">
                    · {resolvedCount}টি সমাধান
                  </span>
                )}
              </span>
            </div>
            <p className="text-[11.5px] text-ink-muted truncate">
              সরাসরি প্রশ্নে যান, সংশোধন করুন এবং সমাধান চিহ্নিত করুন
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            aria-label="রিপোর্ট রিফ্রেশ করুন"
            title="রিফ্রেশ"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? 'সংক্ষেপ করুন' : 'খুলুন'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong transition-colors cursor-pointer"
          >
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-line px-4 sm:px-5 py-4 space-y-3.5">
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-canvas p-1">
              {(
                [
                  { id: 'open', label: 'অপেক্ষমান', count: openCount },
                  { id: 'resolved', label: 'সমাধান', count: resolvedCount },
                  { id: 'all', label: 'সব', count: reports.length },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    filter === t.id
                      ? 'bg-emerald-deep text-white shadow-xs'
                      : 'text-ink-muted hover:text-ink hover:bg-surface/70'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`tabular-nums text-[11px] ${
                      filter === t.id ? 'text-white/80' : 'text-ink-soft'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              ))}
            </div>
            <span className="text-[11px] text-ink-soft">সময়: বাংলাদেশ (BST)</span>
          </div>

          {loading && reports.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-brand" />
              <span>রিপোর্ট লোড হচ্ছে…</span>
            </div>
          ) : visibleReports.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line bg-canvas/50 px-4 py-7 text-center text-xs text-ink-soft">
              {filter === 'open'
                ? 'এই মুহূর্তে কোনো অপেক্ষমান ভুলের রিপোর্ট নেই।'
                : filter === 'resolved'
                  ? 'এখনো কোনো রিপোর্ট সমাধান হিসেবে চিহ্নিত হয়নি।'
                  : 'এখনো কোনো ভুলের রিপোর্ট আসেনি।'}
            </p>
          ) : (
            <div className="space-y-3">
              {visibleReports.map((rep) => {
                const isBusy = busyId === rep.id;
                const isResolved = rep.status === 'resolved';
                const draftNote = noteDrafts[rep.id] ?? rep.adminNote ?? '';
                return (
                  <article
                    key={rep.id}
                    className={`rounded-2xl border p-4 space-y-2.5 transition-colors ${
                      isResolved
                        ? 'border-line bg-canvas/50'
                        : 'border-bad-line/60 bg-surface'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
                          <span
                            className={`font-bold ${
                              isResolved ? 'text-ok' : 'text-bad'
                            }`}
                          >
                            {isResolved ? 'সমাধান হয়েছে' : 'অপেক্ষমান'}
                          </span>
                          <span className="text-line-strong">·</span>
                          <span className="font-semibold text-ink">
                            {TYPE_LABELS[rep.mistakeType]}
                          </span>
                          <span className="text-line-strong">·</span>
                          <span className="text-ink-muted">
                            {SOURCE_LABELS[rep.source]}
                          </span>
                          <span className="text-line-strong">·</span>
                          <span className="text-ink-soft">
                            {formatBangladeshDateTime(rep.createdAtMs)}
                          </span>
                        </div>

                        <p className="text-xs font-bold text-emerald-deep">
                          {rep.questionRef}
                        </p>
                        <p className="text-[11.5px] text-ink-muted">
                          রিপোর্টকারী:{' '}
                          <strong className="text-ink">{rep.reporterName}</strong>
                          {rep.reporterUsername && (
                            <span className="ml-1 font-semibold text-emerald-brand">
                              @{rep.reporterUsername}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onJumpToQuestion(rep)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-brand/40 bg-emerald-tint px-2.5 text-xs font-bold text-emerald-deep hover:bg-emerald-brand hover:text-white transition-colors cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>প্রশ্নে যান</span>
                        </button>
                      </div>
                    </div>

                    <p className="rounded-xl border border-line/70 bg-canvas/70 px-3 py-2 text-xs text-ink whitespace-pre-wrap leading-relaxed">
                      <span className="font-semibold text-ink-muted">প্রশ্ন: </span>
                      {rep.questionText}
                    </p>

                    <p className="rounded-xl border border-brass-line/70 bg-brass-tint/50 px-3 py-2 text-xs text-ink whitespace-pre-wrap leading-relaxed">
                      <span className="font-semibold text-[#6b4d12]">মন্তব্য: </span>
                      {rep.comment}
                    </p>

                    {!isResolved ? (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                        <input
                          type="text"
                          maxLength={500}
                          value={draftNote}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [rep.id]: e.target.value,
                            }))
                          }
                          placeholder="অ্যাডমিন নোট (ঐচ্ছিক, যেমন: উত্তর B→C করা হয়েছে)"
                          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(rep, 'resolved')}
                          className="btn-primary h-8 px-3.5 text-xs shrink-0 disabled:opacity-55"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>সমাধান হয়েছে</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/60 text-[11.5px] text-ink-muted">
                        <div className="min-w-0 space-y-0.5">
                          {rep.adminNote && (
                            <p className="text-ok font-medium">
                              নোট: {rep.adminNote}
                            </p>
                          )}
                          {rep.resolvedAtMs && (
                            <p className="text-ink-soft">
                              সমাধানের সময়: {formatBangladeshDateTime(rep.resolvedAtMs)}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleStatusChange(rep, 'open')}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-semibold text-ink-muted hover:text-ink transition-colors cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>আবার খুলুন</span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
