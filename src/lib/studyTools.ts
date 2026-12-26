import type { Contest, LeaderboardEntry } from '../types';

const BOOKMARKS_KEY = 'proggachorcha_bookmarks_v1';
const MISTAKES_KEY = 'proggachorcha_mistakes_v1';
const DAILY_GOAL_KEY = 'proggachorcha_daily_goal_v1';
const DAILY_COUNT_KEY = 'proggachorcha_daily_count_v1';
const CONTINUE_READ_KEY = 'proggachorcha_continue_read_v1';
const LIB_FONT_KEY = 'proggachorcha_lib_font_v1';

export type LibFontScale = 'sm' | 'md' | 'lg';

export interface ContinueReadingState {
  cat: string;
  questionId: string;
  indexNumber: number;
  preview: string;
  updatedAt: number;
}

export interface ChallengePayload {
  /** Creator public display name (never email) */
  c: string;
  /** Question IDs */
  ids: string[];
  /** Creator score (optional when shared before taking) */
  sc?: number;
  /** Creator correct count */
  cr?: number;
  /** Total questions */
  t: number;
  /** Title/label */
  l?: string;
}

export function getLocalDayKey(ms = Date.now()): string {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

// ==================== Bookmarks (Star Save — No Personal Notes) ====================

export function loadBookmarks(): string[] {
  const arr = readJson<unknown>(BOOKMARKS_KEY, []);
  if (!Array.isArray(arr)) return [];
  return Array.from(new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0)));
}

export function saveBookmarks(ids: string[]): void {
  writeJson(BOOKMARKS_KEY, ids.slice(0, 1000));
}

export function toggleBookmarkId(current: string[], id: string): string[] {
  const exists = current.includes(id);
  const next = exists ? current.filter((x) => x !== id) : [id, ...current];
  saveBookmarks(next);
  return next;
}

// ==================== Smart Mistake Notebook ====================

export function loadMistakeIds(): string[] {
  const arr = readJson<unknown>(MISTAKES_KEY, []);
  if (!Array.isArray(arr)) return [];
  return Array.from(new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0)));
}

export function saveMistakeIds(ids: string[]): void {
  writeJson(MISTAKES_KEY, ids.slice(0, 500));
}

export function mergeMistakeIds(
  current: string[],
  wrongIds: string[],
  masteredIds: string[] = [],
): string[] {
  const masteredSet = new Set(masteredIds);
  const seen = new Set<string>();
  const next: string[] = [];
  for (const id of [...wrongIds, ...current]) {
    if (!id || seen.has(id)) continue;
    if (masteredSet.has(id) && !wrongIds.includes(id)) continue;
    seen.add(id);
    next.push(id);
  }
  const capped = next.slice(0, 500);
  saveMistakeIds(capped);
  return capped;
}

const MISTAKE_SRS_KEY = 'proggachorcha_mistake_srs_v1';
const DAY_MS = 24 * 60 * 60 * 1000;
export const MISTAKE_SRS_INTERVAL_DAYS = [0, 3, 7, 14] as const;

export interface MistakeSrsEntry {
  box: number;
  nextReviewAt: number;
  lastReviewedAt: number;
  correctStreak: number;
}

export type MistakeSrsMap = Record<string, MistakeSrsEntry>;

function getLocalDayStartMs(ms = Date.now()): number {
  const dt = new Date(ms);
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
}

function getNextReviewAtMs(nextBox: number, nowMs = Date.now()): number {
  const days = MISTAKE_SRS_INTERVAL_DAYS[nextBox];
  if (!days || days <= 0) return nowMs;
  return getLocalDayStartMs(nowMs) + days * DAY_MS;
}

