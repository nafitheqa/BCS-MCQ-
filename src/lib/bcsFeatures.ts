import { shuffleArray } from './parser';
import type { HistoryEntry, Question } from '../types';

// ==================== 1. Full 200-Mark BCS Preliminary Mock Test ====================

export interface BcsMockBucket {
  id: string;
  label: string;
  target: number;
  keywords: string[];
}

export const BCS_200_BUCKETS: BcsMockBucket[] = [
  {
    id: 'bangla',
    label: 'বাংলা ভাষা ও সাহিত্য',
    target: 35,
    keywords: ['বাংলা', 'bangla', 'bengali', 'ব্যাকরণ', 'সাহিত্য'],
  },
  {
    id: 'english',
    label: 'ইংরেজি ভাষা ও সাহিত্য',
    target: 35,
    keywords: ['ইংরেজি', 'ইংলিশ', 'english'],
  },
  {
    id: 'bd',
    label: 'বাংলাদেশ বিষয়াবলি',
    target: 30,
    keywords: ['বাংলাদেশ', 'মুক্তিযুদ্ধ', 'সংবিধান', 'bangladesh'],
  },
  {
    id: 'intl',
    label: 'আন্তর্জাতিক বিষয়াবলি',
    target: 20,
    keywords: ['আন্তর্জাতিক', 'বিশ্ব', 'international', 'সাধারণ জ্ঞান', 'gk', 'affairs'],
  },
  {
    id: 'math_mental',
    label: 'গণিত ও মানসিক দক্ষতা',
    target: 30,
    keywords: ['গণিত', 'মানসিক', 'অংক', 'অঙ্ক', 'math', 'mental'],
  },
  {
    id: 'science_ict',
    label: 'বিজ্ঞান ও আইসিটি',
    target: 30,
    keywords: ['বিজ্ঞান', 'আইসিটি', 'কম্পিউটার', 'তথ্য', 'science', 'ict', 'computer'],
  },
  {
    id: 'geo_ethics',
    label: 'ভূগোল, পরিবেশ ও নৈতিকতা',
    target: 20,
    keywords: ['ভূগোল', 'পরিবেশ', 'দুর্যোগ', 'নৈতিকতা', 'সুশাসন', 'geography', 'ethics'],
  },
];

export interface Bcs200BuildResult {
  questions: Question[];
  breakdown: { id: string; label: string; target: number; actual: number }[];
}

export function buildBcs200MockExam(allQuestions: Question[]): Bcs200BuildResult {
  const maxTarget = Math.min(200, allQuestions.length);
  const usedIds = new Set<string>();
  const picked: Question[] = [];
  const breakdown: { id: string; label: string; target: number; actual: number }[] = [];

  for (const bucket of BCS_200_BUCKETS) {
    const candidates = shuffleArray(
      allQuestions.filter((q) => {
        if (usedIds.has(q.id)) return false;
        const cat = q.cat.toLowerCase();
        return bucket.keywords.some((kw) => cat.includes(kw.toLowerCase()));
      }),
    );
    const take = candidates.slice(0, bucket.target);
    take.forEach((q) => {
      usedIds.add(q.id);
      picked.push(q);
    });
    breakdown.push({
      id: bucket.id,
      label: bucket.label,
      target: bucket.target,
      actual: take.length,
    });
  }

  // Fill remaining slots up to 200 so user gets a complete mock paper even with an unbalanced bank
  if (picked.length < maxTarget) {
    const leftover = shuffleArray(allQuestions.filter((q) => !usedIds.has(q.id)));
    for (const q of leftover) {
      if (picked.length >= maxTarget) break;
      usedIds.add(q.id);
      picked.push(q);
    }
  }

  return {
    questions: picked,
    breakdown,
  };
}

// ==================== 2. Weakness Tracker ====================

export interface WeakSubjectSummary {
  subject: string;
  attempted: number;
  correct: number;
  wrong: number;
  accuracy: number;
  mistakeCount: number;
  severity: 'critical' | 'moderate' | 'watch';
}

