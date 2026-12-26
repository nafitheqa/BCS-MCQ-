import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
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
  RotateCcw,
  Send,
  Sparkles,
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
  onRespondDeletionRequest?: (ticket: FeedbackMessage, accept: boolean) => Promise<void>;
  onDeleteMine: (id: string) => Promise<void>;
  onToast: (msg: string) => void;
}

const CATEGORY_CONFIG: Record<
  FeedbackCategory,
  {
    label: string;
    hint: string;
    icon: typeof MessageSquare;
    subjectPlaceholder: string;
    messagePlaceholder: string;
    guidance: string;
    template: string;
    prefix: string;
  }
> = {
  suggestion: {
    label: 'পরামর্শ ও মতামত',
    hint: 'নতুন ফিচার বা উন্নতির আইডিয়া',
    icon: Lightbulb,
    subjectPlaceholder: 'যেমন: নতুন প্রশ্নভাণ্ডার বা মক টেস্টের সময়সীমা পরিবর্তনের প্রস্তাব',
    messagePlaceholder: 'আপনার প্রস্তাবিত ফিচার বা ধারণার বিস্তারিত বিবরণ লিখুন…',
    guidance: '💡 যেকোনো নতুন ফিচার, ডিজাইন বা প্রস্তুতিকে সহজ করার পরামর্শ এখানে দিতে পারেন।',
    template:
      '১. প্রস্তাবিত সুবিধার বিষয়:\n২. এর মাধ্যমে শিক্ষার্থীদের প্রস্তুতিতে কীভাবে সুবিধা হবে:\n৩. কোনো সুনির্দিষ্ট উদাহরণ:',
    prefix: '[পরামর্শ] ',
  },
  correction: {
    label: 'প্রশ্ন সংশোধন',
    hint: 'কোনো প্রশ্নের উত্তর বা বানান ভুল',
    icon: FileWarning,
    subjectPlaceholder: 'যেমন: ৪৫তম বিসিএস - বাংলা প্রশ্ন সংশোধন',
    messagePlaceholder: 'কোন প্রশ্নটিতে কী ভুল রয়েছে এবং সঠিক উত্তর/তথ্যসূত্র কী হবে লিখুন…',
    guidance:
      '💡 প্রশ্নের ভুল বা বিভ্রান্তি থাকলে সঠিক উত্তর ও রেফারেন্স (যেমন: সরকারি পাঠ্যবই বা গেজেট) উল্লেখ করলে টিম দ্রুত যাচাই করে আপডেট করবে।',
    template:
      '১. প্রশ্নটি কী ছিল:\n২. বিদ্যমান ভুলটি কোথায় (ভুল উত্তর/বানান/ব্যাখ্যা):\n৩. সঠিক উত্তর ও প্রামাণ্য তথ্যসূত্র:',
    prefix: '[প্রশ্ন সংশোধন] ',
  },
  bug: {
    label: 'টেকনিক্যাল সমস্যা',
    hint: 'অ্যাপে কোনো বাগ বা ত্রুটি',
    icon: Bug,
    subjectPlaceholder: 'যেমন: পরীক্ষা শেষ করার পর ফলাফল পৃষ্ঠায় লোডিং আটকে থাকছে',
    messagePlaceholder: 'সমস্যাটি কোন পাতায় এবং কীভাবে ঘটেছে তা বিস্তারিত জানান…',
    guidance:
      '💡 আপনার ডিভাইস (মোবাইল/কম্পিউটার) ও ব্রাউজার জানালে টেকনিক্যাল দল দ্রুত ত্রুটি চিহ্নিত ও সমাধান করতে পারে।',
    template:
      '১. ডিভাইস ও ব্রাউজার (যেমন: Android Chrome):\n২. সমস্যাটি কোথায় ও কখন ঘটেছে:\n৩. ত্রুটি ঘটানোর ধাপসমূহ:',
    prefix: '[বাগ রিপোর্ট] ',
  },
  contact: {
    label: 'সরাসরি যোগাযোগ',
    hint: 'অ্যাডমিনের কাছে সাধারণ বার্তা',
    icon: MessageSquare,
    subjectPlaceholder: 'যেমন: প্রজ্ঞাচর্চা প্ল্যাটফর্ম সংক্রান্ত সাধারণ জিজ্ঞাসা',
    messagePlaceholder: 'আপনার বার্তা বা জিজ্ঞাসা এখানে লিখুন…',
    guidance: '💡 অ্যাডমিন টিমের সাথে যেকোনো সাধারণ জিজ্ঞাসা বা সহায়তার জন্য যোগাযোগ করতে পারেন।',
    template: '১. বার্তার মূল বিষয়:\n২. বিস্তারিত বিবরণ:',
    prefix: '[যোগাযোগ] ',
  },
};

