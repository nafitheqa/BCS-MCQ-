import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Play,
  RefreshCw,
  Share2,
  Swords,
  X,
  XCircle,
  MinusCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  buildChallengeRoomUrl,
  fetchChallengeRoom,
  joinChallengeRoom,
  resolveChallengeWinner,
  subscribeChallengePlayers,
  subscribeChallengeRoom,
  type LiveChallenge,
  type LiveChallengePlayer,
} from '../lib/challengesApi';
import { toBanglaDigits } from '../lib/bangladesh';

interface LiveScorecardModalProps {
  open: boolean;
  roomId: string | null;
  initialRoom?: LiveChallenge | null;
  user: User | null;
  onClose: () => void;
  onBackToList?: () => void;
  onRequireLogin: () => void;
  onPlayRoom?: (room: LiveChallenge) => void;
  onToast: (msg: string) => void;
}

function formatMmSs(secs: number): string {
  const safe = Math.max(0, Math.round(secs));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LiveScorecardModal: React.FC<LiveScorecardModalProps> = ({
  open,
  roomId,
  initialRoom,
  user,
  onClose,
  onBackToList,
  onRequireLogin,
  onPlayRoom,
  onToast,
}) => {
  const [room, setRoom] = useState<LiveChallenge | null>(initialRoom || null);
  const [players, setPlayers] = useState<LiveChallengePlayer[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [roomFull, setRoomFull] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open || !roomId || !user) {
      if (!open) {
        setPlayers([]);
        setErrorMsg('');
        setRoomFull(false);
      }
      return;
    }

    let cancelled = false;
    let unsubRoom: (() => void) | undefined;
    let unsubPlayers: (() => void) | undefined;

    const init = async () => {
      setLoading(true);
      setErrorMsg('');
      setRoomFull(false);
      try {
        let activeRoom =
          initialRoom && initialRoom.id === roomId
            ? initialRoom
            : await fetchChallengeRoom(roomId);

        if (cancelled) return;
        if (!activeRoom) {
          setRoom(null);
          setErrorMsg('চ্যালেঞ্জ রুমটি পাওয়া যায়নি।');
          setLoading(false);
          return;
        }

        // Ensure current user is a participant before subscribing to /players
        if (!activeRoom.participantUids.includes(user.uid)) {
          const joinRes = await joinChallengeRoom(activeRoom, user);
          if (cancelled) return;
          if (joinRes.status === 'full') {
            setRoom(joinRes.room);
            setRoomFull(true);
            setLoading(false);
            return;
          }
          activeRoom = joinRes.room;
        }

        setRoom(activeRoom);

        unsubRoom = subscribeChallengeRoom(
          roomId,
          (next) => {
            if (!cancelled && next) setRoom(next);
          },
          () => {
            // keep last known room state
          },
        );

        unsubPlayers = subscribeChallengePlayers(
          roomId,
          (list) => {
            if (!cancelled) {
              setPlayers(list);
              setLoading(false);
            }
          },
          () => {
            if (!cancelled) {
              setErrorMsg('স্কোরকার্ড লোড করতে সমস্যা হয়েছে।');
              setLoading(false);
            }
          },
        );
      } catch {
        if (!cancelled) {
          setErrorMsg('লাইভ স্কোরকার্ড লোড করা যায়নি।');
          setLoading(false);
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      unsubRoom?.();
      unsubPlayers?.();
    };
  }, [open, roomId, user, initialRoom, reloadKey]);

  const { me, opponent, verdict } = useMemo(() => {
    const myDoc = user ? players.find((p) => p.uid === user.uid) : undefined;
    const oppDoc = user ? players.find((p) => p.uid !== user.uid) : undefined;
    return {
      me: myDoc,
      opponent: oppDoc,
      verdict: resolveChallengeWinner(players),
    };
  }, [players, user]);

  if (!open) return null;

  const shareUrl = room
    ? buildChallengeRoomUrl(room.id, {
        c: room.creatorName,
        ids: room.questionIds,
        t: room.questionCount,
        l: room.label,
      })
    : '';

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      onToast('লাইভ রুম লিংক কপি হয়েছে!');
    } catch {
      onToast('লিংক কপি করা যায়নি।');
    }
  };

  const handleShare = async () => {
    if (!room || !shareUrl) return;
    const text = `প্রজ্ঞাচর্চা ১-বনাম-১ লাইভ চ্যালেঞ্জ (${room.label}, ${toBanglaDigits(room.questionCount)} প্রশ্ন, কোড: ${room.code})। লাইভ স্কোরকার্ডসহ খেলুন: ${shareUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: '১-বনাম-১ লাইভ চ্যালেঞ্জ', text, url: shareUrl });
        return;
      } catch {
        // fallback copy
      }
    }
    await handleCopy();
  };

  const renderPlayerCard = (
    p: LiveChallengePlayer | undefined,
    isSelf: boolean,
  ) => {
    const total = room?.questionCount || 1;
    const isWinner = verdict.state === 'winner' && p && verdict.winnerUid === p.uid;
    const isSubmitted = p?.status === 'submitted';
    const progressPct = p ? Math.min(100, Math.round((p.answeredCount / total) * 100)) : 0;
    const acc = p && p.correct + p.wrong > 0
      ? Math.round((p.correct / (p.correct + p.wrong)) * 100)
      : 0;

    return (
      <div
        className={`rounded-2xl border p-4 transition-colors ${
          isWinner
            ? 'border-brass-line bg-brass-tint'
            : isSelf
              ? 'border-emerald-brand/40 bg-emerald-tint/50'
              : 'border-line bg-canvas'
        }`}
      >
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold text-ink">
                {p ? p.displayName : isSelf ? 'আপনি' : 'প্রতিপক্ষ'}
              </span>
              {isSelf && (
                <span className="shrink-0 rounded-md bg-emerald-deep px-1.5 py-0.5 text-[10px] font-bold text-white">
                  আমি
                </span>
              )}
              {isWinner && <Crown className="h-4 w-4 shrink-0 text-brass" />}
            </div>
            {p?.username && (
              <p className="truncate text-[11px] text-ink-soft">@{p.username}</p>
            )}
          </div>

          {isSubmitted ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ok-line bg-ok-bg px-2 py-0.5 text-[11px] font-semibold text-ok">
              সম্পন্ন
            </span>
          ) : p ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warn-line bg-warn-bg px-2 py-0.5 text-[11px] font-semibold text-warn">
              <span className="h-1.5 w-1.5 rounded-full bg-warn animate-pulse" />
              খেলছে
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
              অপেক্ষমান
            </span>
          )}
        </div>

        {isSubmitted && p ? (
          <>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-bold text-emerald-deep tabular-nums">
                {Number(p.score.toFixed(2))}
              </span>
              <span className="text-xs font-semibold text-ink-soft tabular-nums">
                / {total}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-lg border border-ok-line bg-ok-bg py-1.5">
                <CheckCircle2 className="mx-auto h-3.5 w-3.5 text-ok" />
                <div className="text-sm font-bold text-ok tabular-nums">{p.correct}</div>
                <div className="text-[10px] text-ok">সঠিক</div>
              </div>
              <div className="rounded-lg border border-bad-line bg-bad-bg py-1.5">
                <XCircle className="mx-auto h-3.5 w-3.5 text-bad" />
                <div className="text-sm font-bold text-bad tabular-nums">{p.wrong}</div>
                <div className="text-[10px] text-bad">ভুল</div>
              </div>
              <div className="rounded-lg border border-warn-line bg-warn-bg py-1.5">
                <MinusCircle className="mx-auto h-3.5 w-3.5 text-warn" />
                <div className="text-sm font-bold text-warn tabular-nums">{p.skipped}</div>
                <div className="text-[10px] text-warn">বাদ</div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-ink-muted tabular-nums">
              <span>নির্ভুলতা {acc}%</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {formatMmSs(p.secsTaken)}
              </span>
            </div>
          </>
        ) : p ? (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between text-xs font-semibold text-ink-muted tabular-nums">
              <span>অগ্রগতি</span>
              <span>
                {toBanglaDigits(p.answeredCount)} / {toBanglaDigits(total)}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
              <div
                className="h-full rounded-full bg-emerald-brand transition-transform duration-300 origin-left"
                style={{ transform: `scaleX(${progressPct / 100})` }}
              />
            </div>
            <div className="flex items-center gap-1 text-xs text-ink-soft tabular-nums">
              <Clock className="h-3.5 w-3.5" />
              চলছে · {formatMmSs(p.secsTaken)}
            </div>
          </div>
        ) : (
          <div className="py-5 text-center text-xs text-ink-soft">
            {isSelf ? 'এখনো শুরু করেননি' : 'প্রতিপক্ষ এখনো যোগ দেননি'}
          </div>
        )}
      </div>
    );
  };

  const winnerDoc =
    verdict.state === 'winner'
      ? players.find((p) => p.uid === verdict.winnerUid)
      : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="লাইভ স্কোরকার্ড"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card w-full max-w-lg overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="hero-surface flex items-center justify-between gap-2 px-4 sm:px-5 py-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBackToList && (
              <button
                type="button"
                onClick={onBackToList}
                aria-label="তালিকায় ফিরুন"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              <Swords className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-base font-bold leading-tight">লাইভ স্কোরকার্ড</h3>
              {room && (
                <p className="truncate text-xs text-white/80 tabular-nums">
                  {room.label} · {toBanglaDigits(room.questionCount)} প্রশ্ন · #{room.code}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {user && roomId && (
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                aria-label="রিফ্রেশ"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[82vh] overflow-y-auto">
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
          ) : loading && !room ? (
            <div className="py-10 text-center text-sm text-ink-muted">
              লোড হচ্ছে…
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl border border-bad-line bg-bad-bg p-4 text-center space-y-3">
              <p className="text-sm font-semibold text-bad">{errorMsg}</p>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="btn-soft h-9 px-4 text-xs"
              >
                আবার চেষ্টা করুন
              </button>
            </div>
          ) : roomFull ? (
            <div className="rounded-xl border border-warn-line bg-warn-bg p-5 text-center space-y-2">
              <p className="text-sm font-bold text-warn">এই চ্যালেঞ্জ রুমটি পূর্ণ (২/২)</p>
              <p className="text-xs text-ink-muted">
                নতুন ১-বনাম-১ চ্যালেঞ্জ তৈরি করে বন্ধুকে পাঠান।
              </p>
            </div>
          ) : room ? (
            <>
              {/* Verdict Banner */}
              {verdict.state === 'winner' && winnerDoc && (
                <div className="rounded-xl border border-brass-line bg-brass-tint px-4 py-3 text-center">
                  <div className="inline-flex items-center gap-1.5 text-sm font-bold text-brass">
                    <Crown className="h-4 w-4" />
                    {winnerDoc.uid === user.uid
                      ? 'আপনি বিজয়ী!'
                      : `${winnerDoc.displayName} বিজয়ী!`}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {verdict.reason === 'time'
                      ? 'সমান স্কোর — কম সময়ে শেষ করে জয়ী'
                      : 'সর্বোচ্চ নম্বরে বিজয়ী'}
                  </p>
                </div>
              )}

              {verdict.state === 'draw' && (
                <div className="rounded-xl border border-emerald-brand/30 bg-emerald-tint px-4 py-3 text-center">
                  <p className="text-sm font-bold text-emerald-deep">সমান স্কোর ও সময় — ড্র!</p>
                </div>
              )}

              {verdict.state === 'waiting' && (
                <div className="rounded-xl border border-line bg-canvas px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted">
                    <span className="h-2 w-2 rounded-full bg-emerald-brand animate-pulse" />
                    {me?.status === 'submitted'
                      ? 'প্রতিপক্ষের ফলাফলের অপেক্ষায়'
                      : 'রিয়েল-টাইম লাইভ স্কোরকার্ড'}
                  </span>
                  <span className="text-xs font-bold text-ink tabular-nums">
                    {toBanglaDigits(room.participantUids.length)}/২
                  </span>
                </div>
              )}

              {/* Side-by-Side Live Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {renderPlayerCard(me, true)}
                {renderPlayerCard(opponent, false)}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap gap-2.5 pt-1">
                {(!me || me.status !== 'submitted') && onPlayRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onPlayRoom(room);
                    }}
                    className="btn-primary h-10 flex-1 min-w-[140px] text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {me ? 'খেলা চালিয়ে যান' : 'এখনই খেলুন'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="btn-brass h-10 flex-1 min-w-[140px] text-sm"
                >
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                    <Share2 className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  রুম লিংক শেয়ার
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
