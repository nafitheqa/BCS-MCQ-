import { countCategories } from './parser';
import type { Question } from '../types';

const KINDS = {
  math: {
    names: ['math', 'গণিত', 'অংক', 'অঙ্ক'],
    def: 'Math',
    kw: [
      'sum of', 'average', 'percent', 'interest', 'profit', 'loss', 'speed', 'km/h',
      'area', 'volume', 'triangle', 'angle', 'log', 'factor', 'equation', 'ratio',
      'simple interest', 'tk.', 'how many', 'what is the value', 'square', 'perimeter',
      'remainder', 'divisible', 'কত', 'গড়', 'শতকরা', 'লাভ', 'ক্ষতি', 'ক্ষেত্রফল',
      'সুদ', 'অনুপাত', 'ঘনফল', 'বর্গ', 'ত্রিভুজ', 'সমীকরণ', 'ভাগশেষ', 'সরল',
    ],
  },
  computer: {
    names: ['computer', 'ict', 'কম্পিউটার', 'আইসিটি', 'তথ্য'],
    def: 'Computer & IT',
    kw: [
      'excel', 'windows', 'ctrl', 'alt+', 'sql', 'html', 'css', 'port', 'malware',
      'router', 'ram', 'rom', 'cpu', 'software', 'hardware', 'network', 'database',
      'internet', 'ransomware', 'spyware', 'saas', 'paas', 'iaas', 'pixel', 'binary',
      'byte', 'bit', 'keyboard', 'shortcut', 'computer', 'কম্পিউটার', 'ইন্টারনেট',
      'সফটওয়্যার', 'হার্ডওয়্যার', 'ডেটাবেস', 'নেটওয়ার্ক',
    ],
  },
  english: {
    names: ['english', 'ইংরেজি', 'ইংলিশ'],
    def: 'English',
    kw: [
      'synonym', 'antonym', 'choose the', 'fill in', 'spelled', 'spelling', 'idiom',
      'one word', 'meaning of', 'replace', 'underlined', 'passage', 'tense',
      'preposition', 'article', 'correct form', 'sentence', 'grammar', '__',
    ],
  },
  bangla: {
    names: ['bangla', 'bengali', 'বাংলা'],
    def: 'Bangla',
    kw: [
      'সমাস', 'সন্ধি', 'প্রত্যয়', 'উপসর্গ', 'বাগধারা', 'এক কথায়', 'সমার্থক',
      'বিপরীতার্থক', 'বিপরীত', 'কাব্য', 'উপন্যাস', 'রচনা', 'কবি', 'লেখক', 'নাটক',
      'বানান', 'ব্যাকরণ', 'কারক', 'বিভক্তি', 'শব্দ', 'বাক্য', 'ধ্বনি', 'অলংকার',
      'ছন্দ', 'সাধু', 'চলিত', 'ক্রিয়া', 'বিশেষ্য', 'বিশেষণ',
    ],
  },
  gk: {
    names: ['gk', 'general knowledge', 'সাধারণ জ্ঞান', 'জিকে', 'সাধারণজ্ঞান', 'affairs'],
    def: 'General Knowledge',
    kw: [
      'bangladesh', 'unesco', 'capital', 'which year', 'who wrote', 'who discovered',
      'which country', 'nobel', 'river', 'united nations', 'world', 'history',
      'বাংলাদেশ', 'বিশ্ব', 'সালে', 'রাজধানী', 'নদী', 'পুরস্কার', 'কোন দেশ',
      'জাতিসংঘ', 'ইতিহাস', 'মুক্তিযুদ্ধ', 'সংবিধান', 'বিজ্ঞান',
    ],
  },
} as const;

type KindKey = keyof typeof KINDS;
const KORDER: KindKey[] = ['computer', 'math', 'english', 'bangla', 'gk'];

function tokenize(t: string): string[] {
  return String(t).toLowerCase().match(/[a-z]+|[\u0980-\u09ff]+|\d+/g) || [];
}

function features(q: { q: string; opts: string[] }): string[] {
  const o = q.opts || [];
  const text = q.q + ' ' + o.join(' ');
  const t = tokenize(text);
  const bn = (text.match(/[\u0980-\u09ff]/g) || []).length;
  const la = (text.match(/[a-z]/gi) || []).length;
  t.push(bn > la ? '#bn' : '#en');
  if ((text.match(/\d+/g) || []).length >= 2) t.push('#num');
  if (/_{2,}/.test(text)) t.push('#blank');
  if (o.length && o.every((x) => x.trim().split(/\s+/).length <= 2)) t.push('#short');
  return t;
}