export function loadMistakeSrsMap(mistakeIds?: string[], nowMs = Date.now()): MistakeSrsMap {
  const raw = readJson<unknown>(MISTAKE_SRS_KEY, {});
  const clean: MistakeSrsMap = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
      if (!id || !val || typeof val !== 'object') continue;
      const rec = val as Partial<MistakeSrsEntry>;
      const box = Math.max(0, Math.min(3, Math.floor(Number(rec.box) || 0)));
      const nextReviewAt = Number(rec.nextReviewAt);
      const lastReviewedAt = Number(rec.lastReviewedAt);
      const correctStreak = Math.max(0, Math.floor(Number(rec.correctStreak) || 0));
      clean[id] = {
        box,
        nextReviewAt: Number.isFinite(nextReviewAt) ? nextReviewAt : nowMs,
        lastReviewedAt: Number.isFinite(lastReviewedAt) ? lastReviewedAt : nowMs,
        correctStreak,
      };
    }
  }
  if (mistakeIds) {
    return syncMistakeSrsMap(mistakeIds, clean, nowMs);
  }
  return clean;
}

export function saveMistakeSrsMap(map: MistakeSrsMap): void {
  writeJson(MISTAKE_SRS_KEY, map);
}

export function syncMistakeSrsMap(
  mistakeIds: string[],
  currentMap: MistakeSrsMap,
  nowMs = Date.now(),
): MistakeSrsMap {
  const next: MistakeSrsMap = {};
  let changed = false;
  const idSet = new Set(mistakeIds);

  for (const existingId of Object.keys(currentMap)) {
    if (!idSet.has(existingId)) changed = true;
  }

  for (const id of mistakeIds) {
    if (!id) continue;
    if (currentMap[id]) {
      next[id] = currentMap[id];
    } else {
      changed = true;
      next[id] = {
        box: 0,
        nextReviewAt: nowMs,
        lastReviewedAt: nowMs,
        correctStreak: 0,
      };
    }
  }

  if (changed) {
    saveMistakeSrsMap(next);
  }
  return next;
}

export function isMistakeDue(entry: MistakeSrsEntry | undefined, nowMs = Date.now()): boolean {
  if (!entry) return true;
  return nowMs >= entry.nextReviewAt;
}

export function getDueMistakeIds(
  mistakeIds: string[],
  srsMap: MistakeSrsMap,
  nowMs = Date.now(),
): string[] {
  return mistakeIds.filter((id) => isMistakeDue(srsMap[id], nowMs));
}

export function getMistakeDaysUntil(entry: MistakeSrsEntry | undefined, nowMs = Date.now()): number {
  if (!entry || nowMs >= entry.nextReviewAt) return 0;
  const diffDays = Math.round((entry.nextReviewAt - getLocalDayStartMs(nowMs)) / DAY_MS);
  return Math.max(1, diffDays);
}

export function formatMistakeNextReviewBn(entry: MistakeSrsEntry | undefined, nowMs = Date.now()): string {
  const days = getMistakeDaysUntil(entry, nowMs);
  if (days <= 0) return 'আজকের রিভিশন';
  if (days === 1) return 'আগামীকাল';
  return `${days} দিন পর`;
}

export function getNextStepDaysAfterPass(entry: MistakeSrsEntry | undefined): number | null {
  const curBox = entry ? entry.box : 0;
  const nextBox = curBox + 1;
  if (nextBox >= MISTAKE_SRS_INTERVAL_DAYS.length) return null; // mastered
  return MISTAKE_SRS_INTERVAL_DAYS[nextBox];
}

