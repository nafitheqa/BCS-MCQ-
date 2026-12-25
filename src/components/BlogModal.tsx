import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Bold,
  Bookmark,
  Code2,
  Eye,
  Heading2,
  Heart,
  Image as ImageIcon,
  Link2,
  List,
  MoreHorizontal,
  Pencil,
  Pin,
  Quote,
  RefreshCw,
  Search,
  Share2,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toBanglaDigits } from '../lib/bangladesh';
import {
  BLOG_CATEGORIES,
  buildBlogShareUrl,
  compressGalleryImage,
  createBlogPost,
  deleteBlogPost,
  fetchBlogContent,
  fetchBlogImage,
  fetchBlogPosts,
  hasUserLikedBlogPost,
  sanitizeSlug,
  syncPostUrlParam,
  toggleBlogPostLike,
  toggleBlogPostPinned,
  updateBlogPost,
  type BlogPostMeta,
  type BlogPostStatus,
  type CompressedImageResult,
} from '../lib/blogApi';
import { BlogMarkdown } from './BlogMarkdown';

const BOOKMARKS_KEY = 'prg_blog_bookmarks_v1';
const FONT_SCALE_KEY = 'prg_blog_font_v1';

type FontScale = 'sm' | 'md' | 'lg';

interface BlogModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
  isAdmin?: boolean;
  currentUserId?: string;
  initialPostSlug?: string | null;
  onClearInitialPostSlug?: () => void;
}

function loadBookmarks(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, boolean> = {};
    Object.entries(parsed).forEach(([k, v]) => {
      if (typeof k === 'string' && v === true) clean[k] = true;
    });
    return clean;
  } catch {
    return {};
  }
}

function saveBookmarks(next: Record<string, boolean>): void {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function loadFontScale(): FontScale {
  try {
    const val = localStorage.getItem(FONT_SCALE_KEY);
    return val === 'sm' || val === 'lg' ? val : 'md';
  } catch {
    return 'md';
  }
}

function formatBanglaDate(ms?: number): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      day: 'numeric',
      month: 'long',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

const AdminAvatar: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'md' }) => (
  <span
    aria-hidden="true"
    className={`flex shrink-0 items-center justify-center rounded-full bg-emerald-deep font-bold text-white ring-2 ring-brass-line/60 ${
      size === 'sm' ? 'h-9 w-9 text-xs' : 'h-10 w-10 text-sm'
    }`}
  >
    প্র
  </span>
);

