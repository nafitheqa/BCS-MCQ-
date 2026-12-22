import { OPTION_LETTERS } from './constants';
import type { Question } from '../types';

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  sheetTitle: string;
  headers: string[];
}

/**
 * Extracts the editable Google Spreadsheet ID from a standard Google Sheets URL or bare ID.
 * Note: Published web links (/d/e/2PACX-...) are read-only and do not contain the editable ID.
 */
export function extractSpreadsheetId(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('/d/e/')) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return '';
}

function escapeA1SheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]+/g, ''));
  for (const cand of candidates) {
    const idx = normalized.findIndex((h) => h === cand || h.includes(cand));
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * Reads spreadsheet title, first tab name, and header row dynamically
 * (never hardcoding "Sheet1").
 */
export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string,
): Promise<SheetMetadata> {
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(title,index)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (metaRes.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (metaRes.status === 403) {
    throw new Error('PERMISSION_DENIED');
  }
  if (!metaRes.ok) {
    throw new Error(`Google Sheet পড়া যায়নি (HTTP ${metaRes.status})`);
  }
  const metaData = await metaRes.json();
  const title: string = metaData?.properties?.title || 'Google Sheet';
  const sheets: Array<{ properties?: { title?: string; index?: number } }> =
    Array.isArray(metaData?.sheets) ? metaData.sheets : [];
  sheets.sort((a, b) => (a.properties?.index ?? 0) - (b.properties?.index ?? 0));
  const sheetTitle = sheets[0]?.properties?.title;
  if (!sheetTitle) {
    throw new Error('Spreadsheet-এ কোনো ট্যাব পাওয়া যায়নি।');
  }

  const headerRange = `${escapeA1SheetName(sheetTitle)}!1:1`;
  const valRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(headerRange)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (valRes.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  let headers: string[] = [];
  if (valRes.ok) {
    const valData = await valRes.json();
    headers = Array.isArray(valData?.values?.[0])
      ? valData.values[0].map((v: unknown) => String(v ?? ''))
      : [];
  }

  return { spreadsheetId, title, sheetTitle, headers };
}

/**
 * Maps a Question object onto a row matching the actual header order of the Sheet.
 * Supports both compact format (Category | Que | Options | Ans | Definition)
 * and split-option columns (A | B | C | D | E | F).
 */
export function buildSheetRowValues(headers: string[], q: Question): string[] {
  if (!headers.length) {
    return [
      q.cat,
      q.q,
      q.opts.join(' | '),
      OPTION_LETTERS[q.ans] || 'A',
      q.exp || '',
    ];
  }

  const row = new Array<string>(Math.max(headers.length, 5)).fill('');
  const catIdx = findColumnIndex(headers, ['category', 'cat', 'subject', 'topic', 'বিষয়', 'বিষয়']);
  const qIdx = findColumnIndex(headers, ['que', 'question', 'questions', 'প্রশ্ন']);
  const optsIdx = findColumnIndex(headers, ['options', 'option', 'choices', 'অপশন']);
  const ansIdx = findColumnIndex(headers, ['ans', 'answer', 'correct', 'উত্তর']);
  const expIdx = findColumnIndex(headers, [
    'definition',
    'explanation',
    'exp',
    'solution',
    'note',
    'ব্যাখ্যা',
    'সমাধান',
  ]);

  // Check if sheet uses separate Option A/B/C/D columns
  const optColIndices: number[] = [];
  if (optsIdx < 0) {
    Array.from(OPTION_LETTERS).forEach((letter) => {
      const l = letter.toLowerCase();
      const idx = headers.findIndex((h) => {
        const clean = h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
        return clean === l || clean === `opt${l}` || clean === `option${l}`;
      });
      optColIndices.push(idx);
    });
  }

  const hasAnyRecognized =
    catIdx >= 0 || qIdx >= 0 || optsIdx >= 0 || ansIdx >= 0 || expIdx >= 0;

  if (!hasAnyRecognized) {
    return [
      q.cat,
      q.q,
      q.opts.join(' | '),
      OPTION_LETTERS[q.ans] || 'A',
      q.exp || '',
    ];
  }

  if (catIdx >= 0) row[catIdx] = q.cat;
  if (qIdx >= 0) row[qIdx] = q.q;
  if (optsIdx >= 0) {
    row[optsIdx] = q.opts.join(' | ');
  } else if (optColIndices.some((i) => i >= 0)) {
    q.opts.forEach((optText, i) => {
      if (optColIndices[i] >= 0) row[optColIndices[i]] = optText;
    });
  }
  if (ansIdx >= 0) row[ansIdx] = OPTION_LETTERS[q.ans] || 'A';
  if (expIdx >= 0) row[expIdx] = q.exp || '';

  return row;
}

/**
 * Normalizes question text for strict duplicate comparison
 * (ignores extra whitespace, surrounding quotes, and case).
 */
export function normalizeForDupCheck(text: string): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^['\u2018\u2019"\u201c\u201d]+|['\u2018\u2019"\u201c\u201d]+$/g, '')
    .toLowerCase();
}

export interface DuplicateCheckResult {
  unique: Question[];
  duplicates: Question[];
}

/**
 * Reads live Category & Que columns directly from the Google Sheet so
 * duplicates are caught even if another row was added directly in Sheets.
 */
export async function filterDuplicatesAgainstSheet(
  spreadsheetId: string,
  accessToken: string,
  candidates: Question[],
  existingMeta?: SheetMetadata | null,
): Promise<{
  result: DuplicateCheckResult;
  meta: SheetMetadata;
}> {
  const meta =
    existingMeta && existingMeta.spreadsheetId === spreadsheetId
      ? existingMeta
      : await fetchSpreadsheetMetadata(spreadsheetId, accessToken);

  const range = `${escapeA1SheetName(meta.sheetTitle)}!A2:Z`;
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
    `/values/${encodeURIComponent(range)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new Error('AUTH_EXPIRED');
  if (res.status === 403) throw new Error('PERMISSION_DENIED');
  if (!res.ok) {
    throw new Error(`Google Sheet যাচাই করা যায়নি (HTTP ${res.status})`);
  }

  const data = await res.json();
  const rows: unknown[][] = Array.isArray(data?.values) ? data.values : [];

  const catIdx = meta.headers.length
    ? findColumnIndex(meta.headers, ['category', 'cat', 'subject', 'topic', 'বিষয়', 'বিষয়'])
    : 0;
  const qIdx = meta.headers.length
    ? findColumnIndex(meta.headers, ['que', 'question', 'questions', 'প্রশ্ন'])
    : 1;

  const existingPairKeys = new Set<string>();
  const existingQKeys = new Set<string>();
  const effCatIdx = catIdx >= 0 ? catIdx : 0;
  const effQIdx = qIdx >= 0 ? qIdx : 1;

  rows.forEach((r) => {
    const cVal = normalizeForDupCheck(String(r?.[effCatIdx] ?? ''));
    const qVal = normalizeForDupCheck(String(r?.[effQIdx] ?? ''));
    if (qVal) {
      existingQKeys.add(qVal);
      if (cVal) existingPairKeys.add(`${cVal}|${qVal}`);
    }
  });

  const unique: Question[] = [];
  const duplicates: Question[] = [];
  const batchSeenQ = new Set<string>();

  candidates.forEach((q) => {
    const cNorm = normalizeForDupCheck(q.cat);
    const qNorm = normalizeForDupCheck(q.q);
    const pairKey = `${cNorm}|${qNorm}`;
    if (!qNorm || existingPairKeys.has(pairKey) || existingQKeys.has(qNorm) || batchSeenQ.has(qNorm)) {
      duplicates.push(q);
      return;
    }
    batchSeenQ.add(qNorm);
    unique.push(q);
  });

  return {
    result: { unique, duplicates },
    meta,
  };
}

/**
 * Checks the live Google Sheet for duplicates first, then appends only unique rows
 * via USER_ENTERED + INSERT_ROWS (never overwriting existing data or formulas).
 */
export async function appendQuestionsToGoogleSheet(
  spreadsheetId: string,
  accessToken: string,
  questions: Question[],
  existingMeta?: SheetMetadata | null,
): Promise<{
  updatedRows: number;
  skippedDuplicates: number;
  addedQuestions: Question[];
  sheetTitle: string;
  title: string;
}> {
  const { result, meta } = await filterDuplicatesAgainstSheet(
    spreadsheetId,
    accessToken,
    questions,
    existingMeta,
  );

  if (!result.unique.length) {
    return {
      updatedRows: 0,
      skippedDuplicates: result.duplicates.length,
      addedQuestions: [],
      sheetTitle: meta.sheetTitle,
      title: meta.title,
    };
  }

  const values = result.unique.map((q) => buildSheetRowValues(meta.headers, q));
  const range = `${escapeA1SheetName(meta.sheetTitle)}!A:Z`;
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
    `/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      majorDimension: 'ROWS',
      values,
    }),
  });

  if (res.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (res.status === 403) {
    throw new Error('PERMISSION_DENIED');
  }
  if (!res.ok) {
    throw new Error(`Google Sheet আপডেট হয়নি (HTTP ${res.status})`);
  }

  const data = await res.json();
  const updatedRows = Number(data?.updates?.updatedRows) || values.length;
  return {
    updatedRows,
    skippedDuplicates: result.duplicates.length,
    addedQuestions: result.unique,
    sheetTitle: meta.sheetTitle,
    title: meta.title,
  };
}

