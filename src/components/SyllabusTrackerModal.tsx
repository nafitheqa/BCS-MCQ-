import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle2, ClipboardCheck, RotateCcw, X } from 'lucide-react';
import {
  BCS_SYLLABUS_SUBJECTS,
  getSyllabusCoveragePct,
  loadSyllabusDoneMap,
  saveSyllabusDoneMap,
} from '../lib/bcsFeatures';
import { toBanglaDigits } from '../lib/bangladesh';
import type { HistoryEntry } from '../types';

interface SyllabusTrackerModalProps {
  open: boolean;
  onClose: () => void;
  history: HistoryEntry[];
  onStartTopicPractice?: (keywords: string[], title: string) => void;
  onToast: (msg: string) => void;
}

export const SyllabusTrackerModal: React.FC<SyllabusTrackerModalProps> = ({
  open,
  onClose,
  history,
  onStartTopicPractice,
  onToast,
}) => {
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>(() =>
    loadSyllabusDoneMap(),
  );

  const coverage = useMemo(() => getSyllabusCoveragePct(doneMap), [doneMap]);

  // Aggregate practiced questions per syllabus bucket from history
  const bucketPractice = useMemo(() => {
    const map: Record<string, { attempted: number; correct: number }> = {};
    BCS_SYLLABUS_SUBJECTS.forEach((s) => {
      map[s.id] = { attempted: 0, correct: 0 };
    });
    history.forEach((h) => {
      if (!h.cm) return;
      Object.entries(h.cm).forEach(([cat, pair]) => {
        if (!Array.isArray(pair) || pair.length < 2) return;
        const low = cat.toLowerCase();
        const match = BCS_SYLLABUS_SUBJECTS.find((s) =>
          s.keywords.some((kw) => low.includes(kw.toLowerCase())),
        );
        if (match) {
          map[match.id].correct += Number(pair[0]) || 0;
          map[match.id].attempted += Number(pair[1]) || 0;
        }
      });
    });
    return map;
  }, [history]);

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
                সম্পন্ন: {toBanglaDigits(coverage.completed)}/{toBanglaDigits(coverage.total)} টপিক ({toBanglaDigits(coverage.pct)}%)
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
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className="h-full rounded-full bg-emerald-brand transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${coverage.pct / 100})` }}
            />
          </div>
        </div>

        {/* Subjects & Topics */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {BCS_SYLLABUS_SUBJECTS.map((subj) => {
            const doneCount = subj.topics.filter((t) => doneMap[t.id]).length;
            const prac = bucketPractice[subj.id] || { attempted: 0, correct: 0 };
            const pracAcc =
              prac.attempted > 0 ? Math.round((prac.correct / prac.attempted) * 100) : 0;

            return (
              <div
                key={subj.id}
                className="rounded-2xl border border-line bg-surface p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-ink">{subj.title}</h4>
                    <p className="text-[11.5px] text-ink-muted tabular-nums">
                      মান {toBanglaDigits(subj.marks)} · টপিক {toBanglaDigits(doneCount)}/{toBanglaDigits(subj.topics.length)}
                      {prac.attempted > 0
                        ? ` · চর্চা ${toBanglaDigits(prac.attempted)}টি (${toBanglaDigits(pracAcc)}%)`
                        : ''}
                    </p>
                  </div>
                  {onStartTopicPractice && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartTopicPractice(subj.keywords, subj.title);
                      }}
                      className="btn-secondary !min-h-0 h-8 px-3 text-xs shrink-0"
                    >
                      অনুশীলন
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {subj.topics.map((topic) => {
                    const checked = Boolean(doneMap[topic.id]);
                    return (
                      <label
                        key={topic.id}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                          checked
                            ? 'border-ok-line bg-ok-bg/70 text-ok'
                            : 'border-line bg-canvas/55 text-ink hover:bg-canvas'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTopic(topic.id)}
                          className="h-4 w-4 accent-emerald-brand shrink-0"
                        />
                        <span className={`flex-1 ${checked ? 'line-through opacity-85' : ''}`}>
                          {topic.title}
                        </span>
                        {checked && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" />}
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
