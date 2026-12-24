import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Send,
  X,
  XCircle,
  AlertCircle,
  FilePlus2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SubmittedQuestion } from '../types';
import {
  BN_OPTION_LABELS,
  formatDhakaDateTime,
  toBanglaDigits,
} from '../lib/bangladesh';
import {
  fetchTodayQuotaCount,
  fetchUserSubmissions,
  submitUserQuestion,
} from '../lib/contestsApi';

interface SubmitQuestionModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  username: string;
  categories: string[];
  onRequireLogin: () => void;
  onRequireUsername: () => void;
  onToast: (msg: string) => void;
}

const DEFAULT_CATS = [
  'বাংলা ভাষা ও সাহিত্য',
  'English Language & Literature',
  'বাংলাদেশ বিষয়াবলি',
  'আন্তর্জাতিক বিষয়াবলি',
  'গাণিতিক যুক্তি',
  'মানসিক দক্ষতা',
  'সাধারণ বিজ্ঞান',
  'কম্পিউটার ও তথ্যপ্রযুক্তি',
  'ভূগোল, পরিবেশ ও দুর্যোগ ব্যবস্থাপনা',
  'নৈতিকতা, মূল্যবোধ ও সুশাসন',
];

export const SubmitQuestionModal: React.FC<SubmitQuestionModalProps> = ({
  open,
  onClose,
  user,
  username,
  categories,
  onRequireLogin,
  onRequireUsername,
  onToast,
}) => {
  const allCats = Array.from(new Set([...DEFAULT_CATS, ...categories.filter(Boolean)]));
  const [tab, setTab] = useState<'form' | 'mine'>('form');
  const [cat, setCat] = useState(allCats[0] || 'বাংলাদেশ বিষয়াবলি');
  const [qText, setQText] = useState('');
  const [opts, setOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [ans, setAns] = useState(0);
  const [exp, setExp] = useState('');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [usedToday, setUsedToday] = useState(0);
  const [mine, setMine] = useState<SubmittedQuestion[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    setError('');
    setLoadingMine(true);
    Promise.all([fetchTodayQuotaCount(user.uid), fetchUserSubmissions(user.uid)])
      .then(([cnt, items]) => {
        setUsedToday(cnt);
        setMine(items);
      })
      .catch(() => {
        // Ignore transient fetch errors
      })
      .finally(() => setLoadingMine(false));
  }, [open, user]);

  if (!open) return null;

  const remaining = Math.max(0, 5 - usedToday);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!user) {
      onRequireLogin();
      return;
    }
    if (!username) {
      setError('প্রশ্ন জমা দিতে আগে প্রোফাইল থেকে একটি @username সেট করুন।');
      return;
    }
    if (remaining <= 0) {
      setError('আজকের সর্বোচ্চ ৫টি প্রশ্ন জমার সীমা শেষ হয়েছে (বাংলাদেশ সময়)।');
      return;
    }

    setBusy(true);
    try {
      const created = await submitUserQuestion(user, username, {
        cat,
        q: qText,
        opts,
        ans,
        exp,
        source,
      });
      setMine((prev) => [created, ...prev]);
      setUsedToday((prev) => Math.min(5, prev + 1));
      setQText('');
      setOpts(['', '', '', '']);
      setAns(0);
      setExp('');
      setSource('');
      onToast('প্রশ্নটি সফলভাবে জমা হয়েছে। অ্যাডমিন যাচাইয়ের পর প্রশ্নব্যাংকে যুক্ত হবে।');
      setTab('mine');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'জমা দেওয়া যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px]">
      <div className="animate-modal-enter surface-card flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="hero-surface flex items-center justify-between gap-3 px-4 py-3.5 text-white sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <FilePlus2 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold leading-tight">প্রশ্ন জমা দিন</h2>
              <p className="text-[11.5px] text-white/80">
                অনুমোদিত প্রশ্ন @username ক্রেডিটসহ প্রশ্নব্যাংকে যুক্ত হবে
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
            aria-label="বন্ধ করুন"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-nav */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] bg-[var(--color-surface-subtle)] px-4 py-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setTab('form')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'form'
                  ? 'bg-[var(--color-emerald-brand)] text-white shadow-sm'
                  : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-surface)]'
              }`}
            >
              নতুন প্রশ্ন
            </button>
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'mine'
                  ? 'bg-[var(--color-emerald-brand)] text-white shadow-sm'
                  : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-surface)]'
              }`}
            >
              আমার জমাকৃত ({toBanglaDigits(mine.length)})
            </button>
          </div>
          {user && (
            <span className="text-[11.5px] font-semibold text-[var(--color-ink-muted)]">
              আজ বাকি:{' '}
              <span
                className={
                  remaining > 0 ? 'text-[var(--color-emerald-deep)]' : 'text-[var(--color-bad)]'
                }
              >
                {toBanglaDigits(remaining)}/{toBanglaDigits(5)}
              </span>
            </span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {!user ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <AlertCircle className="h-10 w-10 text-[var(--color-brass)]" />
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                প্রশ্ন জমা দিতে আগে লগইন করুন
              </p>
              <button type="button" onClick={onRequireLogin} className="btn-primary">
                লগইন করুন
              </button>
            </div>
          ) : !username && tab === 'form' ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <AlertCircle className="h-10 w-10 text-[var(--color-brass)]" />
              <p className="max-w-sm text-sm font-semibold text-[var(--color-ink)]">
                অনুমোদিত প্রশ্নে “Submitted by @username” দেখাতে একটি ইউজারনেম সেট করা প্রয়োজন।
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireUsername();
                }}
                className="btn-primary"
              >
                প্রোফাইলে ইউজারনেম সেট করুন
              </button>
            </div>
          ) : tab === 'form' ? (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="rounded-xl border border-[var(--color-brass-line)] bg-[var(--color-brass-tint)] px-3 py-2 text-xs text-[var(--color-warn)]">
                ক্রেডিট হিসেবে দেখানো হবে: <strong>Submitted by @{username}</strong>। কোনো ইমেইল প্রকাশ করা হবে না। জমাকৃত প্রশ্ন প্রতিযোগিতায় ব্যবহার হবে না।
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--color-ink)]">
                  বিষয় (Subject) *
                </label>
                <select
                  value={cat}
                  onChange={(e) => setCat(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
                >
                  {allCats.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--color-ink)]">
                  প্রশ্ন *
                </label>
                <textarea
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  rows={2}
                  required
                  placeholder="সম্পূর্ণ প্রশ্নটি বাংলায় বা ইংরেজিতে লিখুন..."
                  className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {([0, 1, 2, 3] as const).map((idx) => (
                  <div key={idx}>
                    <label className="mb-1 flex items-center justify-between text-xs font-bold text-[var(--color-ink)]">
                      <span>অপশন {BN_OPTION_LABELS[idx]} *</span>
                      <button
                        type="button"
                        onClick={() => setAns(idx)}
                        className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold transition ${
                          ans === idx
                            ? 'bg-[var(--color-emerald-brand)] text-white'
                            : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] hover:bg-[var(--color-line)]'
                        }`}
                      >
                        {ans === idx ? '✓ সঠিক উত্তর' : 'সঠিক হিসেবে দিন'}
                      </button>
                    </label>
                    <input
                      type="text"
                      value={opts[idx]}
                      onChange={(e) => {
                        const next: [string, string, string, string] = [...opts];
                        next[idx] = e.target.value;
                        setOpts(next);
                      }}
                      required
                      placeholder={`অপশন ${BN_OPTION_LABELS[idx]}`}
                      className={`w-full rounded-xl border px-3 py-2 text-sm text-[var(--color-ink)] ${
                        ans === idx
                          ? 'border-[var(--color-emerald-brand)] bg-[var(--color-emerald-tint)]/40'
                          : 'border-[var(--color-line-strong)] bg-[var(--color-surface)]'
                      }`}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--color-ink)]">
                  ব্যাখ্যা / সমাধান
                </label>
                <textarea
                  value={exp}
                  onChange={(e) => setExp(e.target.value)}
                  rows={2}
                  placeholder="উত্তরের সংক্ষিপ্ত ব্যাখ্যা লিখুন (ঐচ্ছিক কিন্তু সুপারিশকৃত)..."
                  className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[var(--color-ink)]">
                  উৎস (Source) *
                </label>
                <input
                  type="text"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  required
                  placeholder="যেমন: ৪৫তম বিসিএস প্রিলিমিনারি / বাংলাপিডিয়া / পাঠ্যবই"
                  className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-[var(--color-bad-line)] bg-[var(--color-bad-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-bad)]">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button type="button" onClick={onClose} className="btn-secondary">
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={busy || remaining <= 0}
                  className="btn-primary"
                >
                  <Send className="h-3.5 w-3.5" />
                  {busy ? 'জমা হচ্ছে...' : 'জমা দিন'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {loadingMine ? (
                <p className="py-8 text-center text-sm text-[var(--color-ink-muted)]">
                  লোড হচ্ছে...
                </p>
              ) : mine.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--color-ink-muted)]">
                  আপনি এখনো কোনো প্রশ্ন জমা দেননি।
                </p>
              ) : (
                mine.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 shadow-sm"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] font-bold text-[var(--color-emerald-deep)]">
                        {item.cat}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          item.status === 'approved'
                            ? 'bg-[var(--color-ok-bg)] text-[var(--color-ok)]'
                            : item.status === 'rejected'
                              ? 'bg-[var(--color-bad-bg)] text-[var(--color-bad)]'
                              : 'bg-[var(--color-warn-bg)] text-[var(--color-warn)]'
                        }`}
                      >
                        {item.status === 'approved' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : item.status === 'rejected' ? (
                          <XCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {item.status === 'approved'
                          ? 'অনুমোদিত'
                          : item.status === 'rejected'
                            ? 'প্রত্যাখ্যাত'
                            : 'যাচাইাধীন'}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--color-ink)]">{item.q}</p>
                    <p className="mt-1 text-[11.5px] text-[var(--color-ink-muted)]">
                      উৎস: {item.source} • {formatDhakaDateTime(item.createdAtMs)}
                    </p>
                    {item.adminNote && (
                      <p className="mt-1.5 rounded-lg bg-[var(--color-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--color-ink-muted)]">
                        অ্যাডমিন নোট: {item.adminNote}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
