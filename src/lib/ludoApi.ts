import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { toBanglaDigits } from './bangladesh';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { sanitizePublicDisplayName, validateUsername } from './gamification';
import {
  BOOSTER_TRACK_INDICES,
  canTokenMove,
  getGlobalTrackIndex,
  getNextPosition,
  getValidTokenIndices,
  SAFE_TRACK_INDICES,
  type LudoColor,
} from './ludoEngine';
import { shuffleArray, stableQuestionId } from './parser';
import type { Question } from '../types';

export type LudoRoomStatus = 'waiting' | 'playing' | 'completed';
export type LudoOnlineTurnStep = 'WAIT_ROLL' | 'ANSWER_QUESTION' | 'PICK_TOKEN';

export interface LudoOnlineSeat {
  uid: string;
  name: string;
  username?: string;
  color: LudoColor;
  tokens: number[];
  shields: number;
  fiftyFifties: number;
  streak: number;
  correctCount: number;
  askedCount: number;
  captures: number;
  finishedOrder: number; // 0 = ongoing, 1 = winner
}

export interface LudoRoom {
  id: string;
  code: string;
  creatorUid: string;
  creatorName: string;
  creatorUsername?: string;
  isPublic: boolean;
  tokensPerPlayer: 2 | 4;
  maxPlayers: 2 | 3 | 4;
  subjectCat: string;
  questionIds: string[];
  qCursor: number;
  status: LudoRoomStatus;
  participantUids: string[];
  forfeitedUids: string[];
  seats: LudoOnlineSeat[];
  turnIdx: number;
  turnStep: LudoOnlineTurnStep;
  diceFace: number;
  rolledValue: number;
  consecutiveSixes: number;
  activeQuestionId: string;
  hiddenOpts: number[];
  lastPickedOpt: number;
  lastAnswerCorrect: number;
  turnSeq: number;
  lastEventText: string;
  winnerUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COLOR_ORDER_2P: LudoColor[] = ['green', 'blue'];
const COLOR_ORDER_3P: LudoColor[] = ['green', 'gold', 'blue'];
const COLOR_ORDER_4P: LudoColor[] = ['green', 'gold', 'blue', 'red'];

function getColorsForCount(count: number): LudoColor[] {
  if (count <= 2) return COLOR_ORDER_2P;
  if (count === 3) return COLOR_ORDER_3P;
  return COLOR_ORDER_4P;
}

function toMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function safeDisplayName(raw?: string | null): string {
  const cleaned = sanitizePublicDisplayName(raw || 'সদস্য')
    .replace(/@/g, '')
    .trim()
    .slice(0, 60);
  return cleaned || 'সদস্য';
}

function safeUsername(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  return validateUsername(trimmed) === null ? trimmed : undefined;
}

function generateRoomCode(len = 6): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

function generateRoomId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `ludo_${ts}_${rand}`;
}

function makeInitialTokens(tokensPerPlayer: 2 | 4): number[] {
  return tokensPerPlayer === 2 ? [0, -1] : [-1, -1, -1, -1];
}

function serializeSeat(seat: LudoOnlineSeat): Record<string, unknown> {
  return {
    uid: seat.uid,
    name: safeDisplayName(seat.name),
    ...(seat.username ? { username: seat.username } : {}),
    color: seat.color,
    tokens: seat.tokens,
    shields: Math.max(0, Math.min(20, Math.round(seat.shields))),
    fiftyFifties: Math.max(0, Math.min(20, Math.round(seat.fiftyFifties))),
    streak: Math.max(0, Math.min(200, Math.round(seat.streak))),
    correctCount: Math.max(0, Math.min(500, Math.round(seat.correctCount))),
    askedCount: Math.max(0, Math.min(500, Math.round(seat.askedCount))),
    captures: Math.max(0, Math.min(100, Math.round(seat.captures))),
    finishedOrder: Math.max(0, Math.min(4, Math.round(seat.finishedOrder))),
  };
}

