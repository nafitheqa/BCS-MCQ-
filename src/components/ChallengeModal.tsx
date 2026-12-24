import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Copy, Play, RefreshCw, Share2, Swords, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { countCategories, shuffleArray, stableQuestionId } from '../lib/parser';
import { toBanglaDigits } from '../lib/bangladesh';
import { buildChallengeShareUrl } from '../lib/studyTools';
import {
  buildChallengeRoomUrl,
  createChallengeRoom,
  fetchMyChallengeRooms,
  type LiveChallenge,
} from '../lib/challengesApi';
import type { Question } from '../types';

interface ChallengeModalProps {
  open: boolean;
  onClose: () => void;
  questions: Question[];
  creatorName: string;
  user: User | null;
  username?: string;
  onRequireLogin: () => void;
  onStartChallenge: (
    pickedQuestions: Question[],
    label: string,
    room?: LiveChallenge | null,
  ) => void;
  onOpenScorecard: (roomId: string, room?: LiveChallenge) => void;
  onToast: (msg: string) => void;
}

export const ChallengeModal: React.FC<ChallengeModalProps> = ({
  open,
  onClose,
  questions,
  creatorName,
  user,
  username,
  onRequireLogin,
  onStartChallenge,
  onOpenScorecard,
  onToast,
}) => {
  const [tab, setTab] = useState<'new' | 'scores'>('new');
  const [count, setCount] = useState<10 | 20>(10);
  const [cat, setCat] = useState('');
  const [creating, setCreating] = useState(false);
  const [myRooms, setMyRooms] = useState<LiveChallenge[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsErr, setRoomsErr] = useState('');

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );

  const pool = useMemo(
    () => (cat ? questions.filter((q) => q.cat === cat) : questions),
    [questions, cat],
  );

  const loadRooms = async () => {
    if (!user) {
      setMyRooms([]);
      return;
    }
    setRoomsLoading(true);
    setRoomsErr('');
    try {
      const list = await fetchMyChallengeRooms(user.uid);
      setMyRooms(list);
    } catch {
      setRoomsErr('তালিকা লোড করা যায়নি।');
    } finally {
      setRoomsLoading(false);
    }
  };

  useEffect(() => {
    if (open && tab === 'scores' && user) {
      void loadRooms();
    }
  }, [open, tab, user]);

  if (!open) return null;

  const pickChallengeQuestions = () =>
    shuffleArray(pool).slice(0, Math.min(count, pool.length));

  const shareUrlText = async (url: string, text: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: '১-বনাম-১ বিসিএস চ্যালেঞ্জ', text, url });
        return;
      } catch {
        // fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      onToast('চ্যালেঞ্জ লিংক কপি হয়েছে — বন্ধুকে পাঠিয়ে দিন!');
    } catch {
      onToast('লিংক কপি করা যায়নি।');
    }
  };

  const handleShareNow = async () => {
    const picked = pickChallengeQuestions();
    if (!picked.length || creating) return;
    const label = cat || 'মিশ্র কুইজ';
    setCreating(true);
    try {
      if (user) {
        const room = await createChallengeRoom({
          questions: picked,
          label,
          neg: 0.25,
          timeLimitMin: Math.max(5, Math.ceil(picked.length * 0.75)),
          user,
          username,
        });
        const url = buildChallengeRoomUrl(room.id, {
          c: room.creatorName,
          ids: room.questionIds,
          t: room.questionCount,
          l: room.label,
        });
        const text = `প্রজ্ঞাচর্চা ১-বনাম-১ লাইভ চ্যালেঞ্জ (${label}, ${toBanglaDigits(room.questionCount)} প্রশ্ন, কোড: ${room.code})! লাইভ স্কোরকার্ডসহ খেলুন: ${url}`;
        await shareUrlText(url, text);
        onClose();
        onOpenScorecard(room.id, room);
        return;
      }

      const url = buildChallengeShareUrl({
        c: creatorName || 'বন্ধু',
        ids: picked.map((q) => stableQuestionId(q.cat, q.q)),
        t: picked.length,
        l: label,
      });
      const text = `প্রজ্ঞাচর্চা ১-বনাম-১ চ্যালেঞ্জ (${label}, ${toBanglaDigits(picked.length)} প্রশ্ন)! ${url}`;
      await shareUrlText(url, text);
    } catch {
      onToast('লাইভ রুম তৈরি করা যায়নি।');
    } finally {
      setCreating(false);
    }
  };

  const handlePlayAndChallenge = async () => {
    const picked = pickChallengeQuestions();
    if (!picked.length || creating) return;
    const label = cat || 'মিশ্র কুইজ';
    if (!user) {
      onClose();
      onStartChallenge(picked, label, null);
      return;
    }

    setCreating(true);
    try {
      const room = await createChallengeRoom({
        questions: picked,
        label,
        neg: 0.25,
        timeLimitMin: Math.max(5, Math.ceil(picked.length * 0.75)),
        user,
        username,
      });
      onClose();
      onStartChallenge(picked, label, room);
    } catch {
      onToast('লাইভ রুম তৈরি করা যায়নি — সাধারণ চ্যালেঞ্জ শুরু হচ্ছে।');
      onClose();
      onStartChallenge(picked, label, null);
    } finally {
      setCreating(false);
    }
  };

  const statusMeta = (status: LiveChallenge['status']) => {
    if (status === 'completed') {
      return { text: 'সম্পন্ন', cls: 'border-ok-line bg-ok-bg text-ok' };
    }
    if (status === 'active') {
      return { text: 'চলছে', cls: 'border-warn-line bg-warn-bg text-warn' };
    }
    return { text: 'অপেক্ষমান', cls: 'border-line bg-canvas text-ink-muted' };
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="১-বনাম-১ চ্যালেঞ্জ"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card w-full max-w-md overflow-hidden rounded-2xl">
        <div className="hero-surface flex items-center justify-between gap-3 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              <Swords className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold leading-tight">১-বনাম-১ চ্যালেঞ্জ</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Clean Tab Bar */}
        <div className="grid grid-cols-2 border-b border-line bg-canvas p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'new'
                ? 'bg-surface text-emerald-deep border border-line shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            নতুন চ্যালেঞ্জ
          </button>
          <button
            type="button"
            onClick={() => setTab('scores')}
            className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'scores'
                ? 'bg-surface text-emerald-deep border border-line shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            লাইভ স্কোরকার্ড
          </button>
        </div>

        {tab === 'new' ? (
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-2">
                প্রশ্ন সংখ্যা
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {([10, 20] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className={`h-11 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                      count === n
                        ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                        : 'border-line bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {toBanglaDigits(n)}টি প্রশ্ন
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-2">
                বিষয় নির্বাচন
              </label>
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink focus:border-emerald-brand focus:outline-none"
              >
                <option value="">সব বিষয় মিশ্র ({toBanglaDigits(questions.length)})</option>
                {catNames.map((name) => (
                  <option key={name} value={name}>
                    {name} ({toBanglaDigits(catCounts[name])})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                disabled={!pool.length || creating}
                onClick={() => void handlePlayAndChallenge()}
                className="btn-primary h-11 w-full text-sm disabled:opacity-60"
              >
                <Play className="h-4 w-4 fill-current" />
                {creating ? 'রুম তৈরি হচ্ছে…' : user ? 'লাইভ চ্যালেঞ্জ শুরু করুন' : 'আগে নিজে খেলুন'}
              </button>
              <button
                type="button"
                disabled={!pool.length || creating}
                onClick={() => void handleShareNow()}
                className="btn-brass h-10 w-full text-xs sm:text-sm disabled:opacity-60"
              >
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                  <Share2 className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                সরাসরি রুম লিংক শেয়ার করুন
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-3 max-h-[60vh] overflow-y-auto">
            {!user ? (
              <div className="rounded-xl border border-line bg-canvas p-5 text-center space-y-3">
                <p className="text-sm font-semibold text-ink">
                  লাইভ স্কোরকার্ড দেখতে লগইন করুন
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequireLogin();
                  }}
                  className="btn-primary h-10 px-5 text-sm"
                >
                  লগইন করুন
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-muted">
                    সাম্প্রতিক রুম ({toBanglaDigits(myRooms.length)})
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadRooms()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-deep hover:underline cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${roomsLoading ? 'animate-spin' : ''}`} />
                    রিফ্রেশ
                  </button>
                </div>

                {roomsErr && (
                  <p className="rounded-xl border border-bad-line bg-bad-bg px-3 py-2 text-xs text-bad">
                    {roomsErr}
                  </p>
                )}

                {roomsLoading && myRooms.length === 0 ? (
                  <p className="py-8 text-center text-xs text-ink-muted">লোড হচ্ছে…</p>
                ) : myRooms.length === 0 ? (
                  <div className="rounded-xl border border-line bg-canvas p-5 text-center text-xs text-ink-muted">
                    এখনো কোনো লাইভ চ্যালেঞ্জ নেই।
                  </div>
                ) : (
                  <div className="space-y-2">
                    {myRooms.map((rm) => {
                      const badge = statusMeta(rm.status);
                      return (
                        <button
                          key={rm.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenScorecard(rm.id, rm);
                          }}
                          className="w-full rounded-xl border border-line bg-surface p-3.5 text-left hover:border-emerald-brand transition-colors flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-bold text-ink">
                                {rm.label}
                              </span>
                              <span className="text-[11px] font-mono text-ink-soft">
                                #{rm.code}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                              {toBanglaDigits(rm.questionCount)} প্রশ্ন · {toBanglaDigits(rm.participantUids.length)}/২ জন
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.text}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
