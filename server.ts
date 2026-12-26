import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const OWNER_ADMIN_EMAIL = 'nafitheqa@gmail.com';
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

interface FirebaseConfigSubset {
  apiKey?: string;
}

function loadFirebaseWebApiKey(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigSubset;
    return typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
  } catch {
    return '';
  }
}

const FIREBASE_WEB_API_KEY = loadFirebaseWebApiKey();

interface AuthedAdminRequest extends Request {
  adminEmail?: string;
  adminUid?: string;
}

async function requireOwnerAdmin(
  req: AuthedAdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  const idToken = match?.[1]?.trim();

  if (!idToken) {
    res.status(401).json({ error: 'অনুমোদিত সেশন টোকেন পাওয়া যায়নি। আবার অ্যাডমিন লগইন করুন।' });
    return;
  }

  if (!FIREBASE_WEB_API_KEY) {
    res.status(500).json({ error: 'সার্ভারে Firebase কনফিগ লোড করা যায়নি।' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'সেশনের মেয়াদ শেষ বা টোকেন অবৈধ। আবার লগইন করুন।' });
      return;
    }

    const payload = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = payload.users?.[0];
    const email = (user?.email || '').trim().toLowerCase();

    if (!user?.localId || user.emailVerified !== true || email !== OWNER_ADMIN_EMAIL) {
      res.status(403).json({ error: 'শুধুমাত্র যাচাইকৃত মূল অ্যাডমিন এই AI টুল ব্যবহার করতে পারবেন।' });
      return;
    }

    req.adminUid = user.localId;
    req.adminEmail = email;
    next();
  } catch (err) {
    console.error('Admin token verification failed:', err);
    res.status(500).json({ error: 'অ্যাডমিন যাচাই করতে সার্ভারে সমস্যা হয়েছে।' });
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface NewsHeadlineItem {
  title: string;
  url: string;
  pubDate: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchRssFeed(rssUrl: string, maxItems = 12): Promise<NewsHeadlineItem[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(rssUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const xml = await res.text();
    const items: NewsHeadlineItem[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(xml)) !== null && items.length < maxItems) {
      const block = m[1];
      const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(block);
      const linkMatch = /<link>([\s\S]*?)<\/link>/i.exec(block);
      const dateMatch = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block);
      const title = decodeXmlEntities(titleMatch?.[1] || '');
      const url = decodeXmlEntities(linkMatch?.[1] || '');
      const pubDate = decodeXmlEntities(dateMatch?.[1] || '');
      if (title && url.startsWith('https://')) {
        items.push({ title: title.slice(0, 180), url, pubDate });
      }
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchLiveCurrentAffairsNews(focus?: string): Promise<NewsHeadlineItem[]> {
  const feeds = [
    'https://news.google.com/rss?hl=bn&gl=BD&ceid=BD:bn',
    'https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en',
  ];
  if (focus && focus.trim()) {
    const q = encodeURIComponent(focus.trim().slice(0, 100));
    feeds.unshift(`https://news.google.com/rss/search?q=${q}&hl=bn&gl=BD&ceid=BD:bn`);
  }

  const results = await Promise.all(feeds.map((u) => fetchRssFeed(u, 10)));
  const seen = new Set<string>();
  const combined: NewsHeadlineItem[] = [];
  for (const list of results) {
    for (const item of list) {
      if (!seen.has(item.title)) {
        seen.add(item.title);
        combined.push(item);
      }
      if (combined.length >= 22) return combined;
    }
  }
  return combined;
}

function parseJsonSafe<T>(rawText: string, fallback: T): T {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // continue
      }
    }
    const objStart = trimmed.indexOf('{');
    const objEnd = trimmed.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      try {
        return JSON.parse(trimmed.slice(objStart, objEnd + 1)) as T;
      } catch {
        // continue
      }
    }
    return fallback;
  }
}

type NonStreamInteraction = Exclude<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  AsyncIterable<unknown>
>;

async function runInteractionFastWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['interactions']['create']>[0], 'model' | 'stream'>,
): Promise<NonStreamInteraction> {
  try {
    return (await ai.interactions.create({
      ...params,
      model: PRIMARY_MODEL,
      generation_config: { thinking_level: 'low' },
      stream: false,
    })) as NonStreamInteraction;
  } catch (primaryErr) {
    const status = Number((primaryErr as { status?: number })?.status) || 0;
    const msg = String((primaryErr as { message?: string })?.message || primaryErr || '');
    // Fallback immediately to gemini-3.5-flash-lite if rate-limited or transient server error
    if (
      status === 429 ||
      status === 503 ||
      status === 500 ||
      /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|too_many_requests/i.test(msg)
    ) {
      console.warn(`Primary model ${PRIMARY_MODEL} failed (${status || msg}), falling back to ${FALLBACK_MODEL}`);
      return (await ai.interactions.create({
        ...params,
        model: FALLBACK_MODEL,
        stream: false,
      })) as NonStreamInteraction;
    }
    throw primaryErr;
  }
}

function mapGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const status = Number((err as { status?: number })?.status) || 500;
  const msg = String((err as { message?: string })?.message || err || '');
  if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    return {
      status: 502,
      message: 'GEMINI_API_KEY সঠিক নয় বা অনুমতি নেই। Settings > Secrets প্যানেলে কী যাচাই করুন।',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|too_many_requests/i.test(msg)) {
    return {
      status: 429,
      message: 'AI অনুরোধের সীমা সাময়িকভাবে পূর্ণ হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
    };
  }
  return {
    status: 500,
    message: 'AI সেবা থেকে উত্তর পাওয়া যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।',
  };
}

interface AuditInputQuestion {
  id: string;
  cat: string;
  q: string;
  opts: string[];
  ans: number;
  exp: string;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()) });
  });

  // 1. Audit existing Current Affairs / GK questions using live news headlines + Gemini knowledge
  app.post('/api/ai/gk-audit', requireOwnerAdmin, async (req: AuthedAdminRequest, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই। Settings > Secrets প্যানেলে API কী যুক্ত করুন।',
      });
      return;
    }

    const rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const batch: AuditInputQuestion[] = rawQuestions
      .slice(0, 25)
      .map((item: Record<string, unknown>) => ({
        id: String(item?.id || '').slice(0, 128),
        cat: String(item?.cat || '').slice(0, 120),
        q: String(item?.q || '').slice(0, 1200),
        opts: Array.isArray(item?.opts)
          ? item.opts.slice(0, 4).map((o) => String(o ?? '').slice(0, 300))
          : [],
        ans: Math.max(0, Math.min(3, Math.floor(Number(item?.ans) || 0))),
        exp: String(item?.exp || '').slice(0, 1500),
      }))
      .filter((q: AuditInputQuestion) => q.id && q.q && q.opts.length >= 2);

    if (batch.length === 0) {
      res.status(400).json({ error: 'যাচাই করার জন্য কমপক্ষে ১টি বৈধ প্রশ্ন পাঠান।' });
      return;
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const liveHeadlines = await fetchLiveCurrentAffairsNews();
    const newsDigest = liveHeadlines
      .slice(0, 14)
      .map((h, i) => `${i + 1}. ${h.title} (${h.pubDate || todayIso})`)
      .join('\n');

    const systemInstruction = [
      `Today's date is ${todayIso}. You are an expert Bangladesh BCS & competitive exam editor.`,
      'Verify each provided MCQ against current verified facts and the live recent news digest.',
      'Flag `needsUpdate: true` ONLY when a factual answer, current officeholder/leader, latest statistic/budget, award winner, member count, or time-sensitive current affair has actually changed or is factually wrong.',
      'Keep static historical facts unchanged (`needsUpdate: false`).',
      'Whenever `needsUpdate: true`, write natural, crystal-clear Bengali for `reason`, `updatedQuestion`, `updatedOpts` (4 distinct options), `updatedAns` (0-3), and `updatedExp` (concise verified explanation with date/year context).',
    ].join(' ');

    try {
      const interaction = await runInteractionFastWithFallback(ai, {
        input:
          `Check these ${batch.length} BCS GK questions as of ${todayIso}.\n` +
          (newsDigest ? `Recent verified news headlines:\n${newsDigest}\n\n` : '') +
          `Questions JSON:\n${JSON.stringify(batch)}`,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    needsUpdate: { type: 'boolean' },
                    reason: { type: 'string' },
                    updatedCat: { type: 'string' },
                    updatedQuestion: { type: 'string' },
                    updatedOpts: { type: 'array', items: { type: 'string' } },
                    updatedAns: { type: 'integer' },
                    updatedExp: { type: 'string' },
                  },
                  required: ['id', 'needsUpdate', 'reason'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const parsed = parseJsonSafe<{ items?: Array<Record<string, unknown>> }>(
        interaction.output_text || '',
        { items: [] },
      );
      const byId = new Map(batch.map((q) => [q.id, q]));
      const updates = (Array.isArray(parsed.items) ? parsed.items : [])
        .map((row) => {
          const orig = byId.get(String(row?.id || ''));
          if (!orig || row?.needsUpdate !== true) return null;
          const optsRaw = Array.isArray(row.updatedOpts)
            ? row.updatedOpts.map((x) => String(x ?? '').trim()).filter(Boolean)
            : [];
          const finalOpts = optsRaw.length === 4 ? optsRaw : orig.opts.slice(0, 4);
          if (finalOpts.length < 2) return null;
          const finalAns = Math.max(
            0,
            Math.min(finalOpts.length - 1, Math.floor(Number(row.updatedAns ?? orig.ans))),
          );
          return {
            id: orig.id,
            reason: String(row.reason || 'সাম্প্রতিক তথ্য পরিবর্তন হয়েছে').slice(0, 500),
            updatedCat: String(row.updatedCat || orig.cat).trim().slice(0, 120) || orig.cat,
            updatedQuestion: String(row.updatedQuestion || orig.q).trim().slice(0, 2000) || orig.q,
            updatedOpts: finalOpts,
            updatedAns: finalAns,
            updatedExp: String(row.updatedExp || orig.exp).trim().slice(0, 4000),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const sources = liveHeadlines.slice(0, 4).map((h) => ({ url: h.url, title: h.title }));
      res.json({
        checkedCount: batch.length,
        updates,
        sources,
        checkedAtMs: Date.now(),
      });
    } catch (err) {
      console.error('AI GK audit error:', err);
      const mapped = mapGeminiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 2. Generate brand-new verified Current Affairs MCQs for admin confirmation
  app.post('/api/ai/gk-generate', requireOwnerAdmin, async (req: AuthedAdminRequest, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই। Settings > Secrets প্যানেলে API কী যুক্ত করুন।',
      });
      return;
    }

    const count = Math.max(1, Math.min(8, Math.floor(Number(req.body?.count) || 5)));
    const focus = String(req.body?.focus || 'বাংলাদেশ ও আন্তর্জাতিক সর্বশেষ সাম্প্রতিক সাধারণ জ্ঞান').trim().slice(0, 200);
    const category = String(req.body?.category || 'সাম্প্রতিক সাধারণ জ্ঞান').trim().slice(0, 100) || 'সাম্প্রতিক সাধারণ জ্ঞান';
    const existingSample = Array.isArray(req.body?.existingSample)
      ? req.body.existingSample.slice(0, 25).map((s: unknown) => String(s || '').slice(0, 200))
      : [];

    const todayIso = new Date().toISOString().slice(0, 10);
    const liveHeadlines = await fetchLiveCurrentAffairsNews(focus);
    const newsDigest = liveHeadlines
      .slice(0, 16)
      .map((h, i) => `${i + 1}. ${h.title} (${h.pubDate || todayIso})`)
      .join('\n');

    const systemInstruction = [
      `Today's date is ${todayIso}. You are an expert Bangladesh BCS Preliminary exam question setter.`,
      'Use the provided recent verified news digest plus your verified knowledge of Bangladesh & international current affairs (appointments, summits, economy, budget, awards, sports, indices, treaties).',
      'Create high-yield, unambiguous BCS-standard MCQs in crisp Bengali.',
      'Each MCQ MUST have exactly 4 distinct options, a valid zero-based correct answer index (0 to 3), and a concise verified explanation mentioning the relevant date/year.',
      'Do NOT repeat or paraphrase any question from the provided existingSample list.',
    ].join(' ');

    try {
      const interaction = await runInteractionFastWithFallback(ai, {
        input:
          `Generate ${count} fresh BCS-standard Current Affairs MCQs in Bengali as of ${todayIso}.` +
          `\nTopic focus: ${focus}` +
          `\nCategory label: ${category}` +
          (newsDigest ? `\n\nLive recent news headlines for grounding:\n${newsDigest}` : '') +
          (existingSample.length > 0
            ? `\n\nAvoid duplicating these existing questions:\n${existingSample.join('\n')}`
            : ''),
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    cat: { type: 'string' },
                    q: { type: 'string' },
                    opts: { type: 'array', items: { type: 'string' } },
                    ans: { type: 'integer' },
                    exp: { type: 'string' },
                  },
                  required: ['cat', 'q', 'opts', 'ans', 'exp'],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const parsed = parseJsonSafe<{ questions?: Array<Record<string, unknown>> }>(
        interaction.output_text || '',
        { questions: [] },
      );

      const generated = (Array.isArray(parsed.questions) ? parsed.questions : [])
        .map((item, idx) => {
          const qText = String(item?.q || '').trim().slice(0, 2000);
          const opts = Array.isArray(item?.opts)
            ? item.opts.map((o) => String(o ?? '').trim().slice(0, 400)).filter(Boolean).slice(0, 4)
            : [];
          if (!qText || opts.length !== 4) return null;
          const uniqueOpts = new Set(opts.map((o) => o.toLowerCase()));
          if (uniqueOpts.size < 4) return null;
          const ans = Math.max(0, Math.min(3, Math.floor(Number(item?.ans) || 0)));
          return {
            draftId: `ai_gk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            cat: String(item?.cat || category).trim().slice(0, 120) || category,
            q: qText,
            opts,
            ans,
            exp: String(item?.exp || '').trim().slice(0, 4000),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const sources = liveHeadlines.slice(0, 5).map((h) => ({ url: h.url, title: h.title }));
      res.json({
        questions: generated,
        sources,
        generatedAtMs: Date.now(),
      });
    } catch (err) {
      console.error('AI GK generate error:', err);
      const mapped = mapGeminiErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3. GitHub Pages Game Repository Sync (Strictly Owner-Admin, token stays on server)
  const GITHUB_GAMES_OWNER = (process.env.GITHUB_GAMES_OWNER || 'proggachorcha').trim();
  const GITHUB_GAMES_REPO = (process.env.GITHUB_GAMES_REPO || 'bcs-animations').trim();
  const GITHUB_GAMES_BRANCH = (process.env.GITHUB_GAMES_BRANCH || 'main').trim();
  const GITHUB_GAMES_FOLDER = 'games';
  const MAX_GITHUB_GAME_BYTES = 200 * 1024;
  const SAFE_REPO_PART_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;
  const SAFE_GAME_FILE_RE = /^[a-z0-9][a-z0-9_-]{0,79}\.html$/;

  function getGithubGamesConfig(): {
    token: string;
    owner: string;
    repo: string;
    branch: string;
    pagesBaseUrl: string;
  } | null {
    const token = (process.env.GITHUB_GAMES_TOKEN || '').trim();
    if (!token) return null;
    if (
      !SAFE_REPO_PART_RE.test(GITHUB_GAMES_OWNER) ||
      !SAFE_REPO_PART_RE.test(GITHUB_GAMES_REPO) ||
      !SAFE_REPO_PART_RE.test(GITHUB_GAMES_BRANCH)
    ) {
      return null;
    }
    return {
      token,
      owner: GITHUB_GAMES_OWNER,
      repo: GITHUB_GAMES_REPO,
      branch: GITHUB_GAMES_BRANCH,
      pagesBaseUrl: `https://${GITHUB_GAMES_OWNER.toLowerCase()}.github.io/${GITHUB_GAMES_REPO}/${GITHUB_GAMES_FOLDER}/`,
    };
  }

  function sanitizeGameFilename(raw: unknown): string | null {
    const name = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\.htm$/, '.html');
    if (!SAFE_GAME_FILE_RE.test(name)) return null;
    return name;
  }

  async function fetchGithubFileSha(
    cfg: { token: string; owner: string; repo: string; branch: string },
    filePath: string,
  ): Promise<{ sha: string | null; status: number }> {
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(cfg.branch)}`;
    const res = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'proggachorcha-server',
      },
    });
    if (res.status === 404) return { sha: null, status: 404 };
    if (!res.ok) return { sha: null, status: res.status };
    const data = (await res.json()) as { sha?: unknown };
    return { sha: typeof data.sha === 'string' ? data.sha : null, status: 200 };
  }

  app.get('/api/github/games/status', requireOwnerAdmin, (_req: AuthedAdminRequest, res: Response) => {
    const cfg = getGithubGamesConfig();
    res.json({
      configured: Boolean(cfg),
      owner: GITHUB_GAMES_OWNER,
      repo: GITHUB_GAMES_REPO,
      folder: GITHUB_GAMES_FOLDER,
      branch: GITHUB_GAMES_BRANCH,
      pagesBaseUrl: `https://${GITHUB_GAMES_OWNER.toLowerCase()}.github.io/${GITHUB_GAMES_REPO}/${GITHUB_GAMES_FOLDER}/`,
    });
  });

  app.post('/api/github/games/upload', requireOwnerAdmin, async (req: AuthedAdminRequest, res: Response) => {
    const cfg = getGithubGamesConfig();
    if (!cfg) {
      res.status(503).json({
        error: 'সার্ভারে GITHUB_GAMES_TOKEN সেট করা নেই। Settings > Secrets প্যানেলে GitHub টোকেন যুক্ত করুন।',
      });
      return;
    }

    const filename = sanitizeGameFilename(req.body?.filename);
    if (!filename) {
      res.status(400).json({
        error: 'ফাইলের নামটি শুধু ছোট হাতের ইংরেজি অক্ষর, সংখ্যা, হাইফেন (-) বা আন্ডারস্কোর (_) দিয়ে .html শেষে হতে হবে (যেমন: bangla-quiz.html)।',
      });
      return;
    }

    const html = typeof req.body?.html === 'string' ? req.body.html : '';
    const trimmedHtml = html.trim();
    if (!trimmedHtml) {
      res.status(400).json({ error: 'আপলোড করার HTML কনটেন্ট খালি।' });
      return;
    }

    const byteLength = Buffer.byteLength(trimmedHtml, 'utf8');
    if (byteLength > MAX_GITHUB_GAME_BYTES) {
      res.status(413).json({
        error: `ফাইলটি অনেক বড় (${Math.round(byteLength / 1024)} KB)। সর্বোচ্চ সীমা ২০০ KB।`,
      });
      return;
    }

    const safeTitle = String(req.body?.title || filename)
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 80);
    const filePath = `${GITHUB_GAMES_FOLDER}/${filename}`;
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}`;

    try {
      const existing = await fetchGithubFileSha(cfg, filePath);
      if (existing.status === 401 || existing.status === 403) {
        res.status(existing.status).json({
          error: 'GitHub টোকেনের অনুমতি নেই বা মেয়াদ শেষ। Contents: Read and write পারমিশনসহ টোকেন চেক করুন।',
        });
        return;
      }

      const bodyPayload: Record<string, unknown> = {
        message: existing.sha ? `Update game: ${safeTitle}` : `Add game: ${safeTitle}`,
        content: Buffer.from(trimmedHtml, 'utf8').toString('base64'),
        branch: cfg.branch,
      };
      if (existing.sha) {
        bodyPayload.sha = existing.sha;
      }

      const putRes = await fetch(apiUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'proggachorcha-server',
        },
        body: JSON.stringify(bodyPayload),
      });

      if (!putRes.ok) {
        if (putRes.status === 401 || putRes.status === 403) {
          res.status(putRes.status).json({
            error: 'GitHub টোকেনের লেখার অনুমতি নেই (Contents: Read & Write প্রয়োজন)।',
          });
          return;
        }
        if (putRes.status === 404) {
          res.status(404).json({
            error: `GitHub রিপোজিটরি (${cfg.owner}/${cfg.repo}) খুঁজে পাওয়া যায়নি বা টোকেনে অ্যাক্সেস নেই।`,
          });
          return;
        }
        res.status(502).json({
          error: 'GitHub-এ ফাইল সেভ করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।',
        });
        return;
      }

      res.json({
        ok: true,
        filename,
        path: filePath,
        url: `${cfg.pagesBaseUrl}${filename}`,
        updated: Boolean(existing.sha),
      });
    } catch (err) {
      console.error('GitHub game upload error:', err);
      res.status(502).json({ error: 'GitHub সার্ভারে সংযোগ করা যায়নি।' });
    }
  });

  app.post('/api/github/games/delete', requireOwnerAdmin, async (req: AuthedAdminRequest, res: Response) => {
    const cfg = getGithubGamesConfig();
    if (!cfg) {
      res.status(503).json({
        error: 'সার্ভারে GITHUB_GAMES_TOKEN সেট করা নেই।',
      });
      return;
    }

    const filename = sanitizeGameFilename(req.body?.filename);
    if (!filename) {
      res.status(400).json({ error: 'অবৈধ গেম ফাইলের নাম।' });
      return;
    }

    const filePath = `${GITHUB_GAMES_FOLDER}/${filename}`;
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}`;

    try {
      const existing = await fetchGithubFileSha(cfg, filePath);
      if (existing.status === 404 || !existing.sha) {
        res.json({ ok: true, alreadyMissing: true, filename });
        return;
      }
      if (existing.status === 401 || existing.status === 403) {
        res.status(existing.status).json({
          error: 'GitHub টোকেনের অনুমতি নেই বা মেয়াদ শেষ।',
        });
        return;
      }

      const delRes = await fetch(apiUrl, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'proggachorcha-server',
        },
        body: JSON.stringify({
          message: `Delete game: ${filename}`,
          sha: existing.sha,
          branch: cfg.branch,
        }),
      });

      if (delRes.status === 404) {
        res.json({ ok: true, alreadyMissing: true, filename });
        return;
      }
      if (!delRes.ok) {
        res.status(502).json({
          error: 'GitHub থেকে ফাইলটি মুছতে সমস্যা হয়েছে।',
        });
        return;
      }

      res.json({ ok: true, deleted: true, filename });
    } catch (err) {
      console.error('GitHub game delete error:', err);
      res.status(502).json({ error: 'GitHub সার্ভারে সংযোগ করা যায়নি।' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
