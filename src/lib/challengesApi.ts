import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { sanitizePublicDisplayName, validateUsername } from './gamification';
import { stableQuestionId } from './parser';
import { encodeChallengePayload, type ChallengePayload } from './studyTools';
import type { Question } from '../types';

export type LiveChallengeStatus = 'open' | 'active' | 'completed';

export interface LiveChallenge {
  id: string;
  code: string;
  label: string;
  questionIds: string[];
  questionCount: number;
  neg: number;
  timeLimitMin: number;
  maxPlayers: number;
  creatorUid: string;
  creatorName: string;
  creatorUsername?: string;
  participantUids: string[];
  hiddenByUids: string[];
  status: LiveChallengeStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LiveChallengePlayer {
  uid: string;
  role: 'creator' | 'opponent';
  displayName: string;
  username?: string;
  status: 'playing' | 'submitted';
  answeredCount: number;
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  secsTaken: number;
  submittedAtMs?: number;
  updatedAtMs: number;
}

const OPEN_ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const COMPLETED_ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function toMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function safeDisplayName(raw?: string | null): string {
  const cleaned = sanitizePublicDisplayName(raw || 'বন্ধু')
    .replace(/@/g, '')
    .trim()
    .slice(0, 60);
  return cleaned || 'বন্ধু';
}

function safeUsername(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  return validateUsername(trimmed) === null ? trimmed : undefined;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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
  return `ch_${ts}_${rand}`;
}

function mapChallengeDoc(id: string, data: Record<string, unknown>): LiveChallenge {
  const questionIds = Array.isArray(data.questionIds)
    ? data.questionIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 50)
    : [];
  const participantUids = Array.isArray(data.participantUids)
    ? data.participantUids.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 5)
    : [];
  const hiddenByUids = Array.isArray(data.hiddenByUids)
    ? data.hiddenByUids.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 5)
    : [];
  const status: LiveChallengeStatus =
    data.status === 'active' || data.status === 'completed' ? data.status : 'open';
  const maxPlayersRaw = Number(data.maxPlayers);
  const maxPlayers =
    Number.isFinite(maxPlayersRaw) && maxPlayersRaw >= 2 && maxPlayersRaw <= 5
      ? Math.round(maxPlayersRaw)
      : 2;

  return {
    id,
    code: typeof data.code === 'string' ? data.code : id.slice(-6).toUpperCase(),
    label: typeof data.label === 'string' && data.label.trim() ? data.label : 'মিশ্র কুইজ',
    questionIds,
    questionCount: Math.max(1, Number(data.questionCount) || questionIds.length || 1),
    neg: Number.isFinite(Number(data.neg)) ? Math.max(0, Math.min(5, Number(data.neg))) : 0.25,
    timeLimitMin: Number.isFinite(Number(data.timeLimitMin))
      ? Math.max(1, Math.min(120, Math.round(Number(data.timeLimitMin))))
      : 10,
    maxPlayers,
    creatorUid: typeof data.creatorUid === 'string' ? data.creatorUid : '',
    creatorName: safeDisplayName(typeof data.creatorName === 'string' ? data.creatorName : 'বন্ধু'),
    ...(typeof data.creatorUsername === 'string' && data.creatorUsername
      ? { creatorUsername: data.creatorUsername }
      : {}),
    participantUids,
    hiddenByUids,
    status,
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function mapPlayerDoc(id: string, data: Record<string, unknown>): LiveChallengePlayer {
  return {
    uid: typeof data.uid === 'string' ? data.uid : id,
    role: data.role === 'opponent' ? 'opponent' : 'creator',
    displayName: safeDisplayName(typeof data.displayName === 'string' ? data.displayName : 'বন্ধু'),
    ...(typeof data.username === 'string' && data.username ? { username: data.username } : {}),
    status: data.status === 'submitted' ? 'submitted' : 'playing',
    answeredCount: Math.max(0, Math.min(50, Math.round(Number(data.answeredCount) || 0))),
    score: Number.isFinite(Number(data.score)) ? Number(Number(data.score).toFixed(2)) : 0,
    correct: Math.max(0, Math.min(50, Math.round(Number(data.correct) || 0))),
    wrong: Math.max(0, Math.min(50, Math.round(Number(data.wrong) || 0))),
    skipped: Math.max(0, Math.min(50, Math.round(Number(data.skipped) || 0))),
    secsTaken: Math.max(0, Math.min(7200, Math.round(Number(data.secsTaken) || 0))),
    ...(data.submittedAt ? { submittedAtMs: toMs(data.submittedAt) } : {}),
    updatedAtMs: toMs(data.updatedAt),
  };
}

export function buildChallengeRoomUrl(
  roomId: string,
  payload?: ChallengePayload,
): string {
  const encoded = payload ? encodeChallengePayload(payload) : '';
  try {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', roomId);
    if (encoded) url.searchParams.set('challenge', encoded);
    return url.toString();
  } catch {
    const base = `https://proggachorcha.github.io/BCS-MCQ-/?room=${encodeURIComponent(roomId)}`;
    return encoded ? `${base}&challenge=${encodeURIComponent(encoded)}` : base;
  }
}

export async function createChallengeRoom(params: {
  questions: Question[];
  label: string;
  neg?: number;
  timeLimitMin?: number;
  maxPlayers?: number;
  user: User;
  username?: string;
}): Promise<LiveChallenge> {
  const uid = params.user.uid;
  const ids = params.questions
    .slice(0, 50)
    .map((q) => stableQuestionId(q.cat, q.q))
    .filter((id) => id.length > 0 && id.length <= 64);

  if (!ids.length) {
    throw new Error('চ্যালেঞ্জের জন্য অন্তত ১টি প্রশ্ন প্রয়োজন।');
  }

  const roomId = generateRoomId();
  const code = generateRoomCode(6);
  const label = (params.label || 'মিশ্র কুইজ').trim().slice(0, 60) || 'মিশ্র কুইজ';
  const neg = Math.max(0, Math.min(5, Number(params.neg ?? 0.25)));
  const timeLimitMin = Math.max(
    1,
    Math.min(120, Math.round(params.timeLimitMin ?? Math.max(5, Math.ceil(ids.length * 0.75)))),
  );
  const maxPlayers = Math.max(2, Math.min(5, Math.round(params.maxPlayers ?? 2)));
  const creatorName = safeDisplayName(params.user.displayName || params.username || 'বন্ধু');
  const creatorUsername = safeUsername(params.username);

  const payload: Record<string, unknown> = {
    code,
    label,
    questionIds: ids,
    questionCount: ids.length,
    neg,
    timeLimitMin,
    maxPlayers,
    creatorUid: uid,
    creatorName,
    ...(creatorUsername ? { creatorUsername } : {}),
    participantUids: [uid],
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `challenges/${roomId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'challenges', roomId), payload);
    batch.set(doc(db, 'challengeCodes', code), {
      code,
      roomId,
      creatorUid: uid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: roomId,
    code,
    label,
    questionIds: ids,
    questionCount: ids.length,
    neg,
    timeLimitMin,
    maxPlayers,
    creatorUid: uid,
    creatorName,
    ...(creatorUsername ? { creatorUsername } : {}),
    participantUids: [uid],
    hiddenByUids: [],
    status: 'open',
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function fetchChallengeRoom(roomId: string): Promise<LiveChallenge | null> {
  if (!auth.currentUser || !roomId) return null;
  const path = `challenges/${roomId}`;
  try {
    const snap = await getDoc(doc(db, 'challenges', roomId));
    if (!snap.exists()) return null;
    return mapChallengeDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function findChallengeRoomByCode(
  rawCode: string,
): Promise<LiveChallenge | null> {
  if (!auth.currentUser) return null;
  const cleanCode = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
  if (cleanCode.length < 4) return null;
  const codePath = `challengeCodes/${cleanCode}`;
  try {
    const codeSnap = await getDoc(doc(db, 'challengeCodes', cleanCode));
    if (!codeSnap.exists()) return null;
    const roomId = String((codeSnap.data() as Record<string, unknown>).roomId || '');
    if (!roomId) return null;
    return await fetchChallengeRoom(roomId);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, codePath);
  }
}

export async function joinChallengeRoom(
  room: LiveChallenge,
  user: User,
): Promise<{ status: 'joined' | 'already' | 'full'; room: LiveChallenge }> {
  const uid = user.uid;
  if (room.participantUids.includes(uid)) {
    return { status: 'already', room };
  }
  if (room.participantUids.length >= room.maxPlayers) {
    return { status: 'full', room };
  }
  const path = `challenges/${room.id}`;
  try {
    const freshSnap = await getDoc(doc(db, 'challenges', room.id));
    if (!freshSnap.exists()) {
      return { status: 'full', room };
    }
    const fresh = mapChallengeDoc(freshSnap.id, freshSnap.data() as Record<string, unknown>);
    if (fresh.participantUids.includes(uid)) {
      return { status: 'already', room: fresh };
    }
    if (fresh.participantUids.length >= fresh.maxPlayers || fresh.status === 'completed') {
      return { status: 'full', room: fresh };
    }
    const nextParticipants = [...fresh.participantUids, uid];
    await updateDoc(doc(db, 'challenges', room.id), {
      participantUids: nextParticipants,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    return {
      status: 'joined',
      room: {
        ...fresh,
        participantUids: nextParticipants,
        status: 'active',
        updatedAtMs: Date.now(),
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeOrHideChallengeRoom(
  room: LiveChallenge,
  uid: string,
): Promise<'deleted' | 'hidden'> {
  if (!auth.currentUser) throw new Error('লগইন প্রয়োজন।');
  const isUnusedOwnRoom = room.creatorUid === uid && room.participantUids.length <= 1;
  if (isUnusedOwnRoom) {
    try {
      try {
        await deleteDoc(doc(db, 'challenges', room.id, 'players', uid));
      } catch {
        // player doc may not exist if never started
      }
      try {
        await deleteDoc(doc(db, 'challengeCodes', room.code));
      } catch {
        // ignore if code doc missing
      }
      await deleteDoc(doc(db, 'challenges', room.id));
      return 'deleted';
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `challenges/${room.id}`);
    }
  }

  // Multi-player room: hide from this user's own list so the other player keeps access
  const nextHidden = Array.from(new Set([...room.hiddenByUids, uid])).slice(0, 5);
  try {
    await updateDoc(doc(db, 'challenges', room.id), {
      hiddenByUids: nextHidden,
      updatedAt: serverTimestamp(),
    });
    return 'hidden';
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `challenges/${room.id}`);
  }
}

export async function startChallengePlayerAttempt(
  room: LiveChallenge,
  user: User,
  username?: string,
): Promise<void> {
  const uid = user.uid;
  if (!room.participantUids.includes(uid)) return;
  const role: 'creator' | 'opponent' = room.creatorUid === uid ? 'creator' : 'opponent';
  const ref = doc(db, 'challenges', room.id, 'players', uid);
  const path = `challenges/${room.id}/players/${uid}`;
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) return;
    const displayName = safeDisplayName(user.displayName || username || 'বন্ধু');
    const cleanUser = safeUsername(username);
    await setDoc(ref, {
      uid,
      role,
      displayName,
      ...(cleanUser ? { username: cleanUser } : {}),
      status: 'playing',
      answeredCount: 0,
      score: 0,
      correct: 0,
      wrong: 0,
      skipped: 0,
      secsTaken: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateChallengePlayerProgress(
  roomId: string,
  user: User,
  username: string | undefined,
  answeredCount: number,
  secsTaken: number,
  role: 'creator' | 'opponent',
): Promise<void> {
  const uid = user.uid;
  const ref = doc(db, 'challenges', roomId, 'players', uid);
  const displayName = safeDisplayName(user.displayName || username || 'বন্ধু');
  const cleanUser = safeUsername(username);
  const safeAnswered = Math.max(0, Math.min(50, Math.round(answeredCount)));
  const safeSecs = Math.max(0, Math.min(7200, Math.round(secsTaken)));

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (existingData.status === 'submitted') return;
      await updateDoc(ref, {
        displayName,
        ...(cleanUser ? { username: cleanUser } : {}),
        answeredCount: safeAnswered,
        secsTaken: safeSecs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        role,
        displayName,
        ...(cleanUser ? { username: cleanUser } : {}),
        status: 'playing',
        answeredCount: safeAnswered,
        score: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        secsTaken: safeSecs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal progress sync; final submission will still record the score
  }
}

export async function submitChallengePlayerResult(params: {
  room: LiveChallenge;
  user: User;
  username?: string;
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  secsTaken: number;
}): Promise<void> {
  const uid = params.user.uid;
  const role: 'creator' | 'opponent' = params.room.creatorUid === uid ? 'creator' : 'opponent';
  const ref = doc(db, 'challenges', params.room.id, 'players', uid);
  const path = `challenges/${params.room.id}/players/${uid}`;
  const displayName = safeDisplayName(params.user.displayName || params.username || 'বন্ধু');
  const cleanUser = safeUsername(params.username);

  const safeCorrect = Math.max(0, Math.min(50, Math.round(params.correct)));
  const safeWrong = Math.max(0, Math.min(50, Math.round(params.wrong)));
  const safeSkipped = Math.max(0, Math.min(50, Math.round(params.skipped)));
  const safeAnswered = Math.max(0, Math.min(50, safeCorrect + safeWrong));
  const safeScore = Math.max(-200, Math.min(200, Number(params.score.toFixed(2))));
  const safeSecs = Math.max(0, Math.min(7200, Math.round(params.secsTaken)));

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (existingData.status === 'submitted') return;
      await updateDoc(ref, {
        displayName,
        ...(cleanUser ? { username: cleanUser } : {}),
        status: 'submitted',
        answeredCount: safeAnswered,
        score: safeScore,
        correct: safeCorrect,
        wrong: safeWrong,
        skipped: safeSkipped,
        secsTaken: safeSecs,
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        role,
        displayName,
        ...(cleanUser ? { username: cleanUser } : {}),
        status: 'submitted',
        answeredCount: safeAnswered,
        score: safeScore,
        correct: safeCorrect,
        wrong: safeWrong,
        skipped: safeSkipped,
        secsTaken: safeSecs,
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  // Mark room completed once all expected players have submitted
  try {
    const playersSnap = await getDocs(
      query(collection(db, 'challenges', params.room.id, 'players'), limit(5)),
    );
    const submittedCount = playersSnap.docs.filter(
      (d) => (d.data() as Record<string, unknown>).status === 'submitted',
    ).length;
    if (submittedCount >= params.room.maxPlayers && params.room.status !== 'completed') {
      await updateDoc(doc(db, 'challenges', params.room.id), {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal
  }
}

export async function fetchMyChallengeRooms(uid: string): Promise<LiveChallenge[]> {
  if (!uid || !auth.currentUser) return [];
  const path = 'challenges';
  try {
    const q = query(
      collection(db, 'challenges'),
      where('participantUids', 'array-contains', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    const now = Date.now();
    const visible: LiveChallenge[] = [];
    for (const d of snap.docs) {
      const room = mapChallengeDoc(d.id, d.data() as Record<string, unknown>);
      if (room.hiddenByUids.includes(uid)) continue;
      // Auto-clean stale open unused rooms older than 24h created by this user
      const isStaleOpen =
        room.status === 'open' &&
        room.participantUids.length <= 1 &&
        now - room.createdAtMs > OPEN_ROOM_TTL_MS;
      if (isStaleOpen) {
        if (room.creatorUid === uid) {
          void removeOrHideChallengeRoom(room, uid).catch(() => {});
        }
        continue;
      }
      // Hide completed rooms older than 30 days
      if (room.status === 'completed' && now - room.updatedAtMs > COMPLETED_ROOM_TTL_MS) {
        continue;
      }
      visible.push(room);
    }
    return visible.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeChallengeRoom(
  roomId: string,
  onData: (room: LiveChallenge | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const ref = doc(db, 'challenges', roomId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapChallengeDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => {
      if (onError) onError(err);
      else console.error('Challenge room subscribe error:', err);
    },
  );
}

export function subscribeChallengePlayers(
  roomId: string,
  onData: (players: LiveChallengePlayer[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'challenges', roomId, 'players'), limit(5));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapPlayerDoc(d.id, d.data() as Record<string, unknown>),
      );
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else console.error('Challenge players subscribe error:', err);
    },
  );
}

export function rankChallengePlayers(
  players: LiveChallengePlayer[],
): LiveChallengePlayer[] {
  return [...players].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'submitted' ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    if (a.secsTaken !== b.secsTaken) return a.secsTaken - b.secsTaken;
    return b.correct - a.correct;
  });
}

export function resolveChallengeWinner(
  players: LiveChallengePlayer[],
  expectedPlayers = 2,
): {
  state: 'waiting' | 'winner' | 'draw';
  winnerUid?: string;
  reason?: 'score' | 'time';
} {
  const submitted = players.filter((p) => p.status === 'submitted');
  const minNeeded = Math.max(2, Math.min(expectedPlayers, players.length || expectedPlayers));
  if (submitted.length < minNeeded || submitted.length < 2) {
    return { state: 'waiting' };
  }
  const ranked = rankChallengePlayers(submitted);
  const first = ranked[0];
  const second = ranked[1];
  if (first.score > second.score) {
    return { state: 'winner', winnerUid: first.uid, reason: 'score' };
  }
  if (first.secsTaken < second.secsTaken) {
    return { state: 'winner', winnerUid: first.uid, reason: 'time' };
  }
  return { state: 'draw' };
}
