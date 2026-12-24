import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { Question, SubmissionStatus, SubmittedQuestion } from '../types';
import {
  BN_OPTION_LABELS,
  downloadCsvWithBom,
  formatDhakaDateTime,
  toBanglaDigits,
} from '../lib/bangladesh';
import {
  deleteSubmittedQuestionAdmin,
  fetchAdminSubmissions,
  updateSubmittedQuestionAdmin,
} from '../lib/contestsApi';

interface AdminSubmittedQuestionsSectionProps {
  bankQuestions: Question[];
  onApprovedChanged: () => void;
  onToast: (msg: string) => void;
}

function normalizeForDup(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[\s\u0964.,?!:;'"()[\]{}\-–—]+/g, ' ')
    .trim();
}

export const AdminSubmittedQuestionsSection: React.FC<
  AdminSubmittedQuestionsSectionProps
> = ({ bankQuestions, onApprovedChanged, onToast }) => {
  const [items, setItems] = useState<SubmittedQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<SubmissionStatus>('pending');
  const [editing, setEditing] = useState<SubmittedQuestion | null>(null);
  const [editNote, setEditNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchAdminSubmissions();
      setItems(list);
    } catch {
      onToast('জমাকৃত প্রশ্ন লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bankNormalizedSet = useMemo(() => {
    const map = new Set<string>();
    bankQuestions.forEach((q) => {
      if (q.src !== 'submitted') {
        map.add(normalizeForDup(q.q));
      }
    });
    return map;
  }, [bankQuestions]);

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0 };
    items.forEach((it) => {
      c[it.status]++;
    });
    return c;
  }, [items]);

  const filtered = useMemo(
    () => items.filter((it) => it.status === tab),
    [items, tab],
  );

  const findDuplicateHint = (target: SubmittedQuestion): string | null => {
    const norm = normalizeForDup(target.q);
    if (!norm) return null;
    if (bankNormalizedSet.has(norm)) {
      return 'প্রশ্নব্যাংকে একই প্রশ্ন আগে থেকেই আছে!';
    }
    const otherSub = items.find(
      (it) => it.id !== target.id && normalizeForDup(it.q) === norm,
    );
    if (otherSub) {
      return `অন্য একটি জমাকৃত প্রশ্নের (@${otherSub.submitterUsername}) সাথে হুবহু মিলে গেছে!`;
    }
    return null;
  };

  const handleModerate = async (
    item: SubmittedQuestion,
    nextStatus: SubmissionStatus,
    note?: string,
  ) => {
    setBusyId(item.id);
    try {
      await updateSubmittedQuestionAdmin(item.id, {
        cat: item.cat,
        q: item.q,
        opts: item.opts,
        ans: item.ans,
        exp: item.exp,
        source: item.source,
        status: nextStatus,
        adminNote: note ?? item.adminNote ?? '',
      });
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? { ...x, status: nextStatus, adminNote: note ?? x.adminNote }
            : x,
        ),
      );
      setEditing(null);
      onApprovedChanged();
      onToast(
        nextStatus === 'approved'
          ? 'প্রশ্নটি অনুমোদিত হয়েছে এবং প্রশ্নব্যাংকে যুক্ত হয়েছে।'
          : nextStatus === 'rejected'
            ? 'প্রশ্নটি প্রত্যাখ্যান করা হয়েছে।'
            : 'প্রশ্নটি আপডেট হয়েছে।',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'আপডেট করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteSubmittedQuestionAdmin(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      onApprovedChanged();
      onToast('জমাকৃত প্রশ্ন মুছে ফেলা হয়েছে।');
    } catch {
      onToast('মুছে ফেলা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const rows = filtered.map((it) => [
      it.id,
      it.status,
      it.cat,
      it.q,
      it.opts[0] || '',
      it.opts[1] || '',
      it.opts[2] || '',
      it.opts[3] || '',
      BN_OPTION_LABELS[it.ans] || it.ans + 1,
      it.exp,
      it.source,
      `@${it.submitterUsername}`,
      it.dhakaDate,
      it.adminNote || '',
    ]);
    downloadCsvWithBom(
      `submitted-questions-${tab}.csv`,
      [
        'ID',
        'Status',
        'Subject',
        'Question',
        'Option A',
        'Option B',
        'Option C',
        'Option D',
        'Answer',
        'Explanation',
        'Source',
        'Submitted By',
        'Date (BST)',
        'Admin Note',
      ],
      rows,
    );
  };

  return (
    <div className="surface-card space-y-4 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-[var(--color-ink)]">
            ইউজার জমাকৃত প্রশ্ন (যাচাইকরণ)
          </h3>
          <p className="text-xs text-[var(--color-ink-muted)]">
            অনুমোদিত প্রশ্ন “Submitted by @username” হিসেবে প্রশ্নব্যাংকে যুক্ত হয়, Sheet sync-এ মুছে যায় না এবং প্রতিযোগিতায় ব্যবহৃত হয় না।
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleExportCsv} className="btn-secondary">
            <Download className="h-3.5 w-3.5" />
            CSV এক্সপোর্ট
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="btn-secondary"
            aria-label="রিফ্রেশ"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--color-line)] pb-2.5">
        {(
          [
            ['pending', `অপেক্ষমান (${toBanglaDigits(counts.pending)})`],
            ['approved', `অনুমোদিত (${toBanglaDigits(counts.approved)})`],
            ['rejected', `প্রত্যাখ্যাত (${toBanglaDigits(counts.rejected)})`],
          ] as [SubmissionStatus, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              tab === key
                ? 'bg-[var(--color-emerald-brand)] text-white shadow-sm'
                : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] hover:bg-[var(--color-line)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-6 text-center text-sm text-[var(--color-ink-muted)]">
          লোড হচ্ছে...
        </p>
      ) : filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--color-ink-muted)]">
          এই ট্যাবে কোনো প্রশ্ন নেই।
        </p>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const dupMsg = findDuplicateHint(item);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)]/60 p-3.5"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--color-emerald-deep)]">
                      {item.cat}
                    </span>
                    <span className="text-[var(--color-ink-muted)]">
                      Submitted by <strong>@{item.submitterUsername}</strong>
                    </span>
                    <span className="text-[var(--color-ink-soft)]">
                      {formatDhakaDateTime(item.createdAtMs)}
                    </span>
                  </div>
                </div>

                {dupMsg && (
                  <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-[var(--color-warn-line)] bg-[var(--color-warn-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-warn)]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {dupMsg}
                  </div>
                )}

                <p className="text-sm font-bold text-[var(--color-ink)]">{item.q}</p>
                <div className="mt-2 grid gap-1.5 text-xs sm:grid-cols-2">
                  {item.opts.map((opt, idx) => (
                    <div
                      key={idx}
                      className={`rounded-lg border px-2.5 py-1.5 ${
                        idx === item.ans
                          ? 'border-[var(--color-ok-line)] bg-[var(--color-ok-bg)] font-bold text-[var(--color-ok)]'
                          : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                      }`}
                    >
                      {BN_OPTION_LABELS[idx]}) {opt}
                    </div>
                  ))}
                </div>
                {item.exp && (
                  <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
                    <strong>ব্যাখ্যা:</strong> {item.exp}
                  </p>
                )}
                <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                  <strong>উৎস:</strong> {item.source}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing({ ...item, opts: [...item.opts] });
                      setEditNote(item.adminNote || '');
                    }}
                    className="btn-secondary"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    সম্পাদনা
                  </button>
                  {item.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleModerate(item, 'approved')}
                      className="btn-primary"
                    >
                      <Check className="h-3.5 w-3.5" />
                      অনুমোদন
                    </button>
                  )}
                  {item.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleModerate(item, 'rejected')}
                      className="btn-danger"
                    >
                      <X className="h-3.5 w-3.5" />
                      প্রত্যাখ্যান
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleDelete(item.id)}
                    className="btn-secondary text-[var(--color-bad)]"
                    aria-label="মুছুন"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px]">
          <div className="surface-card max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-base font-bold text-[var(--color-ink)]">
                জমাকৃত প্রশ্ন সম্পাদনা
              </h4>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 hover:bg-[var(--color-surface-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold">বিষয়</label>
                <input
                  value={editing.cat}
                  onChange={(e) => setEditing({ ...editing, cat: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-line-strong)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">প্রশ্ন</label>
                <textarea
                  rows={2}
                  value={editing.q}
                  onChange={(e) => setEditing({ ...editing, q: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-line-strong)] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {([0, 1, 2, 3] as const).map((idx) => (
                  <div key={idx}>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold">
                      <span>অপশন {BN_OPTION_LABELS[idx]}</span>
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, ans: idx })}
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          editing.ans === idx
                            ? 'bg-[var(--color-emerald-brand)] text-white'
                            : 'bg-[var(--color-surface-subtle)]'
                        }`}
                      >
                        {editing.ans === idx ? '✓ সঠিক' : 'সঠিক দিন'}
                      </button>
                    </label>
                    <input
                      value={editing.opts[idx] || ''}
                      onChange={(e) => {
                        const next = [...editing.opts];
                        next[idx] = e.target.value;
                        setEditing({ ...editing, opts: next });
                      }}
                      className="w-full rounded-xl border border-[var(--color-line-strong)] px-3 py-1.5 text-sm"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">ব্যাখ্যা</label>
                <textarea
                  rows={2}
                  value={editing.exp}
                  onChange={(e) => setEditing({ ...editing, exp: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-line-strong)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">উৎস</label>
                <input
                  value={editing.source}
                  onChange={(e) => setEditing({ ...editing, source: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-line-strong)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">অ্যাডমিন নোট</label>
                <input
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="ঐচ্ছিক মন্তব্য..."
                  className="w-full rounded-xl border border-[var(--color-line-strong)] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="btn-secondary"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={busyId === editing.id}
                  onClick={() => void handleModerate(editing, editing.status, editNote)}
                  className="btn-secondary"
                >
                  সংরক্ষণ
                </button>
                <button
                  type="button"
                  disabled={busyId === editing.id}
                  onClick={() => void handleModerate(editing, 'approved', editNote)}
                  className="btn-primary"
                >
                  সেভ ও অনুমোদন
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
