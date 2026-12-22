import type { HistoryEntry } from '../types';

export interface DayActivity {
  key: string;
  labelBn: string;
  count: number;
  isToday: boolean;
}

export interface SubjectMastery {
  subject: string;
  correct: number;
  total: number;
  accuracy: number;
}

export interface AchievementItem {
  id: string;
  title: string;
  desc: string;
  icon: 'flag' | 'flame' | 'target' | 'award' | 'trophy' | 'zap' | 'star' | 'shield';
  unlocked: boolean;
}

export interface UserStats {
  xp: number;
  level: number;
  levelTitle: string;
  levelMinXp: number;
  nextLevelXp: number;
  levelProgress: number;
  streak: number;
  bestStreak: number;
  accuracy: number;
  correctTotal: number;
  wrongTotal: number;
  attemptedTotal: number;
  sessionsCount: number;
  examSessions: number;
  totalTimeSecs: number;
  last7Days: DayActivity[];
  subjectMastery: SubjectMastery[];
  achievements: AchievementItem[];
}

const LEVEL_STEPS: { minXp: number; title: string }[] = [
  { minXp: 0, title: 'নবীন শিক্ষার্থী' },
  { minXp: 150, title: 'অনুশীলনকারী' },
  { minXp: 400, title: 'বিসিএস যোদ্ধা' },
  { minXp: 800, title: 'ক্যাডার প্রার্থী' },
  { minXp: 1400, title: 'বিষয় বিশেষজ্ঞ' },
  { minXp: 2200, title: 'প্রস্তুতি মাস্টার' },
  { minXp: 3500, title: 'গ্র্যান্ড মাস্টার' },
];

const BN_DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'];

/**
 * Produces a public-safe display name containing zero email addresses or '@' characters
 * so leaderboard documents never expose PII and always satisfy Firestore rules.
 */
