import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  Hash,
  Play,
  RefreshCw,
  Share2,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { countCategories, shuffleArray, stableQuestionId } from '../lib/parser';
import { toBanglaDigits } from '../lib/bangladesh';
import { buildChallengeShareUrl } from '../lib/studyTools';
import {
  buildChallengeRoomUrl,
  createChallengeRoom,
  fetchMyChallengeRooms,
  findChallengeRoomByCode,
  removeOrHideChallengeRoom,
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

const QUESTION_COUNTS = [10, 20, 30, 40, 50] as const;
const PLAYER_SIZES = [2, 3, 4, 5] as const;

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
  const [tab, setTab] = useState<'new' | 'join' | 'scores'>('new');
  const [count, setCount] = useState<number>(10);
  const [maxPlayers, setMaxPlayers] = useState<number>(2);
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  // Room Code Join tab
  const [joinCode, setJoinCode] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);
  const [joinErr, setJoinErr] = useState('');

  // Recent Scorecards tab
  const [myRooms, setMyRooms] = useState<LiveChallenge[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsErr, setRoomsErr] = useState('');
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );

  const pool = useMemo(
    () =>
      selectedCats.length === 0
        ? questions
        : questions.filter((q) => selectedCats.includes(q.cat)),
    [questions, selectedCats],
  );

  const topicLabel = useMemo(() => {
    if (selectedCats.length === 0 || selectedCats.length === catNames.length) {
      return 'মিশ্র কুইজ';
    }
    if (selectedCats.length === 1) return selectedCats[0].slice(0, 50);
    if (selectedCats.length === 2) {
      return `${selectedCats[0]} + ${selectedCats[1]}`.slice(0, 55);
    }
    return `${selectedCats[0]} + আরও ${toBanglaDigits(selectedCats.length - 1)}টি`.slice(0, 55);
  }, [selectedCats, catNames.length]);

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

  const toggleCat = (name: string) => {
    setSelectedCats((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name],
    );
  };

  const pickChallengeQuestions = () =>
    shuffleArray(pool).slice(0, Math.min(count, pool.length));

  const shareUrlText = async (url: string, text: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'প্রজ্ঞাচর্চা চ্যালেঞ্জ', text, url });
        return;
      } catch {
        // fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      onToast('রুম লিংক কপি হয়েছে — বন্ধুদের পাঠিয়ে দিন!');
    } catch {
      onToast('লিংক কপি করা যায়নি।');
    }
  };

  const handleShareNow = async () => {
    const picked = pickChallengeQuestions();
    if (!picked.length || creating) return;
    setCreating(true);
    try {
      if (user) {
        const room = await createChallengeRoom({
          questions: picked,
          label: topicLabel,
          neg: 0.25,
          timeLimitMin: Math.max(5, Math.ceil(picked.length * 0.75)),
          maxPlayers,
          user,
          username,
        });
        const url = buildChallengeRoomUrl(room.id, {
          c: room.creatorName,
          ids: room.questionIds,
          t: room.questionCount,
          l: room.label,
        });
        const text = `প্রজ্ঞাচর্চা লাইভ চ্যালেঞ্জ (${room.label}, ${toBanglaDigits(room.questionCount)} প্রশ্ন, কোড: ${room.code})! সরাসরি কোড দিয়ে বা লিংকে খেলুন: ${url}`;
        await shareUrlText(url, text);
        onClose();
        onOpenScorecard(room.id, room);
        return;
      }

      const url = buildChallengeShareUrl({
        c: creatorName || 'বন্ধু',
        ids: picked.map((q) => stableQuestionId(q.cat, q.q)),
        t: picked.length,
        l: topicLabel,
      });
      const text = `প্রজ্ঞাচর্চা চ্যালেঞ্জ (${topicLabel}, ${toBanglaDigits(picked.length)} প্রশ্ন)! ${url}`;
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
    if (!user) {
      onClose();
      onStartChallenge(picked, topicLabel, null);
      return;
    }

    setCreating(true);
    try {
      const room = await createChallengeRoom({
        questions: picked,
        label: topicLabel,
        neg: 0.25,
        timeLimitMin: Math.max(5, Math.ceil(picked.length * 0.75)),
        maxPlayers,
        user,
        username,
      });
      onClose();
      onStartChallenge(picked, topicLabel, room);
    } catch {
      onToast('লাইভ রুম তৈরি করা যায়নি — সাধারণ চ্যালেঞ্জ শুরু হচ্ছে।');
      onClose();
      onStartChallenge(picked, topicLabel, null);
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onClose();
      onRequireLogin();
      return;
    }
    const clean = joinCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (clean.length < 4) {
      setJoinErr('সঠিক রুম কোড লিখুন (যেমন: Q97Y3K)।');
      return;
    }
    setJoiningCode(true);
    setJoinErr('');
    try {
      const room = await findChallengeRoomByCode(clean);
      if (!room) {
        setJoinErr(`#${clean} কোডের কোনো রুম পাওয়া যায়নি।`);
        return;
      }
      setJoinCode('');
      onClose();
      onOpenScorecard(room.id, room);
    } catch {
      setJoinErr('রুম খোঁজা যায়নি — ইন্টারনেট সংযোগ দেখুন।');
    } finally {
      setJoiningCode(false);
    }
  };

  const handleRemoveRoom = async (
    e: React.MouseEvent,
    room: LiveChallenge,
  ) => {
    e.stopPropagation();
    if (!user || deletingRoomId) return;
    setDeletingRoomId(room.id);
    try {
      const action = await removeOrHideChallengeRoom(room, user.uid);
      setMyRooms((prev) => prev.filter((r) => r.id !== room.id));
      onToast(
        action === 'deleted'
          ? 'অব্যবহৃত রুমটি মুছে ফেলা হয়েছে।'
          : 'রুমটি আপনার তালিকা থেকে সরানো হয়েছে।',
      );
    } catch {
      onToast('রুমটি সরানো যায়নি।');
    } finally {
      setDeletingRoomId(null);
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
      aria-label="লাইভ চ্যালেঞ্জ"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card w-full max-w-md overflow-hidden rounded-2xl">
        <div className="hero-surface flex items-center justify-between gap-3 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              {maxPlayers > 2 ? <Users className="h-5 w-5" /> : <Swords className="h-5 w-5" />}
            </span>
            <h3 className="text-base font-bold leading-tight">
              ১-বনাম-১ ও গ্রুপ চ্যালেঞ্জ
            </h3>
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

        {/* 3-Tab Switcher */}
        <div className="grid grid-cols-3 border-b border-line bg-canvas p-1.5 gap-1">
          <button
            type="button"
            onClick={() => setTab('new')}
            className={`h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'new'
                ? 'bg-surface text-emerald-deep border border-line shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            নতুন রুম
          </button>
          <button
            type="button"
            onClick={() => setTab('join')}
            className={`inline-flex items-center justify-center gap-1 h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'join'
                ? 'bg-surface text-emerald-deep border border-line shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Hash className="h-3.5 w-3.5" />
            কোড জয়েন
          </button>
          <button
            type="button"
            onClick={() => setTab('scores')}
            className={`inline-flex items-center justify-center gap-1 h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              tab === 'scores'
                ? 'bg-surface text-emerald-deep border border-line shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            স্কোরকার্ড
          </button>
        </div>

        {tab === 'new' ? (
          <div className="p-4 sm:p-5 space-y-4 max-h-[75vh] overflow-y-auto">
            {/* Player Count: 2..5 */}
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-2">
                খেলোয়াড় সংখ্যা
              </label>
              <div className="grid grid-cols-4 gap-2">
                {PLAYER_SIZES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setMaxPlayers(p)}
                    className={`h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                      maxPlayers === p
                        ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                        : 'border-line bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {p === 2 ? '১v১ (২)' : `${toBanglaDigits(p)} জন`}
                  </button>
                ))}
              </div>
            </div>

            {/* Question Count: 10 / 20 / 30 / 40 / 50 */}
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-2">
                প্রশ্ন সংখ্যা
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {QUESTION_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className={`h-10 rounded-xl border text-xs sm:text-sm font-bold transition-colors tabular-nums cursor-pointer ${
                      count === n
                        ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                        : 'border-line bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {toBanglaDigits(n)}
                  </button>
                ))}
              </div>
            </div>

            {/* Multi-Topic Chips */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-ink-muted">
                  বিষয় ({selectedCats.length === 0 ? 'সব মিশ্র' : `${toBanglaDigits(selectedCats.length)}টি`} · {toBanglaDigits(pool.length)}টি প্রশ্ন)
                </label>
                {selectedCats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCats([])}
                    className="text-xs font-semibold text-emerald-brand hover:underline cursor-pointer"
                  >
                    সব বিষয়
                  </button>
                )}
              </div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-line bg-canvas/70 p-2 flex flex-wrap gap-1.5">
                {catNames.map((name) => {
                  const active = selectedCats.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleCat(name)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                          : 'border-line bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      {active && <Check className="h-3 w-3 shrink-0" />}
                      <span>{name}</span>
                      <span className="text-[10.5px] opacity-70 tabular-nums">
                        ({toBanglaDigits(catCounts[name])})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={!pool.length || creating}
                onClick={() => void handlePlayAndChallenge()}
                className="btn-primary h-11 w-full text-sm disabled:opacity-60"
              >
                <Play className="h-4 w-4 fill-current" />
                {creating
                  ? 'রুম তৈরি হচ্ছে…'
                  : user
                    ? 'লাইভ রুম শুরু করুন'
                    : 'আগে নিজে খেলুন'}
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
                সরাসরি রুম লিংক ও কোড শেয়ার
              </button>
            </div>
          </div>
        ) : tab === 'join' ? (
          <form onSubmit={(e) => void handleJoinByCode(e)} className="p-5 space-y-4">
            {!user ? (
              <div className="rounded-xl border border-line bg-canvas p-5 text-center space-y-3">
                <p className="text-sm font-semibold text-ink">
                  কোড দিয়ে রুমে যোগ দিতে লগইন করুন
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
                <div>
                  <label
                    htmlFor="challenge-room-code"
                    className="block text-xs font-semibold text-ink-muted mb-2"
                  >
                    বন্ধুর দেওয়া ৬ অক্ষরের রুম কোড লিখুন
                  </label>
                  <input
                    id="challenge-room-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value.toUpperCase());
                      setJoinErr('');
                    }}
                    maxLength={12}
                    placeholder="যেমন: Q97Y3K"
                    className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-center font-mono text-lg font-bold tracking-widest uppercase text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </div>
                {joinErr && (
                  <p className="rounded-xl border border-bad-line bg-bad-bg px-3 py-2 text-xs font-semibold text-bad">
                    {joinErr}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={joiningCode}
                  className="btn-primary h-11 w-full text-sm disabled:opacity-60"
                >
                  {joiningCode ? 'খোঁজা হচ্ছে…' : 'রুমে প্রবেশ করুন'}
                </button>
              </>
            )}
          </form>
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
                        <div
                          key={rm.id}
                          onClick={() => {
                            onClose();
                            onOpenScorecard(rm.id, rm);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onClose();
                              onOpenScorecard(rm.id, rm);
                            }
                          }}
                          className="w-full rounded-xl border border-line bg-surface p-3.5 text-left hover:border-emerald-brand transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-bold text-ink">
                                {rm.label}
                              </span>
                              <span className="text-[11px] font-mono text-ink-soft">
                                #{rm.code}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                              {toBanglaDigits(rm.questionCount)} প্রশ্ন · {toBanglaDigits(rm.participantUids.length)}/{toBanglaDigits(rm.maxPlayers)} জন
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                            >
                              {badge.text}
                            </span>
                            <button
                              type="button"
                              disabled={deletingRoomId === rm.id}
                              onClick={(e) => void handleRemoveRoom(e, rm)}
                              aria-label="রুম মুছুন"
                              title={
                                rm.creatorUid === user.uid && rm.participantUids.length <= 1
                                  ? 'অব্যবহৃত রুম মুছে ফেলুন'
                                  : 'তালিকা থেকে সরান'
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink-soft hover:border-bad-line hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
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