function mapSeat(raw: unknown): LudoOnlineSeat {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const color: LudoColor =
    d.color === 'gold' || d.color === 'blue' || d.color === 'red' ? d.color : 'green';
  const rawTokens = Array.isArray(d.tokens)
    ? d.tokens.map((t) => Math.max(-1, Math.min(56, Math.round(Number(t) || 0))))
    : [0, -1];
  const tokens = rawTokens.length === 4 ? rawTokens : rawTokens.slice(0, 2);
  while (tokens.length < 2) tokens.push(-1);

  return {
    uid: typeof d.uid === 'string' ? d.uid : '',
    name: safeDisplayName(typeof d.name === 'string' ? d.name : 'সদস্য'),
    ...(typeof d.username === 'string' && d.username ? { username: d.username } : {}),
    color,
    tokens,
    shields: Math.max(0, Math.round(Number(d.shields) || 0)),
    fiftyFifties: Math.max(0, Math.round(Number(d.fiftyFifties) || 0)),
    streak: Math.max(0, Math.round(Number(d.streak) || 0)),
    correctCount: Math.max(0, Math.round(Number(d.correctCount) || 0)),
    askedCount: Math.max(0, Math.round(Number(d.askedCount) || 0)),
    captures: Math.max(0, Math.round(Number(d.captures) || 0)),
    finishedOrder: Math.max(0, Math.round(Number(d.finishedOrder) || 0)),
  };
}

function mapLudoRoomDoc(id: string, data: Record<string, unknown>): LudoRoom {
  const tokensPerPlayer: 2 | 4 = Number(data.tokensPerPlayer) === 4 ? 4 : 2;
  const maxRaw = Number(data.maxPlayers);
  const maxPlayers: 2 | 3 | 4 = maxRaw === 3 ? 3 : maxRaw === 4 ? 4 : 2;
  const status: LudoRoomStatus =
    data.status === 'playing' || data.status === 'completed' ? data.status : 'waiting';
  const turnStep: LudoOnlineTurnStep =
    data.turnStep === 'ANSWER_QUESTION' || data.turnStep === 'PICK_TOKEN'
      ? data.turnStep
      : 'WAIT_ROLL';

  return {
    id,
    code: typeof data.code === 'string' ? data.code : id.slice(-6).toUpperCase(),
    creatorUid: typeof data.creatorUid === 'string' ? data.creatorUid : '',
    creatorName: safeDisplayName(typeof data.creatorName === 'string' ? data.creatorName : 'সদস্য'),
    ...(typeof data.creatorUsername === 'string' && data.creatorUsername
      ? { creatorUsername: data.creatorUsername }
      : {}),
    isPublic: data.isPublic !== false,
    tokensPerPlayer,
    maxPlayers,
    subjectCat:
      typeof data.subjectCat === 'string' && data.subjectCat.trim() ? data.subjectCat : 'all',
    questionIds: Array.isArray(data.questionIds)
      ? data.questionIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 40)
      : [],
    qCursor: Math.max(0, Math.round(Number(data.qCursor) || 0)),
    status,
    participantUids: Array.isArray(data.participantUids)
      ? data.participantUids.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 4)
      : [],
    forfeitedUids: Array.isArray(data.forfeitedUids)
      ? data.forfeitedUids.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 4)
      : [],
    seats: Array.isArray(data.seats) ? data.seats.map(mapSeat).slice(0, 4) : [],
    turnIdx: Math.max(0, Math.round(Number(data.turnIdx) || 0)),
    turnStep,
    diceFace: Math.max(1, Math.min(6, Math.round(Number(data.diceFace) || 6))),
    rolledValue: Math.max(0, Math.min(6, Math.round(Number(data.rolledValue) || 0))),
    consecutiveSixes: Math.max(0, Math.min(3, Math.round(Number(data.consecutiveSixes) || 0))),
    activeQuestionId: typeof data.activeQuestionId === 'string' ? data.activeQuestionId : '',
    hiddenOpts: Array.isArray(data.hiddenOpts)
      ? data.hiddenOpts.filter((x): x is number => typeof x === 'number').slice(0, 2)
      : [],
    lastPickedOpt: Number.isFinite(Number(data.lastPickedOpt))
      ? Math.round(Number(data.lastPickedOpt))
      : -1,
    lastAnswerCorrect: Number.isFinite(Number(data.lastAnswerCorrect))
      ? Math.round(Number(data.lastAnswerCorrect))
      : -1,
    turnSeq: Math.max(0, Math.round(Number(data.turnSeq) || 0)),
    lastEventText:
      typeof data.lastEventText === 'string' ? data.lastEventText : '',
    winnerUid: typeof data.winnerUid === 'string' ? data.winnerUid : '',
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function getNextActiveTurnIdx(
  participantUids: string[],
  forfeitedUids: string[],
  fromIdx: number,
): number {
  const len = participantUids.length;
  if (len === 0) return 0;
  for (let step = 1; step <= len; step++) {
    const cand = (fromIdx + step) % len;
    if (!forfeitedUids.includes(participantUids[cand]!)) return cand;
  }
  return (fromIdx + 1) % len;
}

export function buildLudoRoomShareUrl(code: string): string {
  const clean = code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
  try {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('ludoCode', clean);
    return url.toString();
  } catch {
    return `https://proggachorcha.github.io/BCS-MCQ-/?ludoCode=${encodeURIComponent(clean)}`;
  }
}