const CATEGORY_LIST: { id: FeedbackCategory }[] = [
  { id: 'suggestion' },
  { id: 'correction' },
  { id: 'bug' },
  { id: 'contact' },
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
  onRespondDeletionRequest,
  onDeleteMine,
  onToast,
}) => {
  const [category, setCategory] = useState<FeedbackCategory>('suggestion');
  const [subject, setSubject] = useState('');
  const [refTicketId, setRefTicketId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [createdTicketCode, setCreatedTicketCode] = useState('');
  const [ticketFilter, setTicketFilter] = useState<'active' | 'closed' | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const messageInputRef = React.useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setCreatedTicketCode('');
  }, [open]);

  // Handle escape key to close
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const currentCfg = CATEGORY_CONFIG[category];

  const handleSelectCategory = (newCat: FeedbackCategory) => {
    setCategory(newCat);
    const newCfg = CATEGORY_CONFIG[newCat];
    // If subject is empty or starts with another category prefix, replace prefix smoothly
    if (!subject.trim()) {
      setSubject(newCfg.prefix);
    } else {
      const allPrefixes = Object.values(CATEGORY_CONFIG).map((c) => c.prefix);
      const matched = allPrefixes.find((p) => subject.startsWith(p));
      if (matched) {
        setSubject(subject.replace(matched, newCfg.prefix));
      }
    }
  };

  const handleApplyTemplate = () => {
    if (message.trim().length > 0) {
      setMessage((prev) => `${prev.trim()}\n\n${currentCfg.template}`);
    } else {
      setMessage(currentCfg.template);
    }
    if (messageInputRef.current) {
      messageInputRef.current.focus();
    }
    onToast('সহজ ফর্ম টেমপ্লেট যুক্ত করা হয়েছে');
  };

  const cleanRefTicket = normalizeTicketCode(refTicketId);
  const refTicketDoc = cleanRefTicket
    ? myMessages.find((m) => m.ticketId === cleanRefTicket)
    : undefined;

  let refBlockedReason = '';
  if (cleanRefTicket) {
    if (!refTicketDoc) {
      refBlockedReason = `Ticket #${cleanRefTicket} আপনার টিকেটের তালিকায় পাওয়া যায়নি।`;
    } else if (refTicketDoc.status !== 'closed') {
      refBlockedReason = `Ticket #${cleanRefTicket} এখনও "${STATUS_BADGE[refTicketDoc.status].label}" অবস্থায় আছে। ফলো-আপের জন্য সরাসরি নিচে রিপ্লাই পাঠান।`;
    }
  }

  const activeCount = myMessages.filter((m) => m.status !== 'closed').length;
  const closedCount = myMessages.filter((m) => m.status === 'closed').length;

  const visibleMessages = myMessages.filter((m) => {
    if (ticketFilter === 'active') return m.status !== 'closed';
    if (ticketFilter === 'closed') return m.status === 'closed';
    return true;
  });

  const handleCopyTicketId = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      onToast(`Ticket #${code} কপি হয়েছে`);
      window.setTimeout(() => setCopiedCode(null), 2500);
    } catch {
      onToast(`Ticket: ${code}`);
    }
  };

  const handleToggleThread = async (ticketId: string) => {
    if (expandedId === ticketId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(ticketId);
    if (!ticketReplies[ticketId]) {
      try {
        await onLoadReplies(ticketId);
      } catch (err) {
        onToast(
          err instanceof Error && err.message
            ? err.message
            : 'রিপ্লাই লোড করা যায়নি',
        );
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCreatedTicketCode('');

    const cleanSubject = subject.trim();
    const cleanMsg = message.trim();

    if (cleanSubject.length < 2) {
      setError('বিষয়টি কমপক্ষে ২ অক্ষরের হতে হবে।');
      return;
    }
    if (cleanSubject.length > 120) {
      setError('বিষয়টি সর্বোচ্চ ১২০ অক্ষরের মধ্যে রাখুন।');
      return;
    }
    if (cleanMsg.length < 5) {
      setError('বার্তার বিবরণ কমপক্ষে ৫ অক্ষরের হতে হবে।');
      return;
    }
    if (cleanMsg.length > 2000) {
      setError('বার্তার বিবরণ সর্বোচ্চ ২০০০ অক্ষরের মধ্যে রাখুন।');
      return;
    }
    if (cleanRefTicket && refBlockedReason) {
      setError(refBlockedReason);
      return;
    }

    setBusy(true);
    try {
      const created = await onSubmit({
        category,
        subject: cleanSubject,
        message: cleanMsg,
        refTicketId: cleanRefTicket || undefined,
      });
      setSubject('');
      setMessage('');
      setRefTicketId('');
      setCreatedTicketCode(created.ticketId);
      setExpandedId(created.id);
      onToast(`সাপোর্ট টিকেট #${created.ticketId} সফলভাবে জমা হয়েছে`);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'টিকেট পাঠানো যায়নি। আবার চেষ্টা করুন।',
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
      onToast('রিপ্লাই পাঠানো হয়েছে');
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

  const handleRespondDeletion = async (ticket: FeedbackMessage, accept: boolean) => {
    if (!onRespondDeletionRequest) return;
    setRespondingId(ticket.id);
    try {
      await onRespondDeletionRequest(ticket, accept);
      if (accept && expandedId === ticket.id) {
        setExpandedId(null);
      }
    } catch (err) {
      onToast(
        err instanceof Error && err.message
          ? err.message
          : 'অনুরোধ সম্পাদন করা যায়নি',
      );
    } finally {
      setRespondingId(null);
    }
  };

  const handleRequestReopen = (ticket: FeedbackMessage) => {
    setCategory(ticket.category);
    setSubject(`[ফলো-আপ] #${ticket.ticketId}: ${ticket.subject}`.slice(0, 120));
    setRefTicketId(ticket.ticketId);
    setMessage(
      `পূর্ববর্তী closed টিকেট #${ticket.ticketId} সংক্রান্ত ফলো-আপ বার্তা:\n\n`,
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (messageInputRef.current) {
      messageInputRef.current.focus();
    }
    onToast(`Ticket #${ticket.ticketId} রেফারেন্স হিসেবে যুক্ত হয়েছে`);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex flex-col bg-canvas overflow-y-auto min-h-screen"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-page-title"
    >
      {/* Sticky Full-Page Top Bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md px-4 sm:px-6 py-3 shadow-xs">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-brand/25 bg-surface px-3.5 text-xs font-semibold text-emerald-deep dark:text-ink hover:border-emerald-brand hover:bg-emerald-tint/50 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 text-emerald-brand" />
            <span>প্রজ্ঞাচর্চায় ফিরে যান</span>
          </button>

          <div className="text-center min-w-0">
            <h1 id="feedback-page-title" className="text-sm sm:text-base font-bold text-emerald-deep dark:text-ink truncate">
              সাপোর্ট টিকেট ও পরামর্শ
            </h1>
            <p className="text-[11px] text-ink-soft hidden sm:block">
              প্রশ্নের ভুল সংশোধন, বাগ রিপোর্ট বা পরামর্শের জন্য সরাসরি টিমের সাথে যোগাযোগ
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink-muted hover:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Full-Page Content */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
        {/* Hero Card Banner */}
        <div className="editorial-banner relative overflow-hidden rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-emerald-brand/10 dark:bg-emerald-brand/15"
          />
          <div className="relative flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f2d07a] to-brass text-[#11221c] shadow-sm">
              <MessageSquare className="h-6 w-6" />
            </div>
            <div>
              <h2 className="inline-block text-lg sm:text-xl font-bold text-emerald-deep dark:text-ink leading-snug">
                সাপোর্ট টিকেট ও কমিউনিকেশন
                <span className="editorial-underline" />
              </h2>
              <p className="mt-1 text-xs sm:text-[13px] text-ink-muted leading-relaxed">
                প্রতিটি বার্তার অনন্য Ticket ID থাকবে। অ্যাডমিনের সাথে দ্বিমুখী নিরাপদ বার্তা চালাচালি করা যাবে।
              </p>
            </div>
          </div>
          {user && (
            <div className="relative inline-flex items-center gap-2 rounded-full bg-surface/90 px-3.5 py-1.5 text-xs text-ink border border-brass-line/80 shadow-xs">
              <span>প্রেরক: <strong>{user.displayName || 'শিক্ষার্থী'}</strong></span>
              {username ? (
                <span className="font-semibold text-brass">@{username}</span>
              ) : null}
            </div>
          )}
        </div>

        {/* Not Logged In Notice */}
        {!user ? (
          <div className="surface-card rounded-3xl p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-tint text-emerald-deep">
              <LogIn className="h-7 w-7" />
            </div>
            <div className="max-w-md mx-auto space-y-1">
              <h3 className="text-base font-bold text-ink">
                সাপোর্ট টিকেট পাঠাতে লগইন প্রয়োজন
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                লগইন করে বার্তা পাঠালে আপনার অ্যাকাউন্টের সাথে টিকেট যুক্ত থাকবে, যাতে অ্যাডমিন উত্তর দিলে আপনি দেখতে পান ও পরবর্তীতে ফলো-আপ করতে পারেন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLogin();
              }}
              className="btn-primary h-10 px-6 text-xs inline-flex items-center gap-2"
            >
              <LogIn className="h-4 w-4" />
              <span>লগইন / একাউন্ট খুলুন</span>
            </button>
          </div>
        ) : (
          /* Ticket Creation Form */
          <div className="surface-card rounded-3xl p-6 sm:p-7 shadow-xs space-y-6">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  নতুন টিকেট তৈরি করুন
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  নিচের ৪টি বিভাগ থেকে প্রযোজ্যটি বেছে নিন
                </p>
              </div>
              <span className="text-[11px] font-medium text-emerald-brand bg-emerald-tint px-2.5 py-1 rounded-lg">
                নিরাপদ ও ব্যক্তিগত
              </span>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              {/* Category Cards Selector (4 Functional Grid Cards) */}
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-2">
                  টিকেটের ধরন নির্বাচন করুন:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {CATEGORY_LIST.map(({ id: catId }) => {
                    const cfg = CATEGORY_CONFIG[catId];
                    const Icon = cfg.icon;
                    const active = category === catId;
                    return (
                      <button
                        key={catId}
                        type="button"
                        disabled={busy}
                        onClick={() => handleSelectCategory(catId)}
                        className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-emerald-brand bg-emerald-tint/65 shadow-xs ring-1 ring-emerald-brand/40'
                            : 'border-line bg-surface hover:border-line-strong hover:bg-surface-subtle'
                        }`}
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                            active
                              ? 'bg-emerald-deep text-white shadow-xs'
                              : 'bg-canvas text-ink-muted'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-bold leading-tight ${
                                active ? 'text-emerald-deep' : 'text-ink'
                              }`}
                            >
                              {cfg.label}
                            </span>
                            {active && (
                              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-brand text-white">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                          <span className="block text-[11px] text-ink-soft mt-1 leading-snug">
                            {cfg.hint}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Guidance Tip Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-brand/25 bg-emerald-tint/50 px-4 py-2.5 text-xs text-emerald-deep leading-relaxed">
                <span>{currentCfg.guidance}</span>
                <button
                  type="button"
                  onClick={handleApplyTemplate}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-surface border border-emerald-brand/40 px-2.5 py-1 text-[11px] font-bold text-emerald-deep hover:bg-emerald-brand hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>টেমপ্লেট বসান</span>
                </button>
              </div>

              {/* Subject & Optional Ref Ticket */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="fb-subject"
                    className="block text-xs font-semibold text-ink-muted mb-1"
                  >
                    বিষয় (Subject) <span className="text-bad">*</span>
                  </label>
                  <input
                    id="fb-subject"
                    type="text"
                    maxLength={120}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={currentCfg.subjectPlaceholder}
                    className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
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
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-mono uppercase text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </div>
              </div>

              {refBlockedReason ? (
                <p className="rounded-xl border border-warn-line bg-warn-bg px-3.5 py-2 text-xs font-medium text-warn leading-relaxed">
                  {refBlockedReason}
                </p>
              ) : (
                <p className="text-[11px] text-ink-soft">
                  পূর্বের কোনো <strong className="text-ink-muted">Closed</strong> টিকেটের ফলো-আপ হলে সেটির Ticket ID কপি করে “রেফ টিকেট” ঘরে বসান।
                </p>
              )}

              {/* Message Details */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="fb-message"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    বিস্তারিত বিবরণ <span className="text-bad">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleApplyTemplate}
                      className="text-[11px] font-semibold text-emerald-brand hover:underline cursor-pointer"
                    >
                      সহজ ফর্ম কাঠামো বসান
                    </button>
                    <span className="text-[11px] text-ink-soft tabular-nums">
                      {message.length}/2000
                    </span>
                  </div>
                </div>
                <textarea
                  ref={messageInputRef}
                  id="fb-message"
                  rows={5}
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={currentCfg.messagePlaceholder}
                  className="w-full rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink focus:border-emerald-brand focus:outline-none resize-y leading-relaxed font-sans"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-xs font-medium text-bad leading-relaxed">
                  {error}
                </p>
              )}

              {createdTicketCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ok-line bg-ok-bg px-4 py-3 text-xs font-medium text-ok">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      সাপোর্ট টিকেট তৈরি হয়েছে! আপনার Ticket ID:{' '}
                      <strong className="font-mono">{createdTicketCode}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyTicketId(createdTicketCode)}
                    className="inline-flex items-center gap-1 rounded-lg border border-ok-line bg-surface px-2.5 py-1 text-[11px] font-bold text-emerald-deep hover:bg-emerald-tint transition-colors cursor-pointer"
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

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p className="text-[11px] text-ink-soft">
                  স্বচ্ছতার স্বার্থে প্রেরিত টিকেট বা রিপ্লাই পরবর্তীতে পরিবর্তন (Edit) করা যায় না।
                </p>
                <button
                  type="submit"
                  disabled={busy || Boolean(refBlockedReason)}
                  className="btn-primary h-10 px-6 text-xs font-semibold disabled:opacity-55"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>টিকেট পাঠানো হচ্ছে…</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>টিকেট জমা দিন</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* User's Ticket Archive & Follow-Up Conversations */}
        {user && (
          <section className="surface-card rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-ink">
                  আপনার জমা দেওয়া টিকেটসমূহ
                </h3>
                {loadingMessages && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-brand" />
                )}
              </div>

              {myMessages.length > 0 && (
                <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-canvas p-1">
                  {(
                    [
                      { id: 'all', label: 'সব', count: myMessages.length },
                      { id: 'active', label: 'চলমান', count: activeCount },
                      { id: 'closed', label: 'বন্ধ', count: closedCount },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTicketFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        ticketFilter === tab.id
                          ? 'bg-emerald-deep text-white shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`tabular-nums text-[11px] ${
                          ticketFilter === tab.id ? 'text-white/80' : 'text-ink-soft'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {visibleMessages.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line bg-canvas/40 px-4 py-8 text-center text-xs text-ink-muted">
                {myMessages.length === 0
                  ? 'এখনো কোনো সাপোর্ট টিকেট খোলা হয়নি।'
                  : ticketFilter === 'closed'
                    ? 'কোনো বন্ধ (Closed) টিকেট নেই।'
                    : 'কোনো চলমান টিকেট নেই।'}
              </p>
            ) : (
              <div className="space-y-3.5">
                {visibleMessages.map((item) => {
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
                  const cfg = CATEGORY_CONFIG[item.category] || CATEGORY_CONFIG.suggestion;
                  const Icon = cfg.icon;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-4 sm:p-5 space-y-3 transition-colors ${
                        isClosed
                          ? 'border-line bg-canvas/50'
                          : 'border-line bg-surface hover:border-line-strong'
                      }`}
                    >
                      {/* Ticket Header & Status Badges */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
                            <button
                              type="button"
                              onClick={() => void handleCopyTicketId(item.ticketId)}
                              title="Ticket ID কপি করুন"
                              className="inline-flex items-center gap-1 font-mono font-bold text-ink hover:text-emerald-brand transition-colors cursor-pointer"
                            >
                              <span>#{item.ticketId}</span>
                              {copiedCode === item.ticketId ? (
                                <Check className="h-3.5 w-3.5 text-ok" />
                              ) : (
                                <Copy className="h-3.5 w-3.5 text-ink-soft" />
                              )}
                            </button>
                            <span aria-hidden="true" className="text-line-strong">·</span>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span aria-hidden="true" className="text-line-strong">·</span>
                            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink-muted">
                              <Icon className="h-3 w-3" />
                              <span>{cfg.label}</span>
                            </span>
                            {(item.reopenCount || 0) > 0 && (
                              <>
                                <span aria-hidden="true" className="text-line-strong">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-deep">
                                  <RotateCcw className="h-2.5 w-2.5" />
                                  পুনরায় খোলা ({item.reopenCount})
                                </span>
                              </>
                            )}
                            {item.refTicketId && (
                              <>
                                <span aria-hidden="true" className="text-line-strong">·</span>
                                <span className="font-mono font-semibold text-[#7c5915]">
                                  রেফ #{item.refTicketId}
                                </span>
                              </>
                            )}
                          </div>
                          <h4 className="text-sm font-bold text-ink leading-snug">
                            {item.subject}
                          </h4>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => void handleDelete(item.id)}
                            aria-label="টিকেট মুছুন"
                            title="আপনার টিকেটটি স্থায়ীভাবে মুছে ফেলুন"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-surface text-ink-soft hover:border-bad-line hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                          >
                            {deletingId === item.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Admin Deletion Request Banner (Two-Party Deletion Protocol) */}
                      {item.deletionRequested && (
                        <div className="rounded-2xl border border-brass-line bg-brass-tint/80 p-4 space-y-2.5">
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="h-5 w-5 text-[#8a5b10] shrink-0 mt-0.5" />
                            <div className="space-y-1 text-xs leading-relaxed">
                              <p className="font-bold text-sm text-[#6b4d12]">
                                অ্যাডমিন এই টিকেটটি মুছে ফেলার অনুরোধ জানিয়েছেন
                              </p>
                              {item.deletionRequestReason && (
                                <p className="text-ink">
                                  <span className="font-semibold">অনুরোধের কারণ:</span> “{item.deletionRequestReason}”
                                </p>
                              )}
                              <p className="text-[11.5px] text-ink-soft">
                                অডিট ও প্রমাণের স্বার্থে আপনার অনুমতি ছাড়া অ্যাডমিন কোনো টিকেট মুছতে পারেন না। আপনি চাইলে রেকর্ড হিসেবে এটি বহাল রাখতে পারেন, অথবা মুছে ফেলা অনুমোদন করতে পারেন।
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-brass-line/50">
                            <button
                              type="button"
                              disabled={respondingId === item.id}
                              onClick={() => void handleRespondDeletion(item, true)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-bad px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-bad/90 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>মুছে ফেলা অনুমোদন করুন</span>
                            </button>
                            <button
                              type="button"
                              disabled={respondingId === item.id}
                              onClick={() => void handleRespondDeletion(item, false)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>টিকেট বহাল রাখুন (অনুরোধ বাতিল)</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Main Message Text */}
                      <p className="rounded-xl border border-line/70 bg-canvas/60 px-4 py-3 text-xs text-ink whitespace-pre-wrap leading-relaxed">
                        {item.message}
                      </p>

                      {/* Thread Expansion Toggle */}
                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => void handleToggleThread(item.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-deep hover:underline cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isExpanded
                              ? 'কথোপকথন সংক্ষেপ করুন'
                              : totalRepliesCount > 0
                                ? `${totalRepliesCount}টি রিপ্লাই দেখুন`
                                : 'কথোপকথন ও রিপ্লাই'}
                          </span>
                        </button>

                        <span className="text-[11px] text-ink-soft">
                          {formatRelativeTime(item.createdAtMs)}
                        </span>
                      </div>

                      {/* Conversation Details & Replies */}
                      {isExpanded && (
                        <div className="mt-2 pt-3 border-t border-line space-y-3">
                          {isLoadingReplies && loadedReplies.length === 0 ? (
                            <div className="flex items-center justify-center py-4 text-xs text-ink-muted gap-2">
                              <Loader2 className="h-4 w-4 animate-spin text-emerald-brand" />
                              <span>রিপ্লাইসমূহ লোড হচ্ছে…</span>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {/* Legacy Admin Reply */}
                              {item.adminReply && (
                                <div className="rounded-xl border border-brass-line bg-brass-tint/70 p-3.5 text-xs space-y-1">
                                  <div className="flex items-center justify-between text-[11px] text-[#6b4d12] font-semibold">
                                    <span>অ্যাডমিন রিপ্লাই</span>
                                  </div>
                                  <p className="whitespace-pre-wrap leading-relaxed text-ink">
                                    {item.adminReply}
                                  </p>
                                </div>
                              )}

                              {/* Multi-Reply Stream */}
                              {loadedReplies.map((rep) => {
                                const isAdminRep = rep.senderRole === 'admin';
                                return (
                                  <div
                                    key={rep.id}
                                    className={`rounded-xl border p-3.5 text-xs space-y-1 ${
                                      isAdminRep
                                        ? 'border-emerald-brand/30 bg-emerald-tint/50 text-ink'
                                        : 'border-line bg-surface text-ink'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between text-[11px] text-ink-muted">
                                      <span className="font-semibold text-ink">
                                        {isAdminRep ? '🛡️ প্রজ্ঞাচর্চা টিম' : 'আপনি'}
                                      </span>
                                      <span>{formatRelativeTime(rep.createdAtMs)}</span>
                                    </div>
                                    <p className="whitespace-pre-wrap leading-relaxed">
                                      {rep.message}
                                    </p>
                                  </div>
                                );
                              })}

                              {!item.adminReply && loadedReplies.length === 0 && (
                                <p className="text-[11.5px] text-ink-soft italic py-1">
                                  এখনো কোনো রিপ্লাই যোগ হয়নি। অ্যাডমিনের উত্তরের জন্য অপেক্ষা করুন।
                                </p>
                              )}
                            </div>
                          )}

                          {isClosed ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas p-3 text-xs text-ink-muted leading-relaxed">
                              <span className="inline-flex items-start gap-2">
                                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-ink-soft" />
                                <span>
                                  টিকেটটি বন্ধ (Closed) করা হয়েছে। বিষয়টি পুনরায় চালু করতে চাইলে পাশের বাটন থেকে <strong className="font-mono">#{item.ticketId}</strong> রেফারেন্সসহ নতুন অনুরোধ পাঠান।
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRequestReopen(item)}
                                className="inline-flex items-center gap-1 font-bold text-emerald-deep hover:underline shrink-0 cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>ফলো-আপ শুরু করুন</span>
                              </button>
                            </div>
                          ) : (
                            /* Reply Input Form */
                            <div className="space-y-1.5 pt-1">
                              <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                                <textarea
                                  rows={2}
                                  maxLength={2000}
                                  value={draft}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (
                                      e.key === 'Enter' &&
                                      (e.ctrlKey || e.metaKey) &&
                                      draft.trim()
                                    ) {
                                      e.preventDefault();
                                      void handleSendFollowUp(item);
                                    }
                                  }}
                                  className="min-w-0 flex-1 resize-y rounded-xl border border-line bg-surface px-3.5 py-2 text-xs leading-relaxed text-ink focus:border-emerald-brand focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={isSendingReply || !draft.trim()}
                                  onClick={() => void handleSendFollowUp(item)}
                                  className="btn-primary h-9 px-4 text-xs self-end shrink-0 disabled:opacity-55"
                                >
                                  {isSendingReply ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Send className="h-3.5 w-3.5" />
                                  )}
                                  <span>পাঠান</span>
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
      </main>
    </div>
  );
};