export function analyzeWeakSubjects(
  history: HistoryEntry[],
  allQuestions: Question[],
  mistakeIds: string[],
): WeakSubjectSummary[] {
  const byCat: Record<string, { correct: number; total: number }> = {};
  history.forEach((h) => {
    if (!h.cm) return;
    Object.entries(h.cm).forEach(([cat, pair]) => {
      if (!Array.isArray(pair) || pair.length < 2) return;
      byCat[cat] = byCat[cat] || { correct: 0, total: 0 };
      byCat[cat].correct += Number(pair[0]) || 0;
      byCat[cat].total += Number(pair[1]) || 0;
    });
  });

  const mistakeSet = new Set(mistakeIds);
  const mistakesByCat: Record<string, number> = {};
  allQuestions.forEach((q) => {
    if (mistakeSet.has(q.id)) {
      mistakesByCat[q.cat] = (mistakesByCat[q.cat] || 0) + 1;
    }
  });

  const allSubjects = new Set([
    ...Object.keys(byCat),
    ...Object.keys(mistakesByCat),
  ]);

  const results: WeakSubjectSummary[] = [];
  allSubjects.forEach((subject) => {
    const stats = byCat[subject] || { correct: 0, total: 0 };
    const mistakes = mistakesByCat[subject] || 0;
    const wrong = Math.max(0, stats.total - stats.correct);
    const accuracy = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;

    // Flag subjects with <72% accuracy (with at least 3 questions) OR >=2 unresolved mistakes
    if ((stats.total >= 3 && accuracy < 72) || mistakes >= 2) {
      const severity: WeakSubjectSummary['severity'] =
        (stats.total >= 3 && accuracy < 50) || mistakes >= 5
          ? 'critical'
          : (stats.total >= 3 && accuracy < 65) || mistakes >= 3
            ? 'moderate'
            : 'watch';

      results.push({
        subject,
        attempted: stats.total,
        correct: stats.correct,
        wrong,
        accuracy,
        mistakeCount: mistakes,
        severity,
      });
    }
  });

  return results.sort((a, b) => {
    if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
    return b.mistakeCount - a.mistakeCount;
  });
}

export function buildWeaknessFocusPool(
  allQuestions: Question[],
  weakSubjects: WeakSubjectSummary[],
  mistakeIds: string[],
  limitCount = 20,
): Question[] {
  const mistakeSet = new Set(mistakeIds);
  const weakSet = new Set(weakSubjects.slice(0, 4).map((w) => w.subject));

  const mistakeQs = shuffleArray(allQuestions.filter((q) => mistakeSet.has(q.id)));
  const weakCatQs = shuffleArray(
    allQuestions.filter((q) => !mistakeSet.has(q.id) && weakSet.has(q.cat)),
  );
  return [...mistakeQs, ...weakCatQs].slice(0, limitCount);
}

// ==================== 3. BCS Syllabus Coverage & Study Tracker ====================

export interface SyllabusSubject {
  id: string;
  title: string;
  marks: number;
  keywords: string[];
  topics: { id: string; title: string }[];
}

export const BCS_SYLLABUS_SUBJECTS: SyllabusSubject[] = [
  {
    id: 'bn',
    title: 'বাংলা ভাষা ও সাহিত্য',
    marks: 35,
    keywords: ['বাংলা', 'bangla', 'bengali'],
    topics: [
      { id: 'bn_gram_1', title: 'ধ্বনি, বর্ণ, সন্ধি ও ণ-ত্ব/ষ-ত্ব বিধান' },
      { id: 'bn_gram_2', title: 'সমাস, প্রত্যয়, উপসর্গ ও শব্দভান্ডার' },
      { id: 'bn_gram_3', title: 'কারক-বিভক্তি, বাগধারা ও বাক্য শুদ্ধি' },
      { id: 'bn_lit_1', title: 'প্রাচীন ও মধ্যযুগ (চর্যাপদ, মঙ্গলকাব্য, বৈষ্ণব পদাবলি)' },
      { id: 'bn_lit_2', title: 'আধুনিক যুগ (রবীন্দ্র, নজরুল, ফররুখ, জসীমউদ্‌দীন)' },
    ],
  },
  {
    id: 'en',
    title: 'English Language & Literature',
    marks: 35,
    keywords: ['ইংরেজি', 'ইংলিশ', 'english'],
    topics: [
      { id: 'en_gram_1', title: 'Parts of Speech, Tense & Voice/Narration' },
      { id: 'en_gram_2', title: 'Preposition, Idioms, Phrases & Corrections' },
      { id: 'en_voc_1', title: 'Synonyms, Antonyms & One-word Substitution' },
      { id: 'en_lit_1', title: 'English Literature (Elizabethan, Romantic, Victorian, Modern)' },
    ],
  },
  {
    id: 'bd',
    title: 'বাংলাদেশ বিষয়াবলি',
    marks: 30,
    keywords: ['বাংলাদেশ', 'bangladesh', 'সংবিধান', 'মুক্তিযুদ্ধ'],
    topics: [
      { id: 'bd_1', title: 'প্রাচীন বাংলার ইতিহাস ও ঐতিহ্য' },
      { id: 'bd_2', title: 'ভাষা আন্দোলন ও ১৯৭১ মুক্তিযুদ্ধ' },
      { id: 'bd_3', title: 'বাংলাদেশের সংবিধান ও শাসনব্যবস্থা' },
      { id: 'bd_4', title: 'অর্থনীতি, কৃষি, বাজেট ও সাম্প্রতিক উন্নয়ন' },
    ],
  },
  {
    id: 'intl',
    title: 'আন্তর্জাতিক বিষয়াবলি',
    marks: 20,
    keywords: ['আন্তর্জাতিক', 'international', 'সাধারণ জ্ঞান', 'gk'],
    topics: [
      { id: 'intl_1', title: 'বৈশ্বিক ইতিহাস ও ভূ-রাজনীতি' },
      { id: 'intl_2', title: 'জাতিসংঘ ও আন্তর্জাতিক সংস্থাসমূহ' },
      { id: 'intl_3', title: 'পরিবেশগত কূটনীতি, চুক্তি ও সাম্প্রতিক বিশ্ব' },
    ],
  },
  {
    id: 'math_mental',
    title: 'গাণিতিক যুক্তি ও মানসিক দক্ষতা',
    marks: 30,
    keywords: ['গণিত', 'মানসিক', 'অংক', 'math', 'mental'],
    topics: [
      { id: 'math_1', title: 'পাটিগণিত (শতকরা, সুদকষা, অনুপাত, লাভ-ক্ষতি)' },
      { id: 'math_2', title: 'বীজগণিত, সূচক, লগারিদম ও সেট-বিন্যাস' },
      { id: 'math_3', title: 'জ্যামিতি, পরিমিতি ও মানসিক দক্ষতা' },
    ],
  },
  {
    id: 'sci_ict',
    title: 'সাধারণ বিজ্ঞান ও কম্পিউটার/আইসিটি',
    marks: 30,
    keywords: ['বিজ্ঞান', 'আইসিটি', 'কম্পিউটার', 'science', 'ict', 'computer'],
    topics: [
      { id: 'sci_1', title: 'ভৌত, রসায়ন ও জীববিজ্ঞান মৌলিক বিষয়' },
      { id: 'ict_1', title: 'কম্পিউটার হার্ডওয়্যার, সফটওয়্যার ও নেটওয়ার্কিং' },
      { id: 'ict_2', title: 'সংখ্যা পদ্ধতি, লজিক গেট ও সাইবার নিরাপত্তা' },
    ],
  },
  {
    id: 'geo_ethics',
    title: 'ভূগোল, পরিবেশ ও নৈতিকতা-সুশাসন',
    marks: 20,
    keywords: ['ভূগোল', 'পরিবেশ', 'নৈতিকতা', 'সুশাসন', 'geography', 'ethics'],
    topics: [
      { id: 'geo_1', title: 'বাংলাদেশ ও বিশ্বের ভৌগোলিক অবস্থান ও নদ-নদী' },
      { id: 'geo_2', title: 'জলবায়ু পরিবর্তন ও দুর্যোগ ব্যবস্থাপনা' },
      { id: 'eth_1', title: 'নৈতিকতা, মূল্যবোধ ও সুশাসন' },
    ],
  },
];