export function sanitizePublicDisplayName(
  raw?: string | null,
  fallback = 'শিক্ষার্থী',
): string {
  const withoutDomain = String(raw ?? '')
    .split('@')[0]
    .replace(/@/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const clean = withoutDomain || fallback;
  return clean.slice(0, 60);
}

const RESERVED_USERNAMES = new Set([
  'admin',
  'root',
  'system',
  'support',
  'moderator',
  'null',
  'undefined',
]);

/**
 * Normalizes user input into a lowercase handle containing only [a-z0-9_], max 24 chars.
 */
export function normalizeUsername(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

/**
 * Returns a Bengali error string if invalid, or null if valid.
 */
export function validateUsername(raw?: string | null): string | null {
  const clean = normalizeUsername(raw);
  if (clean.length < 3) {
    return 'ইউজারনেম কমপক্ষে ৩ অক্ষরের হতে হবে (ইংরেজি ছোট হাতের অক্ষর, সংখ্যা ও _ )।';
  }
  if (clean.length > 24) {
    return 'ইউজারনেম সর্বোচ্চ ২৪ অক্ষরের হতে পারে।';
  }
  if (!/^[a-z0-9_]{3,24}$/.test(clean)) {
    return 'শুধুমাত্র ইংরেজি ছোট হাতের অক্ষর (a-z), সংখ্যা (0-9) এবং আন্ডারস্কোর (_) ব্যবহার করুন।';
  }
  if (RESERVED_USERNAMES.has(clean)) {
    return 'এই ইউজারনেমটি সংরক্ষিত, অন্য একটি ইউজারনেম বেছে নিন।';
  }
  return null;
}

export function getInitials(name?: string | null): string {
  const clean = sanitizePublicDisplayName(name, 'B');
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function toLocalDayKey(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDurationCompact(totalSecs: number): string {
  const secs = Math.max(0, Math.round(totalSecs));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hours > 0) return `${hours}ঘ ${mins}মি`;
  if (mins > 0) return `${mins}মি`;
  return `${secs}সে`;
}

export function computeUserStats(history: HistoryEntry[]): UserStats {
  let correctTotal = 0;
  let wrongTotal = 0;
  let examSessions = 0;
  let totalTimeSecs = 0;
  const dayCounts = new Map<string, number>();
  const subjectTotals = new Map<string, { correct: number; total: number }>();

  history.forEach((entry) => {
    correctTotal += Math.max(0, Math.round(entry.c || 0));
    wrongTotal += Math.max(0, Math.round(entry.w || 0));
    if (entry.mode === 'exam') examSessions++;
    totalTimeSecs += Math.max(0, Math.round(entry.secs || 0));

    if (entry.d) {
      const key = toLocalDayKey(entry.d);
      dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
    }

    if (entry.cm && typeof entry.cm === 'object') {
      Object.entries(entry.cm).forEach(([subject, pair]) => {
        if (!Array.isArray(pair) || pair.length !== 2) return;
        const prev = subjectTotals.get(subject) || { correct: 0, total: 0 };
        prev.correct += Math.max(0, Number(pair[0]) || 0);
        prev.total += Math.max(0, Number(pair[1]) || 0);
        subjectTotals.set(subject, prev);
      });
    }
  });

  const sessionsCount = history.length;
  const attemptedTotal = correctTotal + wrongTotal;
  const accuracy =
    attemptedTotal > 0 ? Math.min(100, Math.round((correctTotal / attemptedTotal) * 100)) : 0;

  // Transparent XP formula: +10 per correct answer, +25 per session, +15 bonus for timed model exams
  const xp = Math.min(
    1000000,
    correctTotal * 10 + sessionsCount * 25 + examSessions * 15,
  );

  // Compute level & progress bar
  let levelIdx = 0;
  for (let i = 0; i < LEVEL_STEPS.length; i++) {
    if (xp >= LEVEL_STEPS[i].minXp) levelIdx = i;
  }
  const currentStep = LEVEL_STEPS[levelIdx];
  const nextStep = LEVEL_STEPS[levelIdx + 1];
  const level = levelIdx + 1;
  const levelMinXp = currentStep.minXp;
  const nextLevelXp = nextStep ? nextStep.minXp : currentStep.minXp + 1500;
  const levelProgress = nextStep
    ? Math.max(
        0,
        Math.min(100, Math.round(((xp - levelMinXp) / (nextLevelXp - levelMinXp)) * 100)),
      )
    : 100;

  // Compute current & best streak in local calendar days
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const todayKey = toLocalDayKey(today.getTime());
  const yesterday = new Date(today.getTime() - 86400000);
  const yesterdayKey = toLocalDayKey(yesterday.getTime());

  let streak = 0;
  let cursor: Date | null = null;
  if (dayCounts.has(todayKey)) {
    cursor = new Date(today.getTime());
  } else if (dayCounts.has(yesterdayKey)) {
    cursor = new Date(yesterday.getTime());
  }
  if (cursor) {
    while (dayCounts.has(toLocalDayKey(cursor.getTime()))) {
      streak++;
      cursor = new Date(cursor.getTime() - 86400000);
    }
  }

  const sortedDayKeys = Array.from(dayCounts.keys()).sort();
  let bestStreak = 0;
  let running = 0;
  let prevMs: number | null = null;
  sortedDayKeys.forEach((key) => {
    const [y, m, d] = key.split('-').map(Number);
    const ms = new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
    if (prevMs !== null && Math.round((ms - prevMs) / 86400000) === 1) {
      running++;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevMs = ms;
  });

  // Last 7 days strip (oldest -> today)
  const last7Days: DayActivity[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(today.getTime() - offset * 86400000);
    const key = toLocalDayKey(dt.getTime());
    last7Days.push({
      key,
      labelBn: BN_DAYS[dt.getDay()],
      count: dayCounts.get(key) || 0,
      isToday: offset === 0,
    });
  }

  const subjectMastery: SubjectMastery[] = Array.from(subjectTotals.entries())
    .map(([subject, s]) => ({
      subject,
      correct: s.correct,
      total: s.total,
      accuracy: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);

  const achievements: AchievementItem[] = [
    {
      id: 'first-step',
      title: 'প্রথম পদক্ষেপ',
      desc: 'প্রথম অনুশীলন বা পরীক্ষা সম্পন্ন করুন',
      icon: 'flag',
      unlocked: sessionsCount >= 1,
    },
    {
      id: 'streak-3',
      title: '৩ দিনের ধারাবাহিকতা',
      desc: 'টানা ৩ দিন অনুশীলন চালিয়ে যান',
      icon: 'flame',
      unlocked: bestStreak >= 3,
    },
    {
      id: 'streak-7',
      title: '৭ দিনের স্ট্রিক',
      desc: 'টানা এক সপ্তাহ প্রতিদিন অনুশীলন করুন',
      icon: 'zap',
      unlocked: bestStreak >= 7,
    },
    {
      id: 'correct-50',
      title: '৫০টি সঠিক উত্তর',
      desc: 'মোট ৫০টি প্রশ্নের সঠিক উত্তর দিন',
      icon: 'target',
      unlocked: correctTotal >= 50,
    },
    {
      id: 'correct-100',
      title: 'শতকের মাইলফলক',
      desc: 'মোট ১০০টি প্রশ্নের সঠিক উত্তর দিন',
      icon: 'award',
      unlocked: correctTotal >= 100,
    },
    {
      id: 'accuracy-90',
      title: 'নিখুঁত লক্ষ্যভেদী',
      desc: 'কমপক্ষে ৩০টি উত্তরে ৯০%+ নির্ভুলতা',
      icon: 'star',
      unlocked: attemptedTotal >= 30 && accuracy >= 90,
    },
    {
      id: 'exams-5',
      title: 'পরীক্ষা যোদ্ধা',
      desc: '৫টি সময়বদ্ধ মডেল টেস্ট দিন',
      icon: 'shield',
      unlocked: examSessions >= 5,
    },
    {
      id: 'xp-500',
      title: '৫০০ XP অর্জন',
      desc: 'মোট ৫০০ XP সংগ্রহ করুন',
      icon: 'trophy',
      unlocked: xp >= 500,
    },
  ];

  return {
    xp,
    level,
    levelTitle: currentStep.title,
    levelMinXp,
    nextLevelXp,
    levelProgress,
    streak,
    bestStreak,
    accuracy,
    correctTotal,
    wrongTotal,
    attemptedTotal,
    sessionsCount,
    examSessions,
    totalTimeSecs,
    last7Days,
    subjectMastery,
    achievements,
  };
}
