import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface MathFormulaItem {
  id: string;
  topic: string;
  title: string;
  shortcut: string;
  example: string;
  explanation: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface MathFormulaInput {
  topic: string;
  title: string;
  shortcut: string;
  example: string;
  explanation: string;
}

export const MATH_TOPIC_SUGGESTIONS = [
  'পাটিগণিত (শতকরা ও লাভ-ক্ষতি)',
  'পাটিগণিত (সুদকষা)',
  'পাটিগণিত (অনুপাত ও গড়)',
  'বীজগণিত (সূচক ও মান নির্ণয়)',
  'বীজগণিত (ঘন ও মান নির্ণয়)',
  'জ্যামিতি ও পরিমিতি',
  'ল.সা.গু ও গ.সা.গু',
  'মানসিক দক্ষতা',
];

export const DEFAULT_MATH_FORMULAS: MathFormulaInput[] = [
  {
    topic: 'পাটিগণিত (শতকরা ও লাভ-ক্ষতি)',
    title: 'মূল্য বৃদ্ধিতে ব্যবহার কমানোর শর্টকাট',
    shortcut: 'ব্যবহার কমাতে হবে = [r / (১০০ + r)] × ১০০%',
    example: 'চিনির মূল্য ২৫% বৃদ্ধি পেলে, ব্যবহার শতকরা কত কমালে খরচ অপরিবর্তিত থাকবে?',
    explanation: 'এখানে r = ২৫। তাই কমাতে হবে = [২৫ / (১০০ + ২৫)] × ১০০% = (২৫ / ১২৫) × ১০০% = ২০%।',
  },
  {
    topic: 'পাটিগণিত (সুদকষা)',
    title: 'সরল সুদের হার নির্ণয়',
    shortcut: 'সুদের হার (r) = (১০০ × সুদের পরিমাণ) / (আসল × সময়)',
    example: '৫০০ টাকার ৩ বছরের সরল সুদ ৭৫ টাকা হলে সুদের হার কত?',
    explanation: 'r = (১০০ × ৭৫) / (৫০০ × ৩) = ৭৫০০ / ১৫০০ = ৫%।',
  },
  {
    topic: 'বীজগণিত (সূচক ও মান নির্ণয়)',
    title: 'যদি (x + 1/x) = a হয়, তবে (x² + 1/x²) = কত?',
    shortcut: 'সূত্র: a² - ২',
    example: 'যদি (x + 1/x) = ৩ হয়, তবে (x² + 1/x²) এর মান কত?',
    explanation: 'মান বসিয়ে: ৩² - ২ = ৯ - ২ = ৭।',
  },
  {
    topic: 'বীজগণিত (ঘন ও মান নির্ণয়)',
    title: 'যদি (x + 1/x) = a হয়, তবে (x³ + 1/x³) = কত?',
    shortcut: 'সূত্র: a³ - ৩a',
    example: 'যদি (x + 1/x) = ৪ হয়, তবে (x³ + 1/x³) এর মান কত?',
    explanation: 'মান বসিয়ে: ৪³ - ৩(৪) = ৬৪ - ১২ = ৫২।',
  },
  {
    topic: 'জ্যামিতি ও পরিমিতি',
    title: 'বর্গক্ষেত্রের কর্ণের দৈর্ঘ্য ও ক্ষেত্রফল',
    shortcut: 'কর্ণ d = a√2 (যেখানে a হলো বাহু), ক্ষেত্রফল = a²',
    example: 'একটি বর্গক্ষেত্রের বাহু ৫ সেমি হলে তার কর্ণ কত?',
    explanation: 'কর্ণ = ৫√২ সেমি এবং ক্ষেত্রফল = ৫ × ৫ = ২৫ বর্গসেমি।',
  },
  {
    topic: 'ল.সা.গু ও গ.সা.গু',
    title: 'দুটি সংখ্যার গুণফল = (তাদের গ.সা.গু × ল.সা.গু)',
    shortcut: 'সংখ্যা দুটির গুণফল = গ.সা.গু × ল.সা.গু',
    example: 'দুটি সংখ্যার গ.সা.গু ৬ এবং ল.সা.গু ৬০; একটি সংখ্যা ১২ হলে অপরটি কত?',
    explanation: 'অপর সংখ্যা = (৬ × ৬০) / ১২ = ৩৬০ / ১২ = ৩০।',
  },
];

const COLLECTION_NAME = 'mathShortcuts';

function sanitizeInput(input: MathFormulaInput): MathFormulaInput {
  return {
    topic: String(input.topic || '').trim().slice(0, 120),
    title: String(input.title || '').trim().slice(0, 200),
    shortcut: String(input.shortcut || '').trim().slice(0, 1000),
    example: String(input.example || '').trim().slice(0, 1000),
    explanation: String(input.explanation || '').trim().slice(0, 2000),
  };
}

function makeShortcutId(): string {
  return `ms_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function mapDocToFormula(id: string, data: Record<string, unknown>): MathFormulaItem | null {
  const topic = typeof data.topic === 'string' ? data.topic.trim() : '';
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const shortcut = typeof data.shortcut === 'string' ? data.shortcut.trim() : '';
  if (!topic || !title || !shortcut) return null;
  const createdTs = data.createdAt as { toMillis?: () => number } | undefined;
  const updatedTs = data.updatedAt as { toMillis?: () => number } | undefined;
  return {
    id,
    topic,
    title,
    shortcut,
    example: typeof data.example === 'string' ? data.example : '',
    explanation: typeof data.explanation === 'string' ? data.explanation : '',
    createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : undefined,
    updatedAtMs: typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : undefined,
  };
}

export async function fetchMathShortcuts(): Promise<MathFormulaItem[]> {
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      orderBy('createdAt', 'asc'),
      limit(300),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToFormula(d.id, d.data() as Record<string, unknown>))
      .filter((item): item is MathFormulaItem => item !== null);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
  }
}

export async function createMathShortcut(input: MathFormulaInput): Promise<MathFormulaItem> {
  const payload = sanitizeInput(input);
  if (!payload.topic) {
    throw new Error('টপিক বা বিষয় লিখুন।');
  }
  if (!payload.title) {
    throw new Error('শিরোনাম লিখুন।');
  }
  if (!payload.shortcut) {
    throw new Error('শর্টকাট সূত্রটি লিখুন।');
  }

  const id = makeShortcutId();
  const path = `${COLLECTION_NAME}/${id}`;
  try {
    await setDoc(doc(db, COLLECTION_NAME, id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return { id, ...payload, createdAtMs: now, updatedAtMs: now };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMathShortcut(
  id: string,
  input: MathFormulaInput,
): Promise<MathFormulaItem> {
  const payload = sanitizeInput(input);
  if (!payload.topic) {
    throw new Error('টপিক বা বিষয় লিখুন।');
  }
  if (!payload.title) {
    throw new Error('শিরোনাম লিখুন।');
  }
  if (!payload.shortcut) {
    throw new Error('শর্টকাট সূত্রটি লিখুন।');
  }

  const path = `${COLLECTION_NAME}/${id}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, id), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return { id, ...payload, updatedAtMs: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMathShortcut(id: string): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultMathShortcuts(): Promise<MathFormulaItem[]> {
  try {
    const batch = writeBatch(db);
    const now = Date.now();
    const created: MathFormulaItem[] = [];
    DEFAULT_MATH_FORMULAS.forEach((raw, idx) => {
      const id = `default_m${idx + 1}`;
      const payload = sanitizeInput(raw);
      batch.set(doc(db, COLLECTION_NAME, id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id, ...payload, createdAtMs: now + idx, updatedAtMs: now + idx });
    });
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTION_NAME);
  }
}