const SYLLABUS_DONE_KEY = 'proggachorcha_syllabus_done_v1';

export function loadSyllabusDoneMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SYLLABUS_DONE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function saveSyllabusDoneMap(next: Record<string, boolean>): void {
  try {
    localStorage.setItem(SYLLABUS_DONE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function getSyllabusCoveragePct(
  doneMap: Record<string, boolean>,
): { completed: number; total: number; pct: number } {
  let total = 0;
  let completed = 0;
  BCS_SYLLABUS_SUBJECTS.forEach((subj) => {
    subj.topics.forEach((t) => {
      total++;
      if (doneMap[t.id]) completed++;
    });
  });
  return {
    completed,
    total,
    pct: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}

// ==================== 4. Offline Question Pack & Sync Queue ====================

const OFFLINE_PACK_KEY = 'proggachorcha_offline_pack_v1';
const OFFLINE_SYNC_Q_KEY = 'proggachorcha_offline_sync_q_v1';

export interface OfflinePackMeta {
  count: number;
  savedAt: number;
  questions: Question[];
}

export function saveOfflineQuestionPack(questions: Question[]): OfflinePackMeta | null {
  if (!questions.length) return null;
  const payload: OfflinePackMeta = {
    count: questions.length,
    savedAt: Date.now(),
    questions,
  };
  try {
    localStorage.setItem(OFFLINE_PACK_KEY, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

export function loadOfflineQuestionPack(): OfflinePackMeta | null {
  try {
    const raw = localStorage.getItem(OFFLINE_PACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflinePackMeta>;
    if (!parsed || !Array.isArray(parsed.questions) || !parsed.questions.length) {
      return null;
    }
    return {
      count: Number(parsed.count) || parsed.questions.length,
      savedAt: Number(parsed.savedAt) || Date.now(),
      questions: parsed.questions,
    };
  } catch {
    return null;
  }
}

export function loadOfflineSessionQueue(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(OFFLINE_SYNC_Q_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineSession(entry: HistoryEntry): HistoryEntry[] {
  const existing = loadOfflineSessionQueue();
  const deduped = [entry, ...existing.filter((x) => x.d !== entry.d)].slice(0, 50);
  try {
    localStorage.setItem(OFFLINE_SYNC_Q_KEY, JSON.stringify(deduped));
  } catch {
    // ignore
  }
  return deduped;
}

export function saveOfflineSessionQueue(queue: HistoryEntry[]): void {
  try {
    if (!queue.length) {
      localStorage.removeItem(OFFLINE_SYNC_Q_KEY);
    } else {
      localStorage.setItem(OFFLINE_SYNC_Q_KEY, JSON.stringify(queue));
    }
  } catch {
    // ignore
  }
}
