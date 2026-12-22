import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  CheckCheck,
  Inbox,
  MessageSquare,
  Sparkles,
  X,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/parser';
import type { FeedbackMessage } from '../types';

export function getAdminNotificationKey(item: FeedbackMessage): string {
  return `${item.id}:${item.status}:${item.replyCount}:${item.lastReplyBy || ''}`;
}

export function isActionableAdminTicket(item: FeedbackMessage): boolean {
  if (item.status === 'closed') return false;
  if (item.status === 'new') return true;
  return item.lastReplyBy === 'user';
}

interface AdminNotificationsModalProps {
  open: boolean;
  items: FeedbackMessage[];
  seenKeys: string[];
  onClose: () => void;
  onMarkAllSeen: () => void;
  onSelectTicket: (ticket: FeedbackMessage) => void;
  onOpenInbox: () => void;
  onToast: (msg: string) => void;
}

export const AdminNotificationsModal: React.FC<AdminNotificationsModalProps> = ({
  open,
  items,
  seenKeys,
  onClose,
  onMarkAllSeen,
  onSelectTicket,
  onOpenInbox,
  onToast,
}) => {
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );

  useEffect(() => {
    if (!open) return;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPerm(Notification.permission);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const seenSet = new Set(seenKeys);
  const actionable = items.filter(isActionableAdminTicket);
  const unseenCount = actionable.filter(
    (item) => !seenSet.has(getAdminNotificationKey(item)),
  ).length;
  const recentOthers = items
    .filter((item) => item.status !== 'closed' && !isActionableAdminTicket(item))
    .slice(0, 5);

  const handleRequestPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const next = await Notification.requestPermission();
      setPerm(next);
      if (next === 'granted') {
        onToast('ব্রাউজার নোটিফিকেশন চালু হয়েছে!');
      } else if (next === 'denied') {
        onToast('ব্রাউজারে নোটিফিকেশন অনুমতি বন্ধ আছে');
      }
    } catch {
      onToast('নোটিফিকেশন অনুমতি নেওয়া যায়নি');
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071610]/55 backdrop-blur-[3px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-notif-title"
    >
      <div className="animate-modal-enter relative flex max-h-[88vh] w-full max-w-[500px] flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-16px_rgba(7,22,16,0.42)]">
        {/* Header */}
        <div className="hero-surface relative shrink-0 px-6 pt-5 pb-4 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brass text-[#11221c] shadow">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="admin-notif-title"
                  className="text-lg font-bold text-white leading-snug"
                >
                  টিকেট নোটিফিকেশন
                </h2>
                {unseenCount > 0 && (
                  <span className="rounded-md bg-brass px-1.5 py-0.5 text-[11px] font-bold text-[#11221c] tabular-nums">
                    {unseenCount} নতুন
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-white/80">
                ইউজার থেকে আসা নতুন টিকেট ও উত্তর-অপেক্ষমাণ বার্তা
              </p>
            </div>
          </div>
        </div>

        {/* Utility Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/70 px-5 py-2.5 text-xs">
          {perm === 'granted' ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-ok">
              <Bell className="h-3.5 w-3.5" />
              ব্রাউজার অ্যালার্ট চালু আছে
            </span>
          ) : perm === 'default' ? (
            <button
              type="button"
              onClick={() => void handleRequestPush()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-brand/35 bg-emerald-tint px-2.5 py-1 text-[11.5px] font-bold text-emerald-deep hover:bg-emerald-brand hover:text-white transition-colors cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5" />
              ব্রাউজার অ্যালার্ট চালু করুন
            </button>
          ) : perm === 'denied' ? (
            <span className="text-[11px] text-ink-soft">
              ব্রাউজার অ্যালার্ট ব্লক করা (ইন-অ্যাপ নোটিফিকেশন সক্রিয়)
            </span>
          ) : (
            <span className="text-[11px] text-ink-soft">লাইভ ইন-অ্যাপ নোটিফিকেশন</span>
          )}

          {unseenCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllSeen}
              className="inline-flex items-center gap-1 text-[11.5px] font-bold text-emerald-deep hover:underline cursor-pointer"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              সব দেখা হয়েছে
            </button>
          )}
        </div>

        {/* Notification List */}
        <div className="overflow-y-auto px-5 py-4 space-y-3">
          {actionable.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-canvas/55 px-4 py-6 text-center space-y-1.5">
              <Sparkles className="mx-auto h-5 w-5 text-emerald-brand" />
              <p className="text-xs font-bold text-ink">
                কোনো নতুন বা উত্তর-অপেক্ষমাণ টিকেট নেই
              </p>
              <p className="text-[11px] text-ink-soft">
                কোনো ইউজার নতুন টিকেট বা রিপ্লাই পাঠালে সাথে সাথেই এখানে দেখা যাবে।
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {actionable.map((item) => {
                const isUnseen = !seenSet.has(getAdminNotificationKey(item));
                const isNewTicket = item.status === 'new';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTicket(item)}
                    className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isUnseen
                        ? 'border-emerald-brand/45 bg-emerald-tint/45 hover:bg-emerald-tint/70 shadow-xs'
                        : 'border-line bg-canvas/50 hover:border-line-strong hover:bg-surface'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isUnseen && (
                          <span
                            aria-label="অপঠিত"
                            className="h-2 w-2 rounded-full bg-amber-500 shrink-0"
                          />
                        )}
                        <span className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-ink">
                          #{item.ticketId}
                        </span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10.5px] font-bold ${
                            isNewTicket
                              ? 'border-warn-line bg-warn-bg text-warn'
                              : 'border-brass-line bg-brass-tint text-[#6b4d12]'
                          }`}
                        >
                          {isNewTicket ? 'নতুন টিকেট' : 'নতুন ইউজার রিপ্লাই'}
                        </span>
                      </div>
                      <span className="text-[10.5px] text-ink-soft shrink-0">
                        {formatRelativeTime(item.updatedAtMs || item.createdAtMs || Date.now())}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs font-bold text-ink line-clamp-1">
                      {item.subject}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted line-clamp-2 leading-relaxed">
                      <strong className="text-ink">{item.senderName}</strong>
                      {item.senderUsername ? (
                        <span className="text-emerald-brand font-semibold">
                          {' '}
                          @{item.senderUsername}
                        </span>
                      ) : null}
                      {' — '}
                      {item.message}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {recentOthers.length > 0 && (
            <div className="pt-2 border-t border-line/80 space-y-1.5">
              <p className="text-[11px] font-bold text-ink-soft">
                চলমান অন্যান্য টিকেট ({recentOthers.length})
              </p>
              {recentOthers.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTicket(item)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-line/80 bg-canvas/35 px-3 py-2 text-left hover:border-line-strong hover:bg-surface transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10.5px] text-ink-soft">
                      <span className="font-mono font-bold text-ink-muted">
                        #{item.ticketId}
                      </span>
                      <span>·</span>
                      <span className="truncate">{item.senderName}</span>
                    </div>
                    <p className="text-xs font-semibold text-ink truncate">
                      {item.subject}
                    </p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-soft" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-line bg-canvas/60 px-5 py-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
            <MessageSquare className="h-3.5 w-3.5 text-emerald-brand" />
            ক্লিক করলেই সরাসরি Admin টিকেটে খুলবে
          </span>
          <button
            type="button"
            onClick={onOpenInbox}
            className="btn-primary h-8 px-3.5 text-xs shrink-0"
          >
            <Inbox className="h-3.5 w-3.5" />
            সব টিকেট দেখুন
          </button>
        </div>
      </div>
    </div>
  );
};
