import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  ChevronRight,
  Copy,
  Hash,
  Play,
  RefreshCw,
  Search,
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
import { SocialShareModal, type SocialSharePayload } from './SocialShareModal';
import type { Question } from '../types';

interface ChallengeTargetOpponent {
  uid: string;
  displayName: string;
  username?: string;
}

interface ChallengeModalProps {
  open: boolean;
  onClose: () => void;
  questions: Question[];
  creatorName: string;
  user: User | null;
  username?: string;
  targetOpponent?: ChallengeTargetOpponent | null;
  onClearTargetOpponent?: () => void;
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
  targetOpponent,
  onClearTargetOpponent,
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

  // Clean Subject Picker Sub-View
  const [pickerOpen, setPickerOpen] = useState(false);
  const [catQuery, setCatQuery] = useState('');

  // Room Code Join tab
  const [joinCode, setJoinCode] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);
  const [joinErr, setJoinErr] = useState('');

  // Recent Scorecards tab
  const [myRooms, setMyRooms] = useState<LiveChallenge[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsErr, setRoomsErr] = useState('');
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  const [shareModalPayload, setShareModalPayload] = useState<SocialSharePayload | null>(null);

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );

  const filteredCatNames = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    if (!q) return catNames;
    return catNames.filter((name) => name.toLowerCase().includes(q));
  }, [catNames, catQuery]);

  const pool = useMemo(
    () =>
      selectedCats.length === 0
        ? questions
        : questions.filter((q) => selectedCats.includes(q.cat)),
    [questions, selectedCats],
  );

  const topicLabel = useMemo(() => {
    if (selectedCats.length === 0 || selectedCats.length === catNames.length) {
      return 'সব বিষয় (মিশ্র)';
    }
    if (selectedCats.length === 1) return selectedCats[0].slice(0, 50);
    if (selectedCats.length === 2) {
      return `${selectedCats[0]}, ${selectedCats[1]}`.slice(0, 55);
    }
    return `${selectedCats[0]} + আরও ${toBanglaDigits(selectedCats.length - 1)}টি`.slice(0, 55);
  }, [selectedCats, catNames.length]);

  const effectiveCount = Math.min(count, pool.length);
  const estimatedMin = Math.max(5, Math.ceil(effectiveCount * 0.75));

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
    if (open && targetOpponent) {
      setTab('new');
      setMaxPlayers(2);
      setPickerOpen(false);
    }
  }, [open, targetOpponent]);

  useEffect(() => {
    if (!open) {
      setPickerOpen(false);
      setCatQuery('');
    }
  }, [open]);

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
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    setShareModalPayload({
      title: 'প্রজ্ঞাচর্চা চ্যালেঞ্জ',
      text,
      url,
    });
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
        const invitePrefix = targetOpponent
          ? `${targetOpponent.displayName}-কে আমন্ত্রণ! `
          : '';
        const text = `${invitePrefix}প্রজ্ঞাচর্চা লাইভ চ্যালেঞ্জ (${room.label}, ${toBanglaDigits(room.questionCount)} প্রশ্ন, কোড: ${room.code})! সরাসরি কোড দিয়ে বা লিংকে খেলুন: ${url}`;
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
      <div className="animate-modal-enter surface-card flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-2xl">
        {/* Top Modal Header */}
        <div className="hero-surface flex items-center justify-between gap-3 px-5 py-4 text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              {maxPlayers > 2 ? <Users className="h-5 w-5" /> : <Swords className="h-5 w-5" />}
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-base font-bold leading-tight">
                ১-বনাম-১ ও গ্রুপ চ্যালেঞ্জ
              </h3>
              <p className="text-[11px] text-white/75">
                বন্ধুদের সাথে লাইভ প্রতিযোগিতা ও রিয়েল-টাইম স্কোরকার্ড
              </p>
            </div>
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

        {/* 3-Tab Switcher (hidden while inside subject picker sub-view) */}
        {!pickerOpen && (
          <div className="grid grid-cols-3 border-b border-line bg-canvas p-1.5 gap-1 shrink-0">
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
        )}

        {/* Tab 1: New Room (Main Setup OR Clean Subject Picker Sub-View) */}
        {tab === 'new' ? (
          pickerOpen ? (
            <div className="flex flex-1 flex-col overflow-hidden">
              {/* Sub-View Header */}
              <div className="flex items-center justify-between gap-2 border-b border-line bg-canvas px-4 py-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-ink hover:text-emerald-deep cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  ফিরে যান
                </button>
                <span className="text-xs font-bold text-ink">বিষয় নির্বাচন</span>
                <button
                  type="button"
                  onClick={() => setSelectedCats([])}
                  className="text-xs font-semibold text-emerald-deep hover:underline cursor-pointer"
                >
                  সব বিষয়
                </button>
              </div>

              {/* Search Bar */}
              <div className="border-b border-line bg-surface px-4 py-2.5 shrink-0">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
                  <input
                    type="text"
                    value={catQuery}
                    onChange={(e) => setCatQuery(e.target.value)}
                    placeholder="বিষয় খুঁজুন…"
                    className="h-9 w-full rounded-lg border border-line bg-canvas pl-8 pr-8 text-xs text-ink placeholder:text-ink-soft focus:border-emerald-brand focus:outline-none"
                  />
                  {catQuery && (
                    <button
                      type="button"
                      onClick={() => setCatQuery('')}
                      aria-label="খোঁজা মুছুন"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Structured Subject Checklist */}
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 bg-canvas/35">
                {/* Select All Row */}
                <button
                  type="button"
                  onClick={() => setSelectedCats([])}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    selectedCats.length === 0
                      ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                      : 'border-line bg-surface text-ink hover:border-line-strong'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        selectedCats.length === 0
                          ? 'border-emerald-brand bg-emerald-brand text-white'
                          : 'border-line-strong bg-surface'
                      }`}
                    >
                      {selectedCats.length === 0 && <Check className="h-3 w-3" />}
                    </span>
                    <span className="text-xs font-bold">সব বিষয় (মিশ্র)</span>
                  </div>
                  <span className="text-xs font-semibold tabular-nums opacity-80">
                    {toBanglaDigits(questions.length)}
                  </span>
                </button>

                {/* Individual Subjects Checklist */}
                <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                  {filteredCatNames.length === 0 ? (
                    <p className="py-6 text-center text-xs text-ink-muted">
                      কোনো বিষয় পাওয়া যায়নি।
                    </p>
                  ) : (
                    filteredCatNames.map((name) => {
                      const active = selectedCats.includes(name);
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => toggleCat(name)}
                          className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                            active ? 'bg-emerald-tint/65' : 'hover:bg-canvas/70'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                active
                                  ? 'border-emerald-brand bg-emerald-brand text-white'
                                  : 'border-line-strong bg-surface'
                              }`}
                            >
                              {active && <Check className="h-3 w-3" />}
                            </span>
                            <span
                              className={`truncate text-xs ${
                                active ? 'font-bold text-emerald-deep' : 'font-medium text-ink'
                              }`}
                            >
                              {name}
                            </span>
                          </div>
                          <span className="rounded-md bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums shrink-0">
                            {toBanglaDigits(catCounts[name])}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Sticky Confirm Footer */}
              <div className="border-t border-line bg-surface p-3.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="btn-primary h-10 w-full text-xs sm:text-sm"
                >
                  নিশ্চিত করুন ({toBanglaDigits(pool.length)}টি প্রশ্ন)
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {targetOpponent && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-brass-line bg-brass-tint/70 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-ink-muted">প্রতিপক্ষ: </span>
                    <span className="font-bold text-ink">{targetOpponent.displayName}</span>
                    {targetOpponent.username && (
                      <span className="ml-1 font-semibold text-emerald-brand">
                        (@{targetOpponent.username})
                      </span>
                    )}
                  </div>
                  {onClearTargetOpponent && (
                    <button
                      type="button"
                      onClick={onClearTargetOpponent}
                      aria-label="প্রতিপক্ষ সরান"
                      className="rounded-lg p-1 text-ink-soft hover:bg-surface hover:text-ink cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* 1. Player Size */}
              <div className="space-y-2">
                <label className="block text-[11.5px] font-bold tracking-wide text-ink-muted">
                  ১. ফরম্যাট ও খেলোয়াড়
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {PLAYER_SIZES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setMaxPlayers(p)}
                      className={`h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        maxPlayers === p
                          ? 'border-emerald-brand bg-emerald-tint text-emerald-deep shadow-2xs'
                          : 'border-line bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      {p === 2 ? '১v১ (২)' : `${toBanglaDigits(p)} জন`}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Question Count & Auto Rules */}
              <div className="space-y-2">
                <label className="block text-[11.5px] font-bold tracking-wide text-ink-muted">
                  ২. প্রশ্ন সংখ্যা
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {QUESTION_COUNTS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={`h-10 rounded-xl border text-xs sm:text-sm font-bold transition-colors tabular-nums cursor-pointer ${
                        count === n
                          ? 'border-emerald-brand bg-emerald-tint text-emerald-deep shadow-2xs'
                          : 'border-line bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      {toBanglaDigits(n)}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] font-medium text-ink-soft tabular-nums">
                  সময় ~{toBanglaDigits(estimatedMin)} মিনিট · প্রতি ভুলে -০.২৫ · লাইভ স্কোরকার্ড
                </p>
              </div>

              {/* 3. Structured Subject Selector Trigger */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11.5px] font-bold tracking-wide text-ink-muted">
                    ৩. বিষয় নির্বাচন
                  </label>
                  {selectedCats.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCats([])}
                      className="text-[11px] font-semibold text-emerald-deep hover:underline cursor-pointer"
                    >
                      সব বিষয় রিসেট
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 text-left hover:border-emerald-brand transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">
                      {topicLabel}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
                      {selectedCats.length === 0
                        ? `সকল ${toBanglaDigits(catNames.length)}টি বিষয়`
                        : `${toBanglaDigits(selectedCats.length)}টি নির্বাচিত বিষয়`}{' '}
                      · {toBanglaDigits(pool.length)}টি প্রশ্ন
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-0.5 rounded-lg bg-canvas px-2.5 py-1 text-[11px] font-bold text-emerald-deep shrink-0">
                    পরিবর্তন
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>

              {/* Actions */}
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
          )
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

      <SocialShareModal
        open={Boolean(shareModalPayload)}
        payload={shareModalPayload}
        onClose={() => setShareModalPayload(null)}
        onToast={onToast}
      />
    </div>
  );
};
