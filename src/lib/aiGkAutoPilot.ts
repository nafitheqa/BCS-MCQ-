import { getBangladeshDateKey } from './bangladesh';
import { auth, isOwnerAdmin } from './firebase';
import type { Question } from '../types';

export const AI_GK_QUEUE_STORAGE_KEY = 'prg_ai_gk_confirmation_v1';
export const AI_GK_UPDATED_EVENT = 'prg-ai-gk-updated';

const AUTO_AUDIT_BATCH_SIZE = 25;
const AUTO_RECHECK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // Re-audit a question after 7 days
const AUTO_SWEEP_COOLDOWN_MS = 4 * 60 * 60 * 1000; // Avoid re-triggering auto-sweep within 4 hours

export interface AiSourceLink {
  url: string;
  title?: string;
}

export interface AiUpdateProposal {
  id: string;
  origCat: string;
  origQ: string;
  origOpts: string[];
  origAns: number;
  origExp: string;
  reason: string;
  updatedCat: string;
  updatedQuestion: string;
  updatedOpts: string[];
  updatedAns: number;
  updatedExp: string;
  sources: AiSourceLink[];
  detectedAtMs: number;
}

export interface AiNewQuestionProposal {
  draftId: string;
  cat: string;
  q: string;
  opts: string[];
  ans: number;
  exp: string;
  sources: AiSourceLink[];
  generatedAtMs: number;
}

export interface AiGkQueueState {
  autoEnabled: boolean;
  updates: AiUpdateProposal[];
  newQuestions: AiNewQuestionProposal[];
  checkedAtById: Record<string, number>;
  lastAuditAt?: number;
  lastGeneratedDay?: string;
  lastAutoSweepAt?: number;
  lastSummary?: string;
  lastError?: string;
}

export interface AiGkLiveProgress {
  running: boolean;
  phase: 'idle' | 'auditing' | 'generating';
  message: string;
}

const TIME_SENSITIVE_RE =
  /(সাম্প্রতিক|বর্তমান|সর্বশেষ|বাজেট|পুরস্কার|নোবেল|অস্কার|নির্বাচন|সূচক|জিডিপি|অর্থনৈতিক\s*সমীক্ষা|প্রধানমন্ত্রী|রাষ্ট্রপতি|গভর্নর|মহাপরিচালক|মহাসচিব|প্রধান\s*বিচারপতি|চেয়ারম্যান|অধিনায়ক|চ্যাম্পিয়ন|২০২[৩-৯]|২০৩[0-9]|সম্মেলন|সদস্য\s*দেশ|রাজধানী|মুদ্রা)/i;

const GK_CATEGORY_RE =
  /(সাম্প্রতিক|সাধারণ\s*জ্ঞান|বাংলাদেশ|আন্তর্জাতিক|ভূগোল|পরিবেশ|অর্থনীতি|gk|affairs|bangladesh|international|current)/i;

const AUTO_FOCUS_ROTATION = [
  'বাংলাদেশ ও আন্তর্জাতিক সর্বশেষ সাম্প্রতিক সাধারণ জ্ঞান, নতুন নিয়োগ ও পুরস্কার',
  'বাংলাদেশ অর্থনীতি, বাজেট, জিডিপি ও বৈশ্বিক সূচক',
  'সাম্প্রতিক ক্রীড়া, আন্তর্জাতিক সম্মেলন, চুক্তি ও গুরুত্বপূর্ণ অর্জন',
];

function emptyState(): AiGkQueueState {
  return {
    autoEnabled: true,
    updates: [],
    newQuestions: [],
    checkedAtById: {},
  };
}

