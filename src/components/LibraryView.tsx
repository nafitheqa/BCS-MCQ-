import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileDown,
  RefreshCw,
  Search,
  Tags,
  Timer,
  Trash2,
  Upload,
  X,
  Pencil,
  AlertCircle,
  CheckCircle2,
  Flag,
  FilePlus2,
  Layers,
} from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { toBanglaDigits } from '../lib/bangladesh';
import {
  countCategories,
  formatRelativeTime,
  normText,
  normalizeQuestionRow,
  splitOpts,
} from '../lib/parser';
import { parseSyncMessage } from '../lib/sync';
import type { UserStats } from '../lib/gamification';
import { ContestCountdownBanner } from './ContestCountdownBanner';
import { DailyChallengeCard } from './DailyChallengeCard';
import { FlashcardModal } from './FlashcardModal';
import { MathText } from './MathText';
import type {
  ConfirmModalState,
  Question,
  ReportMistakeTarget,
  SyncState,
} from '../types';

interface LibraryViewProps {
  questions: Question[];
  sync: SyncState;
  syncing: boolean;
  isAdmin: boolean;
  hasScript: boolean;
  sheetsConnected?: boolean;
  hasEditSheet?: boolean;
  onConnectSheets?: () => void;
  sessionCount: number;
  libCat: string;
  onLibCatChange: (cat: string) => void;
  libQ: string;
  onLibQChange: (query: string) => void;
  onSyncNow: () => void;
  onQuickStart: (mode: 'practice' | 'exam') => void;
  onOpenGuide: () => void;
  onSaveEdit: (id: string, updated: Question) => void;
  onDeleteQuestion: (id: string) => void;
  onDeleteCategory: (cat: string) => void;
  onAutoFixAll: () => void;
  onBackup: () => void;
  onRestore: (file: File) => void;
  onWipe: () => void;
  onConfirm: (state: ConfirmModalState) => void;
  onToast: (msg: string) => void;
  onGoAdmin: () => void;
  onReportMistake?: (target: ReportMistakeTarget) => void;
  onOpenSubmitQuestion?: () => void;
  userStats: UserStats;
  userRank: number | null;
  onGoContest: (contestId?: string) => void;
  highlightQuestionRequest?: { questionId: string; nonce: number } | null;
}

const PAGE_STEP = 60;