export async function createOnlineLudoRoom(params: {
  user: User;
  username?: string;
  isPublic: boolean;
  tokensPerPlayer: 2 | 4;
  maxPlayers: 2 | 3 | 4;
  subjectCat: string;
  questions: Question[];
}): Promise<LudoRoom> {
  const uid = params.user.uid;
  const pool =
    params.subjectCat === 'all'
      ? params.questions
      : params.questions.filter((q) => q.cat === params.subjectCat);
  const picked = shuffleArray([...pool]).slice(0, 40);
  const questionIds = picked
    .map((q) => stableQuestionId(q.cat, q.q))
    .filter((id) => id.length > 0 && id.length <= 64);

  if (questionIds.length < 4) {
    throw new Error('এই বিষয়ে অনলাইন লুডু খেলার জন্য পর্যাপ্ত প্রশ্ন নেই।');
  }

  const roomId = generateRoomId();
  let code = generateRoomCode(6);
  const creatorName = safeDisplayName(params.user.displayName || params.username || 'সদস্য');
  const creatorUsername = safeUsername(params.username);
  const subjectCat = (params.subjectCat || 'all').trim().slice(0, 120) || 'all';
  const colors = getColorsForCount(params.maxPlayers);

  const initialSeat: LudoOnlineSeat = {
    uid,
    name: creatorName,
    ...(creatorUsername ? { username: creatorUsername } : {}),
    color: colors[0]!,
    tokens: makeInitialTokens(params.tokensPerPlayer),
    shields: 0,
    fiftyFifties: 1,
    streak: 0,
    correctCount: 0,
    askedCount: 0,
    captures: 0,
    finishedOrder: 0,
  };

  const eventText = `${creatorName} নতুন লুডু রুম খুলেছেন — সদস্যদের অপেক্ষায়...`.slice(0, 220);

  const docPayload: Record<string, unknown> = {
    code,
    creatorUid: uid,
    creatorName,
    ...(creatorUsername ? { creatorUsername } : {}),
    isPublic: params.isPublic,
    tokensPerPlayer: params.tokensPerPlayer,
    maxPlayers: params.maxPlayers,
    subjectCat,
    questionIds,
    qCursor: 0,
    status: 'waiting',
    participantUids: [uid],
    forfeitedUids: [],
    seats: [serializeSeat(initialSeat)],
    turnIdx: 0,
    turnStep: 'WAIT_ROLL',
    diceFace: 6,
    rolledValue: 0,
    consecutiveSixes: 0,
    activeQuestionId: '',
    hiddenOpts: [],
    lastPickedOpt: -1,
    lastAnswerCorrect: -1,
    turnSeq: 0,
    lastEventText: eventText,
    winnerUid: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const roomPath = `ludoRooms/${roomId}`;
  try {
    await setDoc(doc(db, 'ludoRooms', roomId), docPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, roomPath);
  }

  const codePath = `ludoCodes/${code}`;
  try {
    await setDoc(doc(db, 'ludoCodes', code), {
      code,
      roomId,
      creatorUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    await deleteDoc(doc(db, 'ludoRooms', roomId)).catch(() => {});
    handleFirestoreError(err, OperationType.CREATE, codePath);
  }

  return {
    id: roomId,
    code,
    creatorUid: uid,
    creatorName,
    ...(creatorUsername ? { creatorUsername } : {}),
    isPublic: params.isPublic,
    tokensPerPlayer: params.tokensPerPlayer,
    maxPlayers: params.maxPlayers,
    subjectCat,
    questionIds,
    qCursor: 0,
    status: 'waiting',
    participantUids: [uid],
    forfeitedUids: [],
    seats: [initialSeat],
    turnIdx: 0,
    turnStep: 'WAIT_ROLL',
    diceFace: 6,
    rolledValue: 0,
    consecutiveSixes: 0,
    activeQuestionId: '',
    hiddenOpts: [],
    lastPickedOpt: -1,
    lastAnswerCorrect: -1,
    turnSeq: 0,
    lastEventText: eventText,
    winnerUid: '',
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function joinOnlineLudoRoomById(
  roomId: string,
  user: User,
  username?: string,
): Promise<LudoRoom> {
  const path = `ludoRooms/${roomId}`;
  const displayName = safeDisplayName(user.displayName || username || 'সদস্য');
  const cleanUsername = safeUsername(username);

  try {
    return await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('এই লুডু রুমটি পাওয়া যায়নি বা বাতিল হয়েছে।');
      }
      const room = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (room.participantUids.includes(user.uid)) {
        return room;
      }
      if (room.status !== 'waiting') {
        throw new Error('এই ম্যাচটি ইতিমধ্যে শুরু হয়ে গেছে।');
      }
      if (room.participantUids.length >= room.maxPlayers) {
        throw new Error('এই রুমটির সব আসন পূর্ণ হয়ে গেছে।');
      }

      const nextIdx = room.participantUids.length;
      const colors = getColorsForCount(room.maxPlayers);
      const seatColor = colors[nextIdx] || COLOR_ORDER_4P[nextIdx] || 'red';
      const newSeat: LudoOnlineSeat = {
        uid: user.uid,
        name: displayName,
        ...(cleanUsername ? { username: cleanUsername } : {}),
        color: seatColor,
        tokens: makeInitialTokens(room.tokensPerPlayer),
        shields: 0,
        fiftyFifties: 1,
        streak: 0,
        correctCount: 0,
        askedCount: 0,
        captures: 0,
        finishedOrder: 0,
      };

      const nextParticipantUids = [...room.participantUids, user.uid];
      const nextSeats = [...room.seats, newSeat];
      const nextEventText = `${displayName} রুমে যোগ দিয়েছেন!`.slice(0, 220);

      tx.update(ref, {
        participantUids: nextParticipantUids,
        seats: nextSeats.map(serializeSeat),
        lastEventText: nextEventText,
        turnSeq: room.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });

      return {
        ...room,
        participantUids: nextParticipantUids,
        seats: nextSeats,
        lastEventText: nextEventText,
        turnSeq: room.turnSeq + 1,
        updatedAtMs: Date.now(),
      };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function joinOnlineLudoRoomByCode(
  rawCode: string,
  user: User,
  username?: string,
): Promise<LudoRoom> {
  if (!auth.currentUser) {
    throw new Error('অনলাইন লুডু খেলতে লগইন করুন।');
  }
  const cleanCode = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
  if (cleanCode.length < 4) {
    throw new Error('সঠিক রুম কোড লিখুন।');
  }

  let roomId = '';
  const codePath = `ludoCodes/${cleanCode}`;
  try {
    const codeSnap = await getDoc(doc(db, 'ludoCodes', cleanCode));
    if (!codeSnap.exists()) {
      throw new Error('এই কোডে কোনো সক্রিয় লুডু রুম পাওয়া যায়নি।');
    }
    roomId = String((codeSnap.data() as Record<string, unknown>).roomId || '');
  } catch (err) {
    if (err instanceof Error && err.message.includes('কোনো সক্রিয়')) throw err;
    handleFirestoreError(err, OperationType.GET, codePath);
  }

  if (!roomId) {
    throw new Error('রুমের তথ্য পাওয়া যায়নি।');
  }
  return await joinOnlineLudoRoomById(roomId, user, username);
}

export async function leaveWaitingLudoRoom(room: LudoRoom, uid: string): Promise<void> {
  if (room.creatorUid === uid) {
    const path = `ludoRooms/${room.id}`;
    try {
      await deleteDoc(doc(db, 'ludoRooms', room.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    try {
      await deleteDoc(doc(db, 'ludoCodes', room.code));
    } catch {
      // Code cleanup is best-effort
    }
    return;
  }

  const path = `ludoRooms/${room.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', room.id);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const fresh = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (fresh.status !== 'waiting' || !fresh.participantUids.includes(uid)) return;

      const leaver = fresh.seats.find((s) => s.uid === uid);
      const nextUids = fresh.participantUids.filter((id) => id !== uid);
      const colors = getColorsForCount(fresh.maxPlayers);
      const nextSeats = fresh.seats
        .filter((s) => s.uid !== uid)
        .map((s, idx) => ({ ...s, color: colors[idx] || s.color }));

      tx.update(ref, {
        participantUids: nextUids,
        seats: nextSeats.map(serializeSeat),
        lastEventText: `${leaver?.name || 'একজন সদস্য'} রুম ছেড়েছেন।`.slice(0, 220),
        turnSeq: fresh.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function startOnlineLudoMatch(roomId: string, uid: string): Promise<void> {
  const path = `ludoRooms/${roomId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('রুমটি পাওয়া যায়নি।');
      const fresh = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (fresh.creatorUid !== uid) {
        throw new Error('শুধুমাত্র রুম হোস্ট খেলা শুরু করতে পারবেন।');
      }
      if (fresh.status !== 'waiting') return;
      if (fresh.participantUids.length < 2) {
        throw new Error('অন্তত ২ জন সদস্য যোগ দিলে খেলা শুরু করা যাবে।');
      }

      const finalColors = getColorsForCount(fresh.seats.length);
      const nextSeats = fresh.seats.map((s, idx) => ({
        ...s,
        color: finalColors[idx] || 'green',
      }));

      tx.update(ref, {
        status: 'playing',
        seats: nextSeats.map(serializeSeat),
        turnIdx: 0,
        turnStep: 'WAIT_ROLL',
        lastEventText: `খেলা শুরু! ${nextSeats[0]!.name}-এর প্রথম পালা — ছক্কা ঘোরান!`.slice(0, 220),
        turnSeq: fresh.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeLudoRoom(
  roomId: string,
  onData: (room: LudoRoom | null) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = `ludoRooms/${roomId}`;
  return onSnapshot(
    doc(db, 'ludoRooms', roomId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => {
      console.error('Firestore ludoRoom subscribe error:', path, err);
      onError?.(err);
    },
  );
}

export function subscribeOnlineLudoLobby(
  uid: string,
  onData: (rooms: { publicWaiting: LudoRoom[]; myRooms: LudoRoom[] }) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  let publicWaiting: LudoRoom[] = [];
  let myRooms: LudoRoom[] = [];

  const emit = () => {
    const now = Date.now();
    const recentPublic = publicWaiting
      .filter((r) => now - r.updatedAtMs < 6 * 60 * 60 * 1000)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const activeMine = myRooms
      .filter((r) => r.status !== 'completed' && now - r.updatedAtMs < 12 * 60 * 60 * 1000)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    onData({ publicWaiting: recentPublic, myRooms: activeMine });
  };

  const qPublic = query(
    collection(db, 'ludoRooms'),
    where('status', '==', 'waiting'),
    where('isPublic', '==', true),
    limit(15),
  );
  const qMine = query(
    collection(db, 'ludoRooms'),
    where('participantUids', 'array-contains', uid),
    limit(10),
  );

  const unsubPublic = onSnapshot(
    qPublic,
    (snap) => {
      publicWaiting = snap.docs.map((d) => mapLudoRoomDoc(d.id, d.data() as Record<string, unknown>));
      emit();
    },
    (err) => {
      console.error('Firestore ludoRooms public list error:', err);
      onError?.(err);
    },
  );

  const unsubMine = onSnapshot(
    qMine,
    (snap) => {
      myRooms = snap.docs.map((d) => mapLudoRoomDoc(d.id, d.data() as Record<string, unknown>));
      emit();
    },
    (err) => {
      console.error('Firestore ludoRooms mine list error:', err);
      onError?.(err);
    },
  );

  return () => {
    unsubPublic();
    unsubMine();
  };
}

function applyTokenMoveInState(
  room: LudoRoom,
  seats: LudoOnlineSeat[],
  moverIdx: number,
  tokenIdx: number,
  dice: number,
): {
  nextSeats: LudoOnlineSeat[];
  nextTurnIdx: number;
  nextTurnStep: LudoOnlineTurnStep;
  nextRolledValue: number;
  nextConsecutiveSixes: number;
  nextStatus: LudoRoomStatus;
  nextWinnerUid: string;
  eventText: string;
} {
  const nextSeats = seats.map((s) => ({ ...s, tokens: [...s.tokens] }));
  const mover = nextSeats[moverIdx]!;
  const curPos = mover.tokens[tokenIdx]!;
  let destPos = getNextPosition(curPos, dice);
  let boosted = false;
  let grantedShield = false;
  let capturedEnemy = false;
  let shieldBlockedMsg = '';

  const destGlobal = getGlobalTrackIndex(mover.color, destPos);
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

  const finalGlobal = getGlobalTrackIndex(mover.color, destPos);
  if (finalGlobal !== null && !SAFE_TRACK_INDICES.has(finalGlobal)) {
    for (const opp of nextSeats) {
      if (opp.uid === mover.uid || room.forfeitedUids.includes(opp.uid)) continue;
      const hitIdx = opp.tokens.findIndex(
        (t) => getGlobalTrackIndex(opp.color, t) === finalGlobal,
      );
      if (hitIdx !== -1) {
        if (opp.shields > 0) {
          opp.shields -= 1;
          shieldBlockedMsg = `🛡️ ${opp.name}-এর শিল্ড রক্ষা করেছে!`;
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

  if (allHome) {
    mover.finishedOrder = 1;
    return {
      nextSeats,
      nextTurnIdx: moverIdx,
      nextTurnStep: 'WAIT_ROLL',
      nextRolledValue: 0,
      nextConsecutiveSixes: 0,
      nextStatus: 'completed',
      nextWinnerUid: mover.uid,
      eventText: `🏆 ${mover.name} সব গুটি ঘরে পৌঁছে বিজয়ী হয়েছেন!`.slice(0, 220),
    };
  }

  const parts: string[] = [];
  if (curPos === -1 && destPos === 0) {
    parts.push(`${mover.name} নতুন গুটি বোর্ডে নামিয়েছে!`);
  } else {
    parts.push(`${mover.name} ${toBanglaDigits(dice)} ঘর এগিয়েছে`);
  }
  if (boosted) parts.push('⚡ বুস্টারে +২ ঘর!');
  if (grantedShield) parts.push('⚡ বুস্টারে +১ শিল্ড!');
  if (capturedEnemy) parts.push('⚔️ প্রতিপক্ষের গুটি কাটা + বোনাস চাল!');
  if (shieldBlockedMsg) parts.push(shieldBlockedMsg);
  if (reachedGoal) parts.push('🏠 গুটি ঘরে + বোনাস চাল!');

  const canSixBonus = dice === 6 && room.consecutiveSixes < 2;
  const keepTurn = capturedEnemy || reachedGoal || canSixBonus;
  const nextTurnIdx = keepTurn
    ? moverIdx
    : getNextActiveTurnIdx(room.participantUids, room.forfeitedUids, moverIdx);

  if (keepTurn) {
    parts.push(`${mover.name} আবার ছক্কা ঘোরাবেন`);
  } else {
    parts.push(`পরবর্তী পালা: ${nextSeats[nextTurnIdx]!.name}`);
  }

  return {
    nextSeats,
    nextTurnIdx,
    nextTurnStep: 'WAIT_ROLL',
    nextRolledValue: 0,
    nextConsecutiveSixes: keepTurn && dice === 6 ? room.consecutiveSixes + 1 : 0,
    nextStatus: 'playing',
    nextWinnerUid: '',
    eventText: parts.join(' · ').slice(0, 220),
  };
}

export async function submitOnlineRoll(
  roomId: string,
  uid: string,
  expectedTurnSeq: number,
): Promise<void> {
  const path = `ludoRooms/${roomId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const room = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (
        room.status !== 'playing' ||
        room.turnSeq !== expectedTurnSeq ||
        room.turnStep !== 'WAIT_ROLL' ||
        room.participantUids[room.turnIdx] !== uid ||
        room.forfeitedUids.includes(uid)
      ) {
        return;
      }

      const activeSeat = room.seats[room.turnIdx]!;
      const roll = Math.floor(Math.random() * 6) + 1;
      const validMoves = getValidTokenIndices(activeSeat.tokens, roll);

      if (validMoves.length === 0) {
        const nextIdx = getNextActiveTurnIdx(room.participantUids, room.forfeitedUids, room.turnIdx);
        const nextSeat = room.seats[nextIdx]!;
        tx.update(ref, {
          turnIdx: nextIdx,
          turnStep: 'WAIT_ROLL',
          diceFace: roll,
          rolledValue: 0,
          consecutiveSixes: 0,
          activeQuestionId: '',
          hiddenOpts: [],
          lastPickedOpt: -1,
          lastAnswerCorrect: -1,
          lastEventText: `${activeSeat.name} ${toBanglaDigits(roll)} পেয়েছে — চাল নেই · পালা: ${nextSeat.name}`.slice(0, 220),
          turnSeq: room.turnSeq + 1,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const qId = room.questionIds[room.qCursor % room.questionIds.length] || room.questionIds[0] || '';
      const nextCursor = room.qCursor >= 950 ? 0 : room.qCursor + 1;

      tx.update(ref, {
        turnStep: 'ANSWER_QUESTION',
        diceFace: roll,
        rolledValue: roll,
        activeQuestionId: qId,
        qCursor: nextCursor,
        hiddenOpts: [],
        lastPickedOpt: -1,
        lastAnswerCorrect: -1,
        lastEventText: `${activeSeat.name} ছক্কায় ${toBanglaDigits(roll)} পেয়েছে — MCQ-এর উত্তর দিচ্ছে...`.slice(0, 220),
        turnSeq: room.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitOnlineFiftyFifty(
  roomId: string,
  uid: string,
  expectedTurnSeq: number,
  hideIndices: number[],
): Promise<void> {
  const path = `ludoRooms/${roomId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const room = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (
        room.status !== 'playing' ||
        room.turnSeq !== expectedTurnSeq ||
        room.turnStep !== 'ANSWER_QUESTION' ||
        room.participantUids[room.turnIdx] !== uid
      ) {
        return;
      }
      const seat = room.seats[room.turnIdx]!;
      if (seat.fiftyFifties <= 0 || room.hiddenOpts.length > 0) return;

      const nextSeats = room.seats.map((s, idx) =>
        idx === room.turnIdx ? { ...s, fiftyFifties: Math.max(0, s.fiftyFifties - 1) } : s,
      );

      tx.update(ref, {
        seats: nextSeats.map(serializeSeat),
        hiddenOpts: hideIndices.slice(0, 2),
        turnSeq: room.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitOnlineAnswer(
  roomId: string,
  uid: string,
  expectedTurnSeq: number,
  pickedOpt: number, // -2 for timeout, 0..5 for picked option
  isCorrect: boolean,
): Promise<void> {
  const path = `ludoRooms/${roomId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const room = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (
        room.status !== 'playing' ||
        room.turnSeq !== expectedTurnSeq ||
        room.turnStep !== 'ANSWER_QUESTION' ||
        room.participantUids[room.turnIdx] !== uid
      ) {
        return;
      }

      const activeSeat = room.seats[room.turnIdx]!;

      if (!isCorrect) {
        const nextSeats = room.seats.map((s, idx) =>
          idx === room.turnIdx ? { ...s, askedCount: s.askedCount + 1, streak: 0 } : s,
        );
        const nextIdx = getNextActiveTurnIdx(room.participantUids, room.forfeitedUids, room.turnIdx);
        const nextSeat = nextSeats[nextIdx]!;
        const reason = pickedOpt === -2 ? 'সময় শেষ হয়েছে' : 'ভুল উত্তর দিয়েছে';

        tx.update(ref, {
          seats: nextSeats.map(serializeSeat),
          turnIdx: nextIdx,
          turnStep: 'WAIT_ROLL',
          rolledValue: 0,
          consecutiveSixes: 0,
          activeQuestionId: '',
          hiddenOpts: [],
          lastPickedOpt: pickedOpt,
          lastAnswerCorrect: 0,
          lastEventText: `❌ ${activeSeat.name} ${reason} — পালা: ${nextSeat.name}`.slice(0, 220),
          turnSeq: room.turnSeq + 1,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      // Correct answer!
      const nextStreak = activeSeat.streak + 1;
      const rewardFifty = nextStreak > 0 && nextStreak % 3 === 0 && nextStreak % 6 !== 0;
      const rewardShield = nextStreak > 0 && nextStreak % 6 === 0;

      const updatedSeats = room.seats.map((s, idx) =>
        idx === room.turnIdx
          ? {
              ...s,
              askedCount: s.askedCount + 1,
              correctCount: s.correctCount + 1,
              streak: nextStreak,
              fiftyFifties: s.fiftyFifties + (rewardFifty ? 1 : 0),
              shields: s.shields + (rewardShield ? 1 : 0),
            }
          : s,
      );

      const validTokens = getValidTokenIndices(updatedSeats[room.turnIdx]!.tokens, room.rolledValue);
      const distinctPositions = new Set(
        validTokens.map((i) => updatedSeats[room.turnIdx]!.tokens[i]),
      );

      if (validTokens.length === 1 || distinctPositions.size === 1) {
        const res = applyTokenMoveInState(
          room,
          updatedSeats,
          room.turnIdx,
          validTokens[0]!,
          room.rolledValue,
        );
        const rewardPrefix = rewardFifty
          ? '🔥 +১টি ৫০-৫০ · '
          : rewardShield
            ? '🛡️ +১টি শিল্ড · '
            : '';

        tx.update(ref, {
          seats: res.nextSeats.map(serializeSeat),
          turnIdx: res.nextTurnIdx,
          turnStep: res.nextTurnStep,
          rolledValue: res.nextRolledValue,
          consecutiveSixes: res.nextConsecutiveSixes,
          activeQuestionId: '',
          hiddenOpts: [],
          lastPickedOpt: pickedOpt,
          lastAnswerCorrect: 1,
          status: res.nextStatus,
          winnerUid: res.nextWinnerUid,
          lastEventText: `✅ ${rewardPrefix}${res.eventText}`.slice(0, 220),
          turnSeq: room.turnSeq + 1,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      tx.update(ref, {
        seats: updatedSeats.map(serializeSeat),
        turnStep: 'PICK_TOKEN',
        activeQuestionId: '',
        hiddenOpts: [],
        lastPickedOpt: pickedOpt,
        lastAnswerCorrect: 1,
        lastEventText: `✅ ${activeSeat.name} সঠিক উত্তর দিয়েছে — গুটি নির্বাচন করছে...`.slice(0, 220),
        turnSeq: room.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function submitOnlineTokenMove(
  roomId: string,
  uid: string,
  expectedTurnSeq: number,
  tokenIdx: number,
): Promise<void> {
  const path = `ludoRooms/${roomId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const room = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (
        room.status !== 'playing' ||
        room.turnSeq !== expectedTurnSeq ||
        room.turnStep !== 'PICK_TOKEN' ||
        room.participantUids[room.turnIdx] !== uid
      ) {
        return;
      }
      const seat = room.seats[room.turnIdx]!;
      const curPos = seat.tokens[tokenIdx];
      if (curPos === undefined || !canTokenMove(curPos, room.rolledValue)) return;

      const res = applyTokenMoveInState(room, room.seats, room.turnIdx, tokenIdx, room.rolledValue);
      tx.update(ref, {
        seats: res.nextSeats.map(serializeSeat),
        turnIdx: res.nextTurnIdx,
        turnStep: res.nextTurnStep,
        rolledValue: res.nextRolledValue,
        consecutiveSixes: res.nextConsecutiveSixes,
        status: res.nextStatus,
        winnerUid: res.nextWinnerUid,
        lastEventText: res.eventText,
        turnSeq: room.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function skipInactiveOnlineTurn(
  roomId: string,
  uid: string,
  expectedTurnSeq: number,
): Promise<void> {
  const path = `ludoRooms/${roomId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const room = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (
        room.status !== 'playing' ||
        room.turnSeq !== expectedTurnSeq ||
        !room.participantUids.includes(uid)
      ) {
        return;
      }
      const timedOutSeat = room.seats[room.turnIdx]!;
      const nextIdx = getNextActiveTurnIdx(room.participantUids, room.forfeitedUids, room.turnIdx);
      const nextSeat = room.seats[nextIdx]!;

      tx.update(ref, {
        turnIdx: nextIdx,
        turnStep: 'WAIT_ROLL',
        rolledValue: 0,
        consecutiveSixes: 0,
        activeQuestionId: '',
        hiddenOpts: [],
        lastPickedOpt: -1,
        lastAnswerCorrect: -1,
        lastEventText: `⏱️ ${timedOutSeat.name}-এর সময় শেষ — পালা: ${nextSeat.name}`.slice(0, 220),
        turnSeq: room.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function forfeitOnlineLudoMatch(roomId: string, uid: string): Promise<void> {
  const path = `ludoRooms/${roomId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'ludoRooms', roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const room = mapLudoRoomDoc(snap.id, snap.data() as Record<string, unknown>);
      if (
        room.status !== 'playing' ||
        !room.participantUids.includes(uid) ||
        room.forfeitedUids.includes(uid)
      ) {
        return;
      }

      const leaver = room.seats.find((s) => s.uid === uid);
      const nextForfeited = [...room.forfeitedUids, uid];
      const remaining = room.participantUids.filter((id) => !nextForfeited.includes(id));

      if (remaining.length <= 1) {
        const winnerUid = remaining[0] || '';
        const winnerSeat = room.seats.find((s) => s.uid === winnerUid);
        tx.update(ref, {
          forfeitedUids: nextForfeited,
          status: 'completed',
          winnerUid,
          lastEventText: `${leaver?.name || 'প্রতিপক্ষ'} খেলা ছেড়ে দিয়েছেন — ${winnerSeat?.name || 'অপর খেলোয়াড়'} বিজয়ী!`.slice(0, 220),
          turnSeq: room.turnSeq + 1,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const nextTurnIdx =
        room.participantUids[room.turnIdx] === uid
          ? getNextActiveTurnIdx(room.participantUids, nextForfeited, room.turnIdx)
          : room.turnIdx;
      const nextSeat = room.seats[nextTurnIdx]!;

      tx.update(ref, {
        forfeitedUids: nextForfeited,
        turnIdx: nextTurnIdx,
        turnStep: room.participantUids[room.turnIdx] === uid ? 'WAIT_ROLL' : room.turnStep,
        rolledValue: room.participantUids[room.turnIdx] === uid ? 0 : room.rolledValue,
        consecutiveSixes:
          room.participantUids[room.turnIdx] === uid ? 0 : room.consecutiveSixes,
        activeQuestionId:
          room.participantUids[room.turnIdx] === uid ? '' : room.activeQuestionId,
        hiddenOpts: room.participantUids[room.turnIdx] === uid ? [] : room.hiddenOpts,
        lastPickedOpt: -1,
        lastAnswerCorrect: -1,
        lastEventText: `${leaver?.name || 'একজন'} খেলা ছেড়েছেন · পালা: ${nextSeat.name}`.slice(0, 220),
        turnSeq: room.turnSeq + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