/**
 * Updates an edited question directly in the connected Google Sheet by finding its original row.
 * Overwrites that specific row's cells so Sheet and app remain 100% in sync without Apps Script.
 */
export async function updateQuestionInGoogleSheet(
  spreadsheetId: string,
  accessToken: string,
  oldQ: Question,
  newQ: Question,
  existingMeta?: SheetMetadata | null,
): Promise<{
  success: boolean;
  rowNumber?: number;
  appended?: boolean;
}> {
  const meta =
    existingMeta && existingMeta.spreadsheetId === spreadsheetId
      ? existingMeta
      : await fetchSpreadsheetMetadata(spreadsheetId, accessToken);

  const range = `${escapeA1SheetName(meta.sheetTitle)}!A2:Z`;
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
    `/values/${encodeURIComponent(range)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new Error('AUTH_EXPIRED');
  if (res.status === 403) throw new Error('PERMISSION_DENIED');
  if (!res.ok) {
    throw new Error(`Google Sheet পড়া যায়নি (HTTP ${res.status})`);
  }

  const data = await res.json();
  const rows: unknown[][] = Array.isArray(data?.values) ? data.values : [];

  const catIdx = meta.headers.length
    ? findColumnIndex(meta.headers, ['category', 'cat', 'subject', 'topic', 'বিষয়', 'বিষয়'])
    : 0;
  const qIdx = meta.headers.length
    ? findColumnIndex(meta.headers, ['que', 'question', 'questions', 'প্রশ্ন'])
    : 1;

  const effCatIdx = catIdx >= 0 ? catIdx : 0;
  const effQIdx = qIdx >= 0 ? qIdx : 1;

  const targetOldQ = normalizeForDupCheck(oldQ.q);
  const targetOldCat = normalizeForDupCheck(oldQ.cat);

  let matchRowIndex = -1;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rQ = normalizeForDupCheck(String(r?.[effQIdx] ?? ''));
    const rCat = normalizeForDupCheck(String(r?.[effCatIdx] ?? ''));
    if (rQ === targetOldQ && (rCat === targetOldCat || !targetOldCat || !rCat)) {
      matchRowIndex = i + 2;
      break;
    }
  }

  if (matchRowIndex > 0) {
    const rowValues = buildSheetRowValues(meta.headers, newQ);
    const updateRange = `${escapeA1SheetName(meta.sheetTitle)}!A${matchRowIndex}:Z${matchRowIndex}`;
    const updateUrl =
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
      `/values/${encodeURIComponent(updateRange)}?valueInputOption=USER_ENTERED`;

    const updateRes = await fetch(updateUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: [rowValues],
      }),
    });

    if (updateRes.status === 401) throw new Error('AUTH_EXPIRED');
    if (updateRes.status === 403) throw new Error('PERMISSION_DENIED');
    if (!updateRes.ok) {
      throw new Error(`Google Sheet আপডেট করা যায়নি (HTTP ${updateRes.status})`);
    }

    return { success: true, rowNumber: matchRowIndex, appended: false };
  } else {
    await appendQuestionsToGoogleSheet(spreadsheetId, accessToken, [newQ], meta);
    return { success: true, appended: true };
  }
}

/**
 * Clears a deleted question's row directly from Google Sheets so deletions are preserved.
 */
export async function deleteQuestionFromGoogleSheet(
  spreadsheetId: string,
  accessToken: string,
  q: Question,
  existingMeta?: SheetMetadata | null,
): Promise<{ success: boolean; clearedRow?: number }> {
  try {
    const meta =
      existingMeta && existingMeta.spreadsheetId === spreadsheetId
        ? existingMeta
        : await fetchSpreadsheetMetadata(spreadsheetId, accessToken);

    const range = `${escapeA1SheetName(meta.sheetTitle)}!A2:Z`;
    const url =
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
      `/values/${encodeURIComponent(range)}`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return { success: false };

    const data = await res.json();
    const rows: unknown[][] = Array.isArray(data?.values) ? data.values : [];

    const catIdx = meta.headers.length
      ? findColumnIndex(meta.headers, ['category', 'cat', 'subject', 'topic', 'বিষয়', 'বিষয়'])
      : 0;
    const qIdx = meta.headers.length
      ? findColumnIndex(meta.headers, ['que', 'question', 'questions', 'প্রশ্ন'])
      : 1;

    const effCatIdx = catIdx >= 0 ? catIdx : 0;
    const effQIdx = qIdx >= 0 ? qIdx : 1;

    const targetQ = normalizeForDupCheck(q.q);
    const targetCat = normalizeForDupCheck(q.cat);

    let matchRowIndex = -1;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rQ = normalizeForDupCheck(String(r?.[effQIdx] ?? ''));
      const rCat = normalizeForDupCheck(String(r?.[effCatIdx] ?? ''));
      if (rQ === targetQ && (rCat === targetCat || !targetCat || !rCat)) {
        matchRowIndex = i + 2;
        break;
      }
    }

    if (matchRowIndex > 0) {
      const clearRange = `${escapeA1SheetName(meta.sheetTitle)}!A${matchRowIndex}:Z${matchRowIndex}`;
      const clearUrl =
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
        `/values/${encodeURIComponent(clearRange)}:clear`;
      await fetch(clearUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      return { success: true, clearedRow: matchRowIndex };
    }
  } catch {
    // Non-fatal
  }
  return { success: false };
}

