import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  compactAnimationHtml,
  getKb,
  getUtf8Bytes,
  isValidAnimationHttpsUrl,
  type AnimationSourceType,
} from './animationsApi';

export type GameSourceType = AnimationSourceType;

export const GITHUB_GAMES_BASE_URL = 'https://proggachorcha.github.io/bcs-animations/games/';
export const MAX_GAME_HTML_BYTES = 200 * 1024;
export const MAX_GAME_HTML_CHARS = 210000;
export const GAMES_PAGE_SIZE = 12;
export const NEW_GAME_DAYS = 14;

export const GAME_CATEGORIES = [
  'বাংলা',
  'ইংরেজি',
  'গণিত',
  'বিজ্ঞান',
  'সাধারণ জ্ঞান',
  'ভূগোল ও পরিবেশ',
  'আইসিটি',
  'মাইন্ড গেম',
  'ধাঁধা',
];

export const GAME_EMOJI_PRESETS = [
  '🎮',
  '🧠',
  '🧩',
  '🎯',
  '⚡',
  '📚',
  '🔬',
  '🌍',
  '🧮',
  '🏆',
  '🔤',
  '🎲',
  '🕹️',
  '🚀',
  '💡',
  '🏛️',
];

export interface GameMetaItem {
  id: string;
  title: string;
  category: string;
  emoji: string;
  sourceType: GameSourceType;
  url: string;
  sizeKb: number;
  playCount: number;
  hidden: boolean;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GameSaveInput {
  title: string;
  category: string;
  emoji: string;
  sourceType: GameSourceType;
  url?: string;
  html?: string;
  hidden?: boolean;
}

const META_COLLECTION = 'games';
const PAYLOAD_COLLECTION = 'gamePayloads';

// Bounded localStorage + in-memory cache so opened games load instantly with zero extra reads
const CACHE_INDEX_KEY = 'prg_game_cache_v1_index';
const CACHE_ITEM_PREFIX = 'prg_game_cache_v1_';
const MAX_CACHED_GAMES = 8;

interface CachedEntry {
  html: string;
  version: number;
}

interface CacheIndexItem {
  id: string;
  version: number;
  lastUsed: number;
}

const payloadMemoryCache = new Map<string, CachedEntry>();

function readCacheIndex(): CacheIndexItem[] {
  try {
    const raw = window.localStorage.getItem(CACHE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is CacheIndexItem =>
        Boolean(x) &&
        typeof x.id === 'string' &&
        typeof x.version === 'number' &&
        typeof x.lastUsed === 'number',
    );
  } catch {
    return [];
  }
}

function writeCacheIndex(items: CacheIndexItem[]): void {
  try {
    window.localStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function readLocalPayload(id: string, expectedVersion: number): string | null {
  try {
    const index = readCacheIndex();
    const meta = index.find((x) => x.id === id);
    if (!meta || meta.version !== expectedVersion) return null;
    const raw = window.localStorage.getItem(`${CACHE_ITEM_PREFIX}${id}`);
    if (!raw) return null;
    meta.lastUsed = Date.now();
    writeCacheIndex(index);
    return raw;
  } catch {
    return null;
  }
}

function writeLocalPayload(id: string, version: number, html: string): void {
  payloadMemoryCache.set(id, { html, version });
  try {
    const now = Date.now();
    let index = readCacheIndex().filter((x) => x.id !== id);
    index.push({ id, version, lastUsed: now });

    // Evict least-recently-used games if cache exceeds cap
    index.sort((a, b) => b.lastUsed - a.lastUsed);
    const evicted = index.slice(MAX_CACHED_GAMES);
    index = index.slice(0, MAX_CACHED_GAMES);

    for (const old of evicted) {
      try {
        window.localStorage.removeItem(`${CACHE_ITEM_PREFIX}${old.id}`);
      } catch {
        // ignore
      }
    }

    try {
      window.localStorage.setItem(`${CACHE_ITEM_PREFIX}${id}`, html);
      writeCacheIndex(index);
    } catch {
      // Storage quota full: clear older game caches and retry once
      for (const item of index) {
        if (item.id !== id) {
          try {
            window.localStorage.removeItem(`${CACHE_ITEM_PREFIX}${item.id}`);
          } catch {
            // ignore
          }
        }
      }
      try {
        window.localStorage.setItem(`${CACHE_ITEM_PREFIX}${id}`, html);
        writeCacheIndex([{ id, version, lastUsed: now }]);
      } catch {
        // Memory cache still holds the game for this session
        writeCacheIndex([]);
      }
    }
  } catch {
    // ignore localStorage errors in restricted browsers
  }
}

function evictCachedPayload(id: string): void {
  payloadMemoryCache.delete(id);
  try {
    window.localStorage.removeItem(`${CACHE_ITEM_PREFIX}${id}`);
    const next = readCacheIndex().filter((x) => x.id !== id);
    writeCacheIndex(next);
  } catch {
    // ignore
  }
}

/**
 * Returns true if the game was created within the last NEW_GAME_DAYS days.
 */
export function isNewGame(createdAtMs: number): boolean {
  if (!createdAtMs) return false;
  return Date.now() - createdAtMs <= NEW_GAME_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Returns the HTML ready for iframe srcDoc.
 * Full HTML documents are passed through untouched so keyboard/pointer/game logic always works.
 * Partial HTML snippets are wrapped in a minimal responsive shell.
 */
export function buildGameSrcDoc(rawHtml: string): string {
  const html = String(rawHtml || '').trim();
  if (!html) return '';
  if (/<html[\s>]/i.test(html) || /<!doctype/i.test(html)) {
    return html;
  }
  return `<!DOCTYPE html>
<html lang="bn">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:auto;background:#ffffff;}</style>
</head>
<body>
${html}
</body>
</html>`;
}

function makeGameId(): string {
  return `gm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeGameUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://')) return trimmed;
  // Preserve non-https schemes so validation rejects them explicitly
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  // Bare filename (e.g. "bangla-quiz.html") resolves against the owner's GitHub Pages base URL
  return `${GITHUB_GAMES_BASE_URL}${trimmed.replace(/^\/+/, '')}`;
}

function mapDocToGameMeta(id: string, data: Record<string, unknown>): GameMetaItem | null {
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const category = typeof data.category === 'string' ? data.category.trim() : '';
  if (!title || !category) return null;

  const emoji = typeof data.emoji === 'string' && data.emoji.trim() ? data.emoji.trim() : '🎮';
  const sourceType: GameSourceType = data.sourceType === 'url' ? 'url' : 'upload';
  const url = typeof data.url === 'string' ? data.url.trim() : '';
  const sizeKb =
    typeof data.sizeKb === 'number' && Number.isFinite(data.sizeKb)
      ? Math.max(0, data.sizeKb)
      : 0;
  const playCount =
    typeof data.playCount === 'number' && Number.isFinite(data.playCount)
      ? Math.max(0, Math.floor(data.playCount))
      : 0;
  const hidden = Boolean(data.hidden);
  const sortOrder =
    typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder)
      ? Math.floor(data.sortOrder)
      : 0;

  const createdTs = data.createdAt as { toMillis?: () => number } | undefined;
  const updatedTs = data.updatedAt as { toMillis?: () => number } | undefined;
  const createdAtMs = typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : 0;
  const updatedAtMs =
    typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : createdAtMs;

  return {
    id,
    title,
    category,
    emoji,
    sourceType,
    url,
    sizeKb,
    playCount,
    hidden,
    sortOrder,
    createdAtMs,
    updatedAtMs,
  };
}

function sortGamesDefault(items: GameMetaItem[]): GameMetaItem[] {
  return [...items].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return b.createdAtMs - a.createdAtMs;
  });
}

/**
 * Fetches lightweight game metadata list first (never fetches HTML payloads).
 * Zero composite indexes required: non-admins query hidden == false without orderBy,
 * and both roles sort client-side by sortOrder asc, then createdAtMs desc.
 */
export async function fetchGamesList(isAdmin: boolean): Promise<GameMetaItem[]> {
  try {
    const q = isAdmin
      ? query(collection(db, META_COLLECTION), limit(200))
      : query(collection(db, META_COLLECTION), where('hidden', '==', false), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => mapDocToGameMeta(d.id, d.data() as Record<string, unknown>))
      .filter((item): item is GameMetaItem => item !== null);
    return sortGamesDefault(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, META_COLLECTION);
  }
}

/**
 * Lazily fetches a single game's HTML only when the user opens it.
 * Checks memory cache -> bounded localStorage cache (keyed by updatedAtMs) -> Firestore getDoc.
 */
export async function fetchGamePayload(game: GameMetaItem): Promise<string> {
  const version = game.updatedAtMs || game.createdAtMs || 0;

  const mem = payloadMemoryCache.get(game.id);
  if (mem && mem.version === version && mem.html) {
    return mem.html;
  }

  const local = readLocalPayload(game.id, version);
  if (local) {
    payloadMemoryCache.set(game.id, { html: local, version });
    return local;
  }

  const path = `${PAYLOAD_COLLECTION}/${game.id}`;
  try {
    const snap = await getDoc(doc(db, PAYLOAD_COLLECTION, game.id));
    if (!snap.exists()) {
      throw new Error('গেমটির HTML ফাইল পাওয়া যায়নি।');
    }
    const html = typeof snap.data()?.html === 'string' ? snap.data().html : '';
    if (!html) {
      throw new Error('গেমটির HTML ফাইল খালি।');
    }
    writeLocalPayload(game.id, version, html);
    return html;
  } catch (error) {
    if (error instanceof Error && error.message.includes('HTML ফাইল')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function validateAndPrepareGame(
  input: GameSaveInput,
  requireHtmlWhenUpload: boolean,
): {
  title: string;
  category: string;
  emoji: string;
  sourceType: GameSourceType;
  url: string;
  hidden: boolean;
  html: string | null;
  sizeKb: number;
} {
  const title = String(input.title || '').trim().slice(0, 120);
  const category = String(input.category || '').trim().slice(0, 80);
  const emoji = (String(input.emoji || '').trim() || '🎮').slice(0, 16);
  const sourceType: GameSourceType = input.sourceType === 'url' ? 'url' : 'upload';
  const hidden = Boolean(input.hidden);

  if (!title) throw new Error('গেমের নাম লিখুন।');
  if (!category) throw new Error('ক্যাটাগরি নির্বাচন করুন বা লিখুন।');

  if (sourceType === 'url') {
    const normalizedUrl = normalizeGameUrl(input.url || '');
    if (!isValidAnimationHttpsUrl(normalizedUrl)) {
      throw new Error('সঠিক https:// লিংক অথবা GitHub Pages ফাইলের নাম দিন।');
    }
    return {
      title,
      category,
      emoji,
      sourceType,
      url: normalizedUrl,
      hidden,
      html: null,
      sizeKb: 0,
    };
  }

  const rawHtml = String(input.html || '');
  if (!rawHtml.trim()) {
    if (requireHtmlWhenUpload) {
      throw new Error('একটি .html গেম ফাইল আপলোড করুন অথবা কোড পেস্ট করুন।');
    }
    return { title, category, emoji, sourceType, url: '', hidden, html: null, sizeKb: 0 };
  }

  const compacted = compactAnimationHtml(rawHtml);
  const bytes = getUtf8Bytes(compacted);
  if (bytes > MAX_GAME_HTML_BYTES || compacted.length > MAX_GAME_HTML_CHARS) {
    throw new Error(
      `ফাইলটি অনেক বড় (${Math.round(bytes / 1024)} KB)। সরাসরি আপলোডের সর্বোচ্চ সীমা ২০০ KB — বড় গেমের জন্য "GitHub Pages লিংক" অপশনটি ব্যবহার করুন।`,
    );
  }

  return {
    title,
    category,
    emoji,
    sourceType,
    url: '',
    hidden,
    html: compacted,
    sizeKb: getKb(compacted),
  };
}

export async function createGame(
  input: GameSaveInput,
  nextSortOrder: number,
): Promise<GameMetaItem> {
  const prepared = validateAndPrepareGame(input, true);
  const id = makeGameId();
  const safeOrder = Math.max(0, Math.min(100000, Math.floor(nextSortOrder)));
  const metaRef = doc(db, META_COLLECTION, id);

  try {
    const batch = writeBatch(db);
    batch.set(metaRef, {
      title: prepared.title,
      category: prepared.category,
      emoji: prepared.emoji,
      sourceType: prepared.sourceType,
      url: prepared.url,
      sizeKb: prepared.sizeKb,
      playCount: 0,
      hidden: prepared.hidden,
      sortOrder: safeOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (prepared.sourceType === 'upload' && prepared.html) {
      batch.set(doc(db, PAYLOAD_COLLECTION, id), {
        html: prepared.html,
        sizeKb: prepared.sizeKb,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    const now = Date.now();
    if (prepared.sourceType === 'upload' && prepared.html) {
      writeLocalPayload(id, now, prepared.html);
    }

    return {
      id,
      title: prepared.title,
      category: prepared.category,
      emoji: prepared.emoji,
      sourceType: prepared.sourceType,
      url: prepared.url,
      sizeKb: prepared.sizeKb,
      playCount: 0,
      hidden: prepared.hidden,
      sortOrder: safeOrder,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${META_COLLECTION}/${id}`);
  }
}

export async function updateGame(
  existing: GameMetaItem,
  input: GameSaveInput,
): Promise<GameMetaItem> {
  const switchingToUpload = existing.sourceType === 'url' && input.sourceType === 'upload';
  const prepared = validateAndPrepareGame(input, switchingToUpload);
  const metaRef = doc(db, META_COLLECTION, existing.id);
  const payloadRef = doc(db, PAYLOAD_COLLECTION, existing.id);
  const finalSizeKb =
    prepared.sourceType === 'url'
      ? 0
      : prepared.html
        ? prepared.sizeKb
        : existing.sizeKb;

  try {
    const batch = writeBatch(db);
    batch.update(metaRef, {
      title: prepared.title,
      category: prepared.category,
      emoji: prepared.emoji,
      sourceType: prepared.sourceType,
      url: prepared.url,
      hidden: prepared.hidden,
      sizeKb: finalSizeKb,
      updatedAt: serverTimestamp(),
    });
    if (prepared.sourceType === 'upload' && prepared.html) {
      batch.set(payloadRef, {
        html: prepared.html,
        sizeKb: prepared.sizeKb,
        updatedAt: serverTimestamp(),
      });
    } else if (prepared.sourceType === 'url' && existing.sourceType === 'upload') {
      // Reclaim Firestore storage when migrating an upload to a GitHub Pages URL
      batch.delete(payloadRef);
    }
    await batch.commit();

    const now = Date.now();
    if (prepared.sourceType === 'upload' && prepared.html) {
      writeLocalPayload(existing.id, now, prepared.html);
    } else if (prepared.sourceType === 'url') {
      evictCachedPayload(existing.id);
    } else {
      evictCachedPayload(existing.id);
    }

    return {
      ...existing,
      title: prepared.title,
      category: prepared.category,
      emoji: prepared.emoji,
      sourceType: prepared.sourceType,
      url: prepared.url,
      hidden: prepared.hidden,
      sizeKb: finalSizeKb,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${META_COLLECTION}/${existing.id}`);
  }
}

export async function setGameHidden(game: GameMetaItem, hidden: boolean): Promise<GameMetaItem> {
  try {
    await updateDoc(doc(db, META_COLLECTION, game.id), {
      hidden,
      updatedAt: serverTimestamp(),
    });
    evictCachedPayload(game.id);
    return {
      ...game,
      hidden,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${META_COLLECTION}/${game.id}`);
  }
}

export async function swapGameOrder(
  gameA: GameMetaItem,
  gameB: GameMetaItem,
): Promise<{ aOrder: number; bOrder: number }> {
  // Ensure distinct orders even if legacy docs share the same sortOrder
  let aOrder = gameB.sortOrder;
  let bOrder = gameA.sortOrder;
  if (aOrder === bOrder) {
    aOrder = gameB.sortOrder;
    bOrder = gameB.sortOrder + 1;
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, META_COLLECTION, gameA.id), {
      sortOrder: aOrder,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, META_COLLECTION, gameB.id), {
      sortOrder: bOrder,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    evictCachedPayload(gameA.id);
    evictCachedPayload(gameB.id);
    return { aOrder, bOrder };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${META_COLLECTION}/${gameA.id}`);
  }
}

export async function deleteGame(game: GameMetaItem): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, META_COLLECTION, game.id));
    if (game.sourceType === 'upload') {
      batch.delete(doc(db, PAYLOAD_COLLECTION, game.id));
    }
    await batch.commit();
    evictCachedPayload(game.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${META_COLLECTION}/${game.id}`);
  }
}

export async function recordGamePlay(id: string): Promise<boolean> {
  if (!id || !auth.currentUser) return false;
  try {
    await updateDoc(doc(db, META_COLLECTION, id), {
      playCount: increment(1),
    });
    return true;
  } catch {
    return false;
  }
}

// ---------- Optional Server-Side GitHub Pages Sync (Owner Admin Only) ----------

export interface GithubGamesStatus {
  configured: boolean;
  owner: string;
  repo: string;
  folder: string;
  branch: string;
  pagesBaseUrl: string;
}

const SAFE_GAME_FILE_RE = /^[a-z0-9][a-z0-9_-]{0,79}\.html$/;

export function slugifyGameFilename(raw: string): string {
  const base = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.(html|htm)$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 74);
  return base ? `${base}.html` : `game-${Date.now()}.html`;
}

