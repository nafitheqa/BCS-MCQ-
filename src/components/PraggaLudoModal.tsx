import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  CheckCircle2,
  Clock,
  Dices,
  Flame,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { OPTION_LETTERS } from '../lib/constants';
import { toBanglaDigits } from '../lib/bangladesh';
import { cleanExplanationText, countCategories, shuffleArray } from '../lib/parser';
import {
  BOOSTER_TRACK_INDICES,
  chooseBestBotToken,
  COLOR_THEMES,
  getGlobalTrackIndex,
  getNextPosition,
  getTokenBoardCoord,
  getValidTokenIndices,
  loadLudoStats,
  OUTER_TRACK,
  playLudoSfx,
  SAFE_TRACK_INDICES,
  saveLudoStats,
  type LudoColor,
  type LudoLocalStats,
  type LudoPlayer,
} from '../lib/ludoEngine';
import { MathText } from './MathText';
import type { Question } from '../types';

interface PraggaLudoModalProps {
  open: boolean;
  onClose: () => void;
  questions: Question[];
  onToast?: (msg: string) => void;
}

type LudoPhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';
type PlayMode = 'bot_1v1' | 'bot_4' | 'pass_play';
type BotDifficulty = 'easy' | 'medium' | 'hard';
type TurnStep = 'WAIT_ROLL' | 'ROLLING' | 'ANSWER_QUESTION' | 'PICK_TOKEN' | 'BOT_THINKING' | 'RESOLVING';

interface ActiveChallenge {
  question: Question;
  rolled: number;
  hiddenOpts: number[];
  pickedOpt: number | null;
  timeLeft: number;
  isDuelPreview: boolean;
}

interface ReviewItem {
  question: Question;
  pickedOpt: number | null;
  isCorrect: boolean;
  playerName: string;
}

const BOT_ACCURACY: Record<BotDifficulty, number> = {
  easy: 0.6,
  medium: 0.75,
  hard: 0.88,
};

const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const QUESTION_SECONDS = 18;

const COLOR_ORDER_2P: LudoColor[] = ['green', 'blue'];
const COLOR_ORDER_3P: LudoColor[] = ['green', 'gold', 'blue'];
const COLOR_ORDER_4P: LudoColor[] = ['green', 'gold', 'blue', 'red'];

