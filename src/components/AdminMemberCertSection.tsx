import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import { fetchLeaderboard } from '../lib/firebase';
import {
  downloadMembershipCertificateJpg,
  downloadMembershipCertificatePdf,
  type MemberCertInput,
} from '../lib/membershipCert';
import { toBanglaDigits } from '../lib/bangladesh';
import type { LeaderboardEntry } from '../types';

interface AdminMemberCertSectionProps {
  onToast: (msg: string) => void;
}

export const AdminMemberCertSection: React.FC<AdminMemberCertSectionProps> = ({
  onToast,
}) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<LeaderboardEntry[]>([]);
  const [query, setQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Manual member fields (for members not yet ranked in leaderboard top 100)
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUsername, setCustomUsername] = useState('');
  const [customUid, setCustomUid] = useState('');
  const [customDate, setCustomDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchLeaderboard(100);
      setMembers(list);
    } catch {
      onToast('সদস্য তালিকা লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    if (open && members.length === 0 && !loading) {
      void loadMembers();
    }
  }, [open, members.length, loading, loadMembers]);

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => {
      const prgCode = `prg-${m.uid.slice(0, 8)}`.toLowerCase();
      return (
        m.displayName.toLowerCase().includes(q) ||
        (m.username && m.username.toLowerCase().includes(q)) ||
        prgCode.includes(q) ||
        m.uid.toLowerCase().includes(q)
      );
    });
  }, [members, query]);

  const triggerDownload = async (
    member: MemberCertInput,
    format: 'pdf' | 'jpg',
    key: string,
  ) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      if (format === 'pdf') {
        await downloadMembershipCertificatePdf(member);
        onToast(`${member.displayName || 'সদস্য'}-এর PDF সনদপত্র ডাউনলোড হয়েছে!`);
      } else {
        await downloadMembershipCertificateJpg(member);
        onToast(`${member.displayName || 'সদস্য'}-এর JPG সনদপত্র ডাউনলোড হয়েছে!`);
      }
    } catch {
      onToast('সনদপত্র তৈরি করা যায়নি।');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCustomDownload = async (format: 'pdf' | 'jpg') => {
    const cleanName = customName.trim();
    if (!cleanName) {
      onToast('সদস্যের নাম লিখুন।');
      return;
    }
    const cleanHandle = customUsername.trim().replace(/^@+/, '');
    const cleanUid = (customUid.trim() || cleanHandle || cleanName).slice(0, 32);
    const parsedTime = customDate ? new Date(customDate).getTime() : Date.now();
    await triggerDownload(
      {
        uid: cleanUid,
        displayName: cleanName,
        username: cleanHandle || undefined,
        memberSinceMs: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
      },
      format,
      `custom_${format}`,
    );
  };

  return (
    <section className="surface-card rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-3.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brass-tint text-warn">
            <Award className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold text-ink leading-snug">
              সদস্য সনদপত্র ডাউনলোড
            </h3>
            <p className="text-xs font-medium text-ink-soft tabular-nums">
              {members.length > 0
                ? `${toBanglaDigits(members.length)} জন সদস্য তালিকাভুক্ত`
                : 'যেকোনো সদস্যের PDF / JPG সনদপত্র নামান'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {open && (
            <button
              type="button"
              onClick={() => void loadMembers()}
              disabled={loading}
              aria-label="রিফ্রেশ"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? 'সংকুচিত করুন' : 'প্রসারিত করুন'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
          >
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-line bg-canvas/40 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="নাম, @username বা PRG কোড দিয়ে খুঁজুন…"
                className="w-full rounded-xl border border-line bg-surface pl-8 pr-3 py-2 text-xs text-ink focus:border-emerald-brand focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setCustomOpen((v) => !v)}
              className={`btn-secondary !min-h-0 h-9 px-3 text-xs ${
                customOpen ? 'border-emerald-brand bg-emerald-tint text-emerald-deep' : ''
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              কাস্টম সদস্য
            </button>
          </div>

          {customOpen && (
            <div className="rounded-xl border border-brass-line bg-surface p-3.5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="সদস্যের পূর্ণ নাম *"
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                />
                <input
                  type="text"
                  value={customUsername}
                  onChange={(e) => setCustomUsername(e.target.value)}
                  placeholder="@username (ঐচ্ছিক)"
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                />
                <input
                  type="text"
                  value={customUid}
                  onChange={(e) => setCustomUid(e.target.value)}
                  placeholder="মেম্বার কোড / UID (ঐচ্ছিক)"
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                />
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleCustomDownload('pdf')}
                  className="btn-primary !min-h-0 h-8 px-3 text-xs"
                >
                  {busyKey === 'custom_pdf' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  PDF নামান
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleCustomDownload('jpg')}
                  className="btn-brass !min-h-0 h-8 px-3 text-xs"
                >
                  {busyKey === 'custom_jpg' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  JPG নামান
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-8 text-xs text-ink-muted gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-brand" />
              সদস্য তালিকা লোড হচ্ছে…
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-xs text-ink-muted">
              কোনো সদস্য পাওয়া যায়নি। চাইলে উপরের “কাস্টম সদস্য” দিয়ে যেকোনো নাম ও কোডে সনদ তৈরি করতে পারেন।
            </div>
          ) : (
            <div className="max-h-[340px] space-y-2 overflow-y-auto pr-0.5">
              {filteredMembers.map((m) => {
                const memberCode = `PRG-${m.uid.slice(0, 8).toUpperCase()}`;
                const pdfKey = `${m.uid}_pdf`;
                const jpgKey = `${m.uid}_jpg`;
                const certPayload: MemberCertInput = {
                  uid: m.uid,
                  displayName: m.displayName,
                  username: m.username,
                  memberSinceMs: m.updatedAtMs,
                };
                return (
                  <div
                    key={m.uid}
                    className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-ink">
                        {m.displayName}
                        {m.username && (
                          <span className="ml-1.5 font-mono text-[11px] font-medium text-emerald-brand">
                            @{m.username}
                          </span>
                        )}
                      </p>
                      <p className="truncate font-mono text-[11px] text-ink-soft tabular-nums">
                        {memberCode} · {toBanglaDigits(m.xp)} XP
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void triggerDownload(certPayload, 'jpg', jpgKey)}
                        className="btn-secondary !min-h-0 h-8 px-2.5 text-[11.5px]"
                      >
                        {busyKey === jpgKey ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        JPG
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void triggerDownload(certPayload, 'pdf', pdfKey)}
                        className="btn-primary !min-h-0 h-8 px-2.5 text-[11.5px]"
                      >
                        {busyKey === pdfKey ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
