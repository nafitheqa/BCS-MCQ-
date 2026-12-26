import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileDown,
  GraduationCap,
  RefreshCw,
  RotateCcw,
  Search,
  Swords,
  Tags,
  Timer,
  Trash2,
  Upload,
  WifiOff,
  X,
  Pencil,
  AlertCircle,
  CheckCircle2,
  Flag,
  FilePlus2,
  Layers,
  Calculator,
  Film,
  Gamepad2,
  Newspaper,
} from 'lucide-react';
import heroStudyBooksImg from '../assets/images/hero_study_books_1798299422457.jpg';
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
import {
  loadContinueReading,
  loadLibFontScale,
  saveContinueReading,
  saveLibFontScale,
  type ContinueReadingState,
  type LibFontScale,
} from '../lib/studyTools';
import { ContestCountdownBanner } from './ContestCountdownBanner';
import { DailyChallengeCard } from './DailyChallengeCard';
import { FlashcardModal } from './FlashcardModal';
import { MathShortcutModal } from './MathShortcutModal';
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
  currentUserId?: string;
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
  onOpenAnimations: () => void;
  onOpenGames: () => void;
  onOpenBlog: () => void;
  highlightQuestionRequest?: { questionId: string; nonce: number } | null;
  bookmarkedIds: string[];
  onToggleBookmark: (id: string) => void;
  onStartBookmarkExam?: (mode: 'practice' | 'exam', customQs?: Question[]) => void;
  mistakeCount: number;
  dueMistakeCount?: number;
  onOpenMistakeNotebook: () => void;
  onStartDueRevision?: () => void;
  onOpenChallengeModal: () => void;
  dailyQuestionGoal: number;
  todayQuestionCount: number;
  onChangeDailyGoal: (goal: number) => void;
  appZoom?: number;
  onSetAppZoom?: (zoom: number) => void;
  onOpenSyllabus?: () => void;
  offlinePackCount?: number;
  offlineQueueCount?: number;
  onSaveOfflinePack?: () => void;
}

const PAGE_STEP = 60;