export const PraggaLudoModal: React.FC<PraggaLudoModalProps> = ({
  open,
  onClose,
  questions,
  onToast,
}) => {
  // Setup options
  const [phase, setPhase] = useState<LudoPhase>('TITLE_MENU');
  const [playMode, setPlayMode] = useState<PlayMode>('bot_1v1');
  const [passPlayerCount, setPassPlayerCount] = useState<2 | 3 | 4>(2);
  const [passNames, setPassNames] = useState<string[]>([
    'খেলোয়াড় ১',
    'খেলোয়াড় ২',
    'খেলোয়াড় ৩',
    'খেলোয়াড় ৪',
  ]);
  const [tokenCount, setTokenCount] = useState<2 | 4>(2);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('medium');
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [muted, setMuted] = useState(false);
  const [localStats, setLocalStats] = useState<LudoLocalStats>(() => loadLudoStats());

  // Live game state
  const [players, setPlayers] = useState<LudoPlayer[]>([]);
  const [turnIdx, setTurnIdx] = useState(0);
  const [turnStep, setTurnStep] = useState<TurnStep>('WAIT_ROLL');
  const [diceFace, setDiceFace] = useState(6);
  const [rolledValue, setRolledValue] = useState<number | null>(null);
  const [consecutiveSixes, setConsecutiveSixes] = useState(0);
  const [statusFeed, setStatusFeed] = useState('ছক্কা ঘুরিয়ে খেলা শুরু করুন!');
  const [challenge, setChallenge] = useState<ActiveChallenge | null>(null);
  const [reviewLog, setReviewLog] = useState<ReviewItem[]>([]);
  const [winnerPlayer, setWinnerPlayer] = useState<LudoPlayer | null>(null);

  const deckRef = useRef<Question[]>([]);
  const deckCursorRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const eligibleQuestions = useMemo(
    () =>
      questions.filter(
        (q) =>
          Array.isArray(q.opts) &&
          q.opts.length >= 4 &&
          q.ans >= 0 &&
          q.ans < q.opts.length,
      ),
    [questions],
  );

  const categoryMap = useMemo(() => countCategories(eligibleQuestions), [eligibleQuestions]);
  const categories = useMemo(
    () => Object.keys(categoryMap).sort((a, b) => a.localeCompare(b, 'bn')),
    [categoryMap],
  );

  const clearPendingTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    if (!open) {
      clearPendingTimers();
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearPendingTimers();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, clearPendingTimers]);

  const drawNextQuestion = useCallback((): Question | null => {
    if (deckRef.current.length === 0) return null;
    if (deckCursorRef.current >= deckRef.current.length) {
      deckRef.current = shuffleArray([...deckRef.current]);
      deckCursorRef.current = 0;
    }
    const q = deckRef.current[deckCursorRef.current] ?? null;
    deckCursorRef.current += 1;
    return q;
  }, []);

  const startGame = () => {
    clearPendingTimers();
    const filtered =
      selectedCat === 'all'
        ? eligibleQuestions
        : eligibleQuestions.filter((q) => q.cat === selectedCat);
    if (filtered.length < 4) {
      onToast?.('এই বিষয়ে খেলার জন্য পর্যাপ্ত প্রশ্ন নেই।');
      return;
    }
    deckRef.current = shuffleArray([...filtered]);
    deckCursorRef.current = 0;

    // Quick 2-token mode starts 1 token pre-deployed on entry square so Turn 1 has immediate Q&A + action
    const makeTokens = (): number[] =>
      tokenCount === 2 ? [0, -1] : [-1, -1, -1, -1];

    let colors: LudoColor[] = COLOR_ORDER_2P;
    if (playMode === 'bot_4') {
      colors = COLOR_ORDER_4P;
    } else if (playMode === 'pass_play') {
      colors =
        passPlayerCount === 2
          ? COLOR_ORDER_2P
          : passPlayerCount === 3
            ? COLOR_ORDER_3P
            : COLOR_ORDER_4P;
    }

    const botLabels = ['স্মার্ট বট', 'বট-২ (আর্য)', 'বট-৩ (তানভীর)', 'বট-৪ (মীরা)'];
    const initialPlayers: LudoPlayer[] = colors.map((col, idx) => {
      const isBot = playMode !== 'pass_play' && idx > 0;
      const defaultName =
        playMode === 'pass_play'
          ? (passNames[idx] || `খেলোয়াড় ${toBanglaDigits(idx + 1)}`).trim()
          : idx === 0
            ? 'আপনি'
            : botLabels[idx] || `বট ${toBanglaDigits(idx)}`;

      return {
        id: col,
        name: defaultName,
        isBot,
        tokens: makeTokens(),
        shields: 0,
        fiftyFifties: isBot ? 0 : 1, // Human starts with 1 free 50-50 lifeline
        streak: 0,
        correctCount: 0,
        askedCount: 0,
        captures: 0,
        finishedOrder: null,
      };
    });

    setPlayers(initialPlayers);
    setTurnIdx(0);
    setTurnStep('WAIT_ROLL');
    setDiceFace(6);
    setRolledValue(null);
    setConsecutiveSixes(0);
    setChallenge(null);
    setReviewLog([]);
    setWinnerPlayer(null);
    setStatusFeed(`${initialPlayers[0]!.name}-এর পালা — ছক্কা ঘোরান!`);
    setPhase('PLAYING');
  };

  const finishMatch = useCallback(
    (winner: LudoPlayer, updatedPlayers: LudoPlayer[]) => {
      clearPendingTimers();
      playLudoSfx('win', muted);
      setWinnerPlayer(winner);
      setPhase('GAME_OVER');

      // Update local stats using primary human player (index 0)
      const human = updatedPlayers[0];
      if (human && !human.isBot) {
        const prev = loadLudoStats();
        const next: LudoLocalStats = {
          gamesPlayed: prev.gamesPlayed + 1,
          wins: prev.wins + (winner.id === human.id ? 1 : 0),
          totalCorrect: prev.totalCorrect + human.correctCount,
          totalAsked: prev.totalAsked + human.askedCount,
          bestStreak: Math.max(prev.bestStreak, human.streak),
        };
        saveLudoStats(next);
        setLocalStats(next);
      }
    },
    [clearPendingTimers, muted],
  );

  const advanceTurn = useCallback(
    (currentPlayers: LudoPlayer[], fromIdx: number, keepTurn: boolean) => {
      if (keepTurn) {
        const p = currentPlayers[fromIdx]!;
        setTurnIdx(fromIdx);
        setTurnStep('WAIT_ROLL');
        setRolledValue(null);
        setStatusFeed(`${p.name} বোনাস চাল পেয়েছেন — আবার ছক্কা ঘোরান!`);
        return;
      }
      const nextIdx = (fromIdx + 1) % currentPlayers.length;
      const nextPlayer = currentPlayers[nextIdx]!;
      setTurnIdx(nextIdx);
      setTurnStep('WAIT_ROLL');
      setRolledValue(null);
      setConsecutiveSixes(0);
      setStatusFeed(`${nextPlayer.name}-এর পালা${nextPlayer.isBot ? ' (বট)' : ''}`);
    },
    [],
  );

  const executeTokenMove = useCallback(
    (
      tokenIdx: number,
      dice: number,
      snapshotPlayers: LudoPlayer[],
      moverIdx: number,
      extraSixCount: number,
    ) => {
      const nextPlayers = snapshotPlayers.map((p) => ({
        ...p,
        tokens: [...p.tokens],
      }));
      const mover = nextPlayers[moverIdx]!;
      const curPos = mover.tokens[tokenIdx]!;
      let destPos = getNextPosition(curPos, dice);
      let boosted = false;
      let grantedShield = false;
      let capturedEnemy = false;
      let shieldBlockedMsg = '';

      // Lightning booster square check (before checking final capture)
      const destGlobal = getGlobalTrackIndex(mover.id, destPos);
      if (destGlobal !== null && BOOSTER_TRACK_INDICES.has(destGlobal)) {
        if (destPos + 2 <= 55) {
          destPos += 2;
          boosted = true;
        } else {
          mover.shields += 1;
          grantedShield = true;
        }
      }

      mover.tokens[tokenIdx] = destPos;

      // Capture check on landing square
      const finalGlobal = getGlobalTrackIndex(mover.id, destPos);
      if (finalGlobal !== null && !SAFE_TRACK_INDICES.has(finalGlobal)) {
        for (const opp of nextPlayers) {
          if (opp.id === mover.id) continue;
          const hitIdx = opp.tokens.findIndex(
            (t) => getGlobalTrackIndex(opp.id, t) === finalGlobal,
          );
          if (hitIdx !== -1) {
            if (opp.shields > 0) {
              opp.shields -= 1;
              shieldBlockedMsg = `🛡️ ${opp.name}-এর শিল্ড থাকায় গুটি কাটা যায়নি!`;
            } else {
              opp.tokens[hitIdx] = -1;
              mover.captures += 1;
              capturedEnemy = true;
            }
          }
        }
      }

      const reachedGoal = destPos === 56;
      const allHome = mover.tokens.every((t) => t === 56);

      if (capturedEnemy) {
        playLudoSfx('capture', muted);
      } else if (boosted || grantedShield) {
        playLudoSfx('boost', muted);
      }

      if (allHome) {
        mover.finishedOrder = 1;
        setPlayers(nextPlayers);
        finishMatch(mover, nextPlayers);
        return;
      }

      const feedParts: string[] = [];
      if (curPos === -1 && destPos === 0) {
        feedParts.push(`${mover.name} নতুন গুটি বোর্ডে নামিয়েছে!`);
      } else {
        feedParts.push(`${mover.name} ${toBanglaDigits(dice)} ঘর এগিয়েছে`);
      }
      if (boosted) feedParts.push('⚡ বুস্টারে আরও +২ ঘর!');
      if (grantedShield) feedParts.push('⚡ বুস্টারে +১ শিল্ড!');
      if (capturedEnemy) feedParts.push('⚔️ প্রতিপক্ষের গুটি কাটা পড়েছে + বোনাস চাল!');
      if (shieldBlockedMsg) feedParts.push(shieldBlockedMsg);
      if (reachedGoal) feedParts.push('🏠 একটি গুটি ঘরে পৌঁছেছে + বোনাস চাল!');

      setPlayers(nextPlayers);
      setStatusFeed(feedParts.join(' · '));

      const canGetSixBonus = dice === 6 && extraSixCount < 2;
      const keepTurn = capturedEnemy || reachedGoal || canGetSixBonus;
      if (keepTurn && dice === 6) {
        setConsecutiveSixes(extraSixCount + 1);
      }

      setTurnStep('RESOLVING');
      scheduleTimeout(() => {
        advanceTurn(nextPlayers, moverIdx, keepTurn);
      }, 650);
    },
    [advanceTurn, finishMatch, muted, scheduleTimeout],
  );

  const handleRollDice = useCallback(() => {
    if (turnStep !== 'WAIT_ROLL' || players.length === 0) return;
    const current = players[turnIdx]!;
    setTurnStep('ROLLING');
    playLudoSfx('roll', muted);

    // Quick playful tumble
    let ticks = 0;
    const tumble = () => {
      ticks += 1;
      setDiceFace(Math.floor(Math.random() * 6) + 1);
      if (ticks < 5) {
        scheduleTimeout(tumble, 75);
        return;
      }

      const finalRoll = Math.floor(Math.random() * 6) + 1;
      setDiceFace(finalRoll);
      setRolledValue(finalRoll);

      const validMoves = getValidTokenIndices(current.tokens, finalRoll);
      if (validMoves.length === 0) {
        setStatusFeed(
          `${current.name} ${toBanglaDigits(finalRoll)} পেয়েছে — কোনো চাল নেই (৬ ছাড়া ঘর থেকে নামে না)`,
        );
        setTurnStep('RESOLVING');
        scheduleTimeout(() => {
          advanceTurn(players, turnIdx, false);
        }, 900);
        return;
      }

      if (current.isBot) {
        setTurnStep('BOT_THINKING');
        setStatusFeed(
          `${current.name} ছক্কায় ${toBanglaDigits(finalRoll)} পেয়েছে — প্রশ্নের উত্তর দিচ্ছে...`,
        );
        scheduleTimeout(() => {
          const willAnswerRight = Math.random() < BOT_ACCURACY[botDifficulty];
          const updated = players.map((p, idx) =>
            idx === turnIdx
              ? {
                  ...p,
                  askedCount: p.askedCount + 1,
                  correctCount: p.correctCount + (willAnswerRight ? 1 : 0),
                  streak: willAnswerRight ? p.streak + 1 : 0,
                }
              : p,
          );
          if (!willAnswerRight) {
            playLudoSfx('wrong', muted);
            setPlayers(updated);
            setStatusFeed(`${current.name} প্রশ্নে ভুল করেছে — চাল বাতিল!`);
            setTurnStep('RESOLVING');
            scheduleTimeout(() => {
              advanceTurn(updated, turnIdx, false);
            }, 850);
            return;
          }

          playLudoSfx('correct', muted);
          const chosenToken = chooseBestBotToken(updated[turnIdx]!, finalRoll, updated);
          if (chosenToken === null) {
            advanceTurn(updated, turnIdx, false);
            return;
          }
          executeTokenMove(chosenToken, finalRoll, updated, turnIdx, consecutiveSixes);
        }, 900);
        return;
      }

      // Human turn: present MCQ challenge
      const q = drawNextQuestion();
      if (!q) {
        // Fallback if somehow empty
        executeTokenMove(validMoves[0]!, finalRoll, players, turnIdx, consecutiveSixes);
        return;
      }

      // Check if any valid move can capture an opponent to show duel badge
      const isDuelPreview = validMoves.some((idx) => {
        const nextPos = getNextPosition(current.tokens[idx]!, finalRoll);
        const gIdx = getGlobalTrackIndex(current.id, nextPos);
        if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) return false;
        return players.some(
          (opp) =>
            opp.id !== current.id &&
            opp.tokens.some((t) => getGlobalTrackIndex(opp.id, t) === gIdx),
        );
      });

      setChallenge({
        question: q,
        rolled: finalRoll,
        hiddenOpts: [],
        pickedOpt: null,
        timeLeft: QUESTION_SECONDS,
        isDuelPreview,
      });
      setTurnStep('ANSWER_QUESTION');
      setStatusFeed(
        isDuelPreview
          ? `⚔️ ডুয়েল সুযোগ! সঠিক উত্তর দিলে ${toBanglaDigits(finalRoll)} ঘর ও প্রতিপক্ষ কাটার সুযোগ!`
          : `ছক্কায় ${toBanglaDigits(finalRoll)} উঠেছে — উত্তর দিলে গুটি চলবে!`,
      );
    };

    tumble();
  }, [
    advanceTurn,
    botDifficulty,
    consecutiveSixes,
    drawNextQuestion,
    executeTokenMove,
    muted,
    players,
    scheduleTimeout,
    turnIdx,
    turnStep,
  ]);

  // Auto-trigger Bot turn when WAIT_ROLL lands on a bot
  useEffect(() => {
    if (phase !== 'PLAYING' || turnStep !== 'WAIT_ROLL') return;
    const current = players[turnIdx];
    if (!current?.isBot) return;
    const id = window.setTimeout(() => {
      handleRollDice();
    }, 650);
    return () => window.clearTimeout(id);
  }, [phase, turnStep, players, turnIdx, handleRollDice]);

  // Question countdown timer
  const handleAnswerTimeout = useCallback(() => {
    if (!challenge || challenge.pickedOpt !== null) return;
    playLudoSfx('wrong', muted);
    const current = players[turnIdx]!;
    const updated = players.map((p, idx) =>
      idx === turnIdx
        ? { ...p, askedCount: p.askedCount + 1, streak: 0 }
        : p,
    );
    setPlayers(updated);
    setReviewLog((prev) => [
      ...prev,
      {
        question: challenge.question,
        pickedOpt: null,
        isCorrect: false,
        playerName: current.name,
      },
    ]);
    setChallenge((prev) => (prev ? { ...prev, pickedOpt: -2 } : null));
    setStatusFeed('⏱️ সময় শেষ! তাই এই চালের গুটি এগোয়নি।');
    setTurnStep('RESOLVING');
    scheduleTimeout(() => {
      setChallenge(null);
      advanceTurn(updated, turnIdx, false);
    }, 1050);
  }, [advanceTurn, challenge, muted, players, scheduleTimeout, turnIdx]);

  const challengeKey = challenge?.question.id;
  const challengePicked = challenge?.pickedOpt;
  const challengeTimeLeft = challenge?.timeLeft;

  useEffect(() => {
    if (
      phase !== 'PLAYING' ||
      turnStep !== 'ANSWER_QUESTION' ||
      !challengeKey ||
      challengePicked !== null
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setChallenge((prev) => {
        if (!prev || prev.pickedOpt !== null || prev.timeLeft <= 0) return prev;
        return { ...prev, timeLeft: prev.timeLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, turnStep, challengeKey, challengePicked]);

  useEffect(() => {
    if (
      phase === 'PLAYING' &&
      turnStep === 'ANSWER_QUESTION' &&
      challengeTimeLeft === 0 &&
      challengePicked === null
    ) {
      handleAnswerTimeout();
    }
  }, [phase, turnStep, challengeTimeLeft, challengePicked, handleAnswerTimeout]);

  const handlePickOption = (optIdx: number) => {
    if (turnStep !== 'ANSWER_QUESTION' || !challenge || challenge.pickedOpt !== null) return;
    if (challenge.hiddenOpts.includes(optIdx)) return;

    const current = players[turnIdx]!;
    const isCorrect = optIdx === challenge.question.ans;

    setReviewLog((prev) => [
      ...prev,
      {
        question: challenge.question,
        pickedOpt: optIdx,
        isCorrect,
        playerName: current.name,
      },
    ]);

    if (!isCorrect) {
      playLudoSfx('wrong', muted);
      const updated = players.map((p, idx) =>
        idx === turnIdx
          ? { ...p, askedCount: p.askedCount + 1, streak: 0 }
          : p,
      );
      setPlayers(updated);
      setChallenge((prev) => (prev ? { ...prev, pickedOpt: optIdx } : null));
      setStatusFeed('❌ ভুল উত্তর! চালটি বাতিল হয়েছে।');
      setTurnStep('RESOLVING');
      scheduleTimeout(() => {
        setChallenge(null);
        advanceTurn(updated, turnIdx, false);
      }, 1150);
      return;
    }

    // Correct answer!
    playLudoSfx('correct', muted);
    const nextStreak = current.streak + 1;
    const rewardFifty = nextStreak > 0 && nextStreak % 3 === 0 && nextStreak % 6 !== 0;
    const rewardShield = nextStreak > 0 && nextStreak % 6 === 0;

    const updated = players.map((p, idx) =>
      idx === turnIdx
        ? {
            ...p,
            askedCount: p.askedCount + 1,
            correctCount: p.correctCount + 1,
            streak: nextStreak,
            fiftyFifties: p.fiftyFifties + (rewardFifty ? 1 : 0),
            shields: p.shields + (rewardShield ? 1 : 0),
          }
        : p,
    );
    setPlayers(updated);
    setChallenge((prev) => (prev ? { ...prev, pickedOpt: optIdx } : null));

    const validTokens = getValidTokenIndices(updated[turnIdx]!.tokens, challenge.rolled);
    const distinctPositions = new Set(validTokens.map((i) => updated[turnIdx]!.tokens[i]));

    const rewardMsg = rewardFifty
      ? ' · 🔥 ৩ স্ট্রিকে +১টি ৫০-৫০!'
      : rewardShield
        ? ' · 🛡️ ৬ স্ট্রিকে +১টি শিল্ড!'
        : '';

    scheduleTimeout(() => {
      const rolled = challenge.rolled;
      setChallenge(null);
      if (validTokens.length === 1 || distinctPositions.size === 1) {
        setStatusFeed(`✅ সঠিক উত্তর! গুটি চলছে...${rewardMsg}`);
        executeTokenMove(validTokens[0]!, rolled, updated, turnIdx, consecutiveSixes);
      } else {
        setTurnStep('PICK_TOKEN');
        setStatusFeed(`✅ সঠিক উত্তর!${rewardMsg} বোর্ড বা নিচের বাটন থেকে কোন গুটি নেবেন বাছুন।`);
      }
    }, 520);
  };

  const handleUseFiftyFifty = () => {
    if (turnStep !== 'ANSWER_QUESTION' || !challenge || challenge.pickedOpt !== null) return;
    const current = players[turnIdx]!;
    if (current.fiftyFifties <= 0 || challenge.hiddenOpts.length > 0) return;

    const wrongIndices = challenge.question.opts
      .map((_, i) => i)
      .filter((i) => i !== challenge.question.ans);
    const toHide = shuffleArray(wrongIndices).slice(0, 2);

    setPlayers((prev) =>
      prev.map((p, idx) =>
        idx === turnIdx ? { ...p, fiftyFifties: Math.max(0, p.fiftyFifties - 1) } : p,
      ),
    );
    setChallenge((prev) => (prev ? { ...prev, hiddenOpts: toHide } : null));
  };

  const handlePickToken = (tokenIdx: number) => {
    if (turnStep !== 'PICK_TOKEN' || rolledValue === null) return;
    const current = players[turnIdx]!;
    const valid = getValidTokenIndices(current.tokens, rolledValue);
    if (!valid.includes(tokenIdx)) return;
    executeTokenMove(tokenIdx, rolledValue, players, turnIdx, consecutiveSixes);
  };

  if (!open) return null;

  const currentPlayer = players[turnIdx];
  const validTokenSet = new Set(
    turnStep === 'PICK_TOKEN' && currentPlayer && rolledValue !== null
      ? getValidTokenIndices(currentPlayer.tokens, rolledValue)
      : [],
  );

  // Build lookup map of outer track (r,c) -> trackIndex
  const outerCoordMap = new Map<string, number>();
  OUTER_TRACK.forEach((coord, idx) => {
    outerCoordMap.set(`${coord.r},${coord.c}`, idx);
  });

  // Group active tokens by coordinate so shared cells offset cleanly
  const renderedTokens: Array<{
    player: LudoPlayer;
    tokenIdx: number;
    leftPct: number;
    topPct: number;
    canSelect: boolean;
  }> = [];

  const coordGroups = new Map<string, Array<{ player: LudoPlayer; tokenIdx: number; r: number; c: number }>>();
  for (const p of players) {
    p.tokens.forEach((pos, tokenIdx) => {
      const coord = getTokenBoardCoord(p.id, pos, tokenIdx);
      const key = `${coord.r.toFixed(1)},${coord.c.toFixed(1)}`;
      const arr = coordGroups.get(key) || [];
      arr.push({ player: p, tokenIdx, r: coord.r, c: coord.c });
      coordGroups.set(key, arr);
    });
  }

  coordGroups.forEach((group) => {
    const offsets =
      group.length === 1
        ? [{ dx: 0, dy: 0 }]
        : group.length === 2
          ? [{ dx: -0.14, dy: -0.06 }, { dx: 0.14, dy: 0.06 }]
          : [
              { dx: -0.16, dy: -0.16 },
              { dx: 0.16, dy: -0.16 },
              { dx: -0.16, dy: 0.16 },
              { dx: 0.16, dy: 0.16 },
            ];
    group.forEach((item, i) => {
      const off = offsets[i % offsets.length]!;
      renderedTokens.push({
        player: item.player,
        tokenIdx: item.tokenIdx,
        leftPct: ((item.c + 0.5 + off.dx) / 15) * 100,
        topPct: ((item.r + 0.5 + off.dy) / 15) * 100,
        canSelect:
          turnStep === 'PICK_TOKEN' &&
          currentPlayer?.id === item.player.id &&
          validTokenSet.has(item.tokenIdx),
      });
    });
  });

  const modalContent = (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#061811]/82 p-2 sm:p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="প্রজ্ঞা লুডু"
    >
      <div
        className={`animate-modal-enter flex max-h-[calc(100dvh-16px)] sm:max-h-[calc(100dvh-32px)] w-full flex-col overflow-hidden rounded-2xl border border-brass-line bg-surface shadow-2xl transition-[max-width] duration-200 ${
          phase === 'TITLE_MENU' ? 'max-w-2xl' : 'max-w-5xl'
        }`}
      >
        {/* Compact Modal Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-emerald-deep px-4 py-3 text-white sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brass text-[#11221c] shadow-sm">
              <Dices className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold sm:text-base">
                প্রজ্ঞা লুডু — প্রশ্নোত্তর বোর্ড গেম
              </h2>
              <p className="truncate text-[11px] text-white/80">
                প্রতি চালে MCQ সমাধান · স্ট্রিক পাওয়ার ও ডুয়েল চ্যালেঞ্জ
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {phase === 'PLAYING' && (
              <button
                type="button"
                onClick={() => {
                  clearPendingTimers();
                  setPhase('TITLE_MENU');
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                নতুন ম্যাচ
              </button>
            )}
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'সাউন্ড চালু করুন' : 'সাউন্ড বন্ধ করুন'}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content Stage */}
        <div className="min-h-0 overflow-y-auto bg-canvas/55 p-3 sm:p-5">
          {/* 1. TITLE MENU */}
          {phase === 'TITLE_MENU' && (
            <div className="mx-auto max-w-3xl space-y-5">
              {/* Quiet Stats Summary (Unboxed metadata) */}
              {localStats.gamesPlayed > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-xs text-ink-muted tabular-nums">
                  <span className="font-semibold text-emerald-deep">আপনার লুডু রেকর্ড</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span>ম্যাচ: {toBanglaDigits(localStats.gamesPlayed)}</span>
                    <span aria-hidden="true">·</span>
                    <span>জয়: {toBanglaDigits(localStats.wins)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      সঠিকতা:{' '}
                      {localStats.totalAsked > 0
                        ? `${toBanglaDigits(Math.round((localStats.totalCorrect / localStats.totalAsked) * 100))}%`
                        : '০%'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>সেরা স্ট্রিক: {toBanglaDigits(localStats.bestStreak)}</span>
                  </div>
                </div>
              )}

              {/* Mode Cards */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-ink">খেলার ধরন নির্বাচন করুন</label>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setPlayMode('bot_1v1')}
                    className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                      playMode === 'bot_1v1'
                        ? 'border-emerald-brand bg-emerald-tint text-emerald-deep shadow-xs'
                        : 'border-line bg-surface text-ink hover:border-emerald-brand/45'
                    }`}
                  >
                    <div className="text-sm font-bold">বনাম স্মার্ট বট (১ বনাম ১)</div>
                    <p className="mt-0.5 text-[11.5px] text-ink-muted">
                      দ্রুত একক অনুশীলন ও প্রতিযোগিতার জন্য সেরা
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlayMode('bot_4')}
                    className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                      playMode === 'bot_4'
                        ? 'border-emerald-brand bg-emerald-tint text-emerald-deep shadow-xs'
                        : 'border-line bg-surface text-ink hover:border-emerald-brand/45'
                    }`}
                  >
                    <div className="text-sm font-bold">বনাম ৩ বট (৪ জন)</div>
                    <p className="mt-0.5 text-[11.5px] text-ink-muted">
                      ৪ রঙের পূর্ণ লুডু লড়াই — কাটাকাটি বেশি!
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlayMode('pass_play')}
                    className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                      playMode === 'pass_play'
                        ? 'border-emerald-brand bg-emerald-tint text-emerald-deep shadow-xs'
                        : 'border-line bg-surface text-ink hover:border-emerald-brand/45'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-sm font-bold">
                      <Users className="h-4 w-4 shrink-0" />
                      পাস অ্যান্ড প্লে (বন্ধু)
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-ink-muted">
                      একই ফোনে বা কম্পিউটারে ২–৪ জন বন্ধু মিলে খেলুন
                    </p>
                  </button>
                </div>
              </div>

              {/* Pass & Play player setup */}
              {playMode === 'pass_play' ? (
                <div className="rounded-xl border border-line bg-surface p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">খেলোয়াড় সংখ্যা:</span>
                    <div className="flex gap-1.5 rounded-lg bg-canvas p-1">
                      {([2, 3, 4] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setPassPlayerCount(cnt)}
                          className={`rounded-md px-3 py-1 text-xs font-bold transition cursor-pointer ${
                            passPlayerCount === cnt
                              ? 'bg-emerald-brand text-white'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {toBanglaDigits(cnt)} জন
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Array.from({ length: passPlayerCount }).map((_, idx) => {
                      const col =
                        (passPlayerCount === 2
                          ? COLOR_ORDER_2P
                          : passPlayerCount === 3
                            ? COLOR_ORDER_3P
                            : COLOR_ORDER_4P)[idx]!;
                      return (
                        <div key={col} className="flex items-center gap-2">
                          <span
                            className="h-4 w-4 shrink-0 rounded-full border border-white shadow-xs"
                            style={{ backgroundColor: COLOR_THEMES[col].tokenBg }}
                          />
                          <input
                            type="text"
                            maxLength={18}
                            value={passNames[idx] || ''}
                            onChange={(e) =>
                              setPassNames((prev) => {
                                const next = [...prev];
                                next[idx] = e.target.value;
                                return next;
                              })
                            }
                            placeholder={`খেলোয়াড় ${toBanglaDigits(idx + 1)} (${COLOR_THEMES[col].labelBn})`}
                            className="w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3.5">
                  <span className="text-xs font-bold text-ink">বটের দক্ষতা:</span>
                  <div className="flex flex-wrap gap-1.5 rounded-lg bg-canvas p-1">
                    {([
                      { id: 'easy', label: 'সহজ (৬০%)' },
                      { id: 'medium', label: 'মাঝারি (৭৫%)' },
                      { id: 'hard', label: 'কঠিন (৮৮%)' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBotDifficulty(opt.id)}
                        className={`rounded-md px-3 py-1 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                          botDifficulty === opt.id
                            ? 'bg-emerald-brand text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Token Count + Subject Selection */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-surface p-3.5 space-y-2">
                  <span className="block text-xs font-bold text-ink">গুটির সংখ্যা</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTokenCount(2)}
                      className={`rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                        tokenCount === 2
                          ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                          : 'border-line bg-canvas text-ink'
                      }`}
                    >
                      <div className="text-xs font-bold">২ গুটি (দ্রুত)</div>
                      <div className="text-[10.5px] text-ink-muted">১টি শুরুতেই পথে থাকে</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTokenCount(4)}
                      className={`rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                        tokenCount === 4
                          ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                          : 'border-line bg-canvas text-ink'
                      }`}
                    >
                      <div className="text-xs font-bold">৪ গুটি (ক্লাসিক)</div>
                      <div className="text-[10.5px] text-ink-muted">৬ পড়লে ঘর থেকে নামে</div>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-line bg-surface p-3.5 space-y-2">
                  <label htmlFor="ludo-cat-select" className="block text-xs font-bold text-ink">
                    প্রশ্নের বিষয়
                  </label>
                  <select
                    id="ludo-cat-select"
                    value={selectedCat}
                    onChange={(e) => setSelectedCat(e.target.value)}
                    className="w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs font-semibold text-ink focus:border-emerald-brand focus:outline-none"
                  >
                    <option value="all">
                      সকল বিষয় ({toBanglaDigits(eligibleQuestions.length)}টি প্রশ্ন)
                    </option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat} ({toBanglaDigits(categoryMap[cat] || 0)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Quick Rules */}
              <div className="rounded-xl border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-ink-muted">
                <strong className="text-ink">খেলার নিয়ম:</strong> ছক্কা ঘোরানোর পর চাল পেতে হলে ১৮ সেকেন্ডের মধ্যে একটি MCQ-এর সঠিক উত্তর দিতে হবে। বোর্ডের <strong>★</strong> ঘর নিরাপদ, আর <strong>⚡</strong> ঘরে বসলে +২ ঘর বোনাস বা শিল্ড পাবেন। টানা ৩টি সঠিক উত্তরে পাবেন <strong>৫০-৫০ লাইফলাইন</strong>!
              </div>

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={startGame}
                  className="btn-primary min-h-[44px] px-8 text-sm font-bold shadow-md cursor-pointer"
                >
                  <Dices className="h-4 w-4" />
                  খেলা শুরু করুন
                </button>
              </div>
            </div>
          )}

          {/* 2. ACTIVE PLAY SCREEN */}
          {phase === 'PLAYING' && currentPlayer && (
            <div className="grid items-start gap-4 lg:grid-cols-[1.08fr_0.92fr]">
              {/* LEFT: Crisp 15x15 Ludo Board */}
              <div className="flex flex-col items-center">
                <div className="relative aspect-square w-full max-w-[460px] overflow-hidden rounded-xl border-2 border-[#1f332b] bg-[#fbf8ef] shadow-md select-none">
                  {/* 15x15 Base Path Grid */}
                  <div className="grid h-full w-full grid-cols-[repeat(15,minmax(0,1fr))] grid-rows-[repeat(15,minmax(0,1fr))]">
                    {Array.from({ length: 225 }).map((_, cellIdx) => {
                      const r = Math.floor(cellIdx / 15);
                      const c = cellIdx % 15;
                      const gIdx = outerCoordMap.get(`${r},${c}`);

                      const isBaseG = r < 6 && c < 6;
                      const isBaseY = r < 6 && c > 8;
                      const isBaseR = r > 8 && c < 6;
                      const isBaseB = r > 8 && c > 8;
                      const isCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;

                      // Home stretches & start cells
                      const isGreenPath = (r === 7 && c >= 1 && c <= 5) || (r === 6 && c === 1);
                      const isGoldPath = (c === 7 && r >= 1 && r <= 5) || (r === 1 && c === 8);
                      const isBluePath = (r === 7 && c >= 9 && c <= 13) || (r === 8 && c === 13);
                      const isRedPath = (c === 7 && r >= 9 && r <= 13) || (r === 13 && c === 6);

                      let bg = '#fffdf8';
                      let symbol = '';
                      let symColor = '#4a5c54';

                      if (isBaseG) bg = COLOR_THEMES.green.solid;
                      else if (isBaseY) bg = COLOR_THEMES.gold.solid;
                      else if (isBaseR) bg = COLOR_THEMES.red.solid;
                      else if (isBaseB) bg = COLOR_THEMES.blue.solid;
                      else if (isCenter) bg = 'transparent';
                      else if (isGreenPath) {
                        bg = COLOR_THEMES.green.tint;
                        symColor = COLOR_THEMES.green.solid;
                      } else if (isGoldPath) {
                        bg = COLOR_THEMES.gold.tint;
                        symColor = COLOR_THEMES.gold.solid;
                      } else if (isBluePath) {
                        bg = COLOR_THEMES.blue.tint;
                        symColor = COLOR_THEMES.blue.solid;
                      } else if (isRedPath) {
                        bg = COLOR_THEMES.red.tint;
                        symColor = COLOR_THEMES.red.solid;
                      }

                      if (!isCenter && gIdx !== undefined) {
                        if (SAFE_TRACK_INDICES.has(gIdx)) {
                          symbol = '★';
                        } else if (BOOSTER_TRACK_INDICES.has(gIdx)) {
                          symbol = '⚡';
                          symColor = '#9a6808';
                        }
                      }

                      const showBorder = !isBaseG && !isBaseY && !isBaseR && !isBaseB && !isCenter;
                      return (
                        <div
                          key={cellIdx}
                          className="flex items-center justify-center text-[10px] font-bold sm:text-xs"
                          style={{
                            backgroundColor: bg,
                            color: symColor,
                            border: showBorder ? '0.5px solid #d4ccb8' : 'none',
                          }}
                        >
                          {symbol}
                        </div>
                      );
                    })}
                  </div>

                  {/* Clean White Inner Yard Boxes in the 4 Corners */}
                  {([
                    { col: 'green' as LudoColor, pos: 'top-[4.5%] left-[4.5%]' },
                    { col: 'gold' as LudoColor, pos: 'top-[4.5%] right-[4.5%]' },
                    { col: 'red' as LudoColor, pos: 'bottom-[4.5%] left-[4.5%]' },
                    { col: 'blue' as LudoColor, pos: 'bottom-[4.5%] right-[4.5%]' },
                  ]).map(({ col, pos }) => (
                    <div
                      key={col}
                      className={`pointer-events-none absolute ${pos} h-[31%] w-[31%] rounded-xl border border-black/15 bg-white/95 shadow-inner`}
                    >
                      {/* 4 circular yard resting pads */}
                      <div className="grid h-full w-full grid-cols-2 grid-rows-2 place-items-center p-2">
                        {[0, 1, 2, 3].map((slot) => (
                          <span
                            key={slot}
                            className="h-[58%] w-[58%] rounded-full border-2"
                            style={{
                              borderColor: `${COLOR_THEMES[col].solid}55`,
                              backgroundColor: `${COLOR_THEMES[col].tint}70`,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}

                  {/* Center 3x3 Home Pinwheel SVG */}
                  <div className="pointer-events-none absolute left-[40%] top-[40%] h-[20%] w-[20%] border border-[#2b3c35]">
                    <svg viewBox="0 0 100 100" className="h-full w-full">
                      <polygon points="0,0 50,50 0,100" fill={COLOR_THEMES.green.solid} />
                      <polygon points="0,0 100,0 50,50" fill={COLOR_THEMES.gold.solid} />
                      <polygon points="100,0 100,100 50,50" fill={COLOR_THEMES.blue.solid} />
                      <polygon points="0,100 50,50 100,100" fill={COLOR_THEMES.red.solid} />
                      <circle cx="50" cy="50" r="14" fill="#fffdf8" stroke="#1c2a24" strokeWidth="2.5" />
                      <text x="50" y="55" textAnchor="middle" fontSize="14" fill="#b98218">
                        ★
                      </text>
                    </svg>
                  </div>

                  {/* Interactive Token Layer */}
                  {renderedTokens.map(({ player, tokenIdx, leftPct, topPct, canSelect }) => {
                    const theme = COLOR_THEMES[player.id];
                    const isHome = player.tokens[tokenIdx] === 56;
                    return (
                      <button
                        key={`${player.id}-${tokenIdx}`}
                        type="button"
                        disabled={!canSelect}
                        onClick={() => handlePickToken(tokenIdx)}
                        title={`${player.name} · গুটি ${toBanglaDigits(tokenIdx + 1)}`}
                        style={{
                          left: `${leftPct}%`,
                          top: `${topPct}%`,
                          backgroundColor: theme.tokenBg,
                          boxShadow: canSelect
                            ? `0 0 0 3px #ffffff, 0 0 0 6px ${theme.solid}`
                            : '0 2px 5px rgba(0,0,0,0.4)',
                          transform: `translate(-50%, -50%) scale(${canSelect ? 1.18 : isHome ? 0.84 : 1})`,
                        }}
                        className={`absolute z-10 flex h-[6.2%] w-[6.2%] items-center justify-center rounded-full border-2 border-white text-[9px] font-bold text-white transition-[left,top,transform] duration-200 ${
                          canSelect ? 'animate-pulse cursor-pointer z-20' : 'cursor-default'
                        }`}
                      >
                        {toBanglaDigits(tokenIdx + 1)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT: Turn HUD, Dice Control, Active MCQ Challenge */}
              <div className="space-y-3">
                {/* Players Strip */}
                <div className="grid grid-cols-2 gap-2">
                  {players.map((p, idx) => {
                    const active = idx === turnIdx;
                    const homeCount = p.tokens.filter((t) => t === 56).length;
                    const theme = COLOR_THEMES[p.id];
                    return (
                      <div
                        key={p.id}
                        className={`rounded-xl border px-3 py-2 text-xs transition ${
                          active
                            ? 'border-emerald-brand bg-surface shadow-sm'
                            : 'border-line bg-surface/65 opacity-80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="flex min-w-0 items-center gap-1.5 font-bold text-ink">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full"
                              style={{ backgroundColor: theme.tokenBg }}
                            />
                            <span className="truncate">{p.name}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-bold text-ink-muted tabular-nums">
                            {toBanglaDigits(homeCount)}/{toBanglaDigits(p.tokens.length)} 🏠
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[10.5px] text-ink-muted tabular-nums">
                          <span>সঠিক: {toBanglaDigits(p.correctCount)}</span>
                          <span aria-hidden="true">·</span>
                          <span>স্ট্রিক: {toBanglaDigits(p.streak)}</span>
                          {p.shields > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-emerald-deep">🛡️ {toBanglaDigits(p.shields)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Dice + Feed Bar */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 shadow-xs">
                  <div className="flex min-w-0 items-center gap-3">
                    {/* Crisp 3x3 Dice Face */}
                    <div
                      className={`grid h-12 w-12 shrink-0 grid-cols-3 grid-rows-3 place-items-center rounded-xl border-2 border-[#b9ab8a] bg-white p-1.5 shadow-sm transition-transform ${
                        turnStep === 'ROLLING' ? 'scale-105 rotate-12' : ''
                      }`}
                      aria-label={`ছক্কা ${toBanglaDigits(diceFace)}`}
                    >
                      {Array.from({ length: 9 }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`h-2 w-2 rounded-full ${
                            DICE_PIPS[diceFace]?.includes(idx)
                              ? 'bg-emerald-deep'
                              : 'bg-transparent'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-ink-muted">
                        চলতি পালা: <strong className="text-ink">{currentPlayer.name}</strong>
                      </div>
                      <p className="text-xs font-bold leading-snug text-emerald-deep">
                        {statusFeed}
                      </p>
                    </div>
                  </div>

                  {!currentPlayer.isBot && turnStep === 'WAIT_ROLL' && (
                    <button
                      type="button"
                      onClick={handleRollDice}
                      className="btn-primary min-h-[44px] shrink-0 px-4 text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      <Dices className="h-4 w-4" />
                      ছক্কা ঘোরান
                    </button>
                  )}
                </div>

                {/* Token Picker Buttons (accessible alternative alongside clicking board tokens) */}
                {turnStep === 'PICK_TOKEN' && rolledValue !== null && (
                  <div className="rounded-xl border border-brass-line bg-brass-tint/70 p-3 space-y-2">
                    <div className="text-xs font-bold text-ink">
                      কোন গুটিটি {toBanglaDigits(rolledValue)} ঘর এগিয়ে নেবেন? (বোর্ডে অথবা নিচে ট্যাপ করুন)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {Array.from(validTokenSet).map((tIdx) => {
                        const pos = currentPlayer.tokens[tIdx]!;
                        return (
                          <button
                            key={tIdx}
                            type="button"
                            onClick={() => handlePickToken(tIdx)}
                            className="btn-primary min-h-[40px] px-3.5 text-xs font-bold whitespace-nowrap cursor-pointer"
                          >
                            গুটি {toBanglaDigits(tIdx + 1)}{' '}
                            <span className="font-normal opacity-90">
                              ({pos < 0 ? 'ঘর থেকে নামবে' : `ধাপ ${toBanglaDigits(pos)}`})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Active MCQ Challenge Card */}
                {challenge ? (
                  <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-ink-muted">
                        <span>{challenge.question.cat}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-emerald-deep">
                          চাল: {toBanglaDigits(challenge.rolled)} ঘর
                        </span>
                        {challenge.isDuelPreview && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-bold text-bad">
                              <Swords className="h-3.5 w-3.5" /> ডুয়েল
                            </span>
                          </>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-xs font-bold tabular-nums ${
                          challenge.timeLeft <= 5 ? 'text-bad' : 'text-emerald-deep'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {toBanglaDigits(challenge.timeLeft)} সে.
                      </span>
                    </div>

                    {/* Smooth progress bar */}
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          challenge.timeLeft <= 5 ? 'bg-bad' : 'bg-emerald-brand'
                        }`}
                        style={{ width: `${(challenge.timeLeft / QUESTION_SECONDS) * 100}%` }}
                      />
                    </div>

                    <div className="text-[15px] font-bold leading-relaxed text-ink">
                      <MathText text={challenge.question.q} cat={challenge.question.cat} />
                    </div>

                    <div className="space-y-2">
                      {challenge.question.opts.map((opt, idx) => {
                        const hidden = challenge.hiddenOpts.includes(idx);
                        const answered = challenge.pickedOpt !== null;
                        const isAns = idx === challenge.question.ans;
                        const isPicked = idx === challenge.pickedOpt;
                        let styleCls =
                          'border-line bg-canvas/50 text-ink hover:border-emerald-brand hover:bg-emerald-tint/50';
                        if (hidden) {
                          styleCls = 'border-line/40 bg-canvas/20 text-ink-faint opacity-35 cursor-not-allowed';
                        } else if (answered) {
                          if (isAns) styleCls = 'border-ok bg-ok-bg text-ok font-bold';
                          else if (isPicked) styleCls = 'border-bad bg-bad-bg text-bad font-bold';
                        }

                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={hidden || answered}
                            onClick={() => handlePickOption(idx)}
                            className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-[13px] transition cursor-pointer ${styleCls}`}
                          >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current/35 text-[11px] font-bold">
                              {OPTION_LETTERS[idx]}
                            </span>
                            <span className="min-w-0 flex-1 leading-snug">
                              <MathText text={opt} cat={challenge.question.cat} />
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Power-ups Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[11.5px]">
                      <button
                        type="button"
                        disabled={
                          currentPlayer.fiftyFifties <= 0 ||
                          challenge.hiddenOpts.length > 0 ||
                          challenge.pickedOpt !== null
                        }
                        onClick={handleUseFiftyFifty}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-brass-line bg-brass-tint px-3 py-1 font-bold text-[#7c5609] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        ৫০-৫০ লাইফলাইন ({toBanglaDigits(currentPlayer.fiftyFifties)})
                      </button>

                      <span className="inline-flex items-center gap-2 text-ink-muted tabular-nums">
                        <Flame className="h-3.5 w-3.5 text-warn" />
                        স্ট্রিক: {toBanglaDigits(currentPlayer.streak)}
                        <span aria-hidden="true">·</span>
                        <Shield className="h-3.5 w-3.5 text-emerald-brand" />
                        শিল্ড: {toBanglaDigits(currentPlayer.shields)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-line bg-surface p-4 text-xs leading-relaxed text-ink-muted space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-ink">
                      <Zap className="h-4 w-4 text-brass" />
                      কুইজ নির্দেশনা
                    </div>
                    <p>
                      {currentPlayer.isBot
                        ? `${currentPlayer.name} এখন চাল দিচ্ছে — মুহূর্তেই আপনার পালা আসবে।`
                        : turnStep === 'PICK_TOKEN'
                          ? 'উপরের বোর্ডে জ্বলজ্বল করা গুটি অথবা বাটনে ট্যাপ করে গুটি এগিয়ে দিন।'
                          : 'বামের বাটনে “ছক্কা ঘোরান” চাপুন। ৬ বা চলার মতো সংখ্যা উঠলে প্রশ্ন আসবে এবং সঠিক উত্তর দিলেই গুটি এগোবে!'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. GAME OVER & STUDY REVIEW */}
          {phase === 'GAME_OVER' && winnerPlayer && (
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="rounded-2xl border border-brass-line bg-surface p-5 text-center space-y-3 shadow-xs">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brass-tint text-[#9a6808]">
                  <Trophy className="h-7 w-7" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-ink">
                    {winnerPlayer.name} বিজয়ী হয়েছেন!
                  </h3>
                  <p className="mt-1 text-xs text-ink-muted tabular-nums">
                    মোট প্রশ্ন: {toBanglaDigits(reviewLog.length)}টি · সঠিকভাবে খেলে জয় সম্পন্ন
                  </p>
                </div>

                {/* Standings Table */}
                <div className="grid gap-2 pt-2 text-left sm:grid-cols-2">
                  {players.map((p) => {
                    const acc =
                      p.askedCount > 0 ? Math.round((p.correctCount / p.askedCount) * 100) : 0;
                    const homeCnt = p.tokens.filter((t) => t === 56).length;
                    const isWin = p.id === winnerPlayer.id;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                          isWin
                            ? 'border-emerald-brand bg-emerald-tint'
                            : 'border-line bg-canvas/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{ backgroundColor: COLOR_THEMES[p.id].tokenBg }}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-ink">
                              {p.name} {isWin && '🏆'}
                            </div>
                            <div className="text-[11px] text-ink-muted tabular-nums">
                              ঘরে: {toBanglaDigits(homeCnt)}/{toBanglaDigits(p.tokens.length)} · কাটা: {toBanglaDigits(p.captures)}
                            </div>
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-bold text-emerald-deep">
                            {toBanglaDigits(p.correctCount)}/{toBanglaDigits(p.askedCount)}
                          </div>
                          <div className="text-[11px] text-ink-muted">{toBanglaDigits(acc)}%</div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={startGame}
                    className="btn-primary min-h-[40px] px-5 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    আবার খেলুন
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhase('TITLE_MENU')}
                    className="btn-secondary min-h-[40px] px-5 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    মোড পরিবর্তন
                  </button>
                </div>
              </div>

              {/* Educational Question & Explanation Review */}
              {reviewLog.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                      <Award className="h-4 w-4 text-emerald-brand" />
                      এই ম্যাচের প্রশ্নোত্তর ও ব্যাখ্যা ({toBanglaDigits(reviewLog.length)}টি)
                    </h4>
                  </div>

                  <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
                    {reviewLog.map((item, idx) => {
                      const exp = cleanExplanationText(item.question.exp);
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-line bg-canvas/60 p-3 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-ink-muted">
                              {toBanglaDigits(idx + 1)}. {item.question.cat} · {item.playerName}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                item.isCorrect ? 'text-ok' : 'text-bad'
                              }`}
                            >
                              {item.isCorrect ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" /> সঠিক
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3.5 w-3.5" /> ভুল
                                </>
                              )}
                            </span>
                          </div>
                          <div className="font-bold text-ink">
                            <MathText text={item.question.q} cat={item.question.cat} />
                          </div>
                          <div className="text-emerald-deep font-semibold">
                            সঠিক উত্তর: {OPTION_LETTERS[item.question.ans]}.{' '}
                            <MathText
                              text={item.question.opts[item.question.ans] || ''}
                              cat={item.question.cat}
                            />
                          </div>
                          {exp && (
                            <div className="text-[11.5px] leading-relaxed text-ink-muted">
                              ব্যাখ্যা: <MathText text={exp} cat={item.question.cat} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