export function loadAiGkQueueState(): AiGkQueueState {
  try {
    const raw = localStorage.getItem(AI_GK_QUEUE_STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<AiGkQueueState>;
    const now = Date.now();
    const cleanedChecked: Record<string, number> = {};
    if (parsed.checkedAtById && typeof parsed.checkedAtById === 'object') {
      for (const [id, ts] of Object.entries(parsed.checkedAtById)) {
        if (typeof ts === 'number' && now - ts < AUTO_RECHECK_TTL_MS) {
          cleanedChecked[id] = ts;
        }
      }
    }
    return {
      autoEnabled: parsed.autoEnabled !== false,
      updates: Array.isArray(parsed.updates) ? parsed.updates : [],
      newQuestions: Array.isArray(parsed.newQuestions) ? parsed.newQuestions : [],
      checkedAtById: cleanedChecked,
      lastAuditAt: typeof parsed.lastAuditAt === 'number' ? parsed.lastAuditAt : undefined,
      lastGeneratedDay:
        typeof parsed.lastGeneratedDay === 'string' ? parsed.lastGeneratedDay : undefined,
      lastAutoSweepAt:
        typeof parsed.lastAutoSweepAt === 'number' ? parsed.lastAutoSweepAt : undefined,
      lastSummary: typeof parsed.lastSummary === 'string' ? parsed.lastSummary : undefined,
      // Do not carry transient errors across fresh page loads
      lastError: undefined,
    };
  } catch {
    return emptyState();
  }
}

export function saveAiGkQueueState(next: AiGkQueueState): void {
  try {
    localStorage.setItem(AI_GK_QUEUE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  window.dispatchEvent(new CustomEvent(AI_GK_UPDATED_EVENT));
}

export function updateAiGkQueueState(
  updater: (prev: AiGkQueueState) => AiGkQueueState,
): AiGkQueueState {
  const next = updater(loadAiGkQueueState());
  saveAiGkQueueState(next);
  return next;
}

export function getTimeSensitivePool(questions: Question[]): Question[] {
  const matched = questions.filter(
    (q) => GK_CATEGORY_RE.test(q.cat || '') || TIME_SENSITIVE_RE.test(q.q || ''),
  );
  return matched.length ? matched : questions;
}

function pickNextAuditBatch(
  questions: Question[],
  checkedAtById: Record<string, number>,
  pendingUpdateIds: Set<string>,
  limit = AUTO_AUDIT_BATCH_SIZE,
): Question[] {
  const pool = getTimeSensitivePool(questions).filter((q) => !pendingUpdateIds.has(q.id));
  const now = Date.now();

  // Prioritize: (1) never-checked or expired-check, (2) time-sensitive keywords, (3) oldest checked
  const scored = pool.map((q) => {
    const checkedAt = checkedAtById[q.id] || 0;
    const isFresh = checkedAt > 0 && now - checkedAt < AUTO_RECHECK_TTL_MS;
    const isHot = TIME_SENSITIVE_RE.test(`${q.cat} ${q.q}`) ? 1 : 0;
    return { q, checkedAt, isFresh, isHot };
  });

  const unchecked = scored.filter((item) => !item.isFresh);
  if (!unchecked.length) return [];

  unchecked.sort((a, b) => {
    if (b.isHot !== a.isHot) return b.isHot - a.isHot;
    return a.checkedAt - b.checkedAt;
  });

  return unchecked.slice(0, limit).map((x) => x.q);
}

let liveProgress: AiGkLiveProgress = {
  running: false,
  phase: 'idle',
  message: '',
};

const progressListeners = new Set<(p: AiGkLiveProgress) => void>();

function setLiveProgress(next: AiGkLiveProgress): void {
  liveProgress = next;
  progressListeners.forEach((fn) => fn(next));
}

export function getAiGkLiveProgress(): AiGkLiveProgress {
  return liveProgress;
}

export function subscribeAiGkProgress(fn: (p: AiGkLiveProgress) => void): () => void {
  progressListeners.add(fn);
  fn(liveProgress);
  return () => {
    progressListeners.delete(fn);
  };
}

async function postOwnerAiJson<T>(url: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user || !isOwnerAdmin(user)) {
    throw new Error('অ্যাডমিন সেশন যাচাই হয়নি।');
  }
  const token = await user.getIdToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('AI সার্ভার রুট চালু নেই।');
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || 'AI সেবা থেকে তথ্য পাওয়া যায়নি।');
  }
  return data;
}

