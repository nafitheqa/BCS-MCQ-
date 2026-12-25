/**
 * Shared Bangladesh Time (Asia/Dhaka, UTC+6), Bangla numerals,
 * deterministic seeded shuffling, and canvas font loading utilities.
 */

export const BANGLADESH_TZ = 'Asia/Dhaka';
export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
export const PUBLIC_SITE_URL = 'https://proggachorcha.github.io/BCS-MCQ-/';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
export const BN_OPTION_LABELS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'] as const;
export const SET_CODES = ['ক', 'খ', 'গ', 'ঘ'] as const;

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/**
 * Returns Bangladesh calendar date key in YYYY-MM-DD format (UTC+6).
 * Bangladesh does not observe DST, so UTC+6 is exact year-round.
 */
export function getBangladeshDateKey(ms: number = Date.now()): string {
  const shifted = new Date(ms + DHAKA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns the ISO week key (YYYY-Www) in Bangladesh Time (Asia/Dhaka, UTC+6).
 */
export function getBangladeshWeekKey(ms: number = Date.now()): string {
  const shifted = new Date(ms + DHAKA_OFFSET_MS);
  const d = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()),
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Returns the epoch ms for Monday 00:00:00 Bangladesh Time of the week containing `ms`.
 */
export function getBangladeshWeekStartMs(ms: number = Date.now()): number {
  const shifted = new Date(ms + DHAKA_OFFSET_MS);
  const dayNum = shifted.getUTCDay() || 7;
  const mondayUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() - (dayNum - 1),
    0,
    0,
    0,
    0,
  );
  return mondayUtc - DHAKA_OFFSET_MS;
}

/**
 * Formats an epoch ms into YYYY-MM-DDTHH:mm for <input type="datetime-local">
 * representing Bangladesh local time (UTC+6).
 */
export function msToDhakaInput(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const shifted = new Date(ms + DHAKA_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const h = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

/**
 * Parses a <input type="datetime-local"> string as Bangladesh time (UTC+6)
 * and returns epoch milliseconds.
 */
export function dhakaInputToMs(val: string): number {
  const match = (val || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return 0;
  const [, y, mo, d, h, mi] = match;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h) - 6, Number(mi), 0, 0);
}

export function formatDhakaDateTime(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return 'নির্ধারিত নয়';
  try {
    return (
      new Intl.DateTimeFormat('bn-BD', {
        timeZone: BANGLADESH_TZ,
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(ms)) + ' (BST)'
    );
  } catch {
    return new Date(ms).toLocaleString('bn-BD');
  }
}

export function formatDhakaDate(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      timeZone: BANGLADESH_TZ,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString('bn-BD');
  }
}

export function formatDhakaDateCompact(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const shifted = new Date(ms + DHAKA_OFFSET_MS);
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const y = shifted.getUTCFullYear();
  return `${toBanglaDigits(d)}/${toBanglaDigits(mo)}/${toBanglaDigits(y)}`;
}

export function formatPositionBn(rank: number): string {
  if (rank === 1) return '১ম স্থান';
  if (rank === 2) return '২য় স্থান';
  if (rank === 3) return '৩য় স্থান';
  return `${toBanglaDigits(rank)}তম স্থান`;
}

export function formatScoreBn(score: number): string {
  const fixed = Number.isInteger(score) ? String(score) : score.toFixed(2).replace(/\.?0+$/, '');
  return toBanglaDigits(fixed);
}

/**
 * Resolves the candidate exam duration in minutes.
 * Prefers explicit `durationMinutes` when configured; otherwise falls back to
 * `(endAtMs - startAtMs)` for standard short exams (<= 120 min), or defaults
 * cleanly to `questionCount` min (30 / 50) when the contest window spans hours.
 */
export function getContestDurationMinutes(contest: {
  durationMinutes?: number;
  startAtMs: number;
  endAtMs: number;
  questionCount?: number;
}): number {
  if (typeof contest.durationMinutes === 'number' && Number.isFinite(contest.durationMinutes) && contest.durationMinutes > 0) {
    return Math.round(contest.durationMinutes);
  }
  const windowMin = Math.max(1, Math.round((contest.endAtMs - contest.startAtMs) / 60000));
  if (windowMin <= 120) return windowMin;
  return contest.questionCount || 30;
}

/**
 * Formats minutes into clean Bengali duration (uses ঘণ্টা + মিনিট when > 120 min).
 */
export function formatDurationBn(minutes: number): string {
  const mins = Math.max(1, Math.round(minutes));
  if (mins <= 120) return `${toBanglaDigits(mins)} মিনিট`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0
    ? `${toBanglaDigits(hrs)} ঘণ্টা`
    : `${toBanglaDigits(hrs)} ঘণ্টা ${toBanglaDigits(rem)} মিনিট`;
}

/**
 * Deterministic hash (FNV-1a 32-bit) for stable per-user shuffling & set code assignment.
 */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const out = items.slice();
  const rng = createSeededRng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Generates deterministic question & option permutation for a (contestId, userKey) pair.
 * Positional options ("উপরের সবগুলো", "কোনটিই নয়" etc.) stay anchored in place.
 */
const FIXED_OPT_RE =
  /(উপরের\s*সব|উপেরের\s*সব|সবগুলো|সবকটি|উপরোক্ত\s*সব|কোনোটিই\s*নয়|কোনটিই\s*নয়|কোনোটি\s*নয়|কোনটি\s*নয়|উভয়ই|উভয়ই|all\s*of\s*the\s*above|none\s*of\s*the\s*above|both\s*[a-d])/i;

export interface ShuffledContestLayout {
  setIndex: number; // 0..3
  setCode: string; // ক/খ/গ/ঘ
  /** questionOrder[displayIdx] = originalIndex */
  questionOrder: number[];
  /** optionOrders[displayIdx][displayOptIdx] = originalOptIdx */
  optionOrders: number[][];
}

export function buildContestLayout(
  contestId: string,
  userKey: string,
  optionLists: string[][],
): ShuffledContestLayout {
  const baseSeed = hashString(`${contestId}:${userKey}`);
  const setIndex = baseSeed % 4;
  const setCode = SET_CODES[setIndex];
  const indices = optionLists.map((_, i) => i);
  const questionOrder = seededShuffle(indices, baseSeed ^ 0x9e3779b9);

  const optionOrders = questionOrder.map((origIdx, dispIdx) => {
    const opts = optionLists[origIdx] || [];
    const fixed = new Set<number>();
    opts.forEach((opt, i) => {
      if (FIXED_OPT_RE.test(opt)) fixed.add(i);
    });
    const movable: number[] = [];
    for (let i = 0; i < opts.length; i++) {
      if (!fixed.has(i)) movable.push(i);
    }
    if (movable.length < 2) {
      return opts.map((_, i) => i);
    }
    const shuffledMovable = seededShuffle(movable, baseSeed ^ ((dispIdx + 1) * 2654435761));
    const perm: number[] = new Array(opts.length);
    let m = 0;
    for (let i = 0; i < opts.length; i++) {
      perm[i] = fixed.has(i) ? i : shuffledMovable[m++];
    }
    return perm;
  });

  return { setIndex, setCode, questionOrder, optionOrders };
}

let baseFontsLoadPromise: Promise<void> | null = null;
let signatureFontsLoadPromise: Promise<void> | null = null;
let fontsFullyReady = false;

/**
 * Ensures app webfonts (including Great Vibes for the "Nafi" signature)
 * are fully loaded before drawing onto any HTML5 canvas.
 * Promises are cached in module scope so repeated renders are instantaneous.
 */
export async function ensureAppFontsLoaded(includeSignatureFont = false): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  if (fontsFullyReady && (!includeSignatureFont || signatureFontsLoadPromise)) return;

  try {
    if (!baseFontsLoadPromise) {
      baseFontsLoadPromise = Promise.allSettled([
        document.fonts.load('400 24px "Noto Sans Bengali"'),
        document.fonts.load('600 24px "Noto Sans Bengali"'),
        document.fonts.load('700 24px "Noto Sans Bengali"'),
        document.fonts.load('600 24px "Hind Siliguri"'),
        document.fonts.load('700 24px "Hind Siliguri"'),
        document.fonts.load('700 24px "Noto Serif Bengali"'),
        document.fonts.load('600 24px "Plus Jakarta Sans"'),
        document.fonts.load('800 24px "Plus Jakarta Sans"'),
        document.fonts.load('700 24px "Cinzel"'),
        document.fonts.load('600 24px "Cormorant Garamond"'),
        document.fonts.load('500 24px "IBM Plex Mono"'),
      ])
        .then(() => document.fonts.ready)
        .then(() => {
          fontsFullyReady = true;
        });
    }

    const waitTasks: Promise<unknown>[] = [baseFontsLoadPromise];

    if (includeSignatureFont) {
      if (!signatureFontsLoadPromise) {
        signatureFontsLoadPromise = document.fonts
          .load('400 72px "Great Vibes"')
          .then(() => undefined);
      }
      waitTasks.push(signatureFontsLoadPromise);
    }

    await Promise.race([
      Promise.allSettled(waitTasks),
      new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
    ]);
    fontsFullyReady = true;
  } catch {
    // Graceful fallback if Fonts API throws in older browsers
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 5000);
}

export function csvCell(v: unknown): string {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export function downloadCsvWithBom(filename: string, headers: string[], rows: unknown[][]): void {
  const csv =
    '\uFEFF' +
    [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
}
