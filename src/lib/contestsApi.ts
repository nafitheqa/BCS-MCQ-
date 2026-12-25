import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  getBangladeshDateKey,
  hashString,
  SET_CODES,
} from './bangladesh';
import { cleanExplanationText } from './parser';
import {
  normalizeUsername,
  sanitizePublicDisplayName,
  validateUsername,
} from './gamification';
import type {
  CertificateVerification,
  Contest,
  ContestAnswerKeyItem,
  ContestAttempt,
  ContestQuestionFull,
  ContestQuestionPublic,
  ContestRegistration,
  ContestResultEntry,
  ContestRollProfile,
  ContestStatus,
  ContestSubmitReason,
  ContestType,
  RegistrationStatus,
  SubmissionStatus,
  SubmittedQuestion,
} from '../types';

function tsToMs(val: unknown): number | undefined {
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return undefined;
}

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// =========================================================================
// Feature 2: User Submitted Questions (max 5/day BST, atomic quota)
// =========================================================================

function mapSubmittedQuestion(id: string, data: Record<string, unknown>): SubmittedQuestion {
  const rawOpts = Array.isArray(data.opts) ? data.opts.map((x) => String(x ?? '')) : [];
  const opts = rawOpts.length === 4 ? rawOpts : [...rawOpts, '', '', '', ''].slice(0, 4);
  const rawStatus = String(data.status || 'pending');
  const status: SubmissionStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
  return {
    id,
    submitterUid: String(data.submitterUid || ''),
    submitterName: sanitizePublicDisplayName(String(data.submitterName || ''), 'শিক্ষার্থী'),
    submitterUsername: String(data.submitterUsername || ''),
    dhakaDate: String(data.dhakaDate || ''),
    cat: String(data.cat || 'সাধারণ'),
    q: String(data.q || ''),
    opts,
    ans: Math.max(0, Math.min(3, Math.floor(Number(data.ans) || 0))),
    exp: typeof data.exp === 'string' ? cleanExplanationText(data.exp) : '',
    source: String(data.source || ''),
    status,
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : undefined,
    approvedAtMs: tsToMs(data.approvedAt),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function fetchApprovedSubmissions(): Promise<SubmittedQuestion[]> {
  const colPath = 'submittedQuestions';
  try {
    const q = query(
      collection(db, 'submittedQuestions'),
      where('status', '==', 'approved'),
      limit(500),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSubmittedQuestion(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.approvedAtMs || b.createdAtMs || 0) - (a.approvedAtMs || a.createdAtMs || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchUserSubmissions(uid: string): Promise<SubmittedQuestion[]> {
  const colPath = 'submittedQuestions';
  try {
    const q = query(
      collection(db, 'submittedQuestions'),
      where('submitterUid', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSubmittedQuestion(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchAdminSubmissions(): Promise<SubmittedQuestion[]> {
  const colPath = 'submittedQuestions';
  try {
    const q = query(
      collection(db, 'submittedQuestions'),
      orderBy('createdAt', 'desc'),
      limit(400),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapSubmittedQuestion(d.id, d.data() as Record<string, unknown>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchTodayQuotaCount(uid: string): Promise<number> {
  const dateKey = getBangladeshDateKey();
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'submissionQuota', dateKey));
    if (!snap.exists()) return 0;
    const count = Number(snap.data()?.count) || 0;
    return Math.max(0, Math.min(5, count));
  } catch {
    return 0;
  }
}

export async function submitUserQuestion(
  user: User,
  username: string,
  input: {
    cat: string;
    q: string;
    opts: [string, string, string, string];
    ans: number;
    exp: string;
    source: string;
  },
): Promise<SubmittedQuestion> {
  const cleanUser = normalizeUsername(username);
  if (!cleanUser || validateUsername(cleanUser)) {
    throw new Error('প্রশ্ন জমা দিতে আগে প্রোফাইল থেকে একটি @username সেট করুন।');
  }
  const cat = input.cat.trim().slice(0, 120);
  const qText = input.q.trim().slice(0, 2000);
  const opts = input.opts.map((o) => o.trim().slice(0, 400));
  const exp = input.exp.trim().slice(0, 4000);
  const source = input.source.trim().slice(0, 300);
  const ans = Math.max(0, Math.min(3, Math.floor(Number(input.ans) || 0)));

  if (!cat) throw new Error('বিষয় (Subject) নির্বাচন করুন।');
  if (qText.length < 5) throw new Error('প্রশ্নটি কমপক্ষে ৫ অক্ষরের হতে হবে।');
  if (opts.some((o) => !o)) throw new Error('৪টি অপশনই পূরণ করা বাধ্যতামূলক।');
  if (source.length < 2) throw new Error('প্রশ্নের উৎস (Source) লিখুন।');

  const dateKey = getBangladeshDateKey();
  const quotaRef = doc(db, 'users', user.uid, 'submissionQuota', dateKey);
  const subId = makeSafeId('sub');
  const subRef = doc(db, 'submittedQuestions', subId);
  const safeName = sanitizePublicDisplayName(
    user.displayName || cleanUser,
    'শিক্ষার্থী',
  ).slice(0, 80);

  try {
    const quotaSnap = await getDoc(quotaRef);
    const currentCount = quotaSnap.exists() ? Number(quotaSnap.data()?.count) || 0 : 0;
    if (currentCount >= 5) {
      throw new Error('আজকের সর্বোচ্চ ৫টি প্রশ্ন জমার সীমা শেষ হয়েছে। আগামীকাল (বাংলাদেশ সময়) আবার জমা দিতে পারবেন।');
    }

    const batch = writeBatch(db);
    if (quotaSnap.exists()) {
      batch.update(quotaRef, {
        count: currentCount + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(quotaRef, {
        count: 1,
        dateKey,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(subRef, {
      submitterUid: user.uid,
      submitterName: safeName,
      submitterUsername: cleanUser,
      dhakaDate: dateKey,
      cat,
      q: qText,
      opts,
      ans,
      exp,
      source,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: subId,
      submitterUid: user.uid,
      submitterName: safeName,
      submitterUsername: cleanUser,
      dhakaDate: dateKey,
      cat,
      q: qText,
      opts,
      ans,
      exp,
      source,
      status: 'pending',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('আজকের সর্বোচ্চ')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `submittedQuestions/${subId}`);
  }
}

export async function updateSubmittedQuestionAdmin(
  subId: string,
  patch: {
    cat: string;
    q: string;
    opts: string[];
    ans: number;
    exp: string;
    source: string;
    status: SubmissionStatus;
    adminNote?: string;
  },
): Promise<void> {
  const path = `submittedQuestions/${subId}`;
  const cleanOpts = patch.opts.slice(0, 4).map((o) => o.trim().slice(0, 400));
  if (cleanOpts.length !== 4 || cleanOpts.some((o) => !o)) {
    throw new Error('৪টি অপশনই পূরণ থাকতে হবে।');
  }
  const payload: Record<string, unknown> = {
    cat: patch.cat.trim().slice(0, 120),
    q: patch.q.trim().slice(0, 2000),
    opts: cleanOpts,
    ans: Math.max(0, Math.min(3, Math.floor(Number(patch.ans) || 0))),
    exp: patch.exp.trim().slice(0, 4000),
    source: patch.source.trim().slice(0, 300),
    status: patch.status,
    adminNote: (patch.adminNote || '').trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  };
  if (patch.status === 'approved') {
    payload.approvedAt = serverTimestamp();
  } else {
    payload.approvedAt = deleteField();
  }
  try {
    await updateDoc(doc(db, 'submittedQuestions', subId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSubmittedQuestionAdmin(subId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'submittedQuestions', subId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `submittedQuestions/${subId}`);
  }
}

// =========================================================================
// Feature 3: Contest CRUD & Secret/Bank Question Mixing
// =========================================================================

function mapContest(id: string, data: Record<string, unknown>): Contest {
  const rawType = String(data.type || 'weekly');
  const type: ContestType =
    rawType === 'monthly' || rawType === 'special' || rawType === 'model'
      ? rawType
      : 'weekly';
  const rawStatus = String(data.status || 'draft');
  const status: ContestStatus =
    rawStatus === 'published' || rawStatus === 'trashed' ? rawStatus : 'draft';
  const trashedFromStatus: 'draft' | 'published' | undefined =
    data.trashedFromStatus === 'published'
      ? 'published'
      : data.trashedFromStatus === 'draft'
        ? 'draft'
        : undefined;
  const qCount: 30 | 50 = Number(data.questionCount) === 50 ? 50 : 30;
  return {
    id,
    title: String(data.title || 'প্রতিযোগিতা'),
    description: typeof data.description === 'string' ? data.description : '',
    type,
    status,
    trashedFromStatus,
    trashedAtMs: tsToMs(data.trashedAt),
    questionCount: qCount,
    durationMinutes:
      typeof data.durationMinutes === 'number' && data.durationMinutes > 0
        ? Math.min(240, Math.round(data.durationMinutes))
        : undefined,
    marksPerQuestion: Number(data.marksPerQuestion) || 1,
    negativeMark: Math.max(0, Number(data.negativeMark) || 0),
    startAtMs: tsToMs(data.startAt) || 0,
    endAtMs: tsToMs(data.endAt) || 0,
    resultAtMs: tsToMs(data.resultAt) || 0,
    regDeadlineMs: tsToMs(data.regDeadline) || 0,
    resultsPublished: Boolean(data.resultsPublished),
    resultsPublishedAtMs: tsToMs(data.resultsPublishedAt),
    paperPublished: Boolean(data.paperPublished),
    paperPublishedAtMs: tsToMs(data.paperPublishedAt),
    autoRepeatWeekly: Boolean(data.autoRepeatWeekly),
    secretCount: Math.max(0, Number(data.secretCount) || 0),
    bankCount: Math.max(0, Number(data.bankCount) || 0),
    copiedFromId: typeof data.copiedFromId === 'string' ? data.copiedFromId : undefined,
    nextRepeatCreated: Boolean(data.nextRepeatCreated),
    createdBy: String(data.createdBy || ''),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function fetchContests(includeDrafts: boolean): Promise<Contest[]> {
  const colPath = 'contests';
  try {
    const q = includeDrafts
      ? query(collection(db, 'contests'), orderBy('startAt', 'desc'), limit(100))
      : query(
          collection(db, 'contests'),
          where('status', '==', 'published'),
          limit(100),
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapContest(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.startAtMs - a.startAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export interface SaveContestInput {
  id?: string;
  title: string;
  description?: string;
  type: ContestType;
  status: ContestStatus;
  questionCount: 30 | 50;
  durationMinutes?: number;
  marksPerQuestion: number;
  negativeMark: number;
  startAtMs: number;
  endAtMs: number;
  resultAtMs: number;
  regDeadlineMs: number;
  autoRepeatWeekly: boolean;
  questions: ContestQuestionFull[];
  copiedFromId?: string;
  resultsPublished?: boolean;
  paperPublished?: boolean;
}

export async function saveContestDraftOrPublish(
  adminUid: string,
  input: SaveContestInput,
  isExisting: boolean,
  isStartedLocked = false,
): Promise<Contest> {
  const id = input.id || makeSafeId('cnt');
  const title = input.title.trim().slice(0, 150);
  if (title.length < 2) throw new Error('প্রতিযোগিতার নাম কমপক্ষে ২ অক্ষরের হতে হবে।');
  if (input.endAtMs <= input.startAtMs) {
    throw new Error('শেষের সময় অবশ্যই শুরুর সময়ের পরে হতে হবে।');
  }
  if (!isStartedLocked && input.questions.length !== input.questionCount) {
    throw new Error(`ঠিক ${input.questionCount}টি প্রশ্ন নির্বাচন করতে হবে (বর্তমানে ${input.questions.length}টি)।`);
  }

  const secretCount = input.questions.filter((q) => q.origin === 'secret').length;
  const bankCount = input.questions.length - secretCount;

  const contestRef = doc(db, 'contests', id);
  const path = `contests/${id}`;

  try {
    const batch = writeBatch(db);
    const basePayload: Record<string, unknown> = {
      title,
      description: (input.description || '').trim().slice(0, 1000),
      type: input.type,
      status: input.status,
      questionCount: input.questionCount,
      ...(typeof input.durationMinutes === 'number' && Number.isFinite(input.durationMinutes) && input.durationMinutes >= 1
        ? { durationMinutes: Math.min(240, Math.round(input.durationMinutes)) }
        : {}),
      marksPerQuestion: Math.max(0.25, Math.min(10, Number(input.marksPerQuestion) || 1)),
      negativeMark: Math.max(0, Math.min(5, Number(input.negativeMark) || 0)),
      startAt: Timestamp.fromMillis(input.startAtMs),
      endAt: Timestamp.fromMillis(input.endAtMs),
      resultAt: Timestamp.fromMillis(input.resultAtMs),
      regDeadline: Timestamp.fromMillis(input.regDeadlineMs),
      resultsPublished: Boolean(input.resultsPublished),
      paperPublished: Boolean(input.paperPublished),
      autoRepeatWeekly: Boolean(input.autoRepeatWeekly),
      secretCount,
      bankCount,
      updatedAt: serverTimestamp(),
    };

    if (isExisting) {
      batch.update(contestRef, basePayload);
    } else {
      if (input.copiedFromId) {
        basePayload.copiedFromId = input.copiedFromId;
      }
      batch.set(contestRef, {
        ...basePayload,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
      });
    }

    if (!isStartedLocked) {
      const normalizedFull: ContestQuestionFull[] = input.questions.map((item, idx) => ({
        idx,
        cat: String(item.cat || 'সাধারণ').trim().slice(0, 120),
        q: String(item.q || '').trim().slice(0, 2000),
        opts: (item.opts || []).slice(0, 4).map((o) => String(o ?? '').trim().slice(0, 400)),
        ans: Math.max(0, Math.min(3, Math.floor(Number(item.ans) || 0))),
        exp: String(item.exp || '').trim().slice(0, 4000),
        origin: item.origin === 'secret' ? 'secret' : 'bank',
      }));

      const publicItems: ContestQuestionPublic[] = normalizedFull.map((item) => ({
        idx: item.idx,
        cat: item.cat,
        q: item.q,
        opts: item.opts,
      }));

      const answerKeyItems: ContestAnswerKeyItem[] = normalizedFull.map((item) => ({
        idx: item.idx,
        ans: item.ans,
        exp: item.exp,
      }));

      batch.set(doc(db, 'contests', id, 'examBundle', 'questions'), {
        items: publicItems,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'contests', id, 'paper', 'full'), {
        items: normalizedFull,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'contests', id, 'answerKey', 'key'), {
        items: answerKeyItems,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    return {
      id,
      title,
      description: (input.description || '').trim(),
      type: input.type,
      status: input.status,
      questionCount: input.questionCount,
      ...(typeof basePayload.durationMinutes === 'number' ? { durationMinutes: Number(basePayload.durationMinutes) } : {}),
      marksPerQuestion: Number(basePayload.marksPerQuestion),
      negativeMark: Number(basePayload.negativeMark),
      startAtMs: input.startAtMs,
      endAtMs: input.endAtMs,
      resultAtMs: input.resultAtMs,
      regDeadlineMs: input.regDeadlineMs,
      resultsPublished: Boolean(input.resultsPublished),
      paperPublished: Boolean(input.paperPublished),
      autoRepeatWeekly: Boolean(input.autoRepeatWeekly),
      secretCount,
      bankCount,
      copiedFromId: input.copiedFromId,
      createdBy: adminUid,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchContestPaperAdmin(
  contestId: string,
): Promise<ContestQuestionFull[]> {
  try {
    const snap = await getDoc(doc(db, 'contests', contestId, 'paper', 'full'));
    if (!snap.exists()) return [];
    const items = snap.data()?.items;
    return Array.isArray(items) ? (items as ContestQuestionFull[]) : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `contests/${contestId}/paper/full`);
  }
}

export async function fetchContestExamBundle(
  contestId: string,
): Promise<ContestQuestionPublic[]> {
  try {
    const snap = await getDoc(doc(db, 'contests', contestId, 'examBundle', 'questions'));
    if (!snap.exists()) return [];
    const items = snap.data()?.items;
    return Array.isArray(items) ? (items as ContestQuestionPublic[]) : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `contests/${contestId}/examBundle/questions`);
  }
}

export async function fetchContestAnswerKey(
  contestId: string,
): Promise<ContestAnswerKeyItem[]> {
  try {
    const snap = await getDoc(doc(db, 'contests', contestId, 'answerKey', 'key'));
    if (!snap.exists()) return [];
    const items = snap.data()?.items;
    return Array.isArray(items) ? (items as ContestAnswerKeyItem[]) : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `contests/${contestId}/answerKey/key`);
  }
}

/**
 * Builds the canonical shareable URL for a specific contest.
 */
export function buildContestShareUrl(contestId: string): string {
  const safeId = encodeURIComponent(contestId.trim());
  return `https://proggachorcha.github.io/BCS-MCQ-/?contest=${safeId}`;
}

/**
 * Fetches and merges the public exam questions + published answer key
 * into ContestQuestionFull[] for post-result review & A4 PDF/PNG downloads.
 * Does NOT touch the admin-only /paper/full document.
 */
export async function fetchPublishedContestPaper(
  contestId: string,
): Promise<ContestQuestionFull[]> {
  const [questions, answerKey] = await Promise.all([
    fetchContestExamBundle(contestId),
    fetchContestAnswerKey(contestId),
  ]);
  const keyMap = new Map<number, ContestAnswerKeyItem>();
  answerKey.forEach((k) => keyMap.set(k.idx, k));
  return questions
    .slice()
    .sort((a, b) => a.idx - b.idx)
    .map((q) => {
      const k = keyMap.get(q.idx);
      return {
        ...q,
        ans: k ? k.ans : 0,
        exp: k ? cleanExplanationText(k.exp) : '',
        origin: 'bank',
      };
    });
}

export async function copyContestAsDraft(
  adminUid: string,
  source: Contest,
  shiftDays = 7,
  newTitle?: string,
): Promise<Contest> {
  const fullPaper = await fetchContestPaperAdmin(source.id);
  const delta = shiftDays * 24 * 60 * 60 * 1000;
  return saveContestDraftOrPublish(
    adminUid,
    {
      title: newTitle || source.title,
      description: source.description,
      type: source.type,
      status: 'draft',
      questionCount: source.questionCount,
      durationMinutes: source.durationMinutes,
      marksPerQuestion: source.marksPerQuestion,
      negativeMark: source.negativeMark,
      startAtMs: source.startAtMs + delta,
      endAtMs: source.endAtMs + delta,
      resultAtMs: source.resultAtMs + delta,
      regDeadlineMs: source.regDeadlineMs + delta,
      autoRepeatWeekly: source.autoRepeatWeekly,
      questions: fullPaper,
      copiedFromId: source.id,
      resultsPublished: false,
      paperPublished: false,
    },
    false,
    false,
  );
}

export async function markContestRepeatCreatedAdmin(contestId: string): Promise<void> {
  await updateDoc(doc(db, 'contests', contestId), {
    nextRepeatCreated: true,
    updatedAt: serverTimestamp(),
  });
}

export async function updateContestDeadlineAdmin(
  contestId: string,
  regDeadlineMs: number,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contests', contestId), {
      regDeadline: Timestamp.fromMillis(regDeadlineMs),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contests/${contestId}`);
  }
}

export async function trashContestAdmin(contest: Contest): Promise<void> {
  const prevStatus: 'draft' | 'published' =
    contest.status === 'published' ? 'published' : 'draft';
  try {
    await updateDoc(doc(db, 'contests', contest.id), {
      status: 'trashed',
      trashedFromStatus: prevStatus,
      trashedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contests/${contest.id}`);
  }
}

export async function restoreContestAdmin(contest: Contest): Promise<'draft' | 'published'> {
  const targetStatus: 'draft' | 'published' =
    contest.trashedFromStatus === 'published' ? 'published' : 'draft';
  try {
    await updateDoc(doc(db, 'contests', contest.id), {
      status: targetStatus,
      trashedFromStatus: deleteField(),
      trashedAt: deleteField(),
      updatedAt: serverTimestamp(),
    });
    return targetStatus;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contests/${contest.id}`);
  }
}

export async function deleteContestAdmin(contestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contests', contestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contests/${contestId}`);
  }
}

// =========================================================================
// Feature 4: Permanent 6-digit Roll & Contest Registration
// =========================================================================

function mapRollProfile(data: Record<string, unknown>): ContestRollProfile {
  return {
    uid: String(data.uid || ''),
    fullName: String(data.fullName || ''),
    username: typeof data.username === 'string' ? data.username : undefined,
    roll: String(data.roll || ''),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function fetchUserContestProfile(
  uid: string,
): Promise<ContestRollProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'contestProfile', 'main'));
    if (!snap.exists()) return null;
    return mapRollProfile(snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

function randomSixDigitRoll(): string {
  return String(100000 + Math.floor(Math.random() * 900000));
}

export async function getOrAssignPermanentRoll(
  uid: string,
  fullName: string,
  username?: string,
): Promise<ContestRollProfile> {
  const cleanName = sanitizePublicDisplayName(fullName, '').slice(0, 100);
  if (cleanName.length < 2) {
    throw new Error('পূর্ণ নাম কমপক্ষে ২ অক্ষরের হতে হবে।');
  }
  const cleanUsername =
    username && !validateUsername(username) ? normalizeUsername(username) : undefined;

  const profileRef = doc(db, 'users', uid, 'contestProfile', 'main');
  const existing = await getDoc(profileRef);
  if (existing.exists()) {
    const data = existing.data() as Record<string, unknown>;
    const existingRoll = String(data.roll || '');
    const patch: Record<string, unknown> = {
      fullName: cleanName,
      updatedAt: serverTimestamp(),
    };
    if (cleanUsername) patch.username = cleanUsername;
    await updateDoc(profileRef, patch).catch(() => {
      // Non-fatal if unchanged
    });
    return {
      uid,
      fullName: cleanName,
      username: cleanUsername || (typeof data.username === 'string' ? data.username : undefined),
      roll: existingRoll,
      createdAtMs: tsToMs(data.createdAt),
      updatedAtMs: Date.now(),
    };
  }

  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = randomSixDigitRoll();
    const rollRef = doc(db, 'rollRegistry', candidate);
    const taken = await getDoc(rollRef);
    if (taken.exists()) continue;

    try {
      const batch = writeBatch(db);
      batch.set(rollRef, {
        uid,
        createdAt: serverTimestamp(),
      });
      const payload: Record<string, unknown> = {
        uid,
        fullName: cleanName,
        roll: candidate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanUsername) payload.username = cleanUsername;
      batch.set(profileRef, payload);
      await batch.commit();
      return {
        uid,
        fullName: cleanName,
        username: cleanUsername,
        roll: candidate,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    } catch {
      // Collision race; retry with another 6-digit number
    }
  }
  throw new Error('স্থায়ী রোল নম্বর তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
}

function mapRegistration(
  contestId: string,
  uid: string,
  data: Record<string, unknown>,
): ContestRegistration {
  const rawStatus = String(data.status || 'pending');
  const status: RegistrationStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
  return {
    uid: String(data.uid || uid),
    contestId: String(data.contestId || contestId),
    fullName: String(data.fullName || ''),
    username: typeof data.username === 'string' ? data.username : undefined,
    roll: String(data.roll || ''),
    status,
    addedByAdmin: Boolean(data.addedByAdmin),
    registeredAtMs: tsToMs(data.registeredAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function fetchMyRegistration(
  contestId: string,
  uid: string,
): Promise<ContestRegistration | null> {
  try {
    const snap = await getDoc(doc(db, 'contests', contestId, 'registrations', uid));
    if (!snap.exists()) return null;
    return mapRegistration(contestId, uid, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function registerForContest(
  user: User,
  contestId: string,
  fullName: string,
  username?: string,
): Promise<ContestRegistration> {
  const profile = await getOrAssignPermanentRoll(user.uid, fullName, username);
  const regRef = doc(db, 'contests', contestId, 'registrations', user.uid);
  const payload: Record<string, unknown> = {
    uid: user.uid,
    contestId,
    fullName: profile.fullName,
    roll: profile.roll,
    status: 'pending',
    addedByAdmin: false,
    registeredAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (profile.username) payload.username = profile.username;

  try {
    await setDoc(regRef, payload);
    return {
      uid: user.uid,
      contestId,
      fullName: profile.fullName,
      username: profile.username,
      roll: profile.roll,
      status: 'pending',
      addedByAdmin: false,
      registeredAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contests/${contestId}/registrations/${user.uid}`);
  }
}

export async function fetchContestRegistrationsAdmin(
  contestId: string,
): Promise<ContestRegistration[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'contests', contestId, 'registrations'), limit(500)),
    );
    return snap.docs
      .map((d) => mapRegistration(contestId, d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.roll.localeCompare(b.roll));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `contests/${contestId}/registrations`);
  }
}

export async function updateRegistrationStatusAdmin(
  contestId: string,
  uid: string,
  status: RegistrationStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contests', contestId, 'registrations', uid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contests/${contestId}/registrations/${uid}`);
  }
}

export async function addLateRegistrationAdmin(
  contestId: string,
  targetUid: string,
  fullName: string,
  username?: string,
): Promise<ContestRegistration> {
  const safeUid = targetUid.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUid) throw new Error('সঠিক ইউজার নির্বাচন করুন।');
  const profile = await getOrAssignPermanentRoll(safeUid, fullName, username);
  const regRef = doc(db, 'contests', contestId, 'registrations', safeUid);
  const payload: Record<string, unknown> = {
    uid: safeUid,
    contestId,
    fullName: profile.fullName,
    roll: profile.roll,
    status: 'approved',
    addedByAdmin: true,
    registeredAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (profile.username) payload.username = profile.username;

  try {
    await setDoc(regRef, payload);
    return {
      uid: safeUid,
      contestId,
      fullName: profile.fullName,
      username: profile.username,
      roll: profile.roll,
      status: 'approved',
      addedByAdmin: true,
      registeredAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contests/${contestId}/registrations/${safeUid}`);
  }
}

// =========================================================================
// Feature 5: Live Contest Attempts (instant save, warn/auto-submit, retry)
// =========================================================================

function mapAttempt(
  contestId: string,
  uid: string,
  data: Record<string, unknown>,
): ContestAttempt {
  const rawAns = data.answers && typeof data.answers === 'object' ? (data.answers as Record<string, unknown>) : {};
  const answers: Record<string, number> = {};
  Object.entries(rawAns).forEach(([k, v]) => {
    const num = Number(v);
    if (Number.isInteger(num) && num >= 0 && num <= 5) {
      answers[k] = num;
    }
  });
  const reason = data.submitReason;
  const submitReason: ContestSubmitReason | undefined =
    reason === 'manual' || reason === 'auto_timeout' || reason === 'auto_tab_leave'
      ? reason
      : undefined;
  return {
    uid: String(data.uid || uid),
    contestId: String(data.contestId || contestId),
    roll: String(data.roll || ''),
    fullName: String(data.fullName || ''),
    username: typeof data.username === 'string' ? data.username : undefined,
    setCode: String(data.setCode || 'ক'),
    answers,
    agreedToRules: Boolean(data.agreedToRules),
    status: data.status === 'submitted' ? 'submitted' : 'in_progress',
    tabWarnings: Math.max(0, Number(data.tabWarnings) || 0),
    submitReason,
    retryCount: Math.max(0, Number(data.retryCount) || 0),
    lastRetryNote: typeof data.lastRetryNote === 'string' ? data.lastRetryNote : undefined,
    startedAtMs: tsToMs(data.startedAt),
    submittedAtMs: tsToMs(data.submittedAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function fetchMyAttempt(
  contestId: string,
  uid: string,
): Promise<ContestAttempt | null> {
  try {
    const snap = await getDoc(doc(db, 'contests', contestId, 'attempts', uid));
    if (!snap.exists()) return null;
    return mapAttempt(contestId, uid, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function fetchContestAttemptsAdmin(
  contestId: string,
): Promise<ContestAttempt[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'contests', contestId, 'attempts'), limit(500)),
    );
    return snap.docs.map((d) =>
      mapAttempt(contestId, d.id, d.data() as Record<string, unknown>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `contests/${contestId}/attempts`);
  }
}

export async function startContestAttempt(
  contestId: string,
  reg: ContestRegistration,
): Promise<ContestAttempt> {
  const existing = await fetchMyAttempt(contestId, reg.uid);
  if (existing) return existing;

  const setCode = SET_CODES[hashString(`${contestId}:${reg.uid}`) % 4];
  const ref = doc(db, 'contests', contestId, 'attempts', reg.uid);
  const payload: Record<string, unknown> = {
    uid: reg.uid,
    contestId,
    roll: reg.roll,
    fullName: reg.fullName,
    setCode,
    answers: {},
    agreedToRules: true,
    status: 'in_progress',
    tabWarnings: 0,
    retryCount: 0,
    startedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (reg.username) payload.username = reg.username;

  try {
    await setDoc(ref, payload);
    return {
      uid: reg.uid,
      contestId,
      roll: reg.roll,
      fullName: reg.fullName,
      username: reg.username,
      setCode,
      answers: {},
      agreedToRules: true,
      status: 'in_progress',
      tabWarnings: 0,
      retryCount: 0,
      startedAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contests/${contestId}/attempts/${reg.uid}`);
  }
}

export async function saveContestAnswerInstant(
  contestId: string,
  uid: string,
  answers: Record<string, number>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contests', contestId, 'attempts', uid), {
      answers,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contests/${contestId}/attempts/${uid}`);
  }
}

export async function recordTabWarning(
  contestId: string,
  uid: string,
  nextWarnings: number,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contests', contestId, 'attempts', uid), {
      tabWarnings: Math.min(5, Math.max(1, nextWarnings)),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Best-effort warning persistence
  }
}

export async function submitContestAttempt(
  contestId: string,
  uid: string,
  answers: Record<string, number>,
  reason: ContestSubmitReason,
  tabWarnings: number,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contests', contestId, 'attempts', uid), {
      answers,
      status: 'submitted',
      tabWarnings: Math.min(5, Math.max(0, tabWarnings)),
      submitReason: reason,
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contests/${contestId}/attempts/${uid}`);
  }
}

export async function grantAttemptRetryAdmin(
  contestId: string,
  uid: string,
  currentRetryCount: number,
  note: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contests', contestId, 'attempts', uid), {
      answers: {},
      status: 'in_progress',
      tabWarnings: 0,
      submitReason: deleteField(),
      submittedAt: deleteField(),
      retryCount: Math.min(20, (currentRetryCount || 0) + 1),
      lastRetryNote: note.trim().slice(0, 300) || 'Admin retry granted',
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contests/${contestId}/attempts/${uid}`);
  }
}

// =========================================================================
// Feature 6 & 8: Result Computation, Publish & Certificate Verification
// =========================================================================

function mapResult(
  contestId: string,
  uid: string,
  data: Record<string, unknown>,
): ContestResultEntry {
  return {
    uid: String(data.uid || uid),
    contestId: String(data.contestId || contestId),
    roll: String(data.roll || ''),
    fullName: String(data.fullName || ''),
    username: typeof data.username === 'string' ? data.username : undefined,
    setCode: String(data.setCode || 'ক'),
    score: Number(data.score) || 0,
    fullMarks: Number(data.fullMarks) || 0,
    correct: Number(data.correct) || 0,
    wrong: Number(data.wrong) || 0,
    skipped: Number(data.skipped) || 0,
    secsTaken: Number(data.secsTaken) || 0,
    rank: Number(data.rank) || 1,
    certSerial: String(data.certSerial || ''),
    submittedAtMs: tsToMs(data.submittedAt),
    publishedAtMs: tsToMs(data.publishedAt),
  };
}

export async function computeAndPublishResultsAdmin(
  contest: Contest,
  publishNow: boolean,
): Promise<ContestResultEntry[]> {
  const [paper, attempts] = await Promise.all([
    fetchContestPaperAdmin(contest.id),
    fetchContestAttemptsAdmin(contest.id),
  ]);
  if (paper.length === 0) {
    throw new Error('প্রশ্নপত্র পাওয়া যায়নি।');
  }

  const fullMarks = Number((contest.questionCount * contest.marksPerQuestion).toFixed(2));
  const rawEntries = attempts.map((att) => {
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    paper.forEach((item) => {
      const picked = att.answers[String(item.idx)];
      if (picked === undefined || picked === null) {
        skipped++;
      } else if (picked === item.ans) {
        correct++;
      } else {
        wrong++;
      }
    });
    const rawScore = correct * contest.marksPerQuestion - wrong * contest.negativeMark;
    const score = Number(rawScore.toFixed(2));
    const endRef = att.submittedAtMs || contest.endAtMs;
    const secsTaken =
      att.startedAtMs && endRef > att.startedAtMs
        ? Math.min(86400, Math.round((endRef - att.startedAtMs) / 1000))
        : 0;
    return {
      att,
      score,
      correct,
      wrong,
      skipped,
      secsTaken,
    };
  });

  // Sort: highest score -> fewer wrong -> faster time -> earlier roll
  rawEntries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.wrong !== b.wrong) return a.wrong - b.wrong;
    if (a.secsTaken !== b.secsTaken) return a.secsTaken - b.secsTaken;
    return a.att.roll.localeCompare(b.att.roll);
  });

  const codePrefix = contest.id.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase();
  const year = new Date(contest.startAtMs || Date.now()).getUTCFullYear();

  const results: ContestResultEntry[] = rawEntries.map((item, index) => {
    const rank = index + 1;
    const certSerial = `PGC-${year}-${codePrefix}-${item.att.roll}`;
    return {
      uid: item.att.uid,
      contestId: contest.id,
      roll: item.att.roll,
      fullName: item.att.fullName,
      username: item.att.username,
      setCode: item.att.setCode,
      score: item.score,
      fullMarks,
      correct: item.correct,
      wrong: item.wrong,
      skipped: item.skipped,
      secsTaken: item.secsTaken,
      rank,
      certSerial,
      submittedAtMs: item.att.submittedAtMs,
      publishedAtMs: Date.now(),
    };
  });

  // Write results & public certificate verification docs in chunks of 180 (2 writes each)
  const chunkSize = 180;
  for (let i = 0; i < results.length; i += chunkSize) {
    const batch = writeBatch(db);
    results.slice(i, i + chunkSize).forEach((entry) => {
      const resRef = doc(db, 'contests', contest.id, 'results', entry.uid);
      const resPayload: Record<string, unknown> = {
        uid: entry.uid,
        contestId: entry.contestId,
        roll: entry.roll,
        fullName: entry.fullName,
        setCode: entry.setCode,
        score: entry.score,
        fullMarks: entry.fullMarks,
        correct: entry.correct,
        wrong: entry.wrong,
        skipped: entry.skipped,
        secsTaken: entry.secsTaken,
        rank: entry.rank,
        certSerial: entry.certSerial,
        publishedAt: serverTimestamp(),
      };
      if (entry.username) resPayload.username = entry.username;
      if (entry.submittedAtMs) resPayload.submittedAt = Timestamp.fromMillis(entry.submittedAtMs);
      batch.set(resRef, resPayload);

      // Strictly minimal public QR verification payload: name, contestTitle, rank, serial, issuedDate ONLY
      const certId = `${contest.id}-${entry.roll}`;
      batch.set(doc(db, 'certificateVerifications', certId), {
        name: entry.fullName,
        contestTitle: contest.title,
        rank: entry.rank,
        serial: entry.certSerial,
        issuedDate: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  if (publishNow) {
    await updateDoc(doc(db, 'contests', contest.id), {
      resultsPublished: true,
      resultsPublishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  return results;
}

/**
 * Lets the verified owner admin explicitly show/hide the printable Question Paper
 * & Answer Key for everyone. Locked (false) by default on all contests.
 */
export async function setContestPaperPublishedAdmin(
  contestId: string,
  published: boolean,
): Promise<void> {
  const path = `contests/${contestId}`;
  try {
    const payload: Record<string, unknown> = {
      paperPublished: Boolean(published),
      updatedAt: serverTimestamp(),
    };
    if (published) {
      payload.paperPublishedAt = serverTimestamp();
    }
    await updateDoc(doc(db, 'contests', contestId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const autoPublishInFlight = new Set<string>();

/**
 * Client-side auto-publish helper run whenever the verified owner admin is online.
 * Computes scores/ranks, writes merit list results & public QR certificate verification
 * docs, and flips resultsPublished=true for any contest whose resultAtMs has arrived.
 */
export async function autoPublishDueContestsIfAdmin(
  knownContests?: Contest[],
): Promise<string[]> {
  const list = knownContests && knownContests.length > 0 ? knownContests : await fetchContests(true);
  const now = Date.now();
  const publishedTitles: string[] = [];

  for (const c of list) {
    if (
      c.status !== 'published' ||
      c.resultsPublished ||
      !c.resultAtMs ||
      now < c.resultAtMs ||
      autoPublishInFlight.has(c.id)
    ) {
      continue;
    }
    autoPublishInFlight.add(c.id);
    try {
      await computeAndPublishResultsAdmin(c, true);
      publishedTitles.push(c.title);
    } catch {
      // Keep non-fatal; will retry on next check if transient
    } finally {
      autoPublishInFlight.delete(c.id);
    }
  }
  return publishedTitles;
}

export async function fetchContestResults(
  contestId: string,
): Promise<ContestResultEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'contests', contestId, 'results'), limit(500)),
    );
    return snap.docs
      .map((d) => mapResult(contestId, d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.rank - b.rank);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `contests/${contestId}/results`);
  }
}

export async function fetchCertificateVerification(
  certId: string,
): Promise<CertificateVerification | null> {
  const safeId = (certId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  try {
    const snap = await getDoc(doc(db, 'certificateVerifications', safeId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      id: snap.id,
      name: String(data.name || ''),
      contestTitle: String(data.contestTitle || ''),
      rank: Number(data.rank) || 1,
      serial: String(data.serial || ''),
      issuedDateMs: tsToMs(data.issuedDate),
    };
  } catch {
    return null;
  }
}