export function applyMistakeSrsSession(
  currentIds: string[],
  currentSrs: MistakeSrsMap,
  wrongIds: string[],
  correctIds: string[],
  nowMs = Date.now(),
): {
  nextIds: string[];
  nextSrs: MistakeSrsMap;
  scheduledCount: number;
  masteredCount: number;
} {
  const currentSet = new Set(currentIds);
  const wrongSet = new Set(wrongIds.filter(Boolean));
  const masteredIds: string[] = [];
  const nextSrs: MistakeSrsMap = { ...currentSrs };
  let scheduledCount = 0;

  for (const id of wrongSet) {
    nextSrs[id] = {
      box: 0,
      nextReviewAt: nowMs,
      lastReviewedAt: nowMs,
      correctStreak: 0,
    };
  }

  for (const id of correctIds) {
    if (!id || wrongSet.has(id) || !currentSet.has(id)) continue;
    const entry = nextSrs[id];
    if (!isMistakeDue(entry, nowMs)) continue;

    const curBox = entry ? entry.box : 0;
    const nextBox = curBox + 1;
    if (nextBox >= MISTAKE_SRS_INTERVAL_DAYS.length) {
      masteredIds.push(id);
      delete nextSrs[id];
    } else {
      scheduledCount++;
      nextSrs[id] = {
        box: nextBox,
        nextReviewAt: getNextReviewAtMs(nextBox, nowMs),
        lastReviewedAt: nowMs,
        correctStreak: (entry?.correctStreak ?? 0) + 1,
      };
    }
  }

  const nextIds = mergeMistakeIds(currentIds, Array.from(wrongSet), masteredIds);
  const syncedSrs = syncMistakeSrsMap(nextIds, nextSrs, nowMs);
  saveMistakeSrsMap(syncedSrs);

  return {
    nextIds,
    nextSrs: syncedSrs,
    scheduledCount,
    masteredCount: masteredIds.length,
  };
}

export function advanceSingleMistakeSrs(
  currentIds: string[],
  currentSrs: MistakeSrsMap,
  questionId: string,
  nowMs = Date.now(),
): {
  nextIds: string[];
  nextSrs: MistakeSrsMap;
  nextIntervalDays: number | null;
} {
  const entry = currentSrs[questionId];
  const curBox = entry ? entry.box : 0;
  const nextBox = curBox + 1;

  if (nextBox >= MISTAKE_SRS_INTERVAL_DAYS.length) {
    const nextIds = currentIds.filter((x) => x !== questionId);
    saveMistakeIds(nextIds);
    const copy = { ...currentSrs };
    delete copy[questionId];
    const synced = syncMistakeSrsMap(nextIds, copy, nowMs);
    saveMistakeSrsMap(synced);
    return { nextIds, nextSrs: synced, nextIntervalDays: null };
  }

  const nextIntervalDays = MISTAKE_SRS_INTERVAL_DAYS[nextBox];
  const nextSrs: MistakeSrsMap = {
    ...currentSrs,
    [questionId]: {
      box: nextBox,
      nextReviewAt: getNextReviewAtMs(nextBox, nowMs),
      lastReviewedAt: nowMs,
      correctStreak: (entry?.correctStreak ?? 0) + 1,
    },
  };
  saveMistakeSrsMap(nextSrs);
  return { nextIds: currentIds, nextSrs, nextIntervalDays };
}

// ==================== Daily Question Goal ====================

export function loadDailyQuestionGoal(): number {
  const raw = readJson<number>(DAILY_GOAL_KEY, 20);
  return [10, 20, 30, 50].includes(raw) ? raw : 20;
}

export function saveDailyQuestionGoal(goal: number): void {
  writeJson(DAILY_GOAL_KEY, goal);
}

export function loadTodayQuestionCount(): number {
  const data = readJson<{ day?: string; count?: number }>(DAILY_COUNT_KEY, {});
  if (data.day !== getLocalDayKey()) return 0;
  return Math.max(0, Math.round(Number(data.count) || 0));
}

export function addTodayQuestionCount(delta: number): number {
  const today = getLocalDayKey();
  const cur = loadTodayQuestionCount();
  const next = Math.max(0, cur + Math.max(0, Math.round(delta)));
  writeJson(DAILY_COUNT_KEY, { day: today, count: next });
  return next;
}

// ==================== Continue Reading ====================

export function loadContinueReading(): ContinueReadingState | null {
  const data = readJson<ContinueReadingState | null>(CONTINUE_READ_KEY, null);
  if (!data || typeof data.questionId !== 'string' || !data.questionId) return null;
  return data;
}

export function saveContinueReading(state: ContinueReadingState): void {
  writeJson(CONTINUE_READ_KEY, state);
}

// ==================== Library Reading Font Scale ====================

