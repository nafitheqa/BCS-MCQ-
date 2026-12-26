import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { toBanglaDigits } from '../lib/bangladesh';
import { formatRelativeTime } from '../lib/parser';
import {
  AI_GK_UPDATED_EVENT,
  abortAiGkSweep,
  getTimeSensitivePool,
  loadAiGkQueueState,
  runAutonomousAiGkSweep,
  subscribeAiGkProgress,
  updateAiGkQueueState,
  type AiGkLiveProgress,
  type AiGkQueueState,
  type AiNewQuestionProposal,
  type AiUpdateProposal,
} from '../lib/aiGkAutoPilot';
import type { Question } from '../types';

interface AdminAiGkSectionProps {
  questions: Question[];
  onApplyQuestionUpdate: (id: string, updated: Question) => Promise<void>;
  onApproveNewQuestions: (items: Question[]) => Promise<void>;
  onToast: (msg: string) => void;
}

export const AdminAiGkSection: React.FC<AdminAiGkSectionProps> = ({
  questions,
  onApplyQuestionUpdate,
  onApproveNewQuestions,
  onToast,
}) => {
  const [open, setOpen] = useState(true);
  const [queueState, setQueueState] = useState<AiGkQueueState>(() =>
    loadAiGkQueueState(),
  );
  const [progress, setProgress] = useState<AiGkLiveProgress>({
    running: false,
    phase: 'idle',
    message: '',
  });
  const [customOpen, setCustomOpen] = useState(false);
  const [customTopic, setCustomTopic] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    const syncState = () => setQueueState(loadAiGkQueueState());
    window.addEventListener(AI_GK_UPDATED_EVENT, syncState);
    const unsubProgress = subscribeAiGkProgress(setProgress);
    return () => {
      window.removeEventListener(AI_GK_UPDATED_EVENT, syncState);
      unsubProgress();
    };
  }, []);

  const gkPool = useMemo(() => getTimeSensitivePool(questions), [questions]);
  const auditedCount = useMemo(() => {
    let count = 0;
    for (const q of gkPool) {
      if (queueState.checkedAtById[q.id]) count++;
    }
    return count;
  }, [gkPool, queueState.checkedAtById]);

  const handleToggleAuto = () => {
    const nextEnabled = !queueState.autoEnabled;
    const updated = updateAiGkQueueState((prev) => ({
      ...prev,
      autoEnabled: nextEnabled,
      lastError: undefined,
    }));
    setQueueState(updated);
    onToast(
      nextEnabled
        ? 'AI স্বয়ংক্রিয় মনিটর চালু করা হয়েছে — নিজে থেকেই প্রশ্ন যাচাই ও নতুন প্রশ্ন রেডি রাখবে।'
        : 'AI স্বয়ংক্রিয় মনিটর বন্ধ করা হয়েছে।',
    );
  };

  const handleRunNow = async (focus?: string) => {
    try {
      const res = await runAutonomousAiGkSweep(questions, {
        mode: 'manual',
        ...(focus?.trim()
          ? { customFocus: focus.trim(), customCategory: 'সাম্প্রতিক সাধারণ জ্ঞান', customCount: 5 }
          : {}),
      });
      if (!res) return;
      if (focus?.trim()) setCustomTopic('');

      if (res.newUpdates > 0 || res.newQuestions > 0) {
        onToast(
          `AI কাজ শেষ: ${toBanglaDigits(res.newUpdates)}টি আপডেট ও ${toBanglaDigits(res.newQuestions)}টি নতুন প্রশ্ন কনফার্মেশনের জন্য রেডি।`,
        );
      } else {
        onToast('যাচাই সম্পন্ন — সব প্রশ্ন হালনাগাদ রয়েছে।');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI স্ক্যান করা যায়নি।';
      onToast(msg);
    }
  };

  const handleConfirmUpdate = async (proposal: AiUpdateProposal) => {
    const existing = questions.find((q) => q.id === proposal.id);
    if (!existing) {
      updateAiGkQueueState((prev) => ({
        ...prev,
        updates: prev.updates.filter((u) => u.id !== proposal.id),
      }));
      onToast('মূল প্রশ্নটি আর প্রশ্নব্যাংকে পাওয়া যায়নি; তালিকা থেকে সরানো হয়েছে।');
      return;
    }

    setBusyId(proposal.id);
    try {
      const updatedQuestion: Question = {
        ...existing,
        cat: proposal.updatedCat || existing.cat,
        q: proposal.updatedQuestion,
        opts: proposal.updatedOpts,
        ans: proposal.updatedAns,
        exp: proposal.updatedExp,
      };
      await onApplyQuestionUpdate(existing.id, updatedQuestion);
      updateAiGkQueueState((prev) => ({
        ...prev,
        updates: prev.updates.filter((u) => u.id !== proposal.id),
      }));
    } finally {
      setBusyId(null);
    }
  };

  const handleDismissUpdate = (id: string) => {
    updateAiGkQueueState((prev) => ({
      ...prev,
      updates: prev.updates.filter((u) => u.id !== id),
    }));
  };

  const handleApproveSingleNew = async (item: AiNewQuestionProposal) => {
    setBusyId(item.draftId);
    try {
      const toInsert: Question = {
        id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        cat: item.cat,
        q: item.q,
        opts: item.opts,
        ans: item.ans,
        exp: item.exp,
        src: 'sheet',
      };
      await onApproveNewQuestions([toInsert]);
      updateAiGkQueueState((prev) => ({
        ...prev,
        newQuestions: prev.newQuestions.filter((n) => n.draftId !== item.draftId),
      }));
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAllNew = async () => {
    if (!queueState.newQuestions.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const batch: Question[] = queueState.newQuestions.map((item, idx) => ({
        id: `ai_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        cat: item.cat,
        q: item.q,
        opts: item.opts,
        ans: item.ans,
        exp: item.exp,
        src: 'sheet',
      }));
      await onApproveNewQuestions(batch);
      updateAiGkQueueState((prev) => ({
        ...prev,
        newQuestions: [],
      }));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDismissNew = (draftId: string) => {
    updateAiGkQueueState((prev) => ({
      ...prev,
      newQuestions: prev.newQuestions.filter((n) => n.draftId !== draftId),
    }));
  };

  const pendingTotal = queueState.updates.length + queueState.newQuestions.length;

  return (
    <section data-admin-section="ai-gk" className="surface-card rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep border border-emerald-brand/20">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <h3 className="text-[15px] font-bold text-ink leading-snug">
                AI সাম্প্রতিক সাধারণ জ্ঞান (স্বয়ংক্রিয়)
              </h3>
              <span aria-hidden="true" className="text-ink-soft">·</span>
              {progress.running ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-brand">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  AI স্বয়ংক্রিয়ভাবে কাজ করছে
                </span>
              ) : pendingTotal > 0 ? (
                <span className="font-bold text-warn tabular-nums">
                  {toBanglaDigits(pendingTotal)}টি আপনার কনফার্মেশনের জন্য রেডি
                </span>
              ) : (
                <span className="text-ink-soft">
                  {queueState.autoEnabled ? 'স্বয়ংক্রিয় চালু · সব হালনাগাদ' : 'স্বয়ংক্রিয় বন্ধ'}
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted truncate mt-0.5">
              কোনো নির্বাচন ছাড়াই AI নিজে থেকে প্রশ্ন যাচাই ও নতুন সাম্প্রতিক প্রশ্ন তৈরি করে এখানে জমা রাখবে
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'সংকুচিত করুন' : 'বিস্তারিত দেখুন'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink transition-colors cursor-pointer"
        >
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-line px-5 py-4 space-y-5">
          {/* Clean Zero-Setup Auto-Pilot Control Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted tabular-nums">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={queueState.autoEnabled}
                    onChange={handleToggleAuto}
                    className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                  />
                  <span>স্বয়ংক্রিয়ভাবে চলবে</span>
                </label>
                <span aria-hidden="true">·</span>
                <span>
                  যাচাইকৃত: {toBanglaDigits(auditedCount)} / {toBanglaDigits(gkPool.length)}টি
                </span>
                {queueState.lastAuditAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>সর্বশেষ চেক: {formatRelativeTime(queueState.lastAuditAt)}</span>
                  </>
                )}
              </div>

              {progress.running ? (
                <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-brand">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>{progress.message}</span>
                </p>
              ) : queueState.lastSummary ? (
                <p className="text-xs text-ink-muted">{queueState.lastSummary}</p>
              ) : null}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {progress.running ? (
                <button
                  type="button"
                  onClick={abortAiGkSweep}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-surface transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5" />
                  থামান
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!questions.length}
                  onClick={() => void handleRunNow()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-deep px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-hover transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  এখনই আরও স্ক্যান ও প্রশ্ন রেডি করুন
                </button>
              )}
            </div>
          </div>

          {/* Error Notice if any */}
          {queueState.lastError && (
            <div className="flex items-start gap-2 rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-xs text-bad">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1 leading-relaxed">{queueState.lastError}</div>
              <button
                type="button"
                onClick={() =>
                  updateAiGkQueueState((prev) => ({ ...prev, lastError: undefined }))
                }
                className="shrink-0 opacity-80 hover:opacity-100 cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Empty State when everything is caught up & waiting cleanly */}
          {pendingTotal === 0 && !progress.running && (
            <div className="rounded-xl border border-line bg-canvas/60 px-4 py-5 text-center space-y-1">
              <p className="text-sm font-semibold text-ink">
                কোনো অপেক্ষমান আপডেট বা নতুন প্রশ্ন বাকি নেই
              </p>
              <p className="text-xs text-ink-muted max-w-xl mx-auto leading-relaxed">
                স্বয়ংক্রিয় মোড চালু থাকায় AI নিয়মিত প্রশ্নব্যাংকের তথ্য যাচাই করবে এবং প্রতিদিন সর্বশেষ সাম্প্রতিক সাধারণ জ্ঞানের নতুন প্রশ্ন তৈরি করে আপনার কনফার্মেশনের জন্য এখানে সাজিয়ে রাখবে।
              </p>
            </div>
          )}

          {/* Section A: Update Proposals waiting for Admin confirmation */}
          {queueState.updates.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <AlertTriangle className="h-4 w-4 text-warn shrink-0" />
                  <span>
                    আপডেট কনফার্মেশন ({toBanglaDigits(queueState.updates.length)}টি পরিবর্তিত প্রশ্ন)
                  </span>
                </h4>
                <span className="text-xs text-ink-soft">
                  তুলনা দেখে কনফার্ম করলে প্রশ্নব্যাংকে আপডেট হবে
                </span>
              </div>

              <div className="divide-y divide-line rounded-xl border border-warn-line bg-canvas/40">
                {queueState.updates.map((item) => {
                  const busy = busyId === item.id;
                  return (
                    <div key={item.id} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-warn font-semibold">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>তথ্য পরিবর্তনের প্রস্তাব</span>
                            <span aria-hidden="true" className="text-ink-soft">·</span>
                            <span className="text-ink-soft font-normal">{item.origCat}</span>
                          </div>
                          <p className="text-xs font-medium text-ink leading-relaxed">
                            <span className="font-bold">AI কারণ:</span> {item.reason}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleConfirmUpdate(item)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-deep px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-hover transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            কনফার্ম ও আপডেট করুন
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDismissUpdate(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            বাদ দিন
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-lg border border-line bg-surface p-3 space-y-1.5">
                          <div className="text-[11px] font-bold text-ink-soft">আগের তথ্য</div>
                          <p className="font-semibold text-ink leading-snug">{item.origQ}</p>
                          <ul className="space-y-0.5 text-ink-muted">
                            {item.origOpts.map((opt, idx) => (
                              <li
                                key={idx}
                                className={idx === item.origAns ? 'font-bold text-ink' : ''}
                              >
                                {OPTION_LETTERS[idx]}. {opt}{' '}
                                {idx === item.origAns && '(আগের উত্তর)'}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="rounded-lg border border-ok-line bg-ok-bg/40 p-3 space-y-1.5">
                          <div className="flex items-center gap-1 text-[11px] font-bold text-ok">
                            <ArrowRight className="h-3 w-3 shrink-0" />
                            <span>প্রস্তাবিত নতুন আপডেট ({item.updatedCat})</span>
                          </div>
                          <p className="font-semibold text-ink leading-snug">
                            {item.updatedQuestion}
                          </p>
                          <ul className="space-y-0.5 text-ink-muted">
                            {item.updatedOpts.map((opt, idx) => (
                              <li
                                key={idx}
                                className={
                                  idx === item.updatedAns
                                    ? 'font-bold text-ok flex items-center gap-1'
                                    : ''
                                }
                              >
                                {idx === item.updatedAns && (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span>
                                  {OPTION_LETTERS[idx]}. {opt}{' '}
                                  {idx === item.updatedAns && '(সঠিক উত্তর)'}
                                </span>
                              </li>
                            ))}
                          </ul>
                          {item.updatedExp && (
                            <p className="border-t border-ok-line/60 pt-1.5 text-[11px] text-ink-muted leading-relaxed">
                              <span className="font-semibold text-ink">ব্যাখ্যা:</span>{' '}
                              {item.updatedExp}
                            </p>
                          )}
                        </div>
                      </div>

                      {item.sources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
                          <span className="font-semibold">সূত্র:</span>
                          {item.sources.slice(0, 4).map((src, i) => (
                            <a
                              key={i}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-brand hover:underline"
                            >
                              <span>{src.title || `লিংক ${toBanglaDigits(i + 1)}`}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section B: Fresh AI Current Affairs Questions ready for Admin confirmation */}
          {queueState.newQuestions.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <PlusCircle className="h-4 w-4 text-emerald-brand shrink-0" />
                  <span>
                    নতুন সাম্প্রতিক প্রশ্ন রেডি ({toBanglaDigits(queueState.newQuestions.length)}টি)
                  </span>
                </h4>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleApproveAllNew()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-deep px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-hover transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {bulkBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    সব {toBanglaDigits(queueState.newQuestions.length)}টি প্রশ্নব্যাংকে যোগ করুন
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() =>
                      updateAiGkQueueState((prev) => ({ ...prev, newQuestions: [] }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-bad transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    সব বাদ দিন
                  </button>
                </div>
              </div>

              <div className="divide-y divide-line rounded-xl border border-line bg-canvas/40">
                {queueState.newQuestions.map((item) => {
                  const busy = busyId === item.draftId || bulkBusy;
                  return (
                    <div key={item.draftId} className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-ink-soft">
                            <span className="font-semibold text-brass">{item.cat}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(item.generatedAtMs)}</span>
                          </div>
                          <p className="text-sm font-semibold text-ink leading-snug">
                            {item.q}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApproveSingleNew(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-deep px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-hover transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {busyId === item.draftId ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            যোগ করুন
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDismissNew(item.draftId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            বাদ দিন
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                        {item.opts.map((opt, idx) => {
                          const isCorrect = idx === item.ans;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 ${
                                isCorrect
                                  ? 'border-ok-line bg-ok-bg/60 font-bold text-ok'
                                  : 'border-line bg-surface text-ink-muted'
                              }`}
                            >
                              {isCorrect && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                              <span>
                                {OPTION_LETTERS[idx]}. {opt}
                                {isCorrect ? ' (সঠিক)' : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {item.exp && (
                        <p className="text-xs text-ink-muted leading-relaxed">
                          <span className="font-semibold text-ink">ব্যাখ্যা:</span> {item.exp}
                        </p>
                      )}

                      {item.sources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
                          <span className="font-semibold">সূত্র:</span>
                          {item.sources.slice(0, 4).map((src, i) => (
                            <a
                              key={i}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-brand hover:underline"
                            >
                              <span>{src.title || `লিংক ${toBanglaDigits(i + 1)}`}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Collapsed Custom Request (hidden by default so zero manual setup is required) */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setCustomOpen((v) => !v)}
              className="text-xs font-medium text-ink-soft hover:text-emerald-brand hover:underline transition-colors cursor-pointer"
            >
              {customOpen
                ? 'কাস্টম অনুরোধ বন্ধ করুন'
                : 'নির্দিষ্ট কোনো বিষয়ে প্রশ্ন চাইলে এখানে লিখুন (ঐচ্ছিক)'}
            </button>

            {customOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!customTopic.trim() || progress.running) return;
                  void handleRunNow(customTopic);
                }}
                className="mt-2.5 flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="যেমন: ২০২৬ সালের বাজেট, নোবেল পুরস্কার বা নতুন নিয়োগ..."
                  className="flex-1 h-9 rounded-lg border border-line bg-canvas px-3 text-xs text-ink outline-none focus:border-emerald-brand"
                />
                <button
                  type="submit"
                  disabled={!customTopic.trim() || progress.running}
                  className="h-9 px-4 rounded-lg bg-emerald-deep text-xs font-semibold text-white hover:bg-emerald-hover transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  তৈরি করুন
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