export const LibraryView: React.FC<LibraryViewProps> = ({
  questions,
  sync,
  syncing,
  isAdmin,
  hasScript,
  sheetsConnected = false,
  hasEditSheet = false,
  onConnectSheets,
  sessionCount,
  libCat,
  onLibCatChange,
  libQ,
  onLibQChange,
  onSyncNow,
  onQuickStart,
  onOpenGuide,
  onSaveEdit,
  onDeleteQuestion,
  onDeleteCategory,
  onAutoFixAll,
  onBackup,
  onRestore,
  onWipe,
  onConfirm,
  onToast,
  onGoAdmin,
  onReportMistake,
  onOpenSubmitQuestion,
  userStats,
  userRank,
  onGoContest,
  highlightQuestionRequest,
}) => {
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);

  // Edit form controlled state
  const [editCat, setEditCat] = useState('');
  const [editQ, setEditQ] = useState('');
  const [editOpts, setEditOpts] = useState('');
  const [editAns, setEditAns] = useState('A');
  const [editExp, setEditExp] = useState('');
  const [editError, setEditError] = useState('');

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );
  const effectiveCat = libCat && catCounts[libCat] ? libCat : '';
  const uncatCount = useMemo(
    () => questions.filter((q) => q.cat === 'Uncategorized').length,
    [questions],
  );

  const filteredQuestions = useMemo(() => {
    const nq = normText(libQ);
    return questions.filter((q) => {
      if (effectiveCat && q.cat !== effectiveCat) return false;
      if (!nq) return true;
      return normText(q.q + ' ' + q.opts.join(' ') + ' ' + q.cat).includes(nq);
    });
  }, [questions, effectiveCat, libQ]);

  React.useEffect(() => {
    if (!highlightQuestionRequest?.questionId) return;
    const targetId = highlightQuestionRequest.questionId;
    const idx = filteredQuestions.findIndex((q) => q.id === targetId);
    if (idx >= 0 && idx >= visibleLimit) {
      setVisibleLimit(idx + PAGE_STEP);
    }
    setHighlightedId(targetId);
    setExpandedIds((prev) => ({ ...prev, [targetId]: true }));
    const scrollTimer = window.setTimeout(() => {
      const el = document.getElementById(`lib-q-${targetId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    const clearTimer = window.setTimeout(() => {
      setHighlightedId((prev) => (prev === targetId ? null : prev));
    }, 4500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightQuestionRequest, filteredQuestions, visibleLimit]);

  const [syncStatus, syncMessage] = parseSyncMessage(sync.msg);

  const beginEdit = (q: Question) => {
    setEditingId(q.id);
    setEditCat(q.cat);
    setEditQ(q.q);
    setEditOpts(q.opts.join('\n'));
    setEditAns(OPTION_LETTERS[q.ans] || 'A');
    setEditExp(q.exp || '');
    setEditError('');
  };

  const handleCommitEdit = (original: Question) => {
    const cat = editCat.trim();
    if (!cat) {
      setEditError('Category দিন।');
      return;
    }
    const parsed = normalizeQuestionRow(
      {
        category: cat,
        question: editQ.trim(),
        options: splitOpts(editOpts),
        answer: editAns,
        explanation: editExp.trim(),
      },
      '',
    );
    if (typeof parsed === 'string') {
      setEditError(parsed);
      return;
    }
    const duplicate = questions.some(
      (x) =>
        x.id !== original.id &&
        normText(x.cat + '|' + x.q) === normText(parsed.cat + '|' + parsed.q),
    );
    if (duplicate) {
      setEditError('এই category-তে একই প্রশ্ন আগেই আছে।');
      return;
    }

    const doSave = () => {
      onSaveEdit(original.id, {
        ...original,
        cat: parsed.cat,
        q: parsed.q,
        opts: parsed.opts,
        ans: parsed.ans,
        exp: parsed.exp,
        auto: undefined,
      });
      setEditingId(null);
      setEditError('');
    };

    if (original.src === 'sheet' && !hasScript) {
      onConfirm({
        message:
          'Sheet-এ লেখার setup নেই, তাই পরের sync-এ এই বদল ফিরে যেতে পারে। তবুও save করবেন?',
        confirmLabel: 'Save করুন',
        onConfirm: doSave,
      });
    } else {
      doSave();
    }
  };

  const toggleExp = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Loading / Empty state
  if (!questions.length) {
    return (
      <div className="animate-soft-enter space-y-5">
        <div className="rounded-2xl border border-line bg-surface p-8 sm:p-10 shadow-sm">
          {syncing ? (
            <div className="flex flex-col items-start gap-4">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-tint text-emerald-brand">
                <RefreshCw className="h-5 w-5 animate-spin" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-ink">
                  প্রশ্নব্যাংক লোড হচ্ছে…
                </h2>
                <p className="mt-1.5 text-sm text-ink-muted">
                  শেয়ার্ড Google Sheet থেকে সর্বশেষ প্রশ্ন, উত্তর ও সমাধান আনা হচ্ছে।
                </p>
              </div>
              <div className="mt-2 grid w-full grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-xl bg-surface-subtle animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-xl">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-bad-bg text-bad mb-4">
                <AlertCircle className="h-5 w-5" />
              </div>
              <h2 className="text-xl font-bold text-ink">
                এখনো কোনো প্রশ্ন লোড হয়নি
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                {(syncStatus === 'er' && syncMessage) ||
                  'Google Sheet থেকে প্রশ্ন আনতে নিচের বাটনে চাপুন অথবা কিছুক্ষণ পর আবার চেষ্টা করুন।'}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onSyncNow}
                  className="btn-primary h-10 px-5 text-sm"
                >
                  <RefreshCw className="h-4 w-4" />
                  আবার চেষ্টা করুন
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onGoAdmin}
                    className="btn-secondary h-10 px-5 text-sm"
                  >
                    Admin প্যানেল
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const shown = filteredQuestions.slice(0, visibleLimit);

  return (
    <div className="animate-soft-enter space-y-6">
      {/* Primary Hero Launch Panel */}
      <section className="surface-card relative overflow-hidden rounded-3xl bg-surface">
        {/* Subtle top emerald-to-gold architectural accent bar */}
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-emerald-deep via-emerald-brand to-brass"
        />

        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11.5px] font-semibold tracking-wide text-emerald-brand">
                প্রজ্ঞাচর্চা · বিসিএস ও প্রিলিমিনারি প্রস্তুতি
              </p>
              <p className="text-xs font-medium text-ink-soft tabular-nums">
                {questions.length} প্রশ্ন · {catNames.length} বিষয় · {sessionCount} সেশন
              </p>
            </div>
            <h2
              className="text-2xl sm:text-[28px] font-bold leading-snug text-ink"
              style={{ textWrap: 'balance' }}
            >
              আজকের অনুশীলন শুরু করুন
            </h2>
            <p className="max-w-2xl text-[13.5px] leading-relaxed text-ink-muted">
              বিষয়ভিত্তিক প্রশ্নব্যাংক থেকে অনুশীলন করুন অথবা সময় ও নেগেটিভ মার্কিংসহ পূর্ণাঙ্গ মডেল টেস্ট দিন।
            </p>
          </div>

          {/* Quick Start Action Tiles */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => onQuickStart('practice')}
              className="group hero-surface flex items-center justify-between gap-3 rounded-2xl p-4 sm:p-5 text-left text-white transition-all duration-150 hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.99] cursor-pointer"
            >
              <div className="min-w-0 flex items-start gap-3.5">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 border border-white/15 text-[#f0d07a]">
                  <BookOpenCheck className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[15.5px] font-bold text-white leading-snug">
                    অনুশীলন শুরু করুন
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-white/80">
                    প্রতিটি উত্তরের পরেই সঠিক উত্তর ও সমাধান
                  </p>
                </div>
              </div>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#f0d07a] transition-transform duration-150 group-hover:translate-x-0.5">
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onQuickStart('exam')}
              className="group flex items-center justify-between gap-3 rounded-2xl border border-brass-line bg-gradient-to-br from-brass-tint/75 via-surface to-surface p-4 sm:p-5 text-left text-ink shadow-[0_2px_10px_-4px_rgba(176,125,34,0.18)] transition-all duration-150 hover:-translate-y-0.5 hover:border-brass/70 hover:shadow-[0_10px_22px_-8px_rgba(176,125,34,0.22)] active:translate-y-0 active:scale-[0.99] cursor-pointer"
            >
              <div className="min-w-0 flex items-start gap-3.5">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brass-tint border border-brass-line text-warn">
                  <Timer className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[15.5px] font-bold text-ink leading-snug">
                    পূর্ণাঙ্গ মডেল টেস্ট
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    ২৫টি প্রশ্ন · ২৫ মিনিট · প্রতি ভুলে ০.৫ কাটা
                  </p>
                </div>
              </div>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brass-tint text-warn transition-transform duration-150 group-hover:translate-x-0.5">
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Feature 2: Dashboard Daily Goal & Live Contest Countdown */}
      <ContestCountdownBanner
        userStats={userStats}
        userRank={userRank}
        onGoContest={onGoContest}
      />

      {/* Feature 12: Daily Challenge (1 curated question per Bangladesh day) */}
      <DailyChallengeCard
        questions={questions}
        onReportMistake={onReportMistake}
      />

      {/* Sync Bar & Admin Uncategorized Notice */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm">
        <div className="flex items-center gap-2 text-ink-muted min-w-0">
          <span className="truncate text-[13.5px]">
            Google Sheet সিঙ্ক · শেষ: {formatRelativeTime(sync.last)}
          </span>
          {syncStatus === 'er' && (
            <span className="font-semibold text-bad shrink-0">· সমস্যা</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenSubmitQuestion && (
            <button
              type="button"
              onClick={onOpenSubmitQuestion}
              className="btn-secondary"
            >
              <FilePlus2 className="h-4 w-4 text-brass" />
              প্রশ্ন জমা দিন
            </button>
          )}
          <button
            type="button"
            onClick={onOpenGuide}
            className="btn-secondary"
          >
            <FileDown className="h-4 w-4 text-emerald-brand" />
            PDF গাইড
          </button>
          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncing}
            className="btn-primary"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'সিঙ্ক হচ্ছে…' : 'এখনই sync'}
          </button>
        </div>
      </div>

      {isAdmin && uncatCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn-line bg-warn-bg px-4 py-3 text-sm text-warn">
          <span className="font-medium">
            Category ছাড়া {uncatCount}টি প্রশ্ন রয়েছে।
          </span>
          <button
            type="button"
            onClick={onAutoFixAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-deep px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-hover transition-colors whitespace-nowrap"
          >
            <Tags className="h-3.5 w-3.5" />
            Auto ঠিক করুন
          </button>
        </div>
      )}

      {/* Search & Category Filter Toolbar */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <input
              type="text"
              value={libQ}
              onChange={(e) => {
                onLibQChange(e.target.value);
                setVisibleLimit(PAGE_STEP);
              }}
              placeholder="প্রশ্ন, অপশন বা বিষয় খুঁজুন…"
              className="w-full rounded-xl border border-line bg-canvas/60 py-2.5 pl-10 pr-9 text-[15px] text-ink placeholder:text-ink-soft focus:border-emerald-brand focus:bg-surface focus:outline-none transition-colors"
            />
            {libQ && (
              <button
                type="button"
                onClick={() => onLibQChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-soft hover:bg-surface-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <select
            value={effectiveCat}
            onChange={(e) => {
              onLibCatChange(e.target.value);
              setVisibleLimit(PAGE_STEP);
            }}
            className="sm:w-64 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[15px] font-medium text-ink focus:border-emerald-brand focus:outline-none transition-colors"
          >
            <option value="">সব বিষয় ({questions.length})</option>
            {catNames.map((name) => (
              <option key={name} value={name}>
                {name} ({catCounts[name]})
              </option>
            ))}
          </select>

          {isAdmin && effectiveCat && (
            <button
              type="button"
              onClick={() => onDeleteCategory(effectiveCat)}
              className="btn-danger h-[46px] px-4 text-sm"
            >
              <Trash2 className="h-4 w-4" />
              বিষয় মুছুন
            </button>
          )}
        </div>

        {/* Interactive Category Single-Row Scrollable Filter Strip */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-line/70 pt-3 -mx-1 px-1">
          <button
            type="button"
            onClick={() => {
              onLibCatChange('');
              setVisibleLimit(PAGE_STEP);
            }}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-all duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
              !effectiveCat
                ? 'bg-emerald-deep text-white shadow-[0_2px_8px_-2px_rgba(6,78,59,0.4)]'
                : 'border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
            }`}
          >
            সব ({questions.length})
          </button>
          {catNames.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                onLibCatChange(name === effectiveCat ? '' : name);
                setVisibleLimit(PAGE_STEP);
              }}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-all duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
                name === effectiveCat
                  ? 'bg-emerald-deep text-white shadow-[0_2px_8px_-2px_rgba(6,78,59,0.4)]'
                  : 'border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              {name} ({catCounts[name]})
            </button>
          ))}
        </div>
      </section>

      {/* Question Bank Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
        <div>
          <h3 className="text-base font-bold text-ink">
            {effectiveCat || 'সকল প্রশ্ন'}
          </h3>
          <span className="text-[12.5px] font-medium text-ink-muted tabular-nums">
            {toBanglaDigits(filteredQuestions.length)}টি প্রশ্ন পাওয়া গেছে
          </span>
        </div>

        {filteredQuestions.length > 0 && (
          <button
            type="button"
            onClick={() => setFlashcardsOpen(true)}
            className="btn-brass"
          >
            <Layers className="h-4 w-4" />
            ফ্ল্যাশকার্ড রিভিশন ({toBanglaDigits(filteredQuestions.length)})
          </button>
        )}
      </div>

      {/* Question Cards Grid */}
      {shown.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center">
          <p className="text-sm font-medium text-ink-muted">
            আপনার অনুসন্ধানের সাথে মিলে এমন কোনো প্রশ্ন পাওয়া যায়নি।
          </p>
          <button
            type="button"
            onClick={() => {
              onLibCatChange('');
              onLibQChange('');
            }}
            className="mt-4 rounded-xl border border-line px-4 py-2 text-xs font-semibold text-emerald-brand hover:bg-emerald-tint transition-colors"
          >
            সব ফিল্টার রিসেট করুন
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {shown.map((q, idx) => {
            if (editingId === q.id && isAdmin) {
              return (
                <div
                  key={q.id}
                  className="xl:col-span-2 rounded-2xl border border-emerald-brand/50 bg-surface p-5 sm:p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-brand">
                      প্রশ্ন সম্পাদনা
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      বাতিল
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                        Category
                      </label>
                      <input
                        type="text"
                        list="edit-cat-list"
                        value={editCat}
                        onChange={(e) => setEditCat(e.target.value)}
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                      />
                      <datalist id="edit-cat-list">
                        {catNames.map((n) => (
                          <option key={n} value={n} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                        সঠিক উত্তর (Ans)
                      </label>
                      <select
                        value={editAns}
                        onChange={(e) => setEditAns(e.target.value)}
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                      >
                        {[...'ABCDEF'].map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      প্রশ্ন (Que)
                    </label>
                    <textarea
                      rows={3}
                      value={editQ}
                      onChange={(e) => setEditQ(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      অপশনসমূহ (প্রতি লাইনে একটি)
                    </label>
                    <textarea
                      rows={4}
                      value={editOpts}
                      onChange={(e) => setEditOpts(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      ব্যাখ্যা / সমাধান (Definition)
                    </label>
                    <textarea
                      rows={3}
                      value={editExp}
                      onChange={(e) => setEditExp(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                    />
                  </div>

                  {q.src === 'sheet' && (
                    sheetsConnected ? (
                      <div className="flex items-center gap-2 rounded-xl border border-ok-line bg-ok-bg px-3.5 py-2 text-xs font-semibold text-ok">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Google Sheet সরাসরি সংযুক্ত — Save চাপলে সরাসরি Sheet-এ প্রশ্নটি আপডেট হয়ে যাবে।</span>
                      </div>
                    ) : hasEditSheet ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brass-line bg-brass-tint px-3.5 py-2 text-xs text-[#6b4d12]">
                        <span>Google Sheet-এ সরাসরি আপডেট পাঠানোর জন্য সংযোগ দিন:</span>
                        {onConnectSheets && (
                          <button
                            type="button"
                            onClick={onConnectSheets}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-brass px-2.5 py-1 font-bold text-[#11221c] hover:bg-brass/80 transition-colors cursor-pointer"
                          >
                            Sheet কানেক্ট করুন
                          </button>
                        )}
                      </div>
                    ) : !hasScript ? (
                      <p className="rounded-xl border border-line bg-canvas px-3.5 py-2 text-xs text-ink-muted">
                        💡 বদলটি এই ডিভাইসে থাকবে। সরাসরি Google Sheet-এ সংরক্ষণ চাইলে Admin প্যানেলে Edit Sheet যুক্ত করুন।
                      </p>
                    ) : null
                  )}

                  {editError && (
                    <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2 text-xs font-medium text-bad">
                      {editError}
                    </p>
                  )}

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCommitEdit(q)}
                      className="rounded-xl bg-emerald-deep px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-hover transition-colors"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink-muted hover:text-ink transition-colors"
                    >
                      বাতিল
                    </button>
                  </div>
                </div>
              );
            }

            const isMath = /গণিত|math/i.test(q.cat);
            const isExpOpen = Boolean(expandedIds[q.id]);

            const isHighlighted = highlightedId === q.id;
            return (
              <article
                id={`lib-q-${q.id}`}
                key={q.id}
                className={`surface-card surface-card-interactive flex flex-col rounded-2xl p-5 transition-all ${
                  isHighlighted
                    ? 'ring-2 ring-brass border-brass shadow-[0_0_0_4px_rgba(223,176,75,0.22)]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[13px] text-ink-muted">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="tabular-nums text-ink-soft">
                      #{idx + 1}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-brass truncate">
                      {q.cat}
                    </span>
                    {q.auto && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-ink-soft">auto</span>
                      </>
                    )}
                    {q.submittedBy && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-emerald-brand">
                          Submitted by @{q.submittedBy}
                        </span>
                      </>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => beginEdit(q)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-emerald-brand hover:bg-emerald-tint transition-colors"
                      >
                        <Pencil className="h-3 w-3" />
                        সম্পাদনা
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteQuestion(q.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-bad hover:bg-bad-bg transition-colors"
                      >
                        <Trash2 className="h-3 w-3" />
                        মুছুন
                      </button>
                    </div>
                  )}
                </div>

                <h4 className="mt-2.5 text-[16.5px] font-semibold leading-[1.65] text-ink whitespace-pre-wrap">
                  <MathText text={q.q} cat={q.cat} />
                </h4>

                <ul className="mt-3.5 space-y-1.5 text-[15px]">
                  {q.opts.map((opt, optIdx) => {
                    const isAns = optIdx === q.ans;
                    return (
                      <li
                        key={optIdx}
                        className={`flex items-baseline gap-2.5 rounded-xl px-3 py-2 transition-colors ${
                          isAns
                            ? 'bg-ok-bg text-ok font-semibold'
                            : 'text-ink-muted'
                        }`}
                      >
                        <span
                          className={`text-[14.5px] font-semibold shrink-0 w-5 ${
                            isAns ? 'text-ok' : 'text-ink-soft'
                          }`}
                        >
                          {OPTION_LETTERS[optIdx]}.
                        </span>
                        <span className="flex-1 min-w-0 leading-[1.6]">
                          <MathText text={opt} cat={q.cat} />
                        </span>
                        {isAns && (
                          <Check className="h-4 w-4 shrink-0 self-center text-ok" />
                        )}
                      </li>
                    );
                  })}
                </ul>

                {(q.exp || onReportMistake) && (
                  <div className="mt-3.5 pt-3 border-t border-line/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {q.exp ? (
                        <button
                          type="button"
                          onClick={() => toggleExp(q.id)}
                          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-emerald-brand hover:text-emerald-deep transition-colors cursor-pointer"
                        >
                          {isExpOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          {isMath
                            ? isExpOpen
                              ? 'সমাধান লুকান'
                              : 'সমাধান দেখুন'
                            : isExpOpen
                              ? 'ব্যাখ্যা লুকান'
                              : 'ব্যাখ্যা দেখুন'}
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
                              questionRef: `প্রশ্নব্যাংক · ${q.cat} · #${idx + 1}`,
                              source: 'library',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-soft hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                        >
                          <Flag className="h-3 w-3" />
                          <span>ভুল রিপোর্ট</span>
                        </button>
                      )}
                    </div>

                    {q.exp && isExpOpen && (
                      <div className="rounded-xl border border-brass-line bg-brass-tint px-3.5 py-2.5 text-[14px] leading-relaxed text-ink whitespace-pre-wrap">
                        <MathText text={q.exp} cat={q.cat} />
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Load More Pagination */}
      {filteredQuestions.length > shown.length && (
        <div className="flex flex-col items-center gap-2.5 pt-2">
          <p className="text-xs text-ink-muted tabular-nums">
            দেখানো হচ্ছে {shown.length} / {filteredQuestions.length}টি প্রশ্ন
          </p>
          <button
            type="button"
            onClick={() => setVisibleLimit((v) => v + PAGE_STEP)}
            className="btn-secondary h-11 px-6 text-sm text-emerald-deep"
          >
            আরও প্রশ্ন দেখুন (+{Math.min(PAGE_STEP, filteredQuestions.length - shown.length)})
          </button>
        </div>
      )}

      {/* Printable Guide Book Banner */}
      <section className="surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl p-6">
        <div className="max-w-lg">
          <h3 className="text-lg font-bold text-ink">
            Guide Book (PDF) · গাইড বই হিসেবে সংরক্ষণ
          </h3>
          <p className="mt-1 text-sm text-ink-muted leading-relaxed">
            সব বা নির্দিষ্ট বিষয়ের প্রশ্ন ও উত্তর দুই-কলামের A4 বইয়ের মতো সাজিয়ে Preview দেখুন এবং সরাসরি PDF হিসেবে সেভ করুন।
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenGuide}
          className="btn-primary h-11 px-6 text-sm shrink-0"
        >
          <FileDown className="h-4 w-4" />
          গাইড বানান
        </button>
      </section>

      {/* Admin Backup Card */}
      {isAdmin && (
        <section className="surface-card rounded-2xl p-6">
          <h3 className="text-base font-bold text-ink">Backup ও ডেটা ব্যবস্থাপনা</h3>
          <p className="mt-1 text-sm text-ink-muted">
            Browser data মুছলে ইতিহাস হারিয়ে যেতে পারে। নিয়মিত backup রেখে দিন।
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onBackup}
              className="btn-secondary h-10 px-4 text-sm"
            >
              <Download className="h-4 w-4" />
              Backup নামান
            </button>
            <label className="btn-secondary h-10 px-4 text-sm cursor-pointer">
              <Upload className="h-4 w-4" />
              Restore
              <input
                type="file"
                accept=".json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onRestore(file);
                    e.target.value = '';
                  } else {
                    onToast('কোনো ফাইল বাছাই করা হয়নি।');
                  }
                }}
              />
            </label>
            <button
              type="button"
              onClick={onWipe}
              className="btn-danger h-10 px-4 text-sm"
            >
              <Trash2 className="h-4 w-4" />
              সব মুছুন
            </button>
          </div>
        </section>
      )}

      {/* Feature 13: Flashcard Revision Modal */}
      <FlashcardModal
        open={flashcardsOpen}
        onClose={() => setFlashcardsOpen(false)}
        questions={filteredQuestions}
        categoryLabel={
          effectiveCat || (libQ ? `খোঁজ: "${libQ}"` : 'সকল বিষয়')
        }
        onReportMistake={onReportMistake}
      />
    </div>
  );
};
