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

/**
 * Classifies a question bank category strictly into one of the 7 BCS syllabus IDs
 * so substring overlaps (e.g. "বাংলা" inside "বাংলাদেশ বিষয়াবলি") never cross-contaminate.
 */
export function matchCategoryToSyllabusId(
  cat: string,
): 'bn' | 'en' | 'bd' | 'intl' | 'math_mental' | 'sci_ict' | 'geo_ethics' | null {
  const raw = (cat || '').trim().toLowerCase();
  if (!raw) return null;

  // 1. Bangladesh Affairs MUST be tested before Bangla to prevent "বাংলা" substring collision
  if (/(বাংলাদেশ|bangladesh|মুক্তিযুদ্ধ|সংবিধান)/.test(raw)) return 'bd';
  // 2. Geography, Environment & Ethics
  if (/(ভূগোল|পরিবেশ|দুর্যোগ|নৈতিকতা|সুশাসন|geography|ethics)/.test(raw)) {
    return 'geo_ethics';
  }
  // 3. Science & ICT
  if (/(বিজ্ঞান|আইসিটি|কম্পিউটার|তথ্য\s*প্রযুক্তি|science|\bict\b|computer)/.test(raw)) {
    return 'sci_ict';
  }
  // 4. Math & Mental Ability
  if (/(গণিত|মানসিক|অংক|অঙ্ক|math|mental)/.test(raw)) return 'math_mental';
  // 5. International Affairs / GK
  if (/(আন্তর্জাতিক|international|বিশ্ব|সাধারণ\s*জ্ঞান|জিকে|affairs|\bgk\b)/.test(raw)) {
    return 'intl';
  }
  // 6. English
  if (/(ইংরেজি|ইংলিশ|english)/.test(raw)) return 'en';
  // 7. Bangla Language & Literature
  if (/(বাংলা|bangla|bengali|ব্যাকরণ|সাহিত্য)/.test(raw)) return 'bn';

  return null;
}

const BUCKET_TO_SYLLABUS_ID: Record<
  string,
  'bn' | 'en' | 'bd' | 'intl' | 'math_mental' | 'sci_ict' | 'geo_ethics'
