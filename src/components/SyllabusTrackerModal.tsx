import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  BCS_SYLLABUS_SUBJECTS,
  getBankOtherCategories,
  getQuestionsForSyllabus,
  getSyllabusCoveragePct,
  loadSyllabusDoneMap,
  matchCategoryToSyllabusId,
  saveSyllabusDoneMap,
} from '../lib/bcsFeatures';
import { toBanglaDigits } from '../lib/bangladesh';
import type { HistoryEntry, Question } from '../types';

interface SyllabusTrackerModalProps {
  open: boolean;
  onClose: () => void;
  history: HistoryEntry[];
  questions: Question[];
  onStartTopicPractice?: (pickedQuestions: Question[], title: string) => void;
  onToast: (msg: string) => void;
}

export const SyllabusTrackerModal: React.FC<SyllabusTrackerModalProps> = ({
  open,
  onClose,
  history,
  questions,
  onStartTopicPractice,
  onToast,
}) => {
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>(() =>
    loadSyllabusDoneMap(),
  );
  const [expandedId, setExpandedId] = useState<string | null>('bn');

  const coverage = useMemo(() => getSyllabusCoveragePct(doneMap), [doneMap]);

  // Aggregate practiced questions strictly per syllabus bucket from history
  const bucketPractice = useMemo(() => {
    const map: Record<string, { attempted: number; correct: number }> = {};
    BCS_SYLLABUS_SUBJECTS.forEach((s) => {
      map[s.id] = { attempted: 0, correct: 0 };
    });
    history.forEach((h) => {
      if (!h.cm) return;
      Object.entries(h.cm).forEach(([cat, pair]) => {
        if (!Array.isArray(pair) || pair.length < 2) return;
        const syllabusId = matchCategoryToSyllabusId(cat);
        if (syllabusId && map[syllabusId]) {
          map[syllabusId].correct += Number(pair[0]) || 0;
          map[syllabusId].attempted += Number(pair[1]) || 0;
        }
      });
    });
    return map;
  }, [history]);

  // Strictly pre-compute matched questions for each subject and each chapter
  const subjectData = useMemo(() => {
    return BCS_SYLLABUS_SUBJECTS.map((subj) => {
      const subjectQs = getQuestionsForSyllabus(questions, subj.id);
      const matchedTopicQuestionIds = new Set<string>();
      const topicPools: Record<string, Question[]> = {};

      subj.topics.forEach((topic) => {
        const tQs = getQuestionsForSyllabus(questions, subj.id, topic.id);
        topicPools[topic.id] = tQs;
        tQs.forEach((q) => matchedTopicQuestionIds.add(q.id));
      });

      const otherQs = subjectQs.filter((q) => !matchedTopicQuestionIds.has(q.id));
      return {
        subj,
        subjectQs,
        topicPools,
        otherQs,
      };
    });
  }, [questions]);

  const otherBankCategories = useMemo(
    () => getBankOtherCategories(questions),
    [questions],
  );

  if (!open) return null;

  const toggleTopic = (topicId: string) => {
    setDoneMap((prev) => {
      const next = { ...prev, [topicId]: !prev[topicId] };
      if (!next[topicId]) delete next[topicId];
      saveSyllabusDoneMap(next);
      return next;
    });
  };

  const handleReset = () => {
    saveSyllabusDoneMap({});
    setDoneMap({});
    onToast('সিলেবাস চেকলিস্ট রিসেট হয়েছে');
  };

  const handleStudyReminder = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onToast('এই ব্রাউজারে নোটিফিকেশন সমর্থিত নয়।');
      return;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    if (perm !== 'granted') {
      onToast('নোটিফিকেশন অনুমতি দেওয়া হয়নি।');
      return;
    }
    try {
      new Notification('প্রজ্ঞাচর্চা স্টাডি রিমাইন্ডার ✓', {
        body: `সিলেবাস ${toBanglaDigits(coverage.pct)}% সম্পন্ন হয়েছে — আজ কমপক্ষে ১টি অধ্যায় শেষ করুন!`,
        icon: './icon-192.png',
      });
      onToast('দৈনিক পড়ার রিমাইন্ডার চালু হয়েছে!');
    } catch {
      onToast('রিমাইন্ডার সেট করা যায়নি।');
    }
  };

  const launchQuestions = (pool: Question[], title: string) => {
    if (!onStartTopicPractice) return;
    if (!pool.length) {
      onToast(`"${title}" অধ্যায়ের জন্য প্রশ্নব্যাংকে কোনো প্রশ্ন পাওয়া যায়নি।`);
      return;
    }
    onClose();
    onStartTopicPractice(pool, title);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="বিসিএস সিলেবাস ও স্টাডি ট্র্যাকার"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="hero-surface flex items-center justify-between gap-3 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              <ClipboardCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-base font-bold leading-tight">
                বিসিএস সিলেবাস ও স্টাডি ট্র্যাকার
              </h3>
              <p className="text-xs text-white/80 tabular-nums">
                সম্পন্ন: {toBanglaDigits(coverage.completed)}/{toBanglaDigits(coverage.total)} অধ্যায় ({toBanglaDigits(coverage.pct)}%)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleStudyReminder()}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/15 px-2.5 text-xs font-semibold text-white hover:bg-white/25 cursor-pointer"
              title="রিমাইন্ডার"
            >
              <Bell className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">রিমাইন্ডার</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="রিসেট"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
              title="রিসেট"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Overall Coverage Bar */}
        <div className="border-b border-line bg-canvas px-5 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-ink tabular-nums">
            <span>সামগ্রিক সিলেবাস কভারেজ</span>
            <span className="text-emerald-deep">{toBanglaDigits(coverage.pct)}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className="h-full rounded-full bg-emerald-brand transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${coverage.pct / 100})` }}
            />
          </div>
        </div>

        {/* Subjects & Topics (Collapsible Accordions) */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-2.5">
          {subjectData.map(({ subj, subjectQs, topicPools, otherQs }) => {
            const isOpen = expandedId === subj.id;
            const doneCount = subj.topics.filter((t) => doneMap[t.id]).length;
            const prac = bucketPractice[subj.id] || { attempted: 0, correct: 0 };
            const pracAcc =
              prac.attempted > 0 ? Math.round((prac.correct / prac.attempted) * 100) : 0;

            return (
              <div
                key={subj.id}
                className={`rounded-2xl border transition-colors ${
                  isOpen
                    ? 'border-emerald-brand/40 bg-surface shadow-xs'
                    : 'border-line bg-surface hover:border-line-strong'
                }`}
              >
                {/* Accordion Header */}
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : subj.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-ink leading-snug">
                        {subj.title}
                      </h4>
                      <span className="rounded-md border border-brass-line bg-brass-tint px-1.5 py-0.5 text-[10.5px] font-bold text-brass-ink tabular-nums">
                        মান {toBanglaDigits(subj.marks)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] text-ink-muted tabular-nums">
                      অধ্যায় {toBanglaDigits(doneCount)}/{toBanglaDigits(subj.topics.length)} · প্রশ্নব্যাংক {toBanglaDigits(subjectQs.length)}টি
                      {prac.attempted > 0
                        ? ` · চর্চা ${toBanglaDigits(prac.attempted)}টি (${toBanglaDigits(pracAcc)}%)`
                        : ''}
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-ink-soft transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-emerald-deep' : ''
                    }`}
                  />
                </button>

                {/* Accordion Body */}
                {isOpen && (
                  <div className="border-t border-line px-3.5 py-3 space-y-2 bg-canvas/40">
                    {/* Subject-level strict practice action */}
                    {onStartTopicPractice && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2">
                        <span className="text-xs font-semibold text-ink-muted tabular-nums">
                          এই বিষয়ের মোট প্রশ্ন: {toBanglaDigits(subjectQs.length)}টি
                        </span>
                        <button
                          type="button"
                          disabled={subjectQs.length === 0}
                          onClick={() => launchQuestions(subjectQs, subj.title)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-brand px-3 text-xs font-bold text-white hover:bg-emerald-deep disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed shrink-0"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          সব অধ্যায় অনুশীলন
                        </button>
                      </div>
                    )}

                    {/* Chapters list */}
                    <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                      {subj.topics.map((topic) => {
                        const checked = Boolean(doneMap[topic.id]);
                        const topicQs = topicPools[topic.id] || [];

                        return (
                          <div
                            key={topic.id}
                            className={`flex items-center gap-2.5 px-3 py-2.5 transition-colors ${
                              checked ? 'bg-ok-bg/45' : ''
                            }`}
                          >
                            <label className="flex flex-1 min-w-0 items-start gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleTopic(topic.id)}
                                className="mt-0.5 h-4 w-4 accent-emerald-brand shrink-0 cursor-pointer"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`text-xs font-semibold leading-snug ${
                                      checked ? 'text-ok line-through opacity-85' : 'text-ink'
                                    }`}
                                  >
                                    {topic.title}
                                  </span>
                                  {checked && (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" />
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] text-ink-soft tabular-nums">
                                  {topicQs.length > 0
                                    ? `${toBanglaDigits(topicQs.length)}টি প্রাসঙ্গিক প্রশ্ন`
                                    : 'প্রশ্নব্যাংকে এই অধ্যায়ের প্রশ্ন নেই'}
                                </p>
                              </div>
                            </label>

                            {onStartTopicPractice && topicQs.length > 0 && (
                              <button
                                type="button"
                                onClick={() => launchQuestions(topicQs, topic.title)}
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-brand/30 bg-emerald-tint px-2.5 text-[11px] font-bold text-emerald-deep hover:bg-emerald-brand hover:text-white transition-colors shrink-0 cursor-pointer"
                              >
                                অনুশীলন
                              </button>
                            )}
                          </div>
                        );
                      })}

                      {/* Remaining questions in this exact subject not matching a specific sub-topic */}
                      {otherQs.length > 0 && (
                        <div className="flex items-center justify-between gap-2.5 px-3 py-2.5 bg-canvas/50">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink">
                              এই বিষয়ের অন্যান্য প্রশ্ন
                            </p>
                            <p className="text-[11px] text-ink-soft tabular-nums">
                              {toBanglaDigits(otherQs.length)}টি প্রশ্ন
                            </p>
                          </div>
                          {onStartTopicPractice && (
                            <button
                              type="button"
                              onClick={() =>
                                launchQuestions(otherQs, `${subj.title} (অন্যান্য)`)
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-bold text-ink hover:border-emerald-brand hover:text-emerald-deep transition-colors shrink-0 cursor-pointer"
                            >
                              অনুশীলন
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Non-BCS Core Categories in Question Bank */}
          {otherBankCategories.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface">
              <button
                type="button"
                onClick={() =>
                  setExpandedId(expandedId === '__other__' ? null : '__other__')
                }
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BookOpen className="h-4 w-4 shrink-0 text-emerald-deep" />
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-ink">
                      প্রশ্নব্যাংকের অন্যান্য বিষয়সমূহ
                    </h4>
                    <p className="text-[11.5px] text-ink-muted tabular-nums">
                      {toBanglaDigits(otherBankCategories.length)}টি অতিরিক্ত ক্যাটাগরি
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-ink-soft transition-transform duration-200 ${
                    expandedId === '__other__' ? 'rotate-180 text-emerald-deep' : ''
                  }`}
                />
              </button>

              {expandedId === '__other__' && (
                <div className="border-t border-line p-3 bg-canvas/40">
                  <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                    {otherBankCategories.map(({ cat, count }) => {
                      const catPool = questions.filter((q) => q.cat === cat);
                      return (
                        <div
                          key={cat}
                          className="flex items-center justify-between gap-2.5 px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-ink">
                              {cat}
                            </p>
                            <p className="text-[11px] text-ink-soft tabular-nums">
                              {toBanglaDigits(count)}টি প্রশ্ন
                            </p>
                          </div>
                          {onStartTopicPractice && (
                            <button
                              type="button"
                              onClick={() => launchQuestions(catPool, cat)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-brand/30 bg-emerald-tint px-2.5 text-[11px] font-bold text-emerald-deep hover:bg-emerald-brand hover:text-white transition-colors shrink-0 cursor-pointer"
                            >
                              অনুশীলন
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
