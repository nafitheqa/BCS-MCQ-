import { PUBLIC_SHEET_URL, STORAGE_KEY } from './constants';
import {
  cleanExplanationText,
  hasCategoryField,
  normText,
  normalizeQuestionRow,
  parseCSV,
} from './parser';
import { autoCategorize } from './categorizer';
import type { AppDB, Question, SyncOp, SyncState } from '../types';

export function defaultSync(): SyncState {
  return {
    url: PUBLIC_SHEET_URL,
    mirror: true,
    last: 0,
    msg: '',
    script: '',
    token: '',
    queue: [],
    pushErr: '',
    holdUntil: 0,
  };
}

export function loadDB(): AppDB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const sync: SyncState = {
          ...defaultSync(),
          ...(parsed.sync || {}),
        };
        if (PUBLIC_SHEET_URL) {
          sync.url = PUBLIC_SHEET_URL;
        }
        sync.queue = Array.isArray(sync.queue)
          ? sync.queue.filter((o) => o && o.t !== 'del')
          : [];
        const cachedQuestions: Question[] = Array.isArray(parsed.questions)
          ? parsed.questions
              .filter((q: unknown): q is Question => {
                if (!q || typeof q !== 'object') return false;
                const item = q as Partial<Question>;
                return (
                  item.src !== 'cloud' &&
                  typeof item.id === 'string' &&
                  typeof item.cat === 'string' &&
                  typeof item.q === 'string' &&
                  Array.isArray(item.opts) &&
                  item.opts.length >= 2 &&
                  typeof item.ans === 'number'
                );
              })
              .map((q: Question) => ({
                ...q,
                exp: cleanExplanationText(q.exp),
              }))
          : [];
        return {
          questions: cachedQuestions,
          history: Array.isArray(parsed.history) ? parsed.history : [],
          archivedStats:
            parsed.archivedStats && typeof parsed.archivedStats === 'object'
              ? parsed.archivedStats
              : undefined,
          sync,
        };
      }
    }
  } catch {
    // ignore storage read issues
  }
  return {
    questions: [],
    history: [],
    sync: defaultSync(),
  };
}

export function saveDB(db: AppDB): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return true;
  } catch {
    return false;
  }
}

export function normalizeSheetUrl(input: string): string {
  let u = input.trim();
  if (u.includes('/d/e/') || /\/pub(html)?(\?|$)/.test(u)) {
    u = u.replace('/pubhtml', '/pub');
    if (!/output=csv/.test(u)) {
      u += (u.includes('?') ? '&' : '?') + 'output=csv';
    }
    return u;
  }
  const m = u.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (m) {
    const gid = (u.match(/[#&?]gid=(\d+)/) || [])[1];
    return (
      `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv` +
      (gid ? `&gid=${gid}` : '')
    );
  }
  return u;
}

export function parseSyncMessage(msg: string): [status: '' | 'ok' | 'er', text: string] {
  if (!msg) return ['', ''];
  const i = msg.indexOf('|');
  if (i < 0) return ['', msg];
  const prefix = msg.slice(0, i);
  const text = msg.slice(i + 1);
  return [prefix === 'ok' ? 'ok' : prefix === 'er' ? 'er' : '', text];
}

export function rowOf(q: Question) {
  return {
    cat: q.cat,
    q: q.q,
    opts: q.opts,
    ans: q.ans,
    exp: q.exp || '',
  };
}

export async function fetchQuestionsFromSheet(
  url: string,
  existing: Question[],
): Promise<{
  questions: Question[];
  msg: string;
  count: number;
  dups: number;
  bad: number;
  removed: number;
}> {
  const baseCsvUrl = normalizeSheetUrl(url);
  const sep = baseCsvUrl.includes('?') ? '&' : '?';
  const csvUrl = `${baseCsvUrl}${sep}_cb=${Date.now()}`;
  const response = await fetch(csvUrl, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Sheet পাওয়া যায়নি (HTTP ${response.status})`);
  }
  const text = (await response.text()).replace(/^\uFEFF/, '');
  if (/^\s*</.test(text)) {
    throw new Error('Sheet public নয়। "Publish to web" করে CSV link দিন।');
  }

  const rows = parseCSV(text);
  const fresh: Question[] = [];
  const keys = new Set<string>();
  let bad = 0;
  let dups = 0;

  for (const row of rows) {
    const parsed = normalizeQuestionRow(row, '');
    if (typeof parsed === 'string') {
      bad++;
      continue;
    }
    if (!hasCategoryField(row)) {
      const auto = autoCategorize(parsed, fresh.length >= 8 ? fresh : existing);
      parsed.cat = auto === 'Uncategorized' ? 'General' : auto;
    }
    const key = normText(parsed.cat + '|' + parsed.q);
    if (keys.has(key)) {
      dups++;
      continue;
    }
    keys.add(key);
    parsed.src = 'sheet';
    fresh.push(parsed);
  }

  if (!fresh.length) {
    throw new Error(
      'Google Sheet থেকে কোনো বৈধ প্রশ্ন পাওয়া যায়নি; আগের প্রশ্নের তালিকা অপরিবর্তিত রাখা হয়েছে।',
    );
  }

  const oldByKey = new Map(existing.map((q) => [normText(q.cat + '|' + q.q), q]));
  fresh.forEach((q) => {
    const old = oldByKey.get(normText(q.cat + '|' + q.q));
    if (old) q.id = old.id;
  });

  const removed = Math.max(0, existing.length - fresh.length);
  const details = [
    `Sheet থেকে ${fresh.length}টি প্রশ্ন লোড হয়েছে`,
    removed ? `পুরোনো/local ${removed}টি বাদ` : '',
    dups ? `duplicate ${dups}টি বাদ` : '',
    bad ? `ত্রুটিপূর্ণ সারি ${bad}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    questions: fresh,
    msg: `ok|${details}`,
    count: fresh.length,
    dups,
    bad,
    removed,
  };
}

export async function callAppsScript(
  scriptUrl: string,
  token: string,
  ops: SyncOp[],
) {
  const res = await fetch(scriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token, ops }),
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || 'script ত্রুটি');
  }
  return data;
}