> = {
  bangla: 'bn',
  english: 'en',
  bd: 'bd',
  intl: 'intl',
  math_mental: 'math_mental',
  science_ict: 'sci_ict',
  geo_ethics: 'geo_ethics',
};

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
    const syllabusId = BUCKET_TO_SYLLABUS_ID[bucket.id];
    const candidates = shuffleArray(
      allQuestions.filter((q) => {
        if (usedIds.has(q.id)) return false;
        return matchCategoryToSyllabusId(q.cat) === syllabusId;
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

// ==================== 2. BCS Syllabus Coverage & Study Tracker ====================

export interface SyllabusTopic {
  id: string;
  title: string;
  keywords: string[];
}

export interface SyllabusSubject {
  id: 'bn' | 'en' | 'bd' | 'intl' | 'math_mental' | 'sci_ict' | 'geo_ethics';
  title: string;
  marks: number;
  keywords: string[];
  topics: SyllabusTopic[];
}

export const BCS_SYLLABUS_SUBJECTS: SyllabusSubject[] = [
  {
    id: 'bn',
    title: 'বাংলা ভাষা ও সাহিত্য',
    marks: 35,
    keywords: ['বাংলা', 'bangla', 'bengali', 'ব্যাকরণ', 'সাহিত্য'],
    topics: [
      {
        id: 'bn_gram_1',
        title: 'ধ্বনি, বর্ণ, সন্ধি ও ণ-ত্ব/ষ-ত্ব বিধান',
        keywords: ['ধ্বনি', 'বর্ণ', 'স্বরধ্বনি', 'ব্যঞ্জনধ্বনি', 'সন্ধি', 'ণ-ত্ব', 'ষ-ত্ব', 'ণত্ব', 'ষত্ব', 'বানান', 'শুদ্ধ বানান', 'অশুদ্ধ'],
      },
      {
        id: 'bn_gram_2',
        title: 'সমাস, প্রত্যয়, উপসর্গ ও শব্দভান্ডার',
        keywords: ['সমাস', 'প্রত্যয়', 'প্রত্যয়', 'উপসর্গ', 'তৎসম', 'তদ্ভব', 'দেশি শব্দ', 'বিদেশি শব্দ', 'সমার্থক', 'বিপরীত শব্দ', 'শব্দভান্ডার', 'পারিভাষিক'],
      },
      {
        id: 'bn_gram_3',
        title: 'কারক-বিভক্তি, বাগধারা ও বাক্য শুদ্ধি',
        keywords: ['কারক', 'বিভক্তি', 'বাগধারা', 'প্রবাদ', 'বাক্য শুদ্ধি', 'বাক্যের', 'এক কথায়', 'এক কথায়', 'ক্রিয়াপদ', 'বিশেষ্য', 'বিশেষণ', 'যতিচিহ্ন', 'বিরামচিহ্ন'],
      },
      {
        id: 'bn_lit_1',
        title: 'প্রাচীন ও মধ্যযুগ (চর্যাপদ, মঙ্গলকাব্য, বৈষ্ণব পদাবলি)',
        keywords: ['চর্যাপদ', 'চন্ডীদাস', 'চণ্ডীদাস', 'মঙ্গলকাব্য', 'বৈষ্ণব', 'আলাওল', 'শ্রীকৃষ্ণকীর্তন', 'পদাবলি', 'মধ্যযুগ', 'প্রাচীন যুগ', 'ভারতচন্দ্র', 'মুকুন্দরাম', 'বিদ্যাপতি', 'দৌলত কাজী'],
      },
      {
        id: 'bn_lit_2',
        title: 'আধুনিক যুগ (রবীন্দ্র, নজরুল, ফররুখ, জসীমউদ্‌দীন)',
        keywords: ['রবীন্দ্র', 'নজরুল', 'বঙ্কিম', 'মধুসূদন', 'শরৎচন্দ্র', 'জসীম', 'ফররুখ', 'জীবনানন্দ', 'কায়কোবাদ', 'রোকেয়া', 'সুকান্ত', 'শামসুর', 'হুমায়ূন', 'উপন্যাস', 'কাব্যগ্রন্থ', 'নাটক', 'ছোটগল্প', 'প্রবন্ধ', 'রচয়িতা'],
      },
    ],
  },
  {
    id: 'en',
    title: 'English Language & Literature',
    marks: 35,
    keywords: ['ইংরেজি', 'ইংলিশ', 'english'],
    topics: [
      {
        id: 'en_gram_1',
        title: 'Parts of Speech, Tense & Voice/Narration',
        keywords: ['noun', 'pronoun', 'adjective', 'adverb', 'verb', 'conjunction', 'tense', 'voice', 'passive', 'narration', 'indirect speech', 'conditional', 'gerund', 'participle', 'infinitive'],
      },
      {
        id: 'en_gram_2',
        title: 'Preposition, Idioms, Phrases & Corrections',
        keywords: ['preposition', 'idiom', 'phrase', 'correct sentence', 'article', 'appropriate', 'fill in the blank', 'choose the correct'],
      },
      {
        id: 'en_voc_1',
        title: 'Synonyms, Antonyms & One-word Substitution',
        keywords: ['synonym', 'antonym', 'opposite', 'meaning of', 'closest meaning', 'one word', 'correctly spelled', 'spelling'],
      },
      {
        id: 'en_lit_1',
        title: 'English Literature (Elizabethan, Romantic, Victorian, Modern)',
        keywords: ['shakespeare', 'milton', 'wordsworth', 'keats', 'shelley', 'byron', 'tennyson', 'dickens', 'eliot', 'yeats', 'bernard shaw', 'novel', 'poem', 'play', 'sonnet', 'dramatist', 'poet', 'literature', 'author of'],
      },
    ],
  },
  {
    id: 'bd',
    title: 'বাংলাদেশ বিষয়াবলি',
    marks: 30,
    keywords: ['বাংলাদেশ', 'bangladesh', 'সংবিধান', 'মুক্তিযুদ্ধ'],
    topics: [
      {
        id: 'bd_1',
        title: 'প্রাচীন বাংলার ইতিহাস ও ঐতিহ্য',
        keywords: ['প্রাচীন', 'পাল', 'সেন', 'মৌর্য', 'গুপ্ত', 'সুলতানি', 'মুঘল', 'বখতিয়ার', 'শায়েস্তা', 'জনপদ', 'গৌড়', 'পুণ্ড্র', 'সমতট'],
      },
      {
        id: 'bd_2',
        title: 'ভাষা আন্দোলন ও ১৯৭১ মুক্তিযুদ্ধ',
        keywords: ['ভাষা আন্দোলন', '১৯৫২', 'মুক্তিযুদ্ধ', '১৯৭১', 'বঙ্গবন্ধু', 'মুজিবনগর', 'সেক্টর', 'বীরশ্রেষ্ঠ', 'স্বাধীনতা', '২১ ফেব্রুয়ারি', 'ছয় দফা'],
      },
      {
        id: 'bd_3',
        title: 'বাংলাদেশের সংবিধান ও শাসনব্যবস্থা',
        keywords: ['সংবিধান', 'অনুচ্ছেদ', 'সংশোধনী', 'জাতীয় সংসদ', 'সংসদ', 'রাষ্ট্রপতি', 'প্রধানমন্ত্রী', 'সুপ্রিম কোর্ট', 'নির্বাচন কমিশন', 'মৌলিক অধিকার'],
      },
      {
        id: 'bd_4',
        title: 'অর্থনীতি, কৃষি, বাজেট ও সাম্প্রতিক উন্নয়ন',
        keywords: ['অর্থনীতি', 'বাজেট', 'জিডিপি', 'কৃষি', 'ব্যাংক', 'পদ্মা সেতু', 'মেট্রোরেল', 'বিদ্যুৎ', 'রপ্তানি', 'আমদানি', 'জনশুমারি', 'বন্দর'],
      },
    ],
  },
  {
    id: 'intl',
    title: 'আন্তর্জাতিক বিষয়াবলি',
    marks: 20,
    keywords: ['আন্তর্জাতিক', 'international', 'সাধারণ জ্ঞান', 'gk'],
    topics: [
      {
        id: 'intl_1',
        title: 'বৈশ্বিক ইতিহাস ও ভূ-রাজনীতি',
        keywords: ['বিশ্বযুদ্ধ', 'ফরাসি বিপ্লব', 'শিল্প বিপ্লব', 'রাজধানী', 'মুদ্রা', 'মহাদেশ', 'উপনিবেশ', 'সাম্রাজ্য', 'জাতিরাষ্ট্র'],
      },
      {
        id: 'intl_2',
        title: 'জাতিসংঘ ও আন্তর্জাতিক সংস্থাসমূহ',
        keywords: ['জাতিসংঘ', 'ইউনেস্কো', 'unesco', 'unicef', 'who', 'wto', 'imf', 'world bank', 'ওআইসি', 'ন্যাটো', 'nato', 'সার্ক', 'saarc', 'আসিয়ান', 'ব্রিকস', 'সদর দপ্তর', 'সংস্থা'],
      },
      {
        id: 'intl_3',
        title: 'পরিবেশগত কূটনীতি, চুক্তি ও সাম্প্রতিক বিশ্ব',
        keywords: ['চুক্তি', 'সনদ', 'সম্মেলন', 'প্যারিস', 'কিয়োটো', 'নোবেল', 'পুরস্কার', 'অলিম্পিক', 'বিশ্বকাপ', 'প্রণালী', 'সীমান্ত'],
      },
    ],
  },
  {
    id: 'math_mental',
    title: 'গাণিতিক যুক্তি ও মানসিক দক্ষতা',
    marks: 30,
    keywords: ['গণিত', 'মানসিক', 'অংক', 'math', 'mental'],
    topics: [
      {
        id: 'math_1',
        title: 'পাটিগণিত (শতকরা, সুদকষা, অনুপাত, লাভ-ক্ষতি)',
        keywords: ['শতকরা', '%', 'সুদ', 'মুনাফা', 'লাভ', 'ক্ষতি', 'অনুপাত', 'গড়', 'গড়', 'বয়স', 'ল.সা.গু', 'গ.সা.গু', 'ভগ্নাংশ', 'গতিবেগ'],
      },
      {
        id: 'math_2',
        title: 'বীজগণিত, সূচক, লগারিদম ও সেট-বিন্যাস',
        keywords: ['সমীকরণ', 'বীজগণিত', 'সূচক', 'লগ', 'log', 'সেট', 'ধারা', 'সমাবেশ', 'বিন্যাস', 'সম্ভাবনা', 'উৎপাদক', 'বর্গ', 'ঘন'],
      },
      {
        id: 'math_3',
        title: 'জ্যামিতি, পরিমিতি ও মানসিক দক্ষতা',
        keywords: ['ত্রিভুজ', 'বৃত্ত', 'কোণ', 'চতুর্ভুজ', 'আয়ত', 'ক্ষেত্রফল', 'পরিসীমা', 'আয়তন', 'ঘড়ি', 'দিক', 'সম্পর্ক', 'সিরিজ', 'আয়না', 'মানসিক'],
      },
    ],
  },
  {
    id: 'sci_ict',
    title: 'সাধারণ বিজ্ঞান ও কম্পিউটার/আইসিটি',
    marks: 30,
    keywords: ['বিজ্ঞান', 'আইসিটি', 'কম্পিউটার', 'science', 'ict', 'computer'],
    topics: [
      {
        id: 'sci_1',
        title: 'ভৌত, রসায়ন ও জীববিজ্ঞান মৌলিক বিষয়',
        keywords: ['ভিটামিন', 'রক্ত', 'কোষ', 'রোগ', 'ভাইরাস', 'ব্যাকটেরিয়া', 'অ্যাসিড', 'ক্ষার', 'মৌল', 'পরমাণু', 'আলো', 'শব্দ', 'চৌম্বক', 'তাপ', 'হরমোন', 'সালোকসংশ্লেষণ'],
      },
      {
        id: 'ict_1',
        title: 'কম্পিউটার হার্ডওয়্যার, সফটওয়্যার ও নেটওয়ার্কিং',
        keywords: ['cpu', 'ram', 'rom', 'মেমোরি', 'হার্ডওয়্যার', 'সফটওয়্যার', 'ইনপুট', 'আউটপুট', 'অপারেটিং', 'ইন্টারনেট', 'নেটওয়ার্ক', 'রাউটার', 'মডেম', 'http', 'wifi', 'প্রোটোকল'],
      },
      {
        id: 'ict_2',
        title: 'সংখ্যা পদ্ধতি, লজিক গেট ও সাইবার নিরাপত্তা',
        keywords: ['বাইনারি', 'অক্টাল', 'হেক্সাডেসিমাল', 'বিট', 'বাইট', 'লজিক', 'গেট', 'sql', 'ডেটাবেস', 'ম্যালওয়্যার', 'ফায়ারওয়াল', 'ক্লাউড', 'সাইবার', 'html'],
      },
    ],
  },
  {
    id: 'geo_ethics',
    title: 'ভূগোল, পরিবেশ ও নৈতিকতা-সুশাসন',
    marks: 20,
    keywords: ['ভূগোল', 'পরিবেশ', 'নৈতিকতা', 'সুশাসন', 'geography', 'ethics'],
    topics: [
      {
        id: 'geo_1',
        title: 'বাংলাদেশ ও বিশ্বের ভৌগোলিক অবস্থান ও নদ-নদী',
        keywords: ['নদী', 'নদ', 'পাহাড়', 'পর্বত', 'সাগর', 'মহাসাগর', 'দ্বীপ', 'বন্দর', 'সীমানা', 'অক্ষাংশ', 'দ্রাঘিমা', 'মালভূমি'],
      },
      {
        id: 'geo_2',
        title: 'জলবায়ু পরিবর্তন ও দুর্যোগ ব্যবস্থাপনা',
        keywords: ['জলবায়ু', 'দুর্যোগ', 'ঘূর্ণিঝড়', 'বন্যা', 'ভূমিকম্প', 'গ্রিনহাউস', 'ওজোন', 'পরিবেশ', 'দূষণ', 'বনায়ন', 'সুন্দরবন'],
      },
      {
        id: 'eth_1',
        title: 'নৈতিকতা, মূল্যবোধ ও সুশাসন',
        keywords: ['নৈতিকতা', 'মূল্যবোধ', 'সুশাসন', 'সততা', 'জবাবদিহিতা', 'স্বচ্ছতা', 'নাগরিক', 'কর্তব্য', 'আইনের শাসন', 'দুর্নীতি'],
      },
    ],
  },
];

/**
 * Partitions a subject's questions cleanly so each question belongs to at most ONE
 * best-matching chapter (never duplicated across chapters, and never contaminated by distractor options).
 */
function partitionSubjectQuestions(
  allQuestions: Question[],
  subjectId: SyllabusSubject['id'],
): { subjectPool: Question[]; topicMap: Record<string, Question[]> } {
  const subjectPool = allQuestions.filter(
    (q) => matchCategoryToSyllabusId(q.cat) === subjectId,
  );
  const subject = BCS_SYLLABUS_SUBJECTS.find((s) => s.id === subjectId);
  const topicMap: Record<string, Question[]> = {};
  if (!subject) return { subjectPool, topicMap };

  subject.topics.forEach((t) => {
    topicMap[t.id] = [];
  });

  for (const q of subjectPool) {
    const catLower = (q.cat || '').toLowerCase();
    const stemLower = `${catLower} ${(q.q || '').toLowerCase()}`;

    let bestTopicId: string | null = null;
    let bestScore = 0;

    for (const topic of subject.topics) {
      let score = 0;
      for (const kw of topic.keywords) {
        if (stemLower.includes(kw.toLowerCase())) {
          score += 1;
        }
      }
      if (score > 0) {
        // Respect explicit category tags like "বাংলা সাহিত্য" vs "বাংলা ব্যাকরণ"
        if (subjectId === 'bn') {
          if (catLower.includes('সাহিত্য') && topic.id.startsWith('bn_lit_')) score += 3;
          if (catLower.includes('ব্যাকরণ') && topic.id.startsWith('bn_gram_')) score += 3;
        } else if (subjectId === 'en') {
          if (catLower.includes('literature') && topic.id === 'en_lit_1') score += 3;
        } else if (subjectId === 'sci_ict') {
          if (/(ict|কম্পিউটার|আইসিটি|তথ্য)/.test(catLower) && topic.id.startsWith('ict_')) {
            score += 3;
          }
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestTopicId = topic.id;
      }
    }

    if (bestTopicId && topicMap[bestTopicId]) {
      topicMap[bestTopicId].push(q);
    }
  }

  return { subjectPool, topicMap };
}

/**
 * Returns strictly matched questions for a BCS syllabus subject and optional chapter/topic.
 * Never leaks questions from other subjects or falls back to unrelated questions.
 */
export function getQuestionsForSyllabus(
  allQuestions: Question[],
  subjectId: SyllabusSubject['id'],
  topicId?: string,
): Question[] {
  const { subjectPool, topicMap } = partitionSubjectQuestions(allQuestions, subjectId);
  if (!topicId) return subjectPool;
  return topicMap[topicId] || [];
}

/**
 * Returns categories in the user's question bank that sit outside the 7 core BCS buckets
 * (for example: ব্যবস্থাপনা, ব্যবসায় যোগাযোগ) so they remain organized cleanly by exact category.
 */
export function getBankOtherCategories(
  allQuestions: Question[],
): { cat: string; count: number }[] {
  const counts: Record<string, number> = {};
  allQuestions.forEach((q) => {
    if (!q.cat || q.cat === 'Uncategorized') return;
    if (matchCategoryToSyllabusId(q.cat) === null) {
      counts[q.cat] = (counts[q.cat] || 0) + 1;
    }
  });
  return Object.entries(counts)
    .map(([cat, count]) => ({ cat, count }))
    .sort((a, b) => a.cat.localeCompare(b.cat, 'bn'));
}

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