function ruleKind(q: { q: string; opts: string[] }): KindKey | null {
  const T = (q.q + ' ' + (q.opts || []).join(' ')).toLowerCase();
  const scores: Record<KindKey, number> = {
    computer: 0,
    math: 0,
    english: 0,
    bangla: 0,
    gk: 0,
  };
  const W = new Set(T.match(/[a-z]+/g) || []);
  const hit = (w: string) =>
    /^[a-z]+$/.test(w) ? W.has(w) || W.has(w + 's') : T.includes(w);

  for (const k of KORDER) {
    scores[k] = KINDS[k].kw.reduce((a, w) => a + (hit(w) ? 2 : 0), 0);
  }
  const nums = (q.q.match(/\d+(\.\d+)?/g) || []).length;
  if (nums >= 2) scores.math += 2;
  else if (nums === 1) scores.math += 0.5;

  const bn = (T.match(/[\u0980-\u09ff]/g) || []).length;
  const la = (T.match(/[a-z]/g) || []).length;
  if (la > bn * 2 && (q.opts || []).every((x) => x.trim().split(/\s+/).length <= 2)) {
    scores.english += 0.5;
  }

  let best: KindKey | null = null;
  let bv = 1.9;
  for (const k of KORDER) {
    if (scores[k] > bv) {
      bv = scores[k];
      best = k;
    }
  }
  return best;
}

function kindToCategory(k: KindKey, existing: Question[]): string {
  const cs = countCategories(existing);
  const names = Object.keys(cs).filter((c) => c !== 'Uncategorized');
  const hit = names
    .filter((c) => {
      const l = c.toLowerCase();
      return KINDS[k].names.some((n) => (n.length <= 3 ? l === n : l.includes(n)));
    })
    .sort((a, b) => cs[b] - cs[a]);
  return hit[0] || KINDS[k].def;
}

interface NBModel {
  cc: Record<string, number>;
  tc: Record<string, number>;
  wc: Record<string, Record<string, number>>;
  V: number;
  N: number;
}

function buildModel(existing: Question[]): NBModel | null {
  const labeled = existing.filter((q) => q.cat && q.cat !== 'Uncategorized');
  if (labeled.length < 8 || new Set(labeled.map((q) => q.cat)).size < 2) {
    return null;
  }
  const cc: Record<string, number> = {};
  const tc: Record<string, number> = {};
  const wc: Record<string, Record<string, number>> = {};
  const V = new Set<string>();

  labeled.forEach((q) => {
    cc[q.cat] = (cc[q.cat] || 0) + 1;
    wc[q.cat] = wc[q.cat] || {};
    tc[q.cat] = tc[q.cat] || 0;
    features(q).forEach((w) => {
      wc[q.cat][w] = (wc[q.cat][w] || 0) + 1;
      tc[q.cat]++;
      V.add(w);
    });
  });

  return { cc, tc, wc, V: V.size, N: labeled.length };
}

function predict(model: NBModel, q: { q: string; opts: string[] }) {
  const t = features(q);
  const sc: Record<string, number> = {};
  let maxVal = -Infinity;

  for (const c in model.cc) {
    let x = Math.log(model.cc[c] / model.N);
    const w = model.wc[c];
    for (const k of t) {
      x += Math.log(((w[k] || 0) + 0.5) / (model.tc[c] + 0.5 * model.V));
    }
    sc[c] = x;
    if (x > maxVal) maxVal = x;
  }

  let z = 0;
  let best = '';
  let bp = 0;
  for (const c in sc) {
    const p = Math.exp(sc[c] - maxVal);
    z += p;
    if (p > bp) {
      bp = p;
      best = c;
    }
  }
  return { cat: best, conf: z ? bp / z : 0 };
}

export function autoCategorize(
  q: { q: string; opts: string[] },
  existing: Question[],
): string {
  const model = buildModel(existing);
  const nb = model ? predict(model, q) : null;
  const rk = ruleKind(q);
  const rc = rk ? kindToCategory(rk, existing) : null;

  if (nb && nb.conf >= 0.6) return nb.cat;
  if (rc) return rc;
  if (nb && nb.conf >= 0.4) return nb.cat;
  return 'Uncategorized';
}