export function loadLibFontScale(): LibFontScale {
  const val = readJson<string>(LIB_FONT_KEY, 'md');
  return val === 'sm' || val === 'lg' ? val : 'md';
}

export function saveLibFontScale(scale: LibFontScale): void {
  writeJson(LIB_FONT_KEY, scale);
}

// ==================== Haptic Feedback ====================

export function triggerHaptic(kind: 'ok' | 'bad' | 'tap'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (kind === 'ok') navigator.vibrate(18);
    else if (kind === 'bad') navigator.vibrate([24, 30, 24]);
    else navigator.vibrate(10);
  } catch {
    // ignore unsupported browsers
  }
}

// ==================== Leaderboard Rank Titles & Badges ====================

export function getRankBadgeMeta(
  entry: Pick<LeaderboardEntry, 'xp' | 'streak' | 'accuracy' | 'sessionsCount'>,
  rank: number,
): { title: string; tone: 'gold' | 'emerald' | 'amber' | 'slate' } {
  if (rank === 1) return { title: 'চ্যাম্পিয়ন', tone: 'gold' };
  if (rank <= 3) return { title: 'পোডিয়াম বিজয়ী', tone: 'gold' };
  if (rank <= 10) return { title: 'টপ ১০', tone: 'emerald' };
  if (entry.streak >= 7) return { title: 'নিয়মিত যোদ্ধা', tone: 'amber' };
  if (entry.xp >= 1000 || entry.sessionsCount >= 15) {
    return { title: 'প্রস্তুতি মাস্টার', tone: 'emerald' };
  }
  if (entry.accuracy >= 85 && entry.sessionsCount >= 3) {
    return { title: 'নিখুঁত লক্ষ্যভেদী', tone: 'amber' };
  }
  if (entry.xp >= 300) return { title: 'অগ্রসর পাঠক', tone: 'emerald' };
  return { title: 'নবীন পাঠক', tone: 'slate' };
}

// ==================== 1v1 Challenge Link Encoding ====================

export function encodeChallengePayload(payload: ChallengePayload): string {
  const safe: ChallengePayload = {
    c: String(payload.c || 'বন্ধু').replace(/@/g, '').slice(0, 32),
    ids: payload.ids.slice(0, 25),
    t: payload.t,
    ...(typeof payload.sc === 'number' ? { sc: Number(payload.sc.toFixed(2)) } : {}),
    ...(typeof payload.cr === 'number' ? { cr: payload.cr } : {}),
    ...(payload.l ? { l: payload.l.slice(0, 32) } : {}),
  };
  const json = JSON.stringify(safe);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeChallengePayload(raw: string): ChallengePayload | null {
  try {
    const padded = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<ChallengePayload>;
    if (!parsed || !Array.isArray(parsed.ids) || parsed.ids.length === 0) return null;
    const ids = parsed.ids.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 25);
    if (!ids.length) return null;
    return {
      c: typeof parsed.c === 'string' ? parsed.c.slice(0, 32) : 'বন্ধু',
      ids,
      t: Math.max(ids.length, Number(parsed.t) || ids.length),
      ...(typeof parsed.sc === 'number' && Number.isFinite(parsed.sc) ? { sc: parsed.sc } : {}),
      ...(typeof parsed.cr === 'number' && Number.isFinite(parsed.cr) ? { cr: parsed.cr } : {}),
      ...(typeof parsed.l === 'string' ? { l: parsed.l.slice(0, 32) } : {}),
    };
  } catch {
    return null;
  }
}

export function buildChallengeShareUrl(payload: ChallengePayload): string {
  const encoded = encodeChallengePayload(payload);
  try {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('challenge', encoded);
    return url.toString();
  } catch {
    return `https://proggachorcha.github.io/BCS-MCQ-/?challenge=${encoded}`;
  }
}

// ==================== Contest Reminder Helpers ====================

