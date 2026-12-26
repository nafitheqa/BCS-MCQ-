import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileCode2,
  Gamepad2,
  Globe,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toBanglaDigits } from '../lib/bangladesh';
import { compactAnimationHtml, getKb, getUtf8Bytes, isValidAnimationHttpsUrl } from '../lib/animationsApi';
import {
  GAMES_PAGE_SIZE,
  GAME_CATEGORIES,
  GAME_EMOJI_PRESETS,
  GITHUB_GAMES_BASE_URL,
  MAX_GAME_HTML_BYTES,
  buildGameSrcDoc,
  checkGithubGamesStatus,
  createGame,
  deleteGame,
  deleteGameFromGithub,
  extractManagedGithubGameFilename,
  fetchGamePayload,
  fetchGamesList,
  isNewGame,
  loadFavoriteGameIds,
  normalizeGameUrl,
  parseGamesErrorMessage,
  recordGamePlay,
  reorderGames,
  saveFavoriteGameIds,
  setGameHidden,
  slugifyGameFilename,
  toggleFavoriteGameId,
  updateGame,
  uploadGameToGithub,
  type GameMetaItem,
  type GameSourceType,
  type GithubGamesStatus,
} from '../lib/gamesApi';

interface GameRoomModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
  isAdmin?: boolean;
}

type SortMode = 'order' | 'favorites' | 'popular' | 'newest';
type EditorTab = 'form' | 'preview';

const FAVORITES_FILTER = '__fav__';

const EMOJI_STAGE_TONES = [
  'bg-gradient-to-br from-[#dff3e8] via-[#ebf7f0] to-[#d6efe2] dark:from-[#153328] dark:via-[#163026] dark:to-[#122920] border-emerald-brand/15',
  'bg-gradient-to-br from-[#fce7ee] via-[#fdf0f4] to-[#f9dce6] dark:from-[#331c24] dark:via-[#2c1920] dark:to-[#27151c] border-[#e8b9c9]/45 dark:border-[#693547]/50',
  'bg-gradient-to-br from-[#fdf1d4] via-[#fcf6e6] to-[#f6e6bc] dark:from-[#2f2514] dark:via-[#282012] dark:to-[#221b0f] border-brass-line/80',
  'bg-gradient-to-br from-[#e3eef8] via-[#edf4fb] to-[#d9e8f5] dark:from-[#162736] dark:via-[#142330] dark:to-[#111e2a] border-[#bed4ea]/55 dark:border-[#2c4a66]/55',
];

function getStageTone(category: string): string {
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) | 0;
  }
  return EMOJI_STAGE_TONES[Math.abs(hash) % EMOJI_STAGE_TONES.length];
}

function formatKbBangla(kb: number): string {
  const fixed = kb >= 10 ? Math.round(kb) : Math.round(kb * 10) / 10;
  return `${toBanglaDigits(fixed)} KB`;
}