let activeSweepPromise: Promise<{ newUpdates: number; newQuestions: number } | null> | null =
  null;
let abortRequested = false;

export function abortAiGkSweep(): void {
  abortRequested = true;
}

export async function runAutonomousAiGkSweep(
  allQuestions: Question[],
  options: {
    mode: 'auto' | 'manual';
    customFocus?: string;
    customCategory?: string;
    customCount?: number;
  },
): Promise<{ newUpdates: number; newQuestions: number } | null> {
  if (!auth.currentUser || !isOwnerAdmin(auth.currentUser) || !allQuestions.length) {
    return null;
  }

  const initial = loadAiGkQueueState();
  if (options.mode === 'auto') {
    if (!initial.autoEnabled) return null;
    if (
      initial.lastAutoSweepAt &&
      Date.now() - initial.lastAutoSweepAt < AUTO_SWEEP_COOLDOWN_MS
    ) {
      return null;
    }
  }

  if (activeSweepPromise) {
    return activeSweepPromise;
  }

  abortRequested = false;
  activeSweepPromise = (async () => {
    let addedUpdates = 0;
    let addedNewQuestions = 0;

    try {
      const todayKey = getBangladeshDateKey();
      const maxAuditBatches = options.mode === 'manual' ? 2 : 1;

      updateAiGkQueueState((prev) => ({
        ...prev,
        lastError: undefined,
      }));

      // Step 1: Audit unchecked time-sensitive GK questions automatically (no dropdown needed)
      if (!options.customFocus) {
        for (let step = 0; step < maxAuditBatches; step++) {
          if (abortRequested) break;
          const latestState = loadAiGkQueueState();
          const pendingIds = new Set(latestState.updates.map((u) => u.id));
          const batch = pickNextAuditBatch(
            allQuestions,
            latestState.checkedAtById,
            pendingIds,
            AUTO_AUDIT_BATCH_SIZE,
          );
          if (!batch.length) break;

          setLiveProgress({
            running: true,
            phase: 'auditing',
            message: `প্রশ্নব্যাংকের সাম্প্রতিক তথ্য যাচাই হচ্ছে (${batch.length}টি)...`,
          });

          const data = await postOwnerAiJson<{
            checkedCount: number;
            updates: Array<{
              id: string;
              reason: string;
              updatedCat: string;
              updatedQuestion: string;
              updatedOpts: string[];
              updatedAns: number;
              updatedExp: string;
            }>;
            sources: AiSourceLink[];
            checkedAtMs: number;
          }>('/api/ai/gk-audit', {
            questions: batch.map((q) => ({
              id: q.id,
              cat: q.cat,
              q: q.q,
              opts: q.opts.slice(0, 4),
              ans: q.ans,
              exp: q.exp,
            })),
          });

          const byId = new Map(batch.map((q) => [q.id, q]));
          const checkedNow = data.checkedAtMs || Date.now();
          const proposals: AiUpdateProposal[] = (data.updates || [])
            .map((u) => {
              const orig = byId.get(u.id);
              if (!orig) return null;
              return {
                id: orig.id,
                origCat: orig.cat,
                origQ: orig.q,
                origOpts: orig.opts.slice(),
                origAns: orig.ans,
                origExp: orig.exp,
                reason: u.reason,
                updatedCat: u.updatedCat || orig.cat,
                updatedQuestion: u.updatedQuestion || orig.q,
                updatedOpts:
                  u.updatedOpts.length === 4 ? u.updatedOpts : orig.opts.slice(0, 4),
                updatedAns: u.updatedAns,
                updatedExp: u.updatedExp || orig.exp,
                sources: Array.isArray(data.sources) ? data.sources : [],
                detectedAtMs: checkedNow,
              };
            })
            .filter((x): x is AiUpdateProposal => x !== null);

          addedUpdates += proposals.length;

          updateAiGkQueueState((prev) => {
            const nextChecked = { ...prev.checkedAtById };
            batch.forEach((q) => {
              nextChecked[q.id] = checkedNow;
            });
            const mergedUpdates = new Map<string, AiUpdateProposal>();
            prev.updates.forEach((item) => mergedUpdates.set(item.id, item));
            proposals.forEach((item) => mergedUpdates.set(item.id, item));
            return {
              ...prev,
              checkedAtById: nextChecked,
              updates: Array.from(mergedUpdates.values()),
              lastAuditAt: checkedNow,
              lastSummary:
                proposals.length > 0
                  ? `${proposals.length}টি প্রশ্নে সাম্প্রতিক তথ্য পরিবর্তন শনাক্ত হয়েছে।`
                  : `সর্বশেষ যাচাইকৃত প্রশ্নগুলোর তথ্য ঠিক আছে।`,
            };
          });
        }
      }

      // Step 2: Automatically prepare fresh Current Affairs MCQs if due or requested
      if (!abortRequested) {
        const curState = loadAiGkQueueState();
        const shouldGenerate =
          Boolean(options.customFocus) ||
          (options.mode === 'manual' && curState.newQuestions.length < 5) ||
          (options.mode === 'auto' &&
            curState.lastGeneratedDay !== todayKey &&
            curState.newQuestions.length < 3);

        if (shouldGenerate) {
          setLiveProgress({
            running: true,
            phase: 'generating',
            message: 'সাম্প্রতিক সাধারণ জ্ঞানের নতুন প্রশ্ন তৈরি ও যাচাই হচ্ছে...',
          });

          const daySeed = Number(todayKey.replace(/\D/g, '')) || 0;
          const autoFocus = AUTO_FOCUS_ROTATION[daySeed % AUTO_FOCUS_ROTATION.length];
          const existingSample = getTimeSensitivePool(allQuestions)
            .slice(0, 25)
            .map((q) => q.q)
            .concat(curState.newQuestions.slice(0, 10).map((n) => n.q));

          const data = await postOwnerAiJson<{
            questions: Array<{
              draftId: string;
              cat: string;
              q: string;
              opts: string[];
              ans: number;
              exp: string;
            }>;
            sources: AiSourceLink[];
            generatedAtMs: number;
          }>('/api/ai/gk-generate', {
            count: options.customCount || 5,
            focus: options.customFocus || autoFocus,
            category: options.customCategory || 'সাম্প্রতিক সাধারণ জ্ঞান',
            existingSample,
          });

          const incoming: AiNewQuestionProposal[] = (data.questions || []).map((item) => ({
            ...item,
            sources: Array.isArray(data.sources) ? data.sources : [],
            generatedAtMs: data.generatedAtMs || Date.now(),
          }));

          addedNewQuestions += incoming.length;

          if (incoming.length > 0) {
            updateAiGkQueueState((prev) => ({
              ...prev,
              newQuestions: [...incoming, ...prev.newQuestions],
              lastGeneratedDay: todayKey,
              lastSummary: `${incoming.length}টি নতুন সাম্প্রতিক প্রশ্ন কনফার্মেশনের জন্য প্রস্তুত হয়েছে।`,
            }));
          }
        }
      }

      if (options.mode === 'auto') {
        updateAiGkQueueState((prev) => ({
          ...prev,
          lastAutoSweepAt: Date.now(),
        }));
      }

      return { newUpdates: addedUpdates, newQuestions: addedNewQuestions };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI স্ক্যান করতে সমস্যা হয়েছে।';
      if (options.mode === 'manual') {
        updateAiGkQueueState((prev) => ({
          ...prev,
          lastError: msg,
        }));
        throw err;
      }
      return null;
    } finally {
      activeSweepPromise = null;
      setLiveProgress({ running: false, phase: 'idle', message: '' });
    }
  })();

  return activeSweepPromise;
}