function toIcsUtc(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildGoogleCalendarUrl(contest: Contest, contestUrl: string): string {
  const dates = `${toIcsUtc(contest.startAtMs)}/${toIcsUtc(contest.endAtMs)}`;
  const details = `প্রজ্ঞাচর্চা লাইভ প্রতিযোগিতা: ${contest.title}\nপ্রশ্ন সংখ্যা: ${contest.questionCount}টি\nযোগ দিতে লিংক: ${contestUrl}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `প্রজ্ঞাচর্চা: ${contest.title}`,
    dates,
    details,
    location: contestUrl,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadContestIcs(contest: Contest, contestUrl: string): void {
  const now = toIcsUtc(Date.now());
  const escape = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Proggachorcha//BCS Contest//BN',
    'BEGIN:VEVENT',
    `UID:${contest.id}@proggachorcha`,
    `DTSTAMP:${now}`,
    `DTSTART:${toIcsUtc(contest.startAtMs)}`,
    `DTEND:${toIcsUtc(contest.endAtMs)}`,
    `SUMMARY:${escape(`প্রজ্ঞাচর্চা: ${contest.title}`)}`,
    `DESCRIPTION:${escape(`প্রশ্ন: ${contest.questionCount}টি | যোগ দিন: ${contestUrl}`)}`,
    `URL:${contestUrl}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(`${contest.title} শুরু হতে ১৫ মিনিট বাকি!`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = `contest-${contest.id.slice(-6)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(href), 4000);
}

const REMINDERS_KEY = 'proggachorcha_reminders_v1';
const scheduledReminderTimers = new Map<string, number>();

export function loadContestReminders(): string[] {
  const arr = readJson<unknown>(REMINDERS_KEY, []);
  if (!Array.isArray(arr)) return [];
  return Array.from(new Set(arr.filter((x): x is string => typeof x === 'string' && x.length > 0)));
}

export function removeContestReminder(contestId: string): string[] {
  const timer = scheduledReminderTimers.get(contestId);
  if (timer) {
    window.clearTimeout(timer);
    scheduledReminderTimers.delete(contestId);
  }
  const next = loadContestReminders().filter((id) => id !== contestId);
  writeJson(REMINDERS_KEY, next);
  return next;
}

async function showAppNotification(title: string, body: string, url?: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: './icon-192.png',
          badge: './icon-192.png',
          data: { url: url || window.location.href },
        });
        return true;
      }
    }
  } catch {
    // fallback below
  }
  try {
    new Notification(title, { body, icon: './icon-192.png' });
    return true;
  } catch {
    return false;
  }
}

export function scheduleContestTimer(contest: Contest, contestUrl: string): void {
  const existing = scheduledReminderTimers.get(contest.id);
  if (existing) {
    window.clearTimeout(existing);
    scheduledReminderTimers.delete(contest.id);
  }
  const msBefore = contest.startAtMs - Date.now() - 10 * 60 * 1000;
  if (msBefore > 0 && msBefore < 24 * 60 * 60 * 1000) {
    const id = window.setTimeout(() => {
      scheduledReminderTimers.delete(contest.id);
      void showAppNotification(
        `প্রজ্ঞাচর্চা: ${contest.title}`,
        'প্রতিযোগিতা শুরু হতে আর ১০ মিনিট বাকি! প্রস্তুতি নিন।',
        contestUrl,
      );
    }, msBefore);
    scheduledReminderTimers.set(contest.id, id);
  }
}

export async function requestContestBrowserNotification(
  contest: Contest,
  contestUrl?: string,
): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  let perm = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  }
  if (perm !== 'granted') return 'denied';
  try {
    const existing = loadContestReminders();
    if (!existing.includes(contest.id)) {
      writeJson(REMINDERS_KEY, [...existing, contest.id].slice(-50));
    }
    const targetUrl = contestUrl || window.location.href;
    scheduleContestTimer(contest, targetUrl);
    void showAppNotification(
      'রিমাইন্ডার চালু হয়েছে ✓',
      `${contest.title} শুরু হওয়ার ১০ মিনিট আগে নোটিফিকেশন পাবেন (ব্রাউজার/অ্যাপ খোলা থাকলে)।`,
      targetUrl,
    );
  } catch {
    // ignore
  }
  return 'granted';
}