export const GameRoomModal: React.FC<GameRoomModalProps> = ({
  open,
  onClose,
  onToast,
  isAdmin = false,
}) => {
  const [items, setItems] = useState<GameMetaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadedAsAdmin, setLoadedAsAdmin] = useState<boolean>(isAdmin);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters, search, sort & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('order');
  const [page, setPage] = useState(1);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteGameIds());

  // Fullscreen player state
  const [playingGame, setPlayingGame] = useState<GameMetaItem | null>(null);
  const [playingHtml, setPlayingHtml] = useState<string>('');
  const [loadingPayload, setLoadingPayload] = useState(false);
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);

  // Admin editor / preview modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>('form');
  const [editingGame, setEditingGame] = useState<GameMetaItem | null>(null);
  const [sourceType, setSourceType] = useState<GameSourceType>('url');
  const [nameInput, setNameInput] = useState('');
  const [categoryInput, setCategoryInput] = useState(GAME_CATEGORIES[0]);
  const [emojiInput, setEmojiInput] = useState('🎮');
  const [hiddenInput, setHiddenInput] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [htmlInput, setHtmlInput] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [existingPreviewHtml, setExistingPreviewHtml] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Inline card action states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [githubStatus, setGithubStatus] = useState<GithubGamesStatus | null>(null);
  const [githubUploadFileName, setGithubUploadFileName] = useState('');
  const [githubHtmlInput, setGithubHtmlInput] = useState('');
  const githubFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchGamesList(isAdmin);
      setItems(list);
      setHasLoaded(true);
      setLoadedAsAdmin(isAdmin);
    } catch {
      setLoadError('গেমের তালিকা লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!open) return;
    if (!hasLoaded || loadedAsAdmin !== isAdmin) {
      void loadList();
    }
  }, [open, hasLoaded, loadedAsAdmin, isAdmin, loadList]);

  useEffect(() => {
    if (!open || !isAdmin) return;
    let cancelled = false;
    void checkGithubGamesStatus().then((status) => {
      if (!cancelled) setGithubStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [open, isAdmin]);

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Lock body scroll while fullscreen game player or editor is open
  useEffect(() => {
    if (!playingGame && !editorOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [playingGame, editorOpen]);

  const closePlayer = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    setPlayingGame(null);
    setPlayingHtml('');
    setPayloadError(null);
    setLoadingPayload(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.fullscreenElement) return;
      if (editorOpen) {
        if (!saving) setEditorOpen(false);
      } else if (playingGame) {
        closePlayer();
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, editorOpen, saving, playingGame, closePlayer, onClose]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteItemsCount = useMemo(
    () => items.filter((item) => favoriteIdSet.has(item.id)).length,
    [items, favoriteIdSet],
  );

  const handleToggleFavorite = useCallback(
    (game: GameMetaItem) => {
      const { next, isFav } = toggleFavoriteGameId(favoriteIds, game.id);
      setFavoriteIds(next);
      onToast(
        isFav
          ? `“${game.title}” প্রিয় তালিকায় যোগ হয়েছে ★`
          : `“${game.title}” প্রিয় তালিকা থেকে সরানো হয়েছে।`,
      );
    },
    [favoriteIds, onToast],
  );

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.category, (map.get(item.category) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'bn'));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (activeCategory === FAVORITES_FILTER) {
        if (!favoriteIdSet.has(item.id)) return false;
      } else if (activeCategory !== 'all' && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.emoji.includes(q)
      );
    });

    if (sortMode === 'favorites') {
      return [...list].sort((a, b) => {
        const aFav = favoriteIdSet.has(a.id) ? 1 : 0;
        const bFav = favoriteIdSet.has(b.id) ? 1 : 0;
        if (aFav !== bFav) return bFav - aFav;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return b.createdAtMs - a.createdAtMs;
      });
    }
    if (sortMode === 'popular') {
      return [...list].sort((a, b) => b.playCount - a.playCount || b.createdAtMs - a.createdAtMs);
    }
    if (sortMode === 'newest') {
      return [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
    }
    return [...list].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return b.createdAtMs - a.createdAtMs;
    });
  }, [items, activeCategory, searchQuery, sortMode, favoriteIdSet]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / GAMES_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, activeCategory, sortMode]);

  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * GAMES_PAGE_SIZE;
    return filteredItems.slice(start, start + GAMES_PAGE_SIZE);
  }, [filteredItems, currentPage]);

  const canReorder =
    isAdmin && sortMode === 'order' && activeCategory === 'all' && !searchQuery.trim();

  const openGame = useCallback(async (game: GameMetaItem) => {
    setPlayingGame(game);
    setPlayingHtml('');
    setPayloadError(null);
    setReplayKey((k) => k + 1);

    const trackPlay = () => {
      // Increment play count only for visible games when signed in (no effect on contest ranking)
      if (!game.hidden) {
        void recordGamePlay(game.id).then((counted) => {
          if (counted) {
            setItems((prev) =>
              prev.map((it) =>
                it.id === game.id ? { ...it, playCount: it.playCount + 1 } : it,
              ),
            );
          }
        });
      }
    };

    if (game.sourceType === 'url') {
      if (!isValidAnimationHttpsUrl(game.url)) {
        setPayloadError('গেমটির লিংক সঠিক নয়।');
        setLoadingPayload(false);
        return;
      }
      setLoadingPayload(false);
      trackPlay();
      return;
    }

    setLoadingPayload(true);
    try {
      const html = await fetchGamePayload(game);
      setPlayingHtml(html);
      trackPlay();
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'গেমটি লোড করা যায়নি। আবার চেষ্টা করুন।';
      setPayloadError(msg);
    } finally {
      setLoadingPayload(false);
    }
  }, []);

  const toggleNativeFullscreen = useCallback(async () => {
    const el = playerContainerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Some mobile WebViews/iOS browsers restrict element fullscreen; modal already fills viewport
    }
  }, []);

  // Admin editor helpers
  const activeBaseUrl = githubStatus?.pagesBaseUrl || GITHUB_GAMES_BASE_URL;

  const openCreateEditor = useCallback(() => {
    setEditingGame(null);
    setSourceType('url');
    setNameInput('');
    setCategoryInput(GAME_CATEGORIES[0]);
    setEmojiInput('🎮');
    setHiddenInput(false);
    setUrlInput('');
    setHtmlInput('');
    setGithubHtmlInput('');
    setGithubUploadFileName('');
    setExistingPreviewHtml('');
    setUploadedFileName('');
    setFormError('');
    setEditorTab('form');
    setEditorOpen(true);
  }, []);

  const openEditEditor = useCallback((game: GameMetaItem) => {
    setEditingGame(game);
    setSourceType(game.sourceType);
    setNameInput(game.title);
    setCategoryInput(game.category);
    setEmojiInput(game.emoji || '🎮');
    setHiddenInput(game.hidden);
    setUrlInput(game.url || '');
    setHtmlInput('');
    setGithubHtmlInput('');
    setGithubUploadFileName('');
    setExistingPreviewHtml('');
    setUploadedFileName('');
    setFormError('');
    setEditorTab('form');
    setEditorOpen(true);
  }, []);

  const normalizedPreviewUrl = useMemo(() => normalizeGameUrl(urlInput), [urlInput]);

  const htmlStats = useMemo(() => {
    const activeHtml = sourceType === 'upload' ? htmlInput : githubHtmlInput;
    if (!activeHtml.trim()) {
      return { bytes: 0, kb: 0, overLimit: false };
    }
    const compacted = compactAnimationHtml(activeHtml);
    const bytes = getUtf8Bytes(compacted);
    return {
      bytes,
      kb: getKb(compacted),
      overLimit: bytes > MAX_GAME_HTML_BYTES,
    };
  }, [sourceType, htmlInput, githubHtmlInput]);

  const handleHtmlFile = useCallback((file: File | null | undefined, target: 'firestore' | 'github' = 'firestore') => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.html') && !lower.endsWith('.htm')) {
      setFormError('অনুগ্রহ করে শুধুমাত্র একটি .html ফাইল নির্বাচন করুন।');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content.trim()) {
        setFormError('নির্বাচিত .html ফাইলটি খালি।');
        return;
      }
      const compacted = compactAnimationHtml(content);
      const bytes = getUtf8Bytes(compacted);
      if (target === 'github') {
        setGithubUploadFileName(file.name);
        setGithubHtmlInput(content);
        const slug = slugifyGameFilename(file.name);
        setUrlInput(slug);
      } else {
        setUploadedFileName(file.name);
        setHtmlInput(content);
      }
      if (!nameInput.trim()) {
        const cleanName = file.name.replace(/\.(html|htm)$/i, '').replace(/[-_]+/g, ' ').trim();
        if (cleanName) setNameInput(cleanName.slice(0, 120));
      }
      if (bytes > MAX_GAME_HTML_BYTES) {
        setFormError(
          `ফাইলটি অনেক বড় (${Math.round(bytes / 1024)} KB)। সর্বোচ্চ সীমা ২০০ KB — ছোট ফাইল নির্বাচন করুন।`,
        );
      } else {
        setFormError('');
      }
    };
    reader.onerror = () => {
      setFormError('ফাইলটি পড়া যায়নি। আবার চেষ্টা করুন।');
    };
    reader.readAsText(file, 'utf-8');
  }, [nameInput]);

  const openPreviewTab = useCallback(async () => {
    if (sourceType === 'url') {
      if (githubHtmlInput.trim()) {
        setFormError('');
        setEditorTab('preview');
        return;
      }
      if (!isValidAnimationHttpsUrl(normalizedPreviewUrl)) {
        setFormError('প্রিভিউ দেখার আগে একটি .html ফাইল বাছুন অথবা সঠিক https:// লিংক দিন।');
        return;
      }
      setFormError('');
      setEditorTab('preview');
      return;
    }

    if (htmlInput.trim()) {
      setFormError('');
      setEditorTab('preview');
      return;
    }
    if (editingGame && editingGame.sourceType === 'upload') {
      setFormError('');
      setEditorTab('preview');
      if (!existingPreviewHtml) {
        setPreviewLoading(true);
        try {
          const loaded = await fetchGamePayload(editingGame);
          setExistingPreviewHtml(loaded);
        } catch {
          setFormError('পুরনো HTML প্রিভিউ লোড করা যায়নি।');
        } finally {
          setPreviewLoading(false);
        }
      }
      return;
    }
    setFormError('প্রিভিউ দেখার আগে একটি .html ফাইল আপলোড করুন।');
  }, [sourceType, githubHtmlInput, normalizedPreviewUrl, htmlInput, editingGame, existingPreviewHtml]);

  const handleSaveGame = useCallback(async () => {
    setFormError('');
    setSaving(true);
    try {
      let finalUrl = sourceType === 'url' ? urlInput : '';
      let pushedToGithub = false;

      if (sourceType === 'url' && githubHtmlInput.trim()) {
        if (!githubStatus?.configured) {
          throw new Error(
            'সার্ভারে GITHUB_GAMES_TOKEN সেট করা নেই। Settings > Secrets প্যানেলে টোকেন দিন অথবা সরাসরি Firestore আপলোড ব্যবহার করুন।',
          );
        }
        const rawCandidate = urlInput.trim();
        const filename =
          extractManagedGithubGameFilename(rawCandidate, activeBaseUrl) ||
          slugifyGameFilename(
            rawCandidate.startsWith('https://')
              ? githubUploadFileName || nameInput
              : rawCandidate || githubUploadFileName || nameInput,
          );
        const uploaded = await uploadGameToGithub({
          filename,
          html: githubHtmlInput,
          title: nameInput || filename,
        });
        finalUrl = uploaded.url;
        pushedToGithub = true;
      }

      const payload = {
        title: nameInput,
        category: categoryInput,
        emoji: emojiInput,
        sourceType,
        url: finalUrl,
        hidden: hiddenInput,
        html: sourceType === 'upload' ? htmlInput || undefined : undefined,
      };

      if (editingGame) {
        const updated = await updateGame(editingGame, payload);
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        onToast(
          pushedToGithub
            ? 'GitHub-এ ফাইল আপডেট হয়েছে এবং গেম সেভ হয়েছে! (১–২ মিনিটে লাইভ হবে)'
            : 'গেম আপডেট করা হয়েছে।',
        );
      } else {
        const maxOrder = items.reduce((m, it) => Math.max(m, it.sortOrder), -1);
        const created = await createGame(payload, maxOrder + 1);
        setItems((prev) => [...prev, created]);
        onToast(
          pushedToGithub
            ? 'গেম GitHub-এ আপলোড ও অ্যাপে পাবলিশ হয়েছে! (GitHub Pages-এ ১–২ মিনিটে লাইভ হবে)'
            : hiddenInput
              ? 'গেমটি খসড়া (লুকানো) হিসেবে সেভ হয়েছে।'
              : 'নতুন গেম পাবলিশ হয়েছে!',
        );
      }
      setEditorOpen(false);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'গেম সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।',
      );
      setEditorTab('form');
    } finally {
      setSaving(false);
    }
  }, [
    nameInput,
    categoryInput,
    emojiInput,
    sourceType,
    urlInput,
    githubHtmlInput,
    githubUploadFileName,
    githubStatus,
    activeBaseUrl,
    hiddenInput,
    htmlInput,
    editingGame,
    items,
    onToast,
  ]);

  const handleToggleHidden = useCallback(
    async (game: GameMetaItem) => {
      setBusyId(game.id);
      try {
        const updated = await setGameHidden(game, !game.hidden);
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        onToast(updated.hidden ? 'গেমটি ব্যবহারকারীদের থেকে লুকানো হয়েছে।' : 'গেমটি আবার প্রকাশ করা হয়েছে।');
      } catch {
        onToast('অবস্থা পরিবর্তন করা যায়নি।');
      } finally {
        setBusyId(null);
      }
    },
    [onToast],
  );

  const handleMove = useCallback(
    async (indexInFiltered: number, direction: -1 | 1) => {
      if (!canReorder) return;
      const targetIndex = indexInFiltered + direction;
      if (targetIndex < 0 || targetIndex >= filteredItems.length) return;
      const moved = filteredItems[indexInFiltered];
      setBusyId(moved.id);
      try {
        const orderUpdates = await reorderGames(filteredItems, indexInFiltered, targetIndex);
        if (orderUpdates.size > 0) {
          setItems((prev) =>
            prev.map((it) => {
              const nextOrder = orderUpdates.get(it.id);
              return nextOrder !== undefined ? { ...it, sortOrder: nextOrder } : it;
            }),
          );
          onToast(direction === -1 ? 'গেমটি আগে নেওয়া হয়েছে।' : 'গেমটি পরে নেওয়া হয়েছে।');
        }
      } catch (err) {
        console.error('Game reorder failed:', err);
        onToast(parseGamesErrorMessage(err, 'ক্রম পরিবর্তন করা যায়নি। আবার চেষ্টা করুন।'));
      } finally {
        setBusyId(null);
      }
    },
    [canReorder, filteredItems, onToast],
  );

  const handleConfirmDelete = useCallback(
    async (game: GameMetaItem) => {
      setBusyId(game.id);
      try {
        let deletedFromGithub = false;
        const managedFile =
          game.sourceType === 'url'
            ? extractManagedGithubGameFilename(game.url, activeBaseUrl)
            : null;
        if (managedFile && githubStatus?.configured) {
          const result = await deleteGameFromGithub(managedFile);
          deletedFromGithub = !result.alreadyMissing;
        }
        await deleteGame(game);
        setItems((prev) => prev.filter((it) => it.id !== game.id));
        setFavoriteIds((prev) => {
          if (!prev.includes(game.id)) return prev;
          const next = prev.filter((id) => id !== game.id);
          saveFavoriteGameIds(next);
          return next;
        });
        setPendingDeleteId(null);
        onToast(
          deletedFromGithub
            ? 'গেমটি অ্যাপ ও GitHub থেকে মুছে ফেলা হয়েছে।'
            : 'গেমটি মুছে ফেলা হয়েছে।',
        );
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'গেমটি মুছতে সমস্যা হয়েছে।');
      } finally {
        setBusyId(null);
      }
    },
    [activeBaseUrl, githubStatus, onToast],
  );

  const activePreviewHtml = htmlInput.trim() ? htmlInput : existingPreviewHtml;
  const hiddenCount = useMemo(() => items.filter((i) => i.hidden).length, [items]);
  const startIndex = filteredItems.length === 0 ? 0 : (currentPage - 1) * GAMES_PAGE_SIZE + 1;
  const endIndex = Math.min(filteredItems.length, currentPage * GAMES_PAGE_SIZE);

  if (!open) return null;

  return (
    <div className="space-y-4 pb-8">
      {/* Cohesive Header & Filter Card */}
      <section className="surface-card relative overflow-hidden rounded-3xl border border-emerald-brand/20 bg-gradient-to-br from-[#e7f2eb] via-[#edf5f0] to-[#f7f4e9] dark:from-[#132922] dark:via-[#14251f] dark:to-[#18241d] p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-emerald-brand/[0.06]"
        />

        <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-brand/20 bg-surface/90 text-emerald-deep shadow-xs hover:bg-emerald-tint transition-colors cursor-pointer"
              aria-label="লাইব্রেরিতে ফিরে যান"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-[22px] font-bold text-emerald-deep dark:text-ink leading-tight flex items-center gap-2">
                  <Gamepad2 className="h-5 w-5 text-emerald-brand shrink-0" />
                  <span>গেম ঘর</span>
                </h1>
                {hasLoaded && (
                  <span className="text-xs font-semibold text-ink-muted tabular-nums">
                    · {toBanglaDigits(items.length)}টি গেম
                    {isAdmin && hiddenCount > 0 ? ` (${toBanglaDigits(hiddenCount)}টি লুকানো)` : ''}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs sm:text-[13px] text-ink-muted leading-snug">
                মজার ছলে খেলে শিখুন · এই গেমগুলো কনটেস্ট র‍্যাংকিং বা নম্বরে প্রভাব ফেলে না
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadList()}
              disabled={loading}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface/95 px-3.5 text-xs font-bold text-ink shadow-xs hover:border-emerald-brand/50 hover:bg-surface transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="তালিকা রিফ্রেশ করুন"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>রিফ্রেশ</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreateEditor}
                className="hero-surface inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4 text-[#f0d07a]" />
                <span>নতুন গেম</span>
              </button>
            )}
          </div>
        </div>

        {/* Search, Sort & Category Filter Strip */}
        <div className="relative z-10 mt-4 pt-4 border-t border-emerald-brand/15 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-brand" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="গেমের নাম বা বিষয় লিখুন..."
                className="w-full h-10 rounded-xl border border-emerald-brand/20 bg-surface/95 pl-10 pr-9 text-sm text-ink placeholder:text-ink-muted/75 shadow-2xs focus:outline-none focus:border-emerald-brand"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="খোঁজ মুছুন"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="relative shrink-0">
              <Layers className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-brand" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="গেম সাজানোর ধরন"
                className="h-10 w-full sm:w-auto rounded-xl border border-emerald-brand/20 bg-surface/95 pl-9 pr-4 text-xs sm:text-sm font-semibold text-ink shadow-2xs focus:outline-none focus:border-emerald-brand"
              >
                <option value="order">সাজানো ক্রম</option>
                <option value="favorites">প্রিয় গেম আগে</option>
                <option value="popular">সবচেয়ে বেশি খেলা</option>
                <option value="newest">সর্বশেষ যুক্ত</option>
              </select>
            </div>
          </div>

          {/* Horizontal Category & Favorites Filter Strip */}
          {items.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`shrink-0 h-8 px-3.5 rounded-full border text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  activeCategory === 'all'
                    ? 'border-emerald-deep hero-surface text-white'
                    : 'border-brass-line/70 bg-surface/90 text-ink hover:border-emerald-brand/50'
                }`}
              >
                সব ({toBanglaDigits(items.length)})
              </button>
              <button
                type="button"
                onClick={() => setActiveCategory(FAVORITES_FILTER)}
                className={`shrink-0 inline-flex items-center gap-1 h-8 px-3.5 rounded-full border text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  activeCategory === FAVORITES_FILTER
                    ? 'border-brass bg-brass text-white shadow-xs'
                    : favoriteItemsCount > 0
                      ? 'border-brass-line bg-brass-tint text-brass hover:border-brass'
                      : 'border-brass-line/80 bg-brass-tint/70 text-ink hover:border-brass hover:text-brass'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    activeCategory === FAVORITES_FILTER || favoriteItemsCount > 0
                      ? 'fill-current'
                      : ''
                  }`}
                />
                <span>প্রিয় ({toBanglaDigits(favoriteItemsCount)})</span>
              </button>
              {categories.map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 h-8 px-3.5 rounded-full border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    activeCategory === cat
                      ? 'border-emerald-deep hero-surface text-white'
                      : 'border-brass-line/70 bg-brass-tint/55 text-ink hover:border-emerald-brand/50 hover:bg-surface'
                  }`}
                >
                  {cat} ({toBanglaDigits(count)})
                </button>
              ))}
            </div>
          )}

          {isAdmin && items.length > 1 && !canReorder && (
            <p className="text-[11.5px] text-ink-muted">
              ক্রম পরিবর্তন করতে &ldquo;সব&rdquo; ক্যাটাগরি ও &ldquo;সাজানো ক্রম&rdquo; নির্বাচন করে সার্চ খালি রাখুন।
            </p>
          )}
        </div>
      </section>

      {/* Error State */}
      {loadError && (
        <section className="surface-card rounded-2xl border border-bad/40 bg-bad-bg/40 p-5 text-center space-y-3">
          <p className="text-sm font-medium text-bad">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadList()}
            className="btn-secondary h-9 px-4 text-xs mx-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>আবার চেষ্টা করুন</span>
          </button>
        </section>
      )}

      {/* Loading Skeleton */}
      {loading && !hasLoaded && (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="surface-card rounded-2xl border border-line bg-surface overflow-hidden animate-pulse"
            >
              <div className="h-28 sm:h-32 bg-surface-subtle" />
              <div className="p-3 space-y-2">
                <div className="h-4 w-3/4 rounded bg-surface-subtle" />
                <div className="h-3 w-1/2 rounded bg-surface-subtle" />
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Empty State */}
      {hasLoaded && !loadError && filteredItems.length === 0 && (
        <section className="surface-card rounded-2xl border border-dashed border-line bg-surface px-5 py-12 text-center">
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border text-2xl ${
              activeCategory === FAVORITES_FILTER && items.length > 0
                ? 'bg-brass-tint border-brass-line text-brass'
                : 'bg-emerald-tint border-emerald-brand/25'
            }`}
          >
            {activeCategory === FAVORITES_FILTER && items.length > 0 ? (
              <Star className="h-7 w-7" />
            ) : (
              '🎮'
            )}
          </div>
          {items.length === 0 ? (
            <>
              <h2 className="mt-4 text-base font-bold text-ink">
                এখনো কোনো গেম যোগ করা হয়নি
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-ink-muted max-w-sm mx-auto leading-relaxed">
                {isAdmin
                  ? 'উপরের “নতুন গেম” বাটনে ক্লিক করে আপনার প্রথম .html গেমটি আপলোড ও পাবলিশ করুন।'
                  : 'খুব শীঘ্রই এখানে মজার শিক্ষামূলক গেম যুক্ত করা হবে। পরে আবার এসে দেখুন!'}
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={openCreateEditor}
                  className="btn-primary mt-5 h-10 px-5 text-sm mx-auto"
                >
                  <Plus className="h-4 w-4" />
                  <span>প্রথম গেম আপলোড করুন</span>
                </button>
              )}
            </>
          ) : activeCategory === FAVORITES_FILTER && !searchQuery.trim() ? (
            <>
              <h2 className="mt-4 text-base font-bold text-ink">
                এখনো কোনো প্রিয় গেম যোগ করা হয়নি
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-ink-muted max-w-sm mx-auto leading-relaxed">
                যেকোনো গেমের উপরের স্টার (★) আইকনে ট্যাপ করে এখানে সংরক্ষণ করুন — পরে এক ট্যাপেই খেলতে পারবেন।
              </p>
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className="btn-primary mt-4 h-9 px-4 text-xs mx-auto"
              >
                সব গেম দেখুন
              </button>
            </>
          ) : (
            <>
              <h2 className="mt-4 text-base font-bold text-ink">
                মিলিয়ে কোনো গেম পাওয়া যায়নি
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-ink-muted">
                অন্য নাম লিখে খুঁজুন অথবা ফিল্টার রিসেট করুন।
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveCategory('all');
                }}
                className="btn-secondary mt-4 h-9 px-4 text-xs mx-auto"
              >
                ফিল্টার রিসেট করুন
              </button>
            </>
          )}
        </section>
      )}

      {/* Game Card Grid */}
      {pageItems.length > 0 && (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {pageItems.map((game) => {
            const globalIndex = filteredItems.findIndex((x) => x.id === game.id);
            const showNew = isNewGame(game.createdAtMs);
            const isBusy = busyId === game.id;
            const isFav = favoriteIdSet.has(game.id);
            const confirmingDelete = pendingDeleteId === game.id;
            const canMoveUp = !isBusy && canReorder && globalIndex > 0;
            const canMoveDown = !isBusy && canReorder && globalIndex < filteredItems.length - 1;

            return (
              <article
                key={game.id}
                className={`group relative surface-card flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-all duration-150 hover:border-emerald-brand/55 hover:shadow-[var(--shadow-card-hover)] ${
                  game.hidden ? 'opacity-80 border-dashed border-warn/55' : ''
                }`}
              >
                {/* Favorite Star Toggle (outside launch button for valid semantics) */}
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(game)}
                  aria-pressed={isFav}
                  aria-label={isFav ? 'প্রিয় তালিকা থেকে সরান' : 'প্রিয় তালিকায় যোগ করুন'}
                  title={isFav ? 'প্রিয় তালিকা থেকে সরান' : 'প্রিয় তালিকায় রাখুন'}
                  className={`absolute top-2.5 right-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border shadow-xs transition-all cursor-pointer ${
                    isFav
                      ? 'border-brass/70 bg-brass-tint text-brass'
                      : 'border-line/80 bg-surface/95 text-ink-muted hover:border-brass/60 hover:text-brass'
                  }`}
                >
                  <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                </button>

                {/* Tappable Game Stage */}
                <button
                  type="button"
                  onClick={() => void openGame(game)}
                  className="flex flex-1 flex-col text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand"
                >
                  <div
                    className={`relative flex h-32 sm:h-36 w-full items-center justify-center overflow-hidden border-b ${getStageTone(
                      game.category,
                    )}`}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-8 left-0 right-0 h-14 rounded-t-[100%] bg-white/30 dark:bg-white/[0.04]"
                    />
                    <span
                      className="relative z-10 text-[54px] sm:text-[60px] leading-none select-none drop-shadow-xs transition-transform duration-150 group-hover:scale-110"
                      aria-hidden="true"
                    >
                      {game.emoji}
                    </span>

                    {/* Explicit "নতুন" badge for recent games */}
                    {showNew && !game.hidden && (
                      <span className="absolute top-2.5 left-2.5 z-10 rounded-md bg-emerald-deep px-2 py-0.5 text-[10.5px] font-bold text-white shadow-xs">
                        নতুন
                      </span>
                    )}

                    {/* Admin-only hidden status */}
                    {isAdmin && game.hidden && (
                      <span className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 rounded-md bg-warn/90 px-2 py-0.5 text-[10.5px] font-bold text-white">
                        <EyeOff className="h-3 w-3" />
                        লুকানো
                      </span>
                    )}

                    {/* Crisp play button cue */}
                    <span className="absolute bottom-2.5 right-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-surface/95 text-emerald-deep border border-line/80 shadow-xs transition-transform duration-150 group-hover:scale-105 group-hover:bg-emerald-deep group-hover:text-white group-hover:border-emerald-deep">
                      <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                    </span>
                  </div>

                  <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-1.5">
                    <h3 className="text-[14px] sm:text-[15.5px] font-bold text-ink leading-snug line-clamp-2">
                      {game.title}
                    </h3>
                    <p className="inline-flex items-center gap-1.5 text-[11.5px] sm:text-xs text-ink-muted leading-snug tabular-nums min-w-0">
                      <BookOpen className="h-3.5 w-3.5 text-emerald-brand shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {game.category} · {toBanglaDigits(game.playCount)} বার খেলা
                      </span>
                    </p>
                  </div>
                </button>

                {/* Admin-only Divided Management Bar */}
                {isAdmin && (
                  <div className="border-t border-line/80 bg-surface-subtle/40 px-1.5 py-1">
                    {confirmingDelete ? (
                      <div className="flex items-center justify-between gap-1.5 px-1 py-0.5">
                        <span className="text-[11px] font-semibold text-bad truncate">
                          মুছে ফেলবেন?
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleConfirmDelete(game)}
                            className="h-7 px-2.5 rounded-md bg-bad text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            হ্যাঁ
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingDeleteId(null)}
                            className="h-7 px-2.5 rounded-md border border-line bg-surface text-ink text-[11px] font-semibold cursor-pointer"
                          >
                            না
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-[1fr_1px_1.5fr] items-center gap-1">
                        <div className="grid grid-cols-2 items-center">
                          <button
                            type="button"
                            disabled={!canMoveUp}
                            onClick={() => void handleMove(globalIndex, -1)}
                            title={
                              !canReorder
                                ? 'ক্রম বদলাতে “সব” ও “সাজানো ক্রম” রাখুন'
                                : globalIndex <= 0
                                  ? 'এটিই প্রথম গেম'
                                  : 'আগে নিন'
                            }
                            aria-label="গেম আগে নিন"
                            className="h-8 flex items-center justify-center rounded-md text-emerald-deep hover:bg-surface disabled:text-ink-muted disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed transition-colors"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ArrowUp className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={!canMoveDown}
                            onClick={() => void handleMove(globalIndex, 1)}
                            title={
                              !canReorder
                                ? 'ক্রম বদলাতে “সব” ও “সাজানো ক্রম” রাখুন'
                                : globalIndex >= filteredItems.length - 1
                                  ? 'এটিই শেষ গেম'
                                  : 'পরে নিন'
                            }
                            aria-label="গেম পরে নিন"
                            className="h-8 flex items-center justify-center rounded-md text-emerald-deep hover:bg-surface disabled:text-ink-muted disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed transition-colors"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <span className="h-4 w-px bg-line-strong/60" aria-hidden="true" />

                        <div className="grid grid-cols-3 items-center">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditEditor(game)}
                            title="এডিট বা ফাইল পরিবর্তন"
                            aria-label="গেম এডিট করুন"
                            className="h-8 flex items-center justify-center rounded-md text-ink-muted hover:text-emerald-brand hover:bg-surface cursor-pointer transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleHidden(game)}
                            title={game.hidden ? 'প্রকাশ করুন' : 'লুকান'}
                            aria-label={game.hidden ? 'গেম প্রকাশ করুন' : 'গেম লুকান'}
                            className="h-8 flex items-center justify-center rounded-md text-ink-muted hover:text-warn hover:bg-surface cursor-pointer transition-colors"
                          >
                            {game.hidden ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingDeleteId(game.id)}
                            title="মুছে ফেলুন"
                            aria-label="গেম মুছে ফেলুন"
                            className="h-8 flex items-center justify-center rounded-md text-ink-muted hover:text-bad hover:bg-bad-bg/60 cursor-pointer transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {/* Pagination Bar */}
      {filteredItems.length > GAMES_PAGE_SIZE && (
        <nav
          aria-label="গেম পাতা নেভিগেশন"
          className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
        >
          <span className="text-xs text-ink-muted tabular-nums">
            দেখানো হচ্ছে {toBanglaDigits(startIndex)}–{toBanglaDigits(endIndex)} /{' '}
            {toBanglaDigits(filteredItems.length)}টি
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary h-8 px-2.5 text-xs disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">আগের পাতা</span>
            </button>
            <span className="px-2 text-xs font-semibold text-ink tabular-nums">
              {toBanglaDigits(currentPage)} / {toBanglaDigits(totalPages)}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="btn-secondary h-8 px-2.5 text-xs disabled:opacity-40"
            >
              <span className="hidden sm:inline">পরের পাতা</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </nav>
      )}

      {/* Fullscreen Sandboxed Game Player Overlay */}
      {playingGame && (
        <div
          ref={playerContainerRef}
          role="dialog"
          aria-modal="true"
          aria-label={playingGame.title}
          className="fixed inset-0 z-[100] flex flex-col bg-emerald-deep text-white"
        >
          <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/15 bg-emerald-deep px-3 sm:px-4">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-lg leading-none shrink-0" aria-hidden="true">
                {playingGame.emoji}
              </span>
              <h2 className="truncate text-sm sm:text-[15px] font-bold text-white">
                {playingGame.title}
              </h2>
              <span className="hidden md:inline text-[11px] text-white/70 whitespace-nowrap">
                · {playingGame.category}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleToggleFavorite(playingGame)}
                aria-pressed={favoriteIdSet.has(playingGame.id)}
                aria-label={
                  favoriteIdSet.has(playingGame.id)
                    ? 'প্রিয় তালিকা থেকে সরান'
                    : 'প্রিয় তালিকায় যোগ করুন'
                }
                title={
                  favoriteIdSet.has(playingGame.id)
                    ? 'প্রিয় তালিকা থেকে সরান'
                    : 'প্রিয় তালিকায় রাখুন'
                }
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  favoriteIdSet.has(playingGame.id)
                    ? 'bg-[#f0d07a]/25 text-[#f0d07a]'
                    : 'bg-white/12 text-white hover:bg-white/20'
                }`}
              >
                <Star
                  className={`h-4 w-4 ${favoriteIdSet.has(playingGame.id) ? 'fill-current' : ''}`}
                />
              </button>
              <button
                type="button"
                onClick={() => setReplayKey((k) => k + 1)}
                disabled={
                  loadingPayload || (playingGame.sourceType === 'upload' && !playingHtml)
                }
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/12 px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                title="আবার শুরু করুন"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">আবার শুরু</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleNativeFullscreen()}
                className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
                title={isNativeFullscreen ? 'ফুলস্ক্রিন থেকে বের হন' : 'পূর্ণ পর্দায় খেলুন'}
                aria-label={isNativeFullscreen ? 'ফুলস্ক্রিন থেকে বের হন' : 'পূর্ণ পর্দায় খেলুন'}
              >
                {isNativeFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={closePlayer}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-white px-3 text-xs font-bold text-emerald-deep hover:bg-emerald-tint cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>বন্ধ করুন</span>
              </button>
            </div>
          </header>

          <div className="relative flex-1 min-h-0 bg-white">
            {loadingPayload && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-canvas text-ink">
                <div className="h-8 w-8 rounded-full border-2 border-line border-t-emerald-brand animate-spin" />
                <p className="text-sm font-medium text-ink-muted">গেম চালু হচ্ছে...</p>
              </div>
            )}

            {!loadingPayload && payloadError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-canvas px-5 text-center text-ink">
                <p className="text-sm font-semibold text-bad">{payloadError}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openGame(playingGame)}
                    className="btn-primary h-9 px-4 text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>আবার চেষ্টা করুন</span>
                  </button>
                  <button
                    type="button"
                    onClick={closePlayer}
                    className="btn-secondary h-9 px-4 text-xs"
                  >
                    ফিরে যান
                  </button>
                </div>
              </div>
            )}

            {!loadingPayload && !payloadError && playingGame.sourceType === 'url' && (
              <iframe
                key={`${playingGame.id}-${replayKey}`}
                title={playingGame.title}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                src={playingGame.url}
                className="h-full w-full border-0 bg-white"
              />
            )}

            {!loadingPayload && !payloadError && playingGame.sourceType === 'upload' && playingHtml && (
              <iframe
                key={`${playingGame.id}-${replayKey}`}
                title={playingGame.title}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                srcDoc={buildGameSrcDoc(playingHtml)}
                className="h-full w-full border-0 bg-white"
              />
            )}
          </div>
        </div>
      )}

      {/* Admin Upload / Edit / Replace & Live Sandbox Preview Modal */}
      {isAdmin && editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingGame ? 'গেম এডিট করুন' : 'নতুন গেম আপলোড করুন'}
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
        >
          <div className="flex max-h-[92vh] w-full sm:max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-line bg-surface text-ink shadow-xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-ink truncate">
                  {editingGame ? 'গেম এডিট ও সোর্স পরিবর্তন' : 'নতুন HTML গেম যোগ করুন'}
                </h2>
                <p className="text-[11.5px] text-ink-muted flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-brand shrink-0" />
                  <span>অ্যানিমেশনের মতোই GitHub Pages লিংক বা সর্বোচ্চ ২০০ KB আপলোড</span>
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditorOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink-muted hover:text-ink cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Editor Tabs */}
            <div className="flex border-b border-line bg-surface-subtle/50 px-4 sm:px-5">
              <button
                type="button"
                onClick={() => setEditorTab('form')}
                className={`px-3 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  editorTab === 'form'
                    ? 'border-emerald-brand text-emerald-deep'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                ১. তথ্য ও গেম সোর্স
              </button>
              <button
                type="button"
                onClick={() => void openPreviewTab()}
                className={`px-3 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  editorTab === 'preview'
                    ? 'border-emerald-brand text-emerald-deep'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                ২. প্রিভিউ (চালিয়ে দেখুন)
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {editorTab === 'form' ? (
                <div className="space-y-4">
                  {/* Storage Mode Switch (Matches Animation Gallery) */}
                  <div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSourceType('url');
                          setFormError('');
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                          sourceType === 'url'
                            ? 'border-emerald-deep bg-emerald-deep text-white'
                            : 'border-line bg-canvas text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5" />
                        <span>GitHub Pages লিংক</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSourceType('upload');
                          setFormError('');
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                          sourceType === 'upload'
                            ? 'border-emerald-deep bg-emerald-deep text-white'
                            : 'border-line bg-canvas text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>.html ফাইল আপলোড</span>
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink-muted">
                      {sourceType === 'url'
                        ? 'ফাইল GitHub Pages-এ থাকবে — Firestore স্টোরেজ খরচ ০ KB, বড় গেমের জন্যও সেরা।'
                        : 'ছোট ফাইল (সর্বোচ্চ ২০০ KB) সরাসরি Firestore-এ থাকবে, ওপেন করলেই ক্যাশ হবে।'}
                    </p>
                  </div>

                  {sourceType === 'url' ? (
                    <div className="space-y-3">
                      {/* Optional Direct GitHub Upload Box (runs through server-side token) */}
                      {githubStatus?.configured ? (
                        <div className="rounded-xl border border-emerald-brand/35 bg-emerald-tint/35 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-emerald-deep">
                              সরাসরি GitHub-এ আপলোড ({githubStatus.repo}/{githubStatus.folder}/)
                            </span>
                            <button
                              type="button"
                              onClick={() => githubFileInputRef.current?.click()}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-deep px-3 text-[11.5px] font-bold text-white hover:opacity-95 cursor-pointer"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              <span>{githubUploadFileName ? 'ফাইল বদলান' : '.html ফাইল বাছুন'}</span>
                            </button>
                          </div>
                          <input
                            ref={githubFileInputRef}
                            type="file"
                            accept=".html,.htm,text/html"
                            className="hidden"
                            onChange={(e) => {
                              handleHtmlFile(e.target.files?.[0], 'github');
                              e.target.value = '';
                            }}
                          />
                          {githubHtmlInput.trim() ? (
                            <div className="flex items-center justify-between gap-2 text-[11.5px] text-emerald-deep">
                              <span className="truncate font-semibold">
                                নির্বাচিত: {githubUploadFileName} ({formatKbBangla(htmlStats.kb)} / ২০০ KB)
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setGithubHtmlInput('');
                                  setGithubUploadFileName('');
                                }}
                                className="shrink-0 font-bold text-bad hover:underline cursor-pointer"
                              >
                                সরান
                              </button>
                            </div>
                          ) : (
                            <p className="text-[11px] text-ink-muted">
                              এখান থেকে `.html` বাছাই করে পাবলিশ করলে ফাইল সরাসরি GitHub-এ জমা হবে এবং ডিলিট করলে GitHub থেকেও মুছে যাবে।
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-line bg-surface-subtle/60 px-3 py-2 text-[11px] text-ink-muted leading-relaxed">
                          অ্যাপ থেকে সরাসরি GitHub-এ জমা ও ডিলিট চালু করতে সার্ভারের{' '}
                          <strong>Settings → Secrets</strong> প্যানেলে{' '}
                          <code>GITHUB_GAMES_TOKEN</code> সেট করুন (Fine-grained PAT,{' '}
                          <code>Contents: Read &amp; write</code>)। আপাতত নিচে ম্যানুয়াল ফাইলের নাম/লিংক দিতে পারেন।
                        </p>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label htmlFor="game-url-input" className="text-xs font-bold text-ink">
                            HTTPS লিংক বা ফাইলের নাম *
                          </label>
                          <button
                            type="button"
                            onClick={() => setUrlInput(activeBaseUrl)}
                            className="text-[11px] font-bold text-emerald-deep hover:underline cursor-pointer"
                          >
                            প্রজ্ঞাচর্চা GitHub বেস বসান
                          </button>
                        </div>
                        <input
                          id="game-url-input"
                          type="text"
                          value={urlInput}
                          onChange={(e) => setUrlInput(e.target.value)}
                          maxLength={1000}
                          placeholder="bangla-quiz.html অথবা https://..."
                          className="w-full h-10 rounded-xl border border-line bg-canvas px-3 font-mono text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-emerald-brand"
                        />
                        {urlInput.trim() && !urlInput.trim().startsWith('https://') && (
                          <p className="text-[11px] text-ink-muted break-all">
                            পূর্ণ লিংক: {normalizedPreviewUrl}
                          </p>
                        )}
                        {editingGame?.sourceType === 'upload' && (
                          <p className="text-[11px] text-warn font-medium">
                            লিংকে সেভ করলে Firestore থেকে আগের আপলোড করা HTML ফাইলটি মুছে জায়গা খালি হবে।
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-ink mb-1.5">
                        .html গেম ফাইল{' '}
                        {editingGame?.sourceType === 'upload'
                          ? '(পরিবর্তন করতে চাইলে নতুন ফাইল দিন)'
                          : '*'}
                      </label>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".html,.htm,text/html"
                        className="hidden"
                        onChange={(e) => {
                          handleHtmlFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingFile(true);
                        }}
                        onDragLeave={() => setIsDraggingFile(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingFile(false);
                          handleHtmlFile(e.dataTransfer.files?.[0]);
                        }}
                        onClick={() => fileInputRef.current?.click()}
                        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors cursor-pointer ${
                          isDraggingFile
                            ? 'border-emerald-brand bg-emerald-tint/60'
                            : htmlStats.overLimit
                              ? 'border-bad bg-bad-bg/40'
                              : 'border-line bg-canvas hover:border-emerald-brand/60'
                        }`}
                      >
                        {uploadedFileName ? (
                          <FileCode2 className="h-7 w-7 text-emerald-brand" />
                        ) : (
                          <Upload className="h-7 w-7 text-ink-muted" />
                        )}
                        <p className="mt-2 text-xs sm:text-sm font-semibold text-ink">
                          {uploadedFileName
                            ? uploadedFileName
                            : editingGame?.sourceType === 'upload'
                              ? `বর্তমান ফাইল সংরক্ষিত আছে (${formatKbBangla(editingGame.sizeKb)}) · নতুন ফাইল নিতে ক্লিক করুন`
                              : 'একটি .html ফাইল টেনে আনুন বা ক্লিক করে বেছে নিন'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                          {htmlInput.trim()
                            ? `কম্প্যাক্ট সাইজ: ${formatKbBangla(htmlStats.kb)} / ২০০ KB`
                            : 'একটি স্বয়ংসম্পূর্ণ .html ফাইল (সর্বোচ্চ ২০০ KB)'}
                        </p>
                        {htmlInput.trim() && (
                          <div className="mt-2.5 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-line/60">
                            <div
                              className={`h-full transition-all ${
                                htmlStats.overLimit ? 'bg-bad' : 'bg-emerald-brand'
                              }`}
                              style={{
                                width: `${Math.min(100, (htmlStats.bytes / MAX_GAME_HTML_BYTES) * 100)}%`,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Name */}
                  <div>
                    <label htmlFor="game-name-input" className="block text-xs font-bold text-ink mb-1.5">
                      গেমের নাম *
                    </label>
                    <input
                      id="game-name-input"
                      type="text"
                      maxLength={120}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="যেমন: বাংলা বানান চ্যালেঞ্জ"
                      className="w-full h-10 rounded-xl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-emerald-brand"
                    />
                  </div>

                  {/* Category */}
                  <div>
                    <label htmlFor="game-category-input" className="block text-xs font-bold text-ink mb-1.5">
                      ক্যাটাগরি *
                    </label>
                    <input
                      id="game-category-input"
                      type="text"
                      maxLength={80}
                      value={categoryInput}
                      onChange={(e) => setCategoryInput(e.target.value)}
                      placeholder="যেমন: বাংলা, গণিত, মাইন্ড গেম"
                      className="w-full h-10 rounded-xl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-emerald-brand"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {GAME_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryInput(cat)}
                          className={`rounded-lg border px-2 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                            categoryInput === cat
                              ? 'border-emerald-deep bg-emerald-deep text-white'
                              : 'border-line bg-surface-subtle text-ink hover:border-emerald-brand/50'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Emoji */}
                  <div>
                    <label htmlFor="game-emoji-input" className="block text-xs font-bold text-ink mb-1.5">
                      ইমোজি *
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-emerald-tint/60 text-2xl">
                        {emojiInput || '🎮'}
                      </div>
                      <input
                        id="game-emoji-input"
                        type="text"
                        maxLength={16}
                        value={emojiInput}
                        onChange={(e) => setEmojiInput(e.target.value)}
                        className="w-24 h-10 rounded-xl border border-line bg-canvas px-3 text-sm text-center text-ink focus:outline-none focus:border-emerald-brand"
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {GAME_EMOJI_PRESETS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setEmojiInput(em)}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg border text-base cursor-pointer transition-colors ${
                            emojiInput === em
                              ? 'border-emerald-brand bg-emerald-tint'
                              : 'border-line bg-canvas hover:border-emerald-brand/50'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Hidden toggle */}
                  <label className="flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hiddenInput}
                      onChange={(e) => setHiddenInput(e.target.checked)}
                      className="h-4 w-4 accent-emerald-brand"
                    />
                    <span className="text-xs sm:text-[13px] font-medium text-ink">
                      এখন লুকিয়ে রাখুন (শুধু অ্যাডমিন দেখতে পাবেন)
                    </span>
                  </label>

                  {formError && (
                    <div className="rounded-xl border border-bad/45 bg-bad-bg/60 px-3 py-2.5 text-xs font-medium text-bad">
                      {formError}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                    <span>
                      নিরাপদ স্যান্ডবক্স প্রিভিউ (<code>allow-scripts</code>)
                    </span>
                    <span className="font-semibold text-ink">
                      {emojiInput || '🎮'} {nameInput || 'শিরোনামহীন গেম'}
                    </span>
                  </div>
                  <div className="h-[360px] sm:h-[420px] w-full overflow-hidden rounded-xl border border-line bg-white">
                    {sourceType === 'url' ? (
                      githubHtmlInput.trim() ? (
                        <iframe
                          title="গেম প্রিভিউ"
                          sandbox="allow-scripts"
                          referrerPolicy="no-referrer"
                          srcDoc={buildGameSrcDoc(githubHtmlInput)}
                          className="h-full w-full border-0 bg-white"
                        />
                      ) : isValidAnimationHttpsUrl(normalizedPreviewUrl) ? (
                        <iframe
                          title="গেম প্রিভিউ"
                          sandbox="allow-scripts"
                          referrerPolicy="no-referrer"
                          src={normalizedPreviewUrl}
                          className="h-full w-full border-0 bg-white"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-canvas px-4 text-center text-xs text-ink-muted">
                          প্রিভিউ দেখার জন্য প্রথম ট্যাবে একটি .html ফাইল বাছুন অথবা সঠিক https:// লিংক দিন।
                        </div>
                      )
                    ) : previewLoading ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2 bg-canvas text-ink-muted text-xs">
                        <div className="h-7 w-7 rounded-full border-2 border-line border-t-emerald-brand animate-spin" />
                        <span>প্রিভিউ লোড হচ্ছে...</span>
                      </div>
                    ) : activePreviewHtml ? (
                      <iframe
                        title="গেম প্রিভিউ"
                        sandbox="allow-scripts"
                        referrerPolicy="no-referrer"
                        srcDoc={buildGameSrcDoc(activePreviewHtml)}
                        className="h-full w-full border-0 bg-white"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center bg-canvas px-4 text-center text-xs text-ink-muted">
                        প্রিভিউ দেখার জন্য প্রথম ট্যাবে একটি .html ফাইল আপলোড করুন।
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-subtle/40 px-4 py-3 sm:px-5">
              {editorTab === 'form' ? (
                <button
                  type="button"
                  onClick={() => void openPreviewTab()}
                  disabled={saving}
                  className="btn-secondary h-9 px-3.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>প্রিভিউ দেখুন</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditorTab('form')}
                  disabled={saving}
                  className="btn-secondary h-9 px-3.5 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>তথ্যে ফিরুন</span>
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  disabled={saving}
                  className="btn-secondary h-9 px-3 text-xs"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveGame()}
                  disabled={saving || htmlStats.overLimit}
                  className="btn-primary h-9 px-4 text-xs disabled:opacity-50"
                >
                  {saving
                    ? 'সেভ হচ্ছে...'
                    : sourceType === 'url' && githubHtmlInput.trim()
                      ? 'GitHub-এ আপলোড ও পাবলিশ'
                      : editingGame
                        ? 'আপডেট সেভ করুন'
                        : hiddenInput
                          ? 'খসড়া সেভ করুন'
                          : 'পাবলিশ করুন'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
