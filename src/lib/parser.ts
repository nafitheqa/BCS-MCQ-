import { OPTION_LETTERS } from './constants';
import type { Question } from '../types';

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const normText = (s: unknown) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(^|\|)['\u2018\u2019"\u201c\u201d]+/g, '$1')
    .toLowerCase();

/** Strips BCS batch/edition citations (e.g. "(৪৬তম বিসিএস)", "[45th BCS]") from explanation text */
export function cleanExplanationText(raw?: string): string {
  if (!raw) return '';
  let text = String(raw);
  // 1. Parenthesized or bracketed BCS batch tags: (৪৬তম বিসিএস), [45th BCS Preliminary], (৩৮তম ও ৪১তম বিসিএস)
  text = text.replace(
    /\s*[\(\[【]\s*(?:[০-৯0-9]+(?:\s*(?:তম|st|nd|rd|th))?(?:\s*[,/&ও\-]\s*[০-৯0-9]+(?:\s*(?:তম|st|nd|rd|th))?)*)\s*(?:বিসিএস|বি\.সি\.এস\.?|BCS)(?:\s*(?:প্রিলিমিনারি|প্রিলি\.?|লিখিত|ভাইভা|পরীক্ষা|প্রশ্ন|Prelim(?:inary)?|Written))?\s*[\)\]】]/gi,
    '',
  );
  // 2. Leading or dash/comma separated BCS batch tags: "৪৬তম বিসিএস:", "— ৪৫তম বিসিএস"
  text = text.replace(
    /(?:^|\s*[—–\-|,/]\s*)(?:[০-৯0-9]+(?:\s*(?:তম|st|nd|rd|th))?(?:\s*[,/&ও]\s*[০-৯0-9]+(?:\s*(?:তম|st|nd|rd|th))?)*)\s*(?:বিসিএস|বি\.সি\.এস\.?|BCS)(?:\s*(?:প্রিলিমিনারি|প্রিলি\.?|লিখিত|ভাইভা|পরীক্ষা|প্রশ্ন|Prelim(?:inary)?|Written))?\s*[:：\-—–]?\s*/gi,
    ' ',
  );
  return text
    .replace(/\s+([।.,;!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Cross-device deterministic short ID so shared challenge links and bookmarks match identically on every phone */
export function stableQuestionId(cat: string, q: string): string {
  const input = normText(cat ? `${cat}|${q}` : q);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `q_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

export function countCategories(questions: Question[]): Record<string, number> {
  const m: Record<string, number> = {};
  questions.forEach((q) => {
    m[q.cat] = (m[q.cat] || 0) + 1;
  });
  return m;
}

export function splitOpts(input: unknown): string[] {
  const s = String(input ?? '').trim();
  if (!s) return [];
  let parts: string[];
  if (/\r?\n/.test(s)) {
    parts = s.split(/\r?\n/);
  } else if (s.includes('|')) {
    parts = s.split('|');
  } else {
    const inline = s.split(/\s+(?=\(?[A-Fa-f][.)]\s)/);
    parts = inline.length > 1 ? inline : [s];
  }
  return parts
    .map((x) => x.trim().replace(/^\(?[A-Fa-f][.)\]:]\s*/, ''))
    .filter(Boolean);
}

export function hasCategoryField(row: Record<string, unknown>): boolean {
  return ['category', 'cat', 'ক্যাটাগরি', 'বিষয়'].some(
    (k) => row[k] != null && String(row[k]).trim() !== '',
  );
}

export function parseCSV(input: string): Record<string, string>[] {
  const s = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuote = false;

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuote) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuote = false;
        }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuote = true;
    } else if (c === ',') {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else {
      cur += c;
    }
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push(row);

  if (rows.length < 2) {
    throw new Error('CSV-তে header ও অন্তত একটি প্রশ্ন লাগবে');
  }

  const headers = rows[0].map((h) =>
    h.toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, ''),
  );

  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = (r[i] || '').trim();
    });
    return obj;
  });
}

export function parseTXT(input: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let cat = '';
  let cur: {
    category: string;
    question: string;
    options: string[];
    answer?: string;
    explanation?: string;
  } | null = null;
  let last: 'question' | 'opt' | 'answer' | 'explanation' | null = null;

  const push = () => {
    if (cur && (cur.question || cur.options.length)) {
      out.push(cur);
    }
    cur = null;
    last = null;
  };

  input.split(/\r?\n/).forEach((raw) => {
    const l = raw.trim();
    if (!l) return;
    let m: RegExpMatchArray | null;

    if ((m = l.match(/^(?:category|cat|ক্যাটাগরি|বিষয়)\s*[:：]\s*(.+)$/i))) {
      push();
      cat = m[1].trim();
      return;
    }
    if (/^options?\s*[:：]\s*$/i.test(l)) return;
    if ((m = l.match(/^(?:ans(?:wer)?|উত্তর)\s*[:：\-]\s*(.*)$/i))) {
      if (cur) {
        cur.answer = m[1].trim();
        last = 'answer';
      }
      return;
    }
    if (
      (m = l.match(/^(?:exp(?:lanation)?|def(?:inition)?|ব্যাখ্যা)\s*[:：\-]\s*(.*)$/i))
    ) {
      if (cur) {
        cur.explanation = m[1];
        last = 'explanation';
      }
      return;
    }
    if (
      (m = l.match(/^(?:q(?:ue(?:stion)?)?\s*\d*|প্রশ্ন\s*\d*|\d+)\s*[.:)\-]\s*(.*)$/i))
    ) {
      push();
      cur = { category: cat, question: m[1], options: [] };
      last = 'question';
      return;
    }
    if (cur && (m = l.match(/^\(?([A-Fa-f])\s*[.)\]:]\s*(.*)$/))) {
      cur.options.push(m[2]);
      last = 'opt';
      return;
    }
    if (cur) {
      if (last === 'opt' && cur.options.length > 0) {
        cur.options[cur.options.length - 1] += ' ' + l;
      } else if (last === 'question') {
        cur.question += (cur.question ? '\n' : '') + l;
      } else if (last === 'explanation') {
        cur.explanation = (cur.explanation ? cur.explanation + '\n' : '') + l;
      } else if (last === 'answer') {
        cur.answer = (cur.answer ? cur.answer + '\n' : '') + l;
      }
    }
  });

  push();
  return out;
}

export function parseAny(text: string, name: string): Record<string, unknown>[] {
  const s = text.replace(/^\uFEFF/, '').trim();
  if (/\.json$/i.test(name) || /^[\[{]/.test(s)) {
    const d = JSON.parse(s);
    return Array.isArray(d) ? d : d.questions || [d];
  }
  const first = s.split(/\r?\n/)[0].toLowerCase();
  if (/\.csv$/i.test(name) || (first.includes(',') && /question|que|প্রশ্ন/.test(first))) {
    return parseCSV(s);
  }
  return parseTXT(s);
}

export function normalizeQuestionRow(
  r: Record<string, unknown>,
  forceCat: string,
): Question | string {
  const g = (...ks: string[]) => {
    for (const k of ks) {
      if (r[k] != null && String(r[k]).trim() !== '') {
        return String(r[k]).trim();
      }
    }
    return '';
  };

  const q = g('question', 'q', 'que', 'প্রশ্ন');
  if (!q) return 'প্রশ্ন খালি';

  let opts: string[] = [];
  if (Array.isArray(r.options)) {
    opts = r.options.map((x) => String(x).trim());
  } else if (Array.isArray(r.opts)) {
    opts = r.opts.map((x) => String(x).trim());
  } else if (typeof r.options === 'string' && r.options.trim()) {
    opts = splitOpts(r.options);
  } else {
    for (let i = 0; i < 6; i++) {
      const l = OPTION_LETTERS[i].toLowerCase();
      opts.push(
        g(l, 'option' + l, 'opt' + l, 'option' + (i + 1), 'opt' + (i + 1)),
      );
    }
  }

  while (opts.length && !opts[opts.length - 1]) opts.pop();
  if (opts.length < 2) return 'কমপক্ষে ২টি option লাগবে: ' + q.slice(0, 30);
  if (opts.some((o) => !o)) return 'মাঝে খালি option আছে: ' + q.slice(0, 30);

  const a = g('answer', 'ans', 'correct', 'উত্তর');
  if (!a) return 'উত্তর নেই: ' + q.slice(0, 30);

  let idx = -1;
  const al = a.trim();
  if (/^[A-Fa-f]$/.test(al)) {
    idx = OPTION_LETTERS.indexOf(al.toUpperCase());
  } else if (/^[1-6]$/.test(al)) {
    idx = Number(al) - 1;
  } else {
    const j = opts.findIndex((o) => normText(o) === normText(al));
    if (j >= 0) idx = j;
  }

  if (idx < 0 || idx >= opts.length) {
    return `উত্তর "${a.slice(0, 20)}" বোঝা যায়নি: ${q.slice(0, 30)}`;
  }

  const resolvedCat = forceCat || g('category', 'cat', 'ক্যাটাগরি', 'বিষয়') || 'Uncategorized';
  return {
    id: stableQuestionId(resolvedCat, q),
    cat: resolvedCat,
    q,
    opts,
    ans: idx,
    exp: cleanExplanationText(
      g('explanation', 'exp', 'definition', 'def', 'ব্যাখ্যা', 'bekkha'),
    ),
  };
}

export function questionsToCsv(list: Question[]): string {
  const quote = (v: unknown) =>
    '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return (
    '\uFEFFCategory,Que,Options,Ans,Definition\n' +
    list
      .map((x) =>
        [x.cat, x.q, x.opts.join(' | '), OPTION_LETTERS[x.ans], x.exp || '']
          .map(quote)
          .join(','),
      )
      .join('\n')
  );
}

export function downloadFile(name: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatRelativeTime(timestamp?: number | null): string {
  if (!timestamp || typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return 'এইমাত্র';
  const mins = Math.round((Date.now() - timestamp) / 60000);
  if (mins < 1) return 'এইমাত্র';
  if (mins < 60) return `${mins} মিনিট আগে`;
  if (mins < 1440) return `${Math.round(mins / 60)} ঘণ্টা আগে`;
  return new Date(timestamp).toLocaleDateString('bn-BD', { timeZone: 'Asia/Dhaka' });
}

export function formatBangladeshDateTime(timestamp?: number | null): string {
  if (!timestamp || typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
    return 'সময় অজানা';
  }
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString('bn-BD');
  }
}

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const FIXED_POSITION_OPTION_RE =
  /(উপরের\s*(সব|সবগুলো|সবকটি|কোনোটিই|কোনটিই|উভয়)|সব\s*গুলো|সবগুলো|সব\s*কটি|সবকটি|কোনটিই\s*নয়|কোনোটিই\s*নয়|কোনটি\s*নয়|কোনোটি\s*নয়|উভয়ই|ক\s*(ও|এবং)\s*খ|all\s+of\s+the\s+above|none\s+of\s+the\s+above|both\s+(\(?a\)?\s+and\s+\(?b\)?|of\s+the\s+above))/i;

/**
 * Shuffles a question's answer options while keeping positional phrases
 * ("উপরের সবগুলো", "কোনটিই নয়", "All of the above", etc.) anchored in place,
 * and ensures a different order from the original when ≥ 2 options can move.
 */
export function shuffleQuestionOptions<T extends { opts: string[]; ans: number }>(
  q: T,
): T {
  const len = q.opts.length;
  if (len < 2) return q;

  const fixedPositions = new Set<number>();
  q.opts.forEach((opt, idx) => {
    if (FIXED_POSITION_OPTION_RE.test(opt)) {
      fixedPositions.add(idx);
    }
  });

  const movableIndices: number[] = [];
  for (let i = 0; i < len; i++) {
    if (!fixedPositions.has(i)) {
      movableIndices.push(i);
    }
  }

  // If fewer than 2 options can safely move, keep original order
  if (movableIndices.length < 2) return q;

  let shuffledMovable = shuffleArray(movableIndices);
  // Guarantee the order actually changes when shuffling (avoid same-sequence luck)
  const isUnchanged = shuffledMovable.every((origIdx, i) => origIdx === movableIndices[i]);
  if (isUnchanged) {
    // Rotate or swap first two unique entries so sequence strictly differs
    const first = shuffledMovable[0];
    shuffledMovable = [...shuffledMovable.slice(1), first];
  }

  const perm = new Array<number>(len);
  let mPtr = 0;
  for (let i = 0; i < len; i++) {
    if (fixedPositions.has(i)) {
      perm[i] = i;
    } else {
      perm[i] = shuffledMovable[mPtr++];
    }
  }

  const nextAns = perm.indexOf(q.ans);
  return {
    ...q,
    opts: perm.map((idx) => q.opts[idx]),
    ans: nextAns >= 0 ? nextAns : q.ans,
  };
}

