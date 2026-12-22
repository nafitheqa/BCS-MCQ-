import React, { useEffect, useState } from 'react';
import {
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileWarning,
  Hash,
  Lightbulb,
  Loader2,
  Lock,
  LogIn,
  MessageSquare,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { normalizeTicketCode } from '../lib/firebase';
import { formatRelativeTime } from '../lib/parser';
import type {
  FeedbackCategory,
  FeedbackMessage,
  FeedbackStatus,
  TicketReply,
} from '../types';

interface FeedbackModalProps {
  open: boolean;
  user: User | null;
  username?: string;
  myMessages: FeedbackMessage[];
  loadingMessages: boolean;
  ticketReplies: Record<string, TicketReply[]>;
  loadingRepliesMap: Record<string, boolean>;
  onClose: () => void;
  onOpenLogin: () => void;
  onSubmit: (input: {
    category: FeedbackCategory;
    subject: string;
    message: string;
    refTicketId?: string;
  }) => Promise<FeedbackMessage>;
  onLoadReplies: (feedbackId: string) => Promise<void>;
  onSendReply: (ticket: FeedbackMessage, message: string) => Promise<void>;
  onDeleteMine: (id: string) => Promise<void>;
  onToast: (msg: string) => void;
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
  closed: {
    label: 'বন্ধ (Closed)',
    cls: 'border-line-strong bg-canvas text-ink-muted',
  },
};

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  user,
  username,
  myMessages,
  loadingMessages,
  ticketReplies,
  loadingRepliesMap,
  onClose,
  onOpenLogin,
  onSubmit,
  onLoadReplies,
  onSendReply,
  onDeleteMine,
  onToast,
}) => {
  const [category, setCategory] = useState<FeedbackCategory>('suggestion');
  const [subject, setSubject] = useState('');
  const [refTicketId, setRefTicketId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [createdTicketCode, setCreatedTicketCode] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCreatedTicketCode('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const normalizedRefPreview = normalizeTicketCode(refTicketId);
  const matchedPreviewTicket = normalizedRefPreview
    ? myMessages.find((m) => m.ticketId.toUpperCase() === normalizedRefPreview)
    : undefined;
  const refBlockedReason =
    matchedPreviewTicket && matchedPreviewTicket.status !== 'closed'
      ? `Ticket #${matchedPreviewTicket.ticketId} এখনো Closed নয় (${STATUS_BADGE[matchedPreviewTicket.status].label})। তাই এটি রেফারেন্স করা যাবে না — ওই টিকেটেই রিপ্লাই দিন।`
      : '';

  const handleCopyTicketId = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      onToast(`Ticket ID ${code} কপি হয়েছে`);
      window.setTimeout(() => {
        setCopiedCode((prev) => (prev === code ? null : prev));
      }, 1800);
    } catch {
      onToast(`Ticket ID: ${code}`);
    }
  };

  const handleToggleThread = (item: FeedbackMessage) => {
    const nextOpen = expandedId === item.id ? null : item.id;
    setExpandedId(nextOpen);
    if (nextOpen) {
      void onLoadReplies(item.id);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCreatedTicketCode('');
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
    if (refBlockedReason) {
      setError(refBlockedReason);
      return;
    }

    setBusy(true);
    try {
      const created = await onSubmit({
        category,
        subject: subject.trim(),
        message: message.trim(),
        refTicketId: normalizedRefPreview || undefined,
      });
      setSubject('');
      setMessage('');
      setRefTicketId('');
      setCreatedTicketCode(created.ticketId);
      setExpandedId(created.id);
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

  const handleSendFollowUp = async (ticket: FeedbackMessage) => {
    const draft = (replyDrafts[ticket.id] || '').trim();
    if (!draft) return;
    setReplyErrors((prev) => ({ ...prev, [ticket.id]: '' }));
    setReplyBusyId(ticket.id);
    try {
      await onSendReply(ticket, draft);
      setReplyDrafts((prev) => {
        const next = { ...prev };
        delete next[ticket.id];
        return next;
      });
    } catch (err) {
      setReplyErrors((prev) => ({
        ...prev,
        [ticket.id]:
          err instanceof Error && err.message
            ? err.message
            : 'রিপ্লাই পাঠানো যায়নি।',
      }));
    } finally {
      setReplyBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteMine(id);
      if (expandedId === id) setExpandedId(null);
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
      <div className="animate-modal-enter relative flex max-h-[92vh] w-full max-w-[580px] flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-16px_rgba(7,22,16,0.4)]">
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
              <h2
                id="feedback-modal-title"
                className="text-lg font-bold text-white leading-snug"
              >
                সাপোর্ট টিকেট ও মতামত
              </h2>
              <p className="mt-0.5 text-xs text-white/80">
                প্রতিটি বার্তার আলাদা Ticket ID থাকবে এবং সরাসরি কথোপকথন করা যাবে
              </p>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-6 py-5 space-y-5">
          {!user ? (
            <div className="rounded-2xl border border-line bg-canvas/70 p-5 text-center space-y-3">
              <p className="text-sm font-semibold text-ink">
                অ্যাডমিনের কাছে সাপোর্ট টিকেট বা মতামত পাঠাতে লগইন করুন
              </p>
              <p className="text-xs text-ink-muted leading-relaxed">
                লগইন করে বার্তা পাঠালে একটি Ticket ID পাবেন এবং অ্যাডমিনের সাথে সরাসরি রিপ্লাই চালাতে পারবেন।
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
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas/70 px-3.5 py-2 text-xs text-ink-muted">
                <span>
                  প্রেরক:{' '}
                  <strong className="text-ink">{user.displayName || user.email}</strong>
                  {username ? (
                    <span className="ml-1.5 font-semibold text-emerald-brand">
                      @{username}
                    </span>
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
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
                    placeholder="যেমন: বাংলা সাহিত্যের একটি প্রশ্নের উত্তর"
                    className="w-full rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fb-ref-ticket"
                    className="flex items-center gap-1 text-xs font-semibold text-ink-muted mb-1"
                  >
                    <Hash className="h-3 w-3" />
                    রেফ টিকেট (ঐচ্ছিক)
                  </label>
                  <input
                    id="fb-ref-ticket"
                    type="text"
                    maxLength={24}
                    value={refTicketId}
                    onChange={(e) => setRefTicketId(e.target.value.toUpperCase())}
                    placeholder="PRG-XXXXXX"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm font-mono uppercase text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </div>
              </div>

              {refBlockedReason ? (
                <p className="rounded-xl border border-warn-line bg-warn-bg px-3.5 py-2 text-xs font-medium text-warn leading-relaxed">
                  {refBlockedReason}
                </p>
              ) : (
                <p className="text-[11px] text-ink-soft">
                  পূর্বের কোনো <strong className="text-ink-muted">Closed</strong> টিকেটের ফলো-আপ হলে সেটির Ticket ID কপি করে “রেফ টিকেট” ঘরে দিন।
                </p>
              )}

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
                  rows={3}
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="আপনার মতামত, প্রশ্নের ভুল বা সমস্যার কথা বিস্তারিত লিখুন…"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none resize-y"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-xs font-medium text-bad leading-relaxed">
                  {error}
                </p>
              )}

              {createdTicketCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ok-line bg-ok-bg px-3.5 py-2.5 text-xs font-medium text-ok">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      টিকেট তৈরি হয়েছে! Ticket ID:{' '}
                      <strong className="font-mono">{createdTicketCode}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyTicketId(createdTicketCode)}
                    className="inline-flex items-center gap-1 rounded-lg border border-ok-line bg-surface px-2 py-1 text-[11px] font-bold text-emerald-deep hover:bg-emerald-tint transition-colors cursor-pointer"
                  >
                    {copiedCode === createdTicketCode ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    কপি করুন
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-ink-soft">
                  পাঠানোর পর কোনো বার্তা বা উত্তর Edit করা যাবে না।
                </p>
                <button
                  type="submit"
                  disabled={busy || Boolean(refBlockedReason)}
                  className="btn-primary h-9 px-4 text-xs disabled:opacity-55"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>পাঠানো হচ্ছে…</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      <span>টিকেট পাঠান</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* User's Tickets & Multi-Reply Thread */}
          {user && (
            <section className="border-t border-line pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-ink">
                  আপনার সাপোর্ট টিকেটসমূহ ({myMessages.length})
                </h3>
                {loadingMessages && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-brand" />
                )}
              </div>

              {myMessages.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line bg-canvas/50 px-3.5 py-3 text-center text-xs text-ink-soft">
                  এখনো কোনো সাপোর্ট টিকেট খোলা হয়নি।
                </p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {myMessages.map((item) => {
                    const badge = STATUS_BADGE[item.status];
                    const isExpanded = expandedId === item.id;
                    const loadedReplies = ticketReplies[item.id] || [];
                    const isLoadingReplies = Boolean(loadingRepliesMap[item.id]);
                    const totalRepliesCount = Math.max(
                      item.replyCount || 0,
                      loadedReplies.length + (item.adminReply ? 1 : 0),
                    );
                    const isClosed = item.status === 'closed';
                    const draft = replyDrafts[item.id] ?? '';
                    const isSendingReply = replyBusyId === item.id;
                    const replyErr = replyErrors[item.id];

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-line bg-canvas/55 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleCopyTicketId(item.ticketId)}
                                title="Ticket ID কপি করুন"
                                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-ink hover:border-emerald-brand cursor-pointer"
                              >
                                <span>#{item.ticketId}</span>
                                {copiedCode === item.ticketId ? (
                                  <Check className="h-2.5 w-2.5 text-ok" />
                                ) : (
                                  <Copy className="h-2.5 w-2.5 text-ink-soft" />
                                )}
                              </button>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                              {item.refTicketId && (
                                <span className="rounded-md border border-brass-line bg-brass-tint px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#6b4d12]">
                                  রেফ: #{item.refTicketId}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-ink leading-snug">
                              {item.subject}
                            </p>
                            <p className="text-[11px] text-ink-soft">
                              {item.createdAtMs ? formatRelativeTime(item.createdAtMs) : 'এইমাত্র'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isClosed && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRefTicketId(item.ticketId);
                                  onToast(`#${item.ticketId} রেফারেন্স হিসেবে বসানো হয়েছে`);
                                }}
                                className="rounded-lg border border-line bg-surface px-2 py-1 text-[10.5px] font-semibold text-emerald-deep hover:border-emerald-brand transition-colors cursor-pointer"
                              >
                                রেফ দিন
                              </button>
                            )}
                            {!isClosed && (
                              <button
                                type="button"
                                disabled={deletingId === item.id}
                                onClick={() => void handleDelete(item.id)}
                                aria-label="টিকেট মুছুন"
                                className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-ink-soft hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                              >
                                {deletingId === item.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="rounded-lg border border-line/60 bg-surface px-2.5 py-2 text-xs text-ink-muted whitespace-pre-wrap leading-relaxed">
                          {item.message}
                        </p>

                        {/* Toggle thread & replies */}
                        <div className="flex items-center justify-between pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleToggleThread(item)}
                            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-deep hover:underline cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {isExpanded
                                ? 'কথোপকথন লুকান'
                                : totalRepliesCount > 0
                                  ? `উত্তর ও কথোপকথন দেখুন (${totalRepliesCount})`
                                  : isClosed
                                    ? 'টিকেট বিবরণ দেখুন'
                                    : 'ফলো-আপ রিপ্লাই পাঠান'}
                            </span>
                          </button>
                          {item.lastReplyBy && (
                            <span className="text-[10.5px] text-ink-soft">
                              শেষ উত্তর: {item.lastReplyBy === 'admin' ? 'অ্যাডমিন' : 'আপনি'}
                            </span>
                          )}
                        </div>

                        {isExpanded && (
                          <div className="border-t border-line/80 pt-2.5 space-y-2">
                            {isLoadingReplies ? (
                              <div className="flex items-center gap-2 py-2 text-[11px] text-ink-muted">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-brand" />
                                কথোপকথন লোড হচ্ছে…
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {item.adminReply && (
                                  <div className="rounded-lg border border-ok-line bg-emerald-tint/60 px-3 py-2 text-xs text-emerald-deep">
                                    <div className="flex items-center gap-1 text-[10.5px] font-bold mb-0.5">
                                      <Lock className="h-2.5 w-2.5" />
                                      <span>অ্যাডমিন</span>
                                    </div>
                                    <p className="whitespace-pre-wrap leading-relaxed">
                                      {item.adminReply}
                                    </p>
                                  </div>
                                )}
                                {loadedReplies.map((rep) => {
                                  const isAdminRep = rep.senderRole === 'admin';
                                  return (
                                    <div
                                      key={rep.id}
                                      className={`rounded-lg border px-3 py-2 text-xs ${
                                        isAdminRep
                                          ? 'border-ok-line bg-emerald-tint/60 text-emerald-deep'
                                          : 'border-line bg-surface text-ink'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2 text-[10.5px] mb-0.5">
                                        <span className="font-bold">
                                          {isAdminRep ? 'প্রজ্ঞাচর্চা অ্যাডমিন' : 'আপনি'}
                                        </span>
                                        <span className="text-ink-soft">
                                          {rep.createdAtMs
                                            ? formatRelativeTime(rep.createdAtMs)
                                            : 'এইমাত্র'}
                                        </span>
                                      </div>
                                      <p className="whitespace-pre-wrap leading-relaxed">
                                        {rep.message}
                                      </p>
                                    </div>
                                  );
                                })}
                                {!item.adminReply && loadedReplies.length === 0 && (
                                  <p className="text-[11px] text-ink-soft italic">
                                    এখনো কোনো রিপ্লাই যোগ হয়নি।
                                  </p>
                                )}
                              </div>
                            )}

                            {isClosed ? (
                              <div className="flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[11px] text-ink-muted leading-relaxed">
                                <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-ink-soft" />
                                <span>
                                  এই টিকেটটি সম্পূর্ণ বন্ধ (Closed) করা হয়েছে। এখানে আর রিপ্লাই পাঠানো যাবে না — কিছু জানাতে চাইলে উপরের <strong className="font-mono">#{item.ticketId}</strong> কপি করে নতুন টিকেটে রেফারেন্স দিন।
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    maxLength={2000}
                                    value={draft}
                                    onChange={(e) =>
                                      setReplyDrafts((prev) => ({
                                        ...prev,
                                        [item.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        void handleSendFollowUp(item);
                                      }
                                    }}
                                    placeholder="নতুন রিপ্লাই লিখুন (পাঠালে Edit করা যাবে না)…"
                                    className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={isSendingReply || !draft.trim()}
                                    onClick={() => void handleSendFollowUp(item)}
                                    className="btn-primary h-8 px-3 text-xs shrink-0 disabled:opacity-55"
                                  >
                                    {isSendingReply ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Send className="h-3.5 w-3.5" />
                                    )}
                                    পাঠান
                                  </button>
                                </div>
                                {replyErr && (
                                  <p className="text-[11px] font-medium text-bad">
                                    {replyErr}
                                  </p>
                                )}
                              </div>
                            )}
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