export function extractManagedGithubGameFilename(
  url: string,
  pagesBaseUrl: string = GITHUB_GAMES_BASE_URL,
): string | null {
  const trimmed = String(url || '').trim();
  const base = pagesBaseUrl.endsWith('/') ? pagesBaseUrl : `${pagesBaseUrl}/`;
  if (!trimmed.toLowerCase().startsWith(base.toLowerCase())) return null;
  const rest = trimmed.slice(base.length).split(/[?#]/)[0];
  if (!rest || rest.includes('/')) return null;
  const lower = rest.toLowerCase();
  return SAFE_GAME_FILE_RE.test(lower) ? lower : null;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('আগে অ্যাডমিন অ্যাকাউন্ট দিয়ে লগইন করুন।');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function checkGithubGamesStatus(): Promise<GithubGamesStatus | null> {
  if (!auth.currentUser) return null;
  try {
    const token = await auth.currentUser.getIdToken();
    const res = await fetch('/api/github/games/status', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<GithubGamesStatus>;
    return {
      configured: Boolean(data.configured),
      owner: typeof data.owner === 'string' ? data.owner : 'proggachorcha',
      repo: typeof data.repo === 'string' ? data.repo : 'bcs-animations',
      folder: typeof data.folder === 'string' ? data.folder : 'games',
      branch: typeof data.branch === 'string' ? data.branch : 'main',
      pagesBaseUrl:
        typeof data.pagesBaseUrl === 'string' ? data.pagesBaseUrl : GITHUB_GAMES_BASE_URL,
    };
  } catch {
    return null;
  }
}

export async function uploadGameToGithub(input: {
  filename: string;
  html: string;
  title: string;
}): Promise<{ url: string; filename: string; path: string; updated: boolean }> {
  const headers = await getAdminAuthHeaders();
  const compacted = compactAnimationHtml(input.html);
  const res = await fetch('/api/github/games/upload', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      filename: input.filename,
      html: compacted,
      title: input.title,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    url?: string;
    filename?: string;
    path?: string;
    updated?: boolean;
  };
  if (!res.ok || !data.url || !data.filename) {
    throw new Error(data.error || 'GitHub-এ গেম আপলোড করা যায়নি।');
  }
  return {
    url: data.url,
    filename: data.filename,
    path: data.path || `games/${data.filename}`,
    updated: Boolean(data.updated),
  };
}

export async function deleteGameFromGithub(
  filename: string,
): Promise<{ ok: boolean; alreadyMissing?: boolean }> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/github/games/delete', {
    method: 'POST',
    headers,
    body: JSON.stringify({ filename }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    ok?: boolean;
    alreadyMissing?: boolean;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'GitHub থেকে ফাইলটি মুছতে সমস্যা হয়েছে।');
  }
  return { ok: true, alreadyMissing: Boolean(data.alreadyMissing) };
}