export const LibraryView: React.FC<LibraryViewProps> = ({
  questions,
  sync,
  syncing,
  isAdmin,
  currentUserId,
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
  onOpenAnimations,
  onOpenGames,
  onOpenBlog,
  highlightQuestionRequest,
  bookmarkedIds,
  onToggleBookmark,
  onStartBookmarkExam,
  mistakeCount,
  dueMistakeCount = 0,
  onOpenMistakeNotebook,
  onStartDueRevision,
  onOpenChallengeModal,
  dailyQuestionGoal,
  todayQuestionCount,
  onChangeDailyGoal,
  appZoom = 1,
  onSetAppZoom,
  onOpenSyllabus,
  offlinePackCount = 0,
  offlineQueueCount = 0,
  onSaveOfflinePack,
}) => {
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);
  const [mathShortcutsOpen, setMathShortcutsOpen] = useState(false);
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [hideAnswers, setHideAnswers] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [libFontScale, setLibFontScale] = useState<LibFontScale>(() => loadLibFontScale());
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [continueState, setContinueState] = useState<ContinueReadingState | null>(() =>
    loadContinueReading(),
  );
  const bookmarkedSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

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
      if (onlyBookmarked && !bookmarkedSet.has(q.id)) return false;
      if (effectiveCat && q.cat !== effectiveCat) return false;
      if (!nq) return true;
      return normText(q.q + ' ' + q.opts.join(' ') + ' ' + q.cat).includes(nq);
    });
  }, [questions, effectiveCat, libQ, onlyBookmarked, bookmarkedSet]);

  const handleSetFontScale = (scale: LibFontScale) => {
    setLibFontScale(scale);
    saveLibFontScale(scale);
    if (onSetAppZoom) {
      const targetZoom = scale === 'sm' ? 0.9 : scale === 'lg' ? 1.15 : 1;
      onSetAppZoom(targetZoom);
    }
    const label = scale === 'sm' ? 'ছোট' : scale === 'lg' ? 'বড়' : 'মাঝারি';
    onToast(`লেখার মাপ: ${label}`);
  };

  const handleTrackReading = (q: Question, idx: number) => {
    const state: ContinueReadingState = {
      cat: effectiveCat || q.cat,
      questionId: q.id,
      indexNumber: idx + 1,
      preview: q.q.slice(0, 72),
      updatedAt: Date.now(),
    };
    setContinueState(state);
    saveContinueReading(state);
  };

  const handleContinueJump = () => {
    if (!continueState) return;
    setOnlyBookmarked(false);
    onLibQChange('');
    onLibCatChange(catCounts[continueState.cat] ? continueState.cat : '');
    const targetId = continueState.questionId;
    const pool = catCounts[continueState.cat]
      ? questions.filter((q) => q.cat === continueState.cat)
      : questions;
    const idx = pool.findIndex((q) => q.id === targetId);
    if (idx >= 0 && idx >= visibleLimit) {
      setVisibleLimit(idx + PAGE_STEP);
    }
    setHighlightedId(targetId);
    window.setTimeout(() => {
      const el = document.getElementById(`lib-q-${targetId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
    window.setTimeout(() => {
      setHighlightedId((prev) => (prev === targetId ? null : prev));
    }, 3500);
  };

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

    if (original.src === 'sheet' && !hasScript && !sheetsConnected) {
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
                    className="h-28 rounded-xl skeleton-shimmer"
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
    <div className="animate-soft-enter space-y-5">
      {/* Primary Editorial Hero Banner */}
      <section className="editorial-banner relative overflow-hidden rounded-3xl px-4 py-4 sm:px-7 sm:py-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-brass/10 dark:bg-brass/12"
        />
        <div className="relative z-10 flex items-center justify-between gap-3 sm:gap-6">
          <div className="min-w-0 flex-1 space-y-2 sm:space-y-2.5">
            {/* Clean unboxed kicker */}
            <p className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-wide text-emerald-deep dark:text-[#f0cf80]">
              <GraduationCap className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 text-brass" aria-hidden="true" />
              <span className="truncate">প্রজ্ঞাচর্চা · বিসিএস ও প্রিলিমিনারি প্রস্তুতি</span>
            </p>

            {/* Inline unboxed stat row with crisp separators */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs font-semibold text-ink-muted tabular-nums">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <BookOpen className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-brass shrink-0" aria-hidden="true" />
                {toBanglaDigits(questions.length)} প্রশ্ন
              </span>
              <span className="text-brass-line" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Layers className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-emerald-brand shrink-0" aria-hidden="true" />
                {toBanglaDigits(catNames.length)} বিষয়
              </span>
              <span className="text-brass-line" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-brass shrink-0" aria-hidden="true" />
                {toBanglaDigits(sessionCount)} সেশন
              </span>
            </div>

            {/* Bold single-line headline with warm brass accent underline */}
            <div>
              <h2 className="inline-block whitespace-nowrap text-[clamp(17px,4.9vw,29px)] font-bold leading-tight tracking-tight text-emerald-deep dark:text-ink">
                আজকের প্রস্তুতি শুরু করুন
                <span
                  aria-hidden="true"
                  className="mt-1 block h-[3px] w-3/4 rounded-full bg-gradient-to-r from-brass via-[#e0b24e] to-transparent"
                />
              </h2>
              <p className="mt-1.5 max-w-xl text-[11.5px] sm:text-[13.5px] leading-relaxed text-ink-muted">
                বিষয়ভিত্তিক ব্যাখ্যাসহ অনুশীলন কিংবা সময়নিয়ন্ত্রিত মডেল টেস্ট বেছে নিন
              </p>
            </div>
          </div>

          {/* Harmonized Study Illustration */}
          <div className="shrink-0 flex items-center justify-center">
            {!heroImgFailed ? (
              <div className="relative h-[68px] w-[68px] min-[410px]:h-20 min-[410px]:w-20 sm:h-36 sm:w-36 md:h-40 md:w-40 overflow-hidden rounded-2xl dark:bg-[#f4ead4] dark:p-1 dark:shadow-md dark:ring-1 dark:ring-brass/25">
                <img
                  src={heroStudyBooksImg}
                  alt="বিসিএস প্রস্তুতির বই ও গ্র্যাজুয়েশন ক্যাপ"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-contain mix-blend-multiply dark:mix-blend-normal select-none"
                />
              </div>
            ) : (
              <div
                aria-hidden="true"
                className="flex h-16 w-16 sm:h-28 sm:w-28 items-center justify-center rounded-2xl border border-emerald-brand/25 bg-surface/80 text-emerald-deep"
              >
                <GraduationCap className="h-8 w-8 sm:h-12 sm:w-12" />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Primary Action Tiles (cleanly separated, zero nested card clutter) */}
      <section className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onQuickStart('practice')}
            className="group hero-surface flex items-center justify-between gap-3 rounded-2xl p-4 sm:p-5 text-left text-white transition-all duration-150 hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.99] cursor-pointer"
          >
            <div className="min-w-0 flex items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/12 border border-white/15 text-[#f0d07a]">
                <BookOpenCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-[16px] font-bold text-white leading-snug">
                  অনুশীলন শুরু করুন
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-white/80">
                  প্রতিটি উত্তরের পরেই সঠিক উত্তর ও সমাধান
                </p>
              </div>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/14 text-[#f0d07a] transition-transform duration-150 group-hover:translate-x-0.5">
              <ArrowRight className="h-4 w-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onQuickStart('exam')}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-brass-line bg-gradient-to-br from-brass-tint/75 via-surface to-surface p-4 sm:p-5 text-left text-ink shadow-[var(--shadow-card)] transition-all duration-150 hover:-translate-y-0.5 hover:border-brass/75 hover:shadow-[var(--shadow-card-hover)] active:translate-y-0 active:scale-[0.99] cursor-pointer"
          >
            <div className="min-w-0 flex items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brass-tint border border-brass-line text-warn">
                <Timer className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-[16px] font-bold text-ink leading-snug">
                  পূর্ণাঙ্গ মডেল টেস্ট
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  ২৫টি প্রশ্ন · ২৫ মিনিট · প্রতি ভুলে ০.৫ কাটা
                </p>
              </div>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brass-tint text-warn border border-brass-line/70 transition-transform duration-150 group-hover:translate-x-0.5">
              <ArrowRight className="h-4 w-4" />
            </span>
          </button>
        </div>

        {/* Clean Quick Tools Grid */}
        <div className={`grid w-full ${onStartBookmarkExam ? 'grid-cols-3' : 'grid-cols-2'} gap-2 sm:flex sm:flex-wrap sm:items-center`}>
          <button
            type="button"
            onClick={onOpenMistakeNotebook}
            className={`flex min-h-[42px] flex-row items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 sm:px-3.5 text-ink shadow-[var(--shadow-card)] transition-all active:scale-[0.97] cursor-pointer ${
              dueMistakeCount > 0
                ? 'border-bad/45 bg-bad-bg/75 hover:border-bad/70 hover:bg-bad-bg/95'
                : 'border-line bg-surface hover:border-bad/45 hover:bg-bad-bg/45'
            }`}
          >
            <BookOpenCheck className="h-4 w-4 shrink-0 text-bad" />
            <span className="truncate text-[12px] font-semibold leading-tight whitespace-nowrap">
              ভুল খাতা
              <span className="ml-1 text-[11px] font-medium text-ink-muted tabular-nums">
                {dueMistakeCount > 0
                  ? `(আজ ${toBanglaDigits(dueMistakeCount)})`
                  : `(${toBanglaDigits(mistakeCount)})`}
              </span>
            </span>
          </button>
          {onStartBookmarkExam && (
            <button
              type="button"
              onClick={() => onStartBookmarkExam('exam')}
              className="flex min-h-[42px] flex-row items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 sm:px-3.5 text-ink shadow-[var(--shadow-card)] transition-all hover:border-brass/70 hover:bg-brass-tint/55 active:scale-[0.97] cursor-pointer"
            >
              <Bookmark className={`h-4 w-4 shrink-0 text-brass ${bookmarkedIds.length ? 'fill-current' : ''}`} />
              <span className="truncate text-[12px] font-semibold leading-tight whitespace-nowrap">
                <span className="sm:hidden">বুকমার্ক</span>
                <span className="hidden sm:inline">বুকমার্ক পরীক্ষা</span>
                <span className="ml-1 text-[11px] font-medium text-ink-muted tabular-nums">
                  ({toBanglaDigits(bookmarkedIds.length)})
                </span>
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenChallengeModal}
            className="flex min-h-[42px] flex-row items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 sm:px-3.5 text-ink shadow-[var(--shadow-card)] transition-all hover:border-brass/70 hover:bg-brass-tint/55 active:scale-[0.97] cursor-pointer"
          >
            <Swords className="h-4 w-4 shrink-0 text-brass" />
            <span className="truncate text-[12px] font-semibold leading-tight whitespace-nowrap">
              <span className="sm:hidden">চ্যালেঞ্জ</span>
              <span className="hidden sm:inline">লাইভ চ্যালেঞ্জ</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMathShortcutsOpen(true)}
            className="flex min-h-[42px] flex-row items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 sm:px-3.5 text-ink shadow-[var(--shadow-card)] transition-all hover:border-emerald-brand/70 hover:bg-emerald-tint/55 active:scale-[0.97] cursor-pointer"
          >
            <Calculator className="h-4 w-4 shrink-0 text-emerald-brand" />
            <span className="truncate text-[12px] font-semibold leading-tight whitespace-nowrap">
              <span className="sm:hidden">ম্যাথ</span>
              <span className="hidden sm:inline">ম্যাথ শর্টকাট</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenAnimations}
            className="flex min-h-[42px] flex-row items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 sm:px-3.5 text-ink shadow-[var(--shadow-card)] transition-all hover:border-brass/70 hover:bg-brass-tint/55 active:scale-[0.97] cursor-pointer"
          >
            <Film className="h-4 w-4 shrink-0 text-brass" />
            <span className="truncate text-[12px] font-semibold leading-tight whitespace-nowrap">
              <span className="sm:hidden">অ্যানিমেশন</span>
              <span className="hidden sm:inline">অ্যানিমেশন ক্লাস</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenBlog}
            className="flex min-h-[42px] flex-row items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-2 sm:px-3.5 text-ink shadow-[var(--shadow-card)] transition-all hover:border-emerald-brand/70 hover:bg-emerald-tint/55 active:scale-[0.97] cursor-pointer"
          >
            <Newspaper className="h-4 w-4 shrink-0 text-emerald-brand" />
            <span className="truncate text-[12px] font-semibold leading-tight whitespace-nowrap">
              ব্লগ
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenGames}
            className={`${onStartBookmarkExam ? 'col-span-3' : 'col-span-2'} sm:col-auto group hero-surface flex min-h-[44px] sm:min-h-[42px] flex-row items-center justify-center gap-2 rounded-xl px-4 py-2 text-white transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer`}
          >
            <Gamepad2 className="h-4 w-4 shrink-0 text-[#f0d07a]" />
            <span className="truncate text-[13.5px] sm:text-[12.5px] font-bold leading-tight whitespace-nowrap">
              গেম ঘর
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-[#f0d07a] transition-transform duration-150 group-hover:translate-x-0.5 sm:hidden" />
          </button>
        </div>
      </section>

      {/* Smart Spaced Repetition: Today's Due Revisions */}
      {dueMistakeCount > 0 && (
        <section className="surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brass-line bg-gradient-to-r from-brass-tint/45 via-surface to-surface px-4 py-3.5 sm:px-5">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brass-tint border border-brass-line text-warn">
              <RotateCcw className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11.5px] font-bold text-warn">
                স্মার্ট রিভিশন সূচি (৩ · ৭ · ১৪ দিন)
              </p>
              <h3 className="text-sm sm:text-[15px] font-bold text-ink truncate">
                আজকের রিভিশন: {toBanglaDigits(dueMistakeCount)}টি ভুল প্রশ্ন প্রস্তুত
              </h3>
              <p className="text-xs text-ink-muted leading-snug">
                আগের ভুল প্রশ্নগুলো ঝালিয়ে নিলে পরবর্তী ধাপে (৩/৭/১৪ দিন পর) সরে যাবে
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenMistakeNotebook}
              className="btn-secondary h-9 px-3 text-xs whitespace-nowrap"
            >
              তালিকা দেখুন
            </button>
            <button
              type="button"
              onClick={onStartDueRevision || onOpenMistakeNotebook}
              className="btn-primary h-9 px-3.5 text-xs whitespace-nowrap"
            >
              রিভিশন শুরু করুন
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Continue Reading Card */}
      {continueState && questions.some((q) => q.id === continueState.questionId) && (
        <button
          type="button"
          onClick={handleContinueJump}
          className="surface-card surface-card-interactive flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-emerald-brand">
              যেখান থেকে থেমেছিলেন · {continueState.cat}
            </p>
            <p className="mt-0.5 truncate text-[13.5px] font-semibold text-ink">
              সর্বশেষ {toBanglaDigits(continueState.indexNumber)}নং প্রশ্ন থেকে আবার শুরু করুন
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep">
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>
      )}

      {/* Feature 2: Dashboard Daily Goal & Live Contest Countdown */}
      <ContestCountdownBanner
        userStats={userStats}
        userRank={userRank}
        dailyQuestionGoal={dailyQuestionGoal}
        todayQuestionCount={todayQuestionCount}
        onChangeDailyGoal={onChangeDailyGoal}
        onGoContest={onGoContest}
      />

      {/* Feature 12: Daily Challenge (10 curated questions per Bangladesh day) */}
      <DailyChallengeCard
        questions={questions}
        onReportMistake={onReportMistake}
        bookmarkedIds={bookmarkedIds}
        onToggleBookmark={onToggleBookmark}
      />

      {/* Sync Bar & Quick Actions */}
      <div className="surface-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl p-4 text-sm overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 text-ink-muted min-w-0">
          <span className="truncate text-[13.5px] font-medium">
            Google Sheet সিঙ্ক · শেষ: {formatRelativeTime(sync.last)}
          </span>
          {offlinePackCount > 0 && (
            <span className="text-[11.5px] font-semibold text-emerald-brand tabular-nums shrink-0">
              · অফলাইন প্যাক: {toBanglaDigits(offlinePackCount)}
            </span>
          )}
          {offlineQueueCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-warn tabular-nums shrink-0">
              <WifiOff className="h-3 w-3" />
              সিঙ্ক বাকি: {toBanglaDigits(offlineQueueCount)}
            </span>
          )}
          {syncStatus === 'er' && (
            <span className="font-semibold text-bad shrink-0">· সমস্যা</span>
          )}
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end">
          {onOpenSyllabus && (
            <button
              type="button"
              onClick={onOpenSyllabus}
              className="btn-secondary w-full sm:w-auto min-h-[42px] px-3 sm:px-3.5 text-[13px]"
            >
              <ClipboardCheck className="h-4 w-4 text-emerald-brand shrink-0" />
              <span className="truncate">সিলেবাস</span>
            </button>
          )}
          {onSaveOfflinePack && (
            <button
              type="button"
              onClick={onSaveOfflinePack}
              className="btn-secondary w-full sm:w-auto min-h-[42px] px-3 sm:px-3.5 text-[13px]"
            >
              <Download className="h-4 w-4 text-emerald-brand shrink-0" />
              <span className="truncate">অফলাইন প্যাক</span>
            </button>
          )}
          {onOpenSubmitQuestion && (
            <button
              type="button"
              onClick={onOpenSubmitQuestion}
              className="btn-secondary w-full sm:w-auto min-h-[42px] px-3 sm:px-3.5 text-[13px]"
            >
              <FilePlus2 className="h-4 w-4 text-brass shrink-0" />
              <span className="truncate">প্রশ্ন জমা দিন</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenGuide}
            className="btn-secondary w-full sm:w-auto min-h-[42px] px-3 sm:px-3.5 text-[13px]"
          >
            <FileDown className="h-4 w-4 text-emerald-brand shrink-0" />
            <span className="truncate">PDF গাইড</span>
          </button>
          <button
            type="button"
            onClick={onSyncNow}
            disabled={syncing}
            className={`btn-primary w-full sm:w-auto min-h-[42px] px-4 text-[13px] ${
              onOpenSubmitQuestion ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
            <span className="truncate">{syncing ? 'সিঙ্ক হচ্ছে…' : 'এখনই sync'}</span>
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
              setOnlyBookmarked(false);
              onLibCatChange('');
              setVisibleLimit(PAGE_STEP);
            }}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-all duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
              !effectiveCat && !onlyBookmarked
                ? 'bg-emerald-deep text-white shadow-[0_2px_8px_-2px_rgba(6,78,59,0.4)]'
                : 'border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
            }`}
          >
            সব ({questions.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setOnlyBookmarked((v) => !v);
              setVisibleLimit(PAGE_STEP);
            }}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-all duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
              onlyBookmarked
                ? 'bg-brass text-[#11221c] shadow-sm'
                : 'border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${onlyBookmarked ? 'fill-current' : ''}`} />
            বুকমার্কড ({bookmarkedIds.length})
          </button>
          {catNames.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                setOnlyBookmarked(false);
                onLibCatChange(name === effectiveCat ? '' : name);
                setVisibleLimit(PAGE_STEP);
              }}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-all duration-150 whitespace-nowrap tabular-nums cursor-pointer ${
                !onlyBookmarked && name === effectiveCat
                  ? 'bg-emerald-deep text-white shadow-[0_2px_8px_-2px_rgba(6,78,59,0.4)]'
                  : 'border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              {name} ({catCounts[name]})
            </button>
          ))}
        </div>

        {/* Quick Reading Bar: Font Size + Practice Hide-Answer Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
          <button
            type="button"
            onClick={() => {
              setHideAnswers((v) => !v);
              setRevealedIds({});
            }}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
              hideAnswers
                ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            {hideAnswers ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {hideAnswers ? 'উত্তর লুকানো (প্র্যাকটিস)' : 'উত্তর লুকিয়ে পড়ুন'}
          </button>

          <div className="flex items-center gap-1 rounded-xl border border-line bg-canvas/80 p-1">
            {(['sm', 'md', 'lg'] as const).map((sz) => {
              const active =
                onSetAppZoom
                  ? sz === 'sm'
                    ? appZoom < 0.96
                    : sz === 'lg'
                      ? appZoom > 1.06
                      : appZoom >= 0.96 && appZoom <= 1.06
                  : libFontScale === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => handleSetFontScale(sz)}
                  aria-pressed={active}
                  aria-label={sz === 'sm' ? 'লেখা ছোট করুন' : sz === 'md' ? 'লেখা স্বাভাবিক করুন' : 'লেখা বড় করুন'}
                  className={`h-8 min-w-[38px] rounded-lg px-2.5 text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    active
                      ? 'bg-emerald-deep text-white shadow-sm'
                      : 'text-ink-muted hover:bg-surface hover:text-ink'
                  }`}
                >
                  {sz === 'sm' ? 'A−' : sz === 'md' ? 'A' : 'A+'}
                </button>
              );
            })}
          </div>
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

      {/* Bookmark Exam Action Strip */}
      {onlyBookmarked && filteredQuestions.length > 0 && onStartBookmarkExam && (
        <div className="surface-card animate-card-rise flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border-brass-line bg-brass-tint/70 p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">
              বুকমার্ক করা {toBanglaDigits(filteredQuestions.length)}টি প্রশ্ন
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onStartBookmarkExam('practice', filteredQuestions)}
              className="btn-secondary w-full sm:w-auto min-h-[40px] px-3.5 text-xs sm:text-[13px]"
            >
              <BookOpenCheck className="h-4 w-4 text-emerald-brand shrink-0" />
              অনুশীলন
            </button>
            <button
              type="button"
              onClick={() => onStartBookmarkExam('exam', filteredQuestions)}
              className="btn-primary w-full sm:w-auto min-h-[40px] px-4 text-xs sm:text-[13px]"
            >
              <Timer className="h-4 w-4 shrink-0" />
              পরীক্ষা দিন
            </button>
          </div>
        </div>
      )}

      {/* Question Cards Grid */}
      {shown.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center">
          <p className="text-sm font-medium text-ink-muted">
            {onlyBookmarked
              ? 'কোনো বুকমার্ক করা প্রশ্ন পাওয়া যায়নি। যেকোনো প্রশ্নের পাশে বুকমার্ক আইকনে চাপ দিয়ে সংরক্ষণ করুন।'
              : 'আপনার অনুসন্ধানের সাথে মিলে এমন কোনো প্রশ্ন পাওয়া যায়নি।'}
          </p>
          <button
            type="button"
            onClick={() => {
              setOnlyBookmarked(false);
              onLibCatChange('');
              onLibQChange('');
            }}
            className="mt-4 rounded-xl border border-line px-4 py-2 text-xs font-semibold text-emerald-brand hover:bg-emerald-tint transition-colors cursor-pointer"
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
            const isBookmarked = bookmarkedSet.has(q.id);
            const isAnswerVisible = !hideAnswers || Boolean(revealedIds[q.id]);
            const effectiveScale: LibFontScale = onSetAppZoom
              ? appZoom < 0.96
                ? 'sm'
                : appZoom > 1.06
                  ? 'lg'
                  : 'md'
              : libFontScale;
            const qTextSize =
              effectiveScale === 'sm'
                ? 'text-[0.95rem]'
                : effectiveScale === 'lg'
                  ? 'text-[1.1rem]'
                  : 'text-[1.03rem]';
            const optTextSize =
              effectiveScale === 'sm'
                ? 'text-[0.88rem]'
                : effectiveScale === 'lg'
                  ? 'text-[0.98rem]'
                  : 'text-[0.94rem]';

            const isHighlighted = highlightedId === q.id;
            return (
              <article
                id={`lib-q-${q.id}`}
                key={q.id}
                onClick={() => handleTrackReading(q, idx)}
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

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBookmark(q.id);
                      }}
                      aria-label={isBookmarked ? 'বুকমার্ক সরান' : 'বুকমার্ক করুন'}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                        isBookmarked
                          ? 'bg-brass-tint text-brass'
                          : 'text-ink-soft hover:bg-surface-subtle hover:text-brass'
                      }`}
                    >
                      <Bookmark className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            beginEdit(q);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-emerald-brand hover:bg-emerald-tint transition-colors"
                        >
                          <Pencil className="h-3 w-3" />
                          সম্পাদনা
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteQuestion(q.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-bad hover:bg-bad-bg transition-colors"
                        >
                          <Trash2 className="h-3 w-3" />
                          মুছুন
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <h4 className={`mt-2.5 ${qTextSize} font-semibold leading-[1.65] text-ink whitespace-pre-wrap`}>
                  <MathText text={q.q} cat={q.cat} />
                </h4>

                <ul className={`mt-3.5 space-y-1.5 ${optTextSize}`}>
                  {q.opts.map((opt, optIdx) => {
                    const isAns = isAnswerVisible && optIdx === q.ans;
                    return (
                      <li
                        key={optIdx}
                        onClick={() => {
                          if (hideAnswers && !revealedIds[q.id]) {
                            setRevealedIds((prev) => ({ ...prev, [q.id]: true }));
                          }
                        }}
                        className={`flex items-baseline gap-2.5 rounded-xl px-3 py-2 transition-colors ${
                          isAns
                            ? 'bg-ok-bg text-ok font-semibold'
                            : hideAnswers && !revealedIds[q.id]
                              ? 'text-ink-muted hover:bg-surface-subtle cursor-pointer'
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

                {(q.exp || onReportMistake || (hideAnswers && !revealedIds[q.id])) && (
                  <div className="mt-3.5 pt-3 border-t border-line/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        {hideAnswers && !revealedIds[q.id] && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRevealedIds((prev) => ({ ...prev, [q.id]: true }));
                            }}
                            className="inline-flex items-center gap-1 text-[13px] font-semibold text-brass hover:underline cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            উত্তর দেখুন
                          </button>
                        )}
                        {q.exp ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExp(q.id);
                            }}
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
                        ) : null}
                      </div>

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
      <section className="surface-card flex items-center justify-between gap-4 rounded-2xl px-5 py-4">
        <h3 className="text-base font-bold text-ink">
          Guide Book (PDF)
        </h3>
        <button
          type="button"
          onClick={onOpenGuide}
          className="btn-primary h-10 px-5 text-sm shrink-0"
        >
          <FileDown className="h-4 w-4" />
          গাইড বানান
        </button>
      </section>

      {/* Admin Backup Card */}
      {isAdmin && (
        <section className="surface-card rounded-2xl p-5">
          <h3 className="text-base font-bold text-ink">Backup ও ডেটা ব্যবস্থাপনা</h3>
          <div className="mt-3.5 flex flex-wrap gap-2.5">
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
      {/* Math Shortcut & Formula Flashcards Modal */}
      <MathShortcutModal
        open={mathShortcutsOpen}
        onClose={() => setMathShortcutsOpen(false)}
        onToast={onToast}
        isAdmin={isAdmin}
      />
    </div>
  );
};