const BlogPostImage: React.FC<{
  post: BlogPostMeta;
  onClick?: () => void;
  fullView?: boolean;
}> = ({ post, onClick, fullView = false }) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(post.hasUploadedImage && !post.coverUrl));

  useEffect(() => {
    let cancelled = false;
    if (post.coverUrl || !post.hasUploadedImage) {
      setLoading(false);
      setDataUrl(null);
      return;
    }
    setLoading(true);
    void fetchBlogImage(post.id).then((url) => {
      if (cancelled) return;
      setDataUrl(url);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [post.id, post.coverUrl, post.hasUploadedImage]);

  const src = post.coverUrl || dataUrl;
  if (!post.coverUrl && !post.hasUploadedImage) return null;

  return (
    <figure className="space-y-1.5">
      <div
        onClick={onClick}
        className={`overflow-hidden rounded-xl border border-line bg-canvas ${
          onClick ? 'cursor-pointer' : ''
        }`}
      >
        {loading ? (
          <div className="flex h-48 items-center justify-center text-xs text-ink-muted">
            ছবি লোড হচ্ছে...
          </div>
        ) : src ? (
          <img
            src={src}
            alt={post.title || 'প্রজ্ঞাচর্চা পোস্টের ছবি'}
            loading="lazy"
            referrerPolicy="no-referrer"
            className={`w-full object-cover ${fullView ? 'max-h-[480px]' : 'max-h-[380px]'}`}
          />
        ) : null}
      </div>
      {post.coverCredit && (
        <figcaption className="px-0.5 text-[11.5px] text-ink-muted">
          {post.coverCredit}
        </figcaption>
      )}
    </figure>
  );
};

export const BlogModal: React.FC<BlogModalProps> = ({
  open,
  onClose,
  onToast,
  isAdmin = false,
  currentUserId,
  initialPostSlug,
  onClearInitialPostSlug,
}) => {
  const [posts, setPosts] = useState<BlogPostMeta[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadedAsAdmin, setLoadedAsAdmin] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>(() => loadBookmarks());
  const [fontScale, setFontScale] = useState<FontScale>(() => loadFontScale());
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Reader state
  const [readingPost, setReadingPost] = useState<BlogPostMeta | null>(null);
  const [readingBody, setReadingBody] = useState('');
  const [loadingBody, setLoadingBody] = useState(false);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likingId, setLikingId] = useState<string | null>(null);
  const readerScrollRef = useRef<HTMLDivElement | null>(null);

  // Facebook-style Admin Composer / Editor state
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPostMeta | null>(null);
  const [composerTab, setComposerTab] = useState<'write' | 'preview'>('write');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [imageMode, setImageMode] = useState<'gallery' | 'url'>('gallery');
  const [category, setCategory] = useState(BLOG_CATEGORIES[0]);
  const [body, setBody] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverCredit, setCoverCredit] = useState('');
  const [uploadedImage, setUploadedImage] = useState<CompressedImageResult | null>(null);
  const [existingUploadedPreview, setExistingUploadedPreview] = useState<string | null>(null);
  const [removeUploadedImage, setRemoveUploadedImage] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [status, setStatus] = useState<BlogPostStatus>('published');
  const [pinned, setPinned] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingEditBody, setLoadingEditBody] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const handledSlugRef = useRef<string | null>(null);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchBlogPosts(isAdmin);
      setPosts(list);
      setHasLoaded(true);
      setLoadedAsAdmin(isAdmin);
    } catch {
      setLoadError('পোস্টগুলো লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!open) return;
    if (!hasLoaded || loadedAsAdmin !== isAdmin) {
      void loadPosts();
    }
  }, [open, hasLoaded, loadedAsAdmin, isAdmin, loadPosts]);

  const openReader = useCallback(
    async (post: BlogPostMeta) => {
      setMenuOpenId(null);
      setReadingPost(post);
      setReadingBody('');
      setBodyError(null);
      setScrollProgress(0);
      syncPostUrlParam(post.slug || post.id);
      setLoadingBody(true);

      if (currentUserId && likedMap[post.id] === undefined) {
        void hasUserLikedBlogPost(post.id, currentUserId).then((liked) => {
          setLikedMap((prev) => ({ ...prev, [post.id]: liked }));
        });
      }

      try {
        const text = await fetchBlogContent(post.id);
        setReadingBody(text);
      } catch (err) {
        setBodyError(
          err instanceof Error && err.message && !err.message.startsWith('{')
            ? err.message
            : 'পোস্টটি লোড করা যায়নি। আবার চেষ্টা করুন।',
        );
      } finally {
        setLoadingBody(false);
      }
    },
    [currentUserId, likedMap],
  );

  useEffect(() => {
    if (!open || !hasLoaded || !initialPostSlug) return;
    if (handledSlugRef.current === initialPostSlug) return;
    const match = posts.find(
      (p) => p.slug === initialPostSlug || p.id === initialPostSlug,
    );
    handledSlugRef.current = initialPostSlug;
    onClearInitialPostSlug?.();
    if (match) {
      void openReader(match);
    } else {
      onToast('শেয়ার করা পোস্টটি পাওয়া যায়নি।');
      syncPostUrlParam(null);
    }
  }, [open, hasLoaded, initialPostSlug, posts, openReader, onClearInitialPostSlug, onToast]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menuOpenId) {
          setMenuOpenId(null);
        } else if (readingPost) {
          setReadingPost(null);
          syncPostUrlParam(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, menuOpenId, readingPost, onClose]);

  const handleCloseModal = () => {
    setReadingPost(null);
    setMenuOpenId(null);
    setScrollProgress(0);
    syncPostUrlParam(null);
    onClose();
  };

  const handleBackFromReader = () => {
    setReadingPost(null);
    setReadingBody('');
    setBodyError(null);
    setScrollProgress(0);
    syncPostUrlParam(null);
  };

  const handleReaderScroll = () => {
    const el = readerScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) {
      setScrollProgress(100);
      return;
    }
    setScrollProgress(Math.min(100, Math.max(0, Math.round((el.scrollTop / maxScroll) * 100))));
  };

  const toggleBookmark = (id: string) => {
    setBookmarks((prev) => {
      const next = { ...prev };
      if (next[id]) {
        delete next[id];
        onToast('সেভ তালিকা থেকে সরানো হয়েছে');
      } else {
        next[id] = true;
        onToast('পোস্টটি সেভ করা হয়েছে');
      }
      saveBookmarks(next);
      return next;
    });
  };

  const cycleFontScale = (delta: -1 | 1) => {
    const order: FontScale[] = ['sm', 'md', 'lg'];
    const idx = order.indexOf(fontScale);
    const next = order[Math.max(0, Math.min(order.length - 1, idx + delta))];
    setFontScale(next);
    try {
      localStorage.setItem(FONT_SCALE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleShare = async (post: BlogPostMeta) => {
    const url = buildBlogShareUrl(post.slug || post.id);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: post.title,
          text: post.excerpt || post.title,
          url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      onToast('শেয়ার লিংক কপি করা হয়েছে!');
    } catch {
      onToast('লিংক কপি করা যায়নি।');
    }
  };

  const handleLike = async (post: BlogPostMeta) => {
    if (!currentUserId) {
      onToast('উপকারী / লাইক দিতে আগে লগইন করুন।');
      return;
    }
    if (post.status !== 'published') {
      onToast('খসড়া পোস্টে লাইক দেওয়া যায় না।');
      return;
    }
    if (likingId === post.id) return;

    setLikingId(post.id);
    try {
      const known =
        likedMap[post.id] !== undefined
          ? likedMap[post.id]
          : await hasUserLikedBlogPost(post.id, currentUserId);
      const result = await toggleBlogPostLike(post.id, known);
      setLikedMap((prev) => ({ ...prev, [post.id]: result.liked }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, likeCount: Math.max(0, p.likeCount + result.delta) } : p,
        ),
      );
      setReadingPost((prev) =>
        prev && prev.id === post.id
          ? { ...prev, likeCount: Math.max(0, prev.likeCount + result.delta) }
          : prev,
      );
    } catch {
      onToast('লাইক আপডেট করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setLikingId(null);
    }
  };

  // Composer helpers
  const resetComposer = () => {
    setEditingPost(null);
    setComposerExpanded(false);
    setComposerTab('write');
    setShowMoreOptions(false);
    setImageMode('gallery');
    setCategory(BLOG_CATEGORIES[0]);
    setBody('');
    setTitle('');
    setSlug('');
    setCoverUrl('');
    setCoverCredit('');
    setUploadedImage(null);
    setExistingUploadedPreview(null);
    setRemoveUploadedImage(false);
    setStatus('published');
    setPinned(false);
    setFormError('');
  };

  const handleGalleryPick = async (file: File) => {
    setCompressing(true);
    setFormError('');
    setComposerExpanded(true);
    setImageMode('gallery');
    try {
      const result = await compressGalleryImage(file);
      setUploadedImage(result);
      setCoverUrl('');
      setRemoveUploadedImage(false);
      onToast(`ছবি প্রস্তুত হয়েছে (${toBanglaDigits(result.sizeKb)} KB)`);
    } catch (err) {
      setFormError(
        err instanceof Error && err.message ? err.message : 'ছবিটি প্রসেস করা যায়নি।',
      );
    } finally {
      setCompressing(false);
    }
  };

  const handleClearImage = () => {
    setUploadedImage(null);
    setExistingUploadedPreview(null);
    setCoverUrl('');
    setRemoveUploadedImage(true);
  };

  const startEditPost = async (post: BlogPostMeta) => {
    setMenuOpenId(null);
    setReadingPost(null);
    syncPostUrlParam(null);
    setEditingPost(post);
    setComposerExpanded(true);
    setComposerTab('write');
    setShowMoreOptions(false);
    setCategory(post.category);
    setTitle(post.title);
    setSlug(post.slug);
    setCoverUrl(post.coverUrl);
    setCoverCredit(post.coverCredit || '');
    setUploadedImage(null);
    setExistingUploadedPreview(null);
    setRemoveUploadedImage(false);
    setImageMode(post.coverUrl ? 'url' : 'gallery');
    setStatus(post.status);
    setPinned(post.pinned);
    setFormError('');
    setBody('');
    setLoadingEditBody(true);

    if (post.hasUploadedImage) {
      void fetchBlogImage(post.id).then((url) => {
        if (url) setExistingUploadedPreview(url);
      });
    }

    try {
      const fullBody = await fetchBlogContent(post.id, true);
      setBody(fullBody);
    } catch {
      setFormError('আগের লেখাটি লোড করা যায়নি।');
    } finally {
      setLoadingEditBody(false);
    }
  };

  const handleTogglePin = async (post: BlogPostMeta) => {
    setMenuOpenId(null);
    try {
      const updated = await toggleBlogPostPinned(post);
      setPosts((prev) =>
        prev
          .map((p) => (p.id === post.id ? updated : p))
          .sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return (b.publishedAtMs || b.createdAtMs || 0) - (a.publishedAtMs || a.createdAtMs || 0);
          }),
      );
      onToast(updated.pinned ? 'পোস্টটি ওপরে পিন করা হয়েছে।' : 'পিন সরানো হয়েছে।');
    } catch {
      onToast('পিন আপডেট করা যায়নি।');
    }
  };

  const handleConfirmDelete = async (post: BlogPostMeta) => {
    setDeletingId(post.id);
    setPendingDeleteId(null);
    setMenuOpenId(null);
    try {
      await deleteBlogPost(post);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      setBookmarks((prev) => {
        if (!prev[post.id]) return prev;
        const next = { ...prev };
        delete next[post.id];
        saveBookmarks(next);
        return next;
      });
      if (readingPost?.id === post.id) handleBackFromReader();
      if (editingPost?.id === post.id) resetComposer();
      onToast('পোস্টটি মুছে ফেলা হয়েছে।');
    } catch {
      onToast('পোস্টটি মোছা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setDeletingId(null);
    }
  };

  const insertSnippet = (before: string, after = '', sample = '') => {
    const ta = bodyTextareaRef.current;
    if (!ta) {
      setBody((prev) => `${prev}${before}${sample}${after}`);
      return;
    }
    const start = ta.selectionStart ?? body.length;
    const end = ta.selectionEnd ?? body.length;
    const selected = body.slice(start, end) || sample;
    setBody(`${body.slice(0, start)}${before}${selected}${after}${body.slice(end)}`);
    window.setTimeout(() => {
      ta.focus();
      const cursor = start + before.length + selected.length;
      ta.setSelectionRange(cursor, cursor);
    }, 0);
  };

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const sortFn = (a: BlogPostMeta, b: BlogPostMeta) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.publishedAtMs || b.createdAtMs || 0) - (a.publishedAtMs || a.createdAtMs || 0);
      };

      if (editingPost) {
        const updated = await updateBlogPost(editingPost, {
          title,
          slug,
          category,
          coverUrl: imageMode === 'url' ? coverUrl : '',
          coverCredit,
          uploadedImage: imageMode === 'gallery' ? uploadedImage : null,
          removeUploadedImage,
          body,
          status,
          pinned,
        });
        setPosts((prev) => prev.map((p) => (p.id === editingPost.id ? updated : p)).sort(sortFn));
        onToast('পোস্টটি আপডেট হয়েছে।');
      } else {
        const created = await createBlogPost({
          title,
          slug,
          category,
          coverUrl: imageMode === 'url' ? coverUrl : '',
          coverCredit,
          uploadedImage: imageMode === 'gallery' ? uploadedImage : null,
          body,
          status,
          pinned,
        });
        setPosts((prev) => [created, ...prev].sort(sortFn));
        onToast(
          created.status === 'published'
            ? 'পোস্টটি প্রকাশিত হয়েছে!'
            : 'খসড়া (Draft) হিসেবে সেভ হয়েছে।',
        );
      }
      resetComposer();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message && !err.message.startsWith('{')
          ? err.message
          : 'পোস্ট সংরক্ষণ করা যায়নি। আপনি অ্যাডমিন হিসেবে লগইন আছেন কি না যাচাই করুন।',
      );
    } finally {
      setSaving(false);
    }
  };

  const activeImagePreview =
    imageMode === 'gallery'
      ? uploadedImage?.dataUrl || (!removeUploadedImage ? existingUploadedPreview : null)
      : coverUrl.startsWith('https://')
        ? coverUrl
        : null;

  const bookmarkedCount = useMemo(
    () => posts.filter((p) => Boolean(bookmarks[p.id])).length,
    [posts, bookmarks],
  );

  const categoryTabs = useMemo(() => {
    const unique = new Set<string>();
    posts.forEach((p) => {
      if (p.category.trim()) unique.add(p.category.trim());
    });
    return [
      { id: 'all', label: `সবগুলো (${toBanglaDigits(posts.length)})` },
      ...Array.from(unique).map((c) => ({ id: c, label: c })),
      { id: 'bookmark', label: `সেভড (${toBanglaDigits(bookmarkedCount)})` },
    ];
  }, [posts, bookmarkedCount]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (activeCategory === 'bookmark' && !bookmarks[p.id]) return false;
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'bookmark' &&
        p.category.trim() !== activeCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q)
      );
    });
  }, [posts, activeCategory, bookmarks, searchQuery]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#061811]/85 p-2 sm:p-5 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseModal();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-enter relative flex h-[92vh] max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-brass-line bg-canvas shadow-2xl">
        {/* Reading Progress Bar */}
        {readingPost && (
          <div className="absolute top-0 left-0 right-0 z-20 h-1 bg-white/15">
            <div
              className="h-full bg-brass transition-all duration-150"
              style={{ width: `${scrollProgress}%` }}
            />
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-brass bg-emerald-deep px-4 sm:px-5 py-3.5 text-white shrink-0">
          {readingPost ? (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handleBackFromReader}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>ফিড</span>
                </button>
                <span className="truncate text-xs font-semibold text-white/85">
                  {readingPost.category}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => cycleFontScale(-1)}
                  disabled={fontScale === 'sm'}
                  aria-label="লেখা ছোট করুন"
                  className="rounded-lg bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                >
                  A−
                </button>
                <button
                  type="button"
                  onClick={() => cycleFontScale(1)}
                  disabled={fontScale === 'lg'}
                  aria-label="লেখা বড় করুন"
                  className="rounded-lg bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                >
                  A+
                </button>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  aria-label="বন্ধ করুন"
                  className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-lg font-bold tracking-tight truncate">
                  প্রজ্ঞাচর্চা <span className="text-[#f0cb75]">ব্লগ</span>
                </h3>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSearchOpen((v) => !v)}
                  aria-label="খুঁজুন"
                  title="খুঁজুন"
                  className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <Search className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void loadPosts()}
                  disabled={loading}
                  aria-label="রিফ্রেশ করুন"
                  title="রিফ্রেশ করুন"
                  className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  aria-label="বন্ধ করুন"
                  className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* FULL ARTICLE READER VIEW */}
        {readingPost ? (
          <div
            ref={readerScrollRef}
            onScroll={handleReaderScroll}
            className="flex-1 overflow-y-auto bg-canvas p-3 sm:p-5"
          >
            <article className="mx-auto max-w-xl rounded-2xl border border-line bg-surface p-4 sm:p-6 shadow-xs space-y-4">
              {/* Author Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AdminAvatar />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-[15px] font-bold text-ink truncate">
                        প্রজ্ঞাচর্চা অ্যাডমিন
                      </span>
                      <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-brand" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                      {(readingPost.publishedAtMs || readingPost.createdAtMs) && (
                        <span>
                          {formatBanglaDate(readingPost.publishedAtMs || readingPost.createdAtMs)}
                        </span>
                      )}
                      <span>•</span>
                      <span className="rounded-md bg-emerald-tint px-2 py-0.5 text-[11px] font-bold text-emerald-deep">
                        {readingPost.category}
                      </span>
                      {readingPost.status === 'draft' && (
                        <span className="rounded-md bg-bad-bg px-2 py-0.5 text-[11px] font-bold text-bad">
                          খসড়া
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void startEditPost(readingPost)}
                    className="btn-secondary h-8 px-3 text-xs shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>এডিট</span>
                  </button>
                )}
              </div>

              {loadingBody ? (
                <div className="py-10 text-center text-sm text-ink-muted">
                  পোস্ট লোড হচ্ছে...
                </div>
              ) : bodyError ? (
                <div className="rounded-xl border border-bad-line bg-bad-bg p-4 text-center text-sm text-bad space-y-2">
                  <p>{bodyError}</p>
                  <button
                    type="button"
                    onClick={() => void openReader(readingPost)}
                    className="btn-secondary h-9 px-4 text-xs"
                  >
                    আবার চেষ্টা করুন
                  </button>
                </div>
              ) : (
                <BlogMarkdown content={readingBody} fontScale={fontScale} />
              )}

              <BlogPostImage post={readingPost} fullView />

              {/* Action Bar */}
              <div className="grid grid-cols-3 border-t border-line pt-2.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => void handleLike(readingPost)}
                  disabled={likingId === readingPost.id}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition cursor-pointer disabled:opacity-60 ${
                    likedMap[readingPost.id]
                      ? 'text-bad bg-bad-bg/60'
                      : 'text-ink-soft hover:bg-canvas hover:text-ink'
                  }`}
                >
                  <Heart
                    className={`h-4 w-4 ${likedMap[readingPost.id] ? 'fill-current' : ''}`}
                  />
                  <span>উপকারী ({toBanglaDigits(readingPost.likeCount)})</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleBookmark(readingPost.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition cursor-pointer ${
                    bookmarks[readingPost.id]
                      ? 'text-warn bg-brass-tint/60'
                      : 'text-ink-soft hover:bg-canvas hover:text-ink'
                  }`}
                >
                  <Bookmark
                    className={`h-4 w-4 ${bookmarks[readingPost.id] ? 'fill-current' : ''}`}
                  />
                  <span>{bookmarks[readingPost.id] ? 'সেভড' : 'সেভ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare(readingPost)}
                  className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-ink-soft transition hover:bg-canvas hover:text-ink cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                  <span>শেয়ার</span>
                </button>
              </div>
            </article>
          </div>
        ) : (
          /* FACEBOOK-STYLE FEED VIEW */
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
            {/* Optional Search Bar */}
            {searchOpen && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="পোস্ট খুঁজুন"
                  autoFocus
                  className="w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>
            )}

            {/* FACEBOOK-STYLE ADMIN COMPOSER (Admin Only) */}
            {isAdmin && (
              <form
                onSubmit={(e) => void handleSubmitPost(e)}
                className="rounded-2xl border border-brass-line bg-surface p-3.5 sm:p-4 shadow-xs space-y-3"
              >
                {/* Hidden gallery file picker */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void handleGalleryPick(file);
                      e.target.value = '';
                    }
                  }}
                />

                {!composerExpanded ? (
                  <>
                    <div className="flex items-center gap-2.5">
                      <AdminAvatar size="sm" />
                      <button
                        type="button"
                        onClick={() => setComposerExpanded(true)}
                        className="h-10 flex-1 rounded-xl border border-brass-line/80 bg-canvas px-3.5 text-left text-sm text-ink-muted transition hover:border-emerald-brand cursor-pointer"
                      >
                        পোস্ট লিখুন...
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-canvas px-3 py-1.5 text-xs font-bold text-ink transition hover:bg-emerald-tint/60 cursor-pointer"
                        >
                          <ImageIcon className="h-4 w-4 text-emerald-brand" />
                          <span>ছবি আপলোড</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setComposerExpanded(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-canvas px-3 py-1.5 text-xs font-bold text-ink transition hover:bg-brass-tint/70 cursor-pointer"
                        >
                          <Tag className="h-4 w-4 text-brass" />
                          <span>টপিক</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setComposerExpanded(true)}
                        className="btn-primary h-8.5 px-4 text-xs"
                      >
                        পোস্ট করুন
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <AdminAvatar size="sm" />
                        <div>
                          <div className="flex items-center gap-1 text-sm font-bold text-ink">
                            <span>প্রজ্ঞাচর্চা অ্যাডমিন</span>
                            <BadgeCheck className="h-3.5 w-3.5 text-emerald-brand" />
                          </div>
                          <span className="text-[11px] text-ink-muted">
                            {editingPost ? 'পোস্ট এডিট হচ্ছে' : 'নতুন পোস্ট'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={resetComposer}
                        aria-label="বাতিল করুন"
                        className="rounded-lg p-1 text-ink-muted hover:bg-canvas hover:text-ink cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Topic */}
                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">টপিক</label>
                      <input
                        type="text"
                        list="fb-blog-topics"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        maxLength={80}
                        className="w-full rounded-xl border border-line bg-canvas px-3 py-1.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                      />
                      <datalist id="fb-blog-topics">
                        {BLOG_CATEGORIES.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </div>

                    {/* Description + Write/Preview */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-ink">বিবরণ (Description)</label>
                        <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5">
                          <button
                            type="button"
                            onClick={() => setComposerTab('write')}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                              composerTab === 'write'
                                ? 'bg-emerald-deep text-white'
                                : 'text-ink-muted'
                            }`}
                          >
                            লিখুন
                          </button>
                          <button
                            type="button"
                            onClick={() => setComposerTab('preview')}
                            className={`inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                              composerTab === 'preview'
                                ? 'bg-emerald-deep text-white'
                                : 'text-ink-muted'
                            }`}
                          >
                            <Eye className="h-3 w-3" /> প্রিভিউ
                          </button>
                        </div>
                      </div>

                      {composerTab === 'write' ? (
                        <>
                          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-canvas p-1">
                            <button
                              type="button"
                              onClick={() => insertSnippet('**', '**', 'বোল্ড লেখা')}
                              title="বোল্ড"
                              className="rounded-lg p-1 text-ink-soft hover:bg-surface cursor-pointer"
                            >
                              <Bold className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => insertSnippet('\n## ', '\n', 'উপ-শিরোনাম')}
                              title="হেডিং"
                              className="rounded-lg p-1 text-ink-soft hover:bg-surface cursor-pointer"
                            >
                              <Heading2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => insertSnippet('\n- ', '\n', 'পয়েন্ট')}
                              title="তালিকা"
                              className="rounded-lg p-1 text-ink-soft hover:bg-surface cursor-pointer"
                            >
                              <List className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => insertSnippet('\n> ', '\n', 'মনে রাখুন')}
                              title="হাইলাইট"
                              className="rounded-lg p-1 text-ink-soft hover:bg-surface cursor-pointer"
                            >
                              <Quote className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => insertSnippet('\n```\n', '\n```\n', 'সূত্র')}
                              title="সূত্র বক্স"
                              className="rounded-lg p-1 text-ink-soft hover:bg-surface cursor-pointer"
                            >
                              <Code2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => insertSnippet('[লিংক](', ')', 'https://')}
                              title="লিংক"
                              className="rounded-lg p-1 text-ink-soft hover:bg-surface cursor-pointer"
                            >
                              <Link2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {loadingEditBody ? (
                            <div className="rounded-xl border border-line bg-canvas p-6 text-center text-xs text-ink-muted">
                              আগের লেখা লোড হচ্ছে...
                            </div>
                          ) : (
                            <textarea
                              ref={bodyTextareaRef}
                              rows={4}
                              value={body}
                              onChange={(e) => setBody(e.target.value)}
                              maxLength={60000}
                              className="w-full resize-y rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm leading-relaxed text-ink focus:border-emerald-brand focus:outline-none"
                            />
                          )}
                        </>
                      ) : (
                        <div className="min-h-[120px] rounded-xl border border-line bg-canvas p-3.5">
                          {body.trim() ? (
                            <BlogMarkdown content={body} fontScale="md" />
                          ) : (
                            <p className="py-6 text-center text-xs text-ink-muted">
                              প্রিভিউ দেখার জন্য আগে বিবরণ লিখুন।
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Image Upload (Gallery OR Link) */}
                    <div className="rounded-xl border border-line bg-canvas p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setImageMode('gallery');
                            fileInputRef.current?.click();
                          }}
                          disabled={compressing}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                            imageMode === 'gallery'
                              ? 'border-emerald-deep bg-emerald-deep text-white'
                              : 'border-line bg-surface text-ink'
                          }`}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>{compressing ? 'কম্প্রেস হচ্ছে...' : 'গ্যালারি থেকে ছবি'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setImageMode('url')}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                            imageMode === 'url'
                              ? 'border-emerald-deep bg-emerald-deep text-white'
                              : 'border-line bg-surface text-ink'
                          }`}
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>ছবির লিংক (০ KB)</span>
                        </button>
                      </div>

                      {imageMode === 'url' && (
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-ink-muted">
                            HTTPS ইমেজ লিংক
                          </label>
                          <input
                            type="text"
                            value={coverUrl}
                            onChange={(e) => {
                              setCoverUrl(e.target.value);
                              setUploadedImage(null);
                            }}
                            maxLength={1000}
                            className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-brand focus:outline-none"
                          />
                        </div>
                      )}

                      {activeImagePreview && (
                        <div className="space-y-2">
                          <div className="relative overflow-hidden rounded-xl border border-line bg-surface">
                            <img
                              src={activeImagePreview}
                              alt="প্রিভিউ"
                              referrerPolicy="no-referrer"
                              className="max-h-56 w-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={handleClearImage}
                              aria-label="ছবি সরান"
                              className="absolute top-2 right-2 rounded-full bg-[#061811]/75 p-1 text-white hover:bg-bad cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                            {uploadedImage && (
                              <span className="absolute bottom-2 left-2 rounded-md bg-[#061811]/70 px-2 py-0.5 text-[10.5px] font-bold text-white">
                                অটো-কম্প্রেসড: {toBanglaDigits(uploadedImage.sizeKb)} KB
                              </span>
                            )}
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-ink-muted">
                              ছবির ক্রেডিট (ঐচ্ছিক)
                            </label>
                            <input
                              type="text"
                              value={coverCredit}
                              onChange={(e) => setCoverCredit(e.target.value)}
                              maxLength={200}
                              className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Optional Extra Settings */}
                    <button
                      type="button"
                      onClick={() => setShowMoreOptions((v) => !v)}
                      className="text-[11.5px] font-bold text-emerald-deep hover:underline cursor-pointer"
                    >
                      {showMoreOptions ? '− কম অপশন' : '+ শিরোনাম, স্লাগ ও খসড়া অপশন'}
                    </button>

                    {showMoreOptions && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-line bg-canvas p-3">
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-[11px] font-bold text-ink">
                            শিরোনাম (ঐচ্ছিক — না দিলে প্রথম লাইন নেবে)
                          </label>
                          <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            maxLength={180}
                            className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-[11px] font-bold text-ink">
                            শেয়ার লিংক আইডি / Slug (ঐচ্ছিক, ইংরেজি)
                          </label>
                          <input
                            type="text"
                            value={slug}
                            onChange={(e) => setSlug(sanitizeSlug(e.target.value))}
                            maxLength={120}
                            className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-brand focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setStatus('published')}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                              status === 'published'
                                ? 'bg-emerald-deep text-white'
                                : 'bg-surface text-ink-muted'
                            }`}
                          >
                            প্রকাশিত
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatus('draft')}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                              status === 'draft'
                                ? 'bg-brass text-[#11221c]'
                                : 'bg-surface text-ink-muted'
                            }`}
                          >
                            খসড়া
                          </button>
                        </div>
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pinned}
                            onChange={(e) => setPinned(e.target.checked)}
                            className="h-3.5 w-3.5 accent-emerald-deep"
                          />
                          <span>ওপরে পিন করুন</span>
                        </label>
                      </div>
                    )}

                    {formError && (
                      <p className="rounded-xl border border-bad-line bg-bad-bg px-3 py-2 text-xs font-semibold text-bad">
                        {formError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={resetComposer}
                        disabled={saving}
                        className="btn-secondary h-9 px-4 text-xs"
                      >
                        বাতিল
                      </button>
                      <button
                        type="submit"
                        disabled={saving || compressing || loadingEditBody}
                        className="btn-primary h-9 px-5 text-xs"
                      >
                        {saving
                          ? 'পোস্ট হচ্ছে...'
                          : editingPost
                            ? 'আপডেট করুন'
                            : status === 'draft'
                              ? 'খসড়া সেভ'
                              : 'পোস্ট করুন'}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}

            {/* Topic Filter Chips */}
            {categoryTabs.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {categoryTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCategory(tab.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      activeCategory === tab.id
                        ? 'bg-emerald-deep text-white shadow-xs'
                        : 'border border-line bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Load Error */}
            {loadError && (
              <div className="rounded-2xl border border-bad-line bg-bad-bg p-4 text-center text-sm text-bad space-y-2.5">
                <p>{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadPosts()}
                  className="btn-secondary h-9 px-4 text-xs"
                >
                  আবার চেষ্টা করুন
                </button>
              </div>
            )}

            {/* Empty / Loading */}
            {loading && !hasLoaded && !loadError ? (
              <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
                পোস্টগুলো লোড হচ্ছে...
              </div>
            ) : !loadError && filteredPosts.length === 0 ? (
              <div className="rounded-2xl border border-line bg-surface p-8 text-center space-y-2">
                <p className="text-sm font-bold text-ink">
                  {activeCategory === 'bookmark'
                    ? 'এখনো কোনো পোস্ট সেভ করা হয়নি।'
                    : posts.length === 0
                      ? 'এখনো কোনো পোস্ট প্রকাশ করা হয়নি।'
                      : 'এই ক্যাটাগরিতে কোনো পোস্ট পাওয়া যায়নি।'}
                </p>
                {activeCategory === 'bookmark' && (
                  <p className="text-xs text-ink-muted">
                    যেকোনো পোস্টের নিচে থাকা <strong>সেভ</strong> বাটনে চাপ দিলে সেটি এখানে পাবেন।
                  </p>
                )}
              </div>
            ) : (
              /* FACEBOOK-STYLE POST CARDS */
              <div className="space-y-4">
                {filteredPosts.map((post) => {
                  const isSaved = Boolean(bookmarks[post.id]);
                  const isLiked = Boolean(likedMap[post.id]);
                  const isConfirming = pendingDeleteId === post.id;
                  const menuOpen = menuOpenId === post.id;
                  const isLongExcerpt = post.excerpt.endsWith('...') || post.excerpt.length >= 260;

                  return (
                    <article
                      key={post.id}
                      className="rounded-2xl border border-brass-line/80 bg-surface p-4 shadow-xs space-y-3"
                    >
                      {/* Card Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AdminAvatar />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-[14.5px] font-bold text-ink truncate">
                                প্রজ্ঞাচর্চা অ্যাডমিন
                              </span>
                              <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-brand" />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-muted">
                              {(post.publishedAtMs || post.createdAtMs) && (
                                <span>
                                  {formatBanglaDate(post.publishedAtMs || post.createdAtMs)}
                                </span>
                              )}
                              <span>•</span>
                              <span className="rounded-md bg-emerald-tint px-2 py-0.5 text-[10.5px] font-bold text-emerald-deep">
                                {post.category}
                              </span>
                              {post.pinned && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-brass-tint px-1.5 py-0.5 text-[10px] font-bold text-warn">
                                  <Pin className="h-2.5 w-2.5" /> পিন
                                </span>
                              )}
                              {post.status === 'draft' && (
                                <span className="rounded-md bg-bad-bg px-1.5 py-0.5 text-[10px] font-bold text-bad">
                                  খসড়া
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isAdmin && (
                          <div className="relative shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setMenuOpenId((prev) => (prev === post.id ? null : post.id))
                              }
                              aria-label="পোস্ট অপশন"
                              className="rounded-lg p-1.5 text-ink-muted hover:bg-canvas hover:text-ink cursor-pointer"
                            >
                              <MoreHorizontal className="h-5 w-5" />
                            </button>
                            {menuOpen && (
                              <div className="absolute right-0 top-9 z-10 w-36 overflow-hidden rounded-xl border border-line bg-surface shadow-lg py-1 text-xs font-bold">
                                <button
                                  type="button"
                                  onClick={() => void handleTogglePin(post)}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-canvas cursor-pointer"
                                >
                                  <Pin className="h-3.5 w-3.5 text-brass" />
                                  <span>{post.pinned ? 'আনপিন করুন' : 'পিন করুন'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void startEditPost(post)}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-canvas cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5 text-emerald-brand" />
                                  <span>এডিট করুন</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuOpenId(null);
                                    setPendingDeleteId(post.id);
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-bad hover:bg-bad-bg cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>ডিলিট করুন</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Inline Delete Confirmation */}
                      {isAdmin && isConfirming && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-bad-line bg-bad-bg px-3 py-2 text-xs">
                          <span className="font-semibold text-bad">পোস্টটি মুছে ফেলবেন?</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(null)}
                              className="rounded-lg border border-line bg-surface px-2.5 py-1 font-bold text-ink cursor-pointer"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleConfirmDelete(post)}
                              disabled={deletingId === post.id}
                              className="rounded-lg bg-bad px-2.5 py-1 font-bold text-white cursor-pointer"
                            >
                              মুছুন
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Post Description / Body Preview */}
                      <div
                        onClick={() => void openReader(post)}
                        className="cursor-pointer space-y-1.5"
                      >
                        <p className="text-[14.5px] leading-[1.7] text-ink whitespace-pre-wrap break-words">
                          {post.excerpt || post.title}
                        </p>
                        {isLongExcerpt && (
                          <span className="inline-block text-xs font-bold text-emerald-deep hover:underline">
                            আরও পড়ুন...
                          </span>
                        )}
                      </div>

                      {/* Full-Width Post Image + Credit */}
                      <BlogPostImage post={post} onClick={() => void openReader(post)} />

                      {/* Bottom 3-Action Bar */}
                      <div className="grid grid-cols-3 border-t border-line pt-2 text-xs font-bold">
                        <button
                          type="button"
                          onClick={() => void handleLike(post)}
                          disabled={likingId === post.id}
                          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition cursor-pointer disabled:opacity-60 ${
                            isLiked
                              ? 'text-bad bg-bad-bg/60'
                              : 'text-ink-soft hover:bg-canvas hover:text-ink'
                          }`}
                        >
                          <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
                          <span>উপকারী ({toBanglaDigits(post.likeCount)})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleBookmark(post.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition cursor-pointer ${
                            isSaved
                              ? 'text-warn bg-brass-tint/60'
                              : 'text-ink-soft hover:bg-canvas hover:text-ink'
                          }`}
                        >
                          <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
                          <span>{isSaved ? 'সেভড' : 'সেভ'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShare(post)}
                          className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-ink-soft transition hover:bg-canvas hover:text-ink cursor-pointer"
                        >
                          <Share2 className="h-4 w-4" />
                          <span>শেয়ার</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
