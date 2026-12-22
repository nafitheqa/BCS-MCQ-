import React, { useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  FileWarning,
  Lightbulb,
  Loader2,
  LogIn,
  MessageSquare,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { formatRelativeTime } from '../lib/parser';
import type { FeedbackCategory, FeedbackMessage, FeedbackStatus } from '../types';

interface FeedbackModalProps {
  open: boolean;
  user: User | null;
  username?: string;
  myMessages: FeedbackMessage[];
  loadingMessages: boolean;
  onClose: () => void;
  onOpenLogin: () => void;
  onSubmit: (input: {
    category: FeedbackCategory;
    subject: string;
    message: string;
  }) => Promise<void>;
  onDeleteMine: (id: string) => Promise<void>;
}

const CATEGORY_OPTIONS: {
  id: FeedbackCategory;
  label: string;
  hint: string;
  icon: typeof MessageSquare;
}[] = [
  {
    id: 'suggestion',
    label: 'পরামর্শ ও মতামত',
    hint: 'নতুন ফিচার বা উন্নতির আইডিয়া',
    icon: Lightbulb,
  },
  {
    id: 'correction',
    label: 'প্রশ্ন সংশোধন',
    hint: 'কোনো প্রশ্নের উত্তর বা বানান ভুল',
    icon: FileWarning,
  },
  {
    id: 'bug',
    label: 'টেকনিক্যাল সমস্যা',
    hint: 'অ্যাপে কোনো বাগ বা ত্রুটি',
    icon: Bug,
  },
  {
    id: 'contact',
    label: 'সরাসরি যোগাযোগ',
    hint: 'অ্যাডমিনের কাছে সাধারণ বার্তা',
    icon: MessageSquare,
  },
];

const STATUS_BADGE: Record<FeedbackStatus, { label: string; cls: string }> = {
  new: {
    label: 'অপেক্ষমান',
    cls: 'border-warn-line bg-warn-bg text-warn',
  },
  reviewed: {
    label: 'দেখা হয়েছে',
    cls: 'border-brass-line bg-brass-tint text-[#6b4d12]',
  },
  resolved: {
    label: 'সমাধান হয়েছে',
    cls: 'border-ok-line bg-ok-bg text-ok',
  },
};

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  user,
  username,
  myMessages,
  loadingMessages,
  onClose,
  onOpenLogin,
  onSubmit,
  onDeleteMine,
}) => {
  const [category, setCategory] = useState<FeedbackCategory>('suggestion');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [sentNotice, setSentNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setSentNotice('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSentNotice('');
    if (!user) {
      setError('বার্তা পাঠাতে আগে আপনার একাউন্টে লগইন করুন।');
      return;
    }
    if (subject.trim().length < 2) {
      setError('বিষয় (Subject) কমপক্ষে ২ অক্ষরের হতে হবে।');
      return;
    }
    if (message.trim().length < 5) {
      setError('বিস্তারিত বার্তা কমপক্ষে ৫ অক্ষরের লিখুন।');
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        category,
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubject('');
      setMessage('');
      setSentNotice('আপনার বার্তাটি সফলভাবে অ্যাডমিনের কাছে পাঠানো হয়েছে!');
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'বার্তা পাঠানো যায়নি। আবার চেষ্টা করুন।',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteMine(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071610]/55 backdrop-blur-[3px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div className="animate-modal-enter relative flex max-h-[92vh] w-full max-w-[540px] flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-16px_rgba(7,22,16,0.4)]">
        {/* Header */}
        <div className="hero-surface relative shrink-0 px-6 pt-5 pb-4 text-white">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="বন্ধ করুন"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brass text-[#11221c] shadow">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h2 id="feedback-modal-title" className="text-lg font-bold text-white leading-snug">
                যোগাযোগ ও মতামত
              </h2>
              <p className="mt-0.5 text-xs text-white/80">
                প্রশ্নের ভুল সংশোধন, পরামর্শ বা যেকোনো প্রয়োজনে সরাসরি অ্যাডমিনকে লিখুন
              </p>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {!user ? (
            <div className="rounded-2xl border border-line bg-canvas/70 p-5 text-center space-y-3">
              <p className="text-sm font-semibold text-ink">
                অ্যাডমিনের কাছে সরাসরি বার্তা পাঠাতে লগইন করুন
              </p>
              <p className="text-xs text-ink-muted leading-relaxed">
                লগইন করে মতামত পাঠালে অ্যাডমিনের উত্তর ও সমাধান স্ট্যাটাস এখানেই দেখতে পারবেন।
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLogin();
                }}
                className="btn-primary h-10 px-5 text-xs"
              >
                <LogIn className="h-4 w-4" />
                লগইন / একাউন্ট খুলুন
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas/70 px-3.5 py-2 text-xs text-ink-muted">
                <span>
                  প্রেরক:{' '}
                  <strong className="text-ink">{user.displayName || user.email}</strong>
                  {username ? (
                    <span className="ml-1.5 font-semibold text-emerald-brand">@{username}</span>
                  ) : null}
                </span>
                <span className="text-[11px] text-ink-soft">শুধু অ্যাডমিন দেখবেন</span>
              </div>

              {/* Category selector */}
              <div className="grid grid-cols-2 gap-2">
                {CATEGORY_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = category === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={busy}
                      onClick={() => setCategory(opt.id)}
                      className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-emerald-brand bg-emerald-tint/65 text-emerald-deep shadow-xs'
                          : 'border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 mt-0.5 ${
                          active ? 'text-emerald-brand' : 'text-ink-soft'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold leading-tight">
                          {opt.label}
                        </span>
                        <span className="block text-[10.5px] text-ink-soft mt-0.5 leading-snug">
                          {opt.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor="fb-subject"
                  className="block text-xs font-semibold text-ink-muted mb-1"
                >
                  বিষয় (Subject)
                </label>
                <input
                  id="fb-subject"
                  type="text"
                  maxLength={120}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="যেমন: বাংলা সাহিত্যের একটি প্রশ্নের উত্তর সম্পর্কে"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="fb-message"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    বিস্তারিত বার্তা
                  </label>
                  <span className="text-[11px] text-ink-soft tabular-nums">
                    {message.length}/2000
                  </span>
                </div>
                <textarea
                  id="fb-message"
                  rows={4}
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="আপনার মতামত, প্রশ্নের ভুল বা সমস্যার কথা বিস্তারিত লিখুন…"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none resize-y"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-xs font-medium text-bad">
                  {error}
                </p>
              )}

              {sentNotice && (
                <p className="flex items-start gap-2 rounded-xl border border-ok-line bg-ok-bg px-3.5 py-2.5 text-xs font-medium text-ok">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{sentNotice}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="btn-primary h-10 w-full text-xs sm:text-sm"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>পাঠানো হচ্ছে…</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>বার্তা পাঠান</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* User's previous feedback + Admin replies */}
          {user && (
            <section className="border-t border-line pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-ink">
                  আপনার পাঠানো পূর্বের বার্তাসমূহ ({myMessages.length})
                </h3>
                {loadingMessages && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-brand" />
                )}
              </div>

              {myMessages.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line bg-canvas/50 px-3.5 py-3 text-center text-xs text-ink-soft">
                  এখনো কোনো বার্তা পাঠানো হয়নি।
                </p>
              ) : (
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {myMessages.map((item) => {
                    const badge = STATUS_BADGE[item.status];
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-line bg-canvas/55 p-3 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink truncate">
                              {item.subject}
                            </p>
                            <p className="text-[11px] text-ink-soft">
                              {item.createdAtMs ? formatRelativeTime(item.createdAtMs) : 'এইমাত্র'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => void handleDelete(item.id)}
                              aria-label="বার্তা মুছুন"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-ink-soft hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                            >
                              {deletingId === item.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-ink-muted whitespace-pre-wrap leading-relaxed">
                          {item.message}
                        </p>
                        {item.adminReply && (
                          <div className="mt-1.5 rounded-lg border border-ok-line bg-emerald-tint/60 px-3 py-2 text-xs text-emerald-deep">
                            <span className="font-bold">অ্যাডমিনের উত্তর: </span>
                            <span className="whitespace-pre-wrap">{item.adminReply}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
