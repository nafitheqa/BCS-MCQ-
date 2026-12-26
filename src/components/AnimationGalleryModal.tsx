import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  Film,
  Globe,
  Maximize2,
  Minimize2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { toBanglaDigits } from '../lib/bangladesh';
import {
  ANIMATION_TOPIC_SUGGESTIONS,
  GITHUB_ANIMATIONS_BASE_URL,
  MAX_ANIMATION_HTML_BYTES,
  buildProtectedSrcDoc,
  createAnimation,
  deleteAnimation,
  fetchAnimationPayload,
  fetchAnimationsList,
  getUtf8Bytes,
  normalizeAnimationUrl,
  recordAnimationView,
  updateAnimation,
  type AnimationMetaItem,
  type AnimationSourceType,
} from '../lib/animationsApi';

interface AnimationGalleryModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
  isAdmin?: boolean;
}

export const AnimationGalleryModal: React.FC<AnimationGalleryModalProps> = ({
  open,
  onClose,
  onToast,
  isAdmin = false,
}) => {
  const [items, setItems] = useState<AnimationMetaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTopic, setActiveTopic] = useState<string>('all');

  // Video-style player state
  const [playingItem, setPlayingItem] = useState<AnimationMetaItem | null>(null);
  const [playingHtml, setPlayingHtml] = useState<string>('');
  const [loadingPayload, setLoadingPayload] = useState(false);
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);

  // Admin editor state
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AnimationMetaItem | null>(null);
  const [sourceType, setSourceType] = useState<AnimationSourceType>('url');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [htmlInput, setHtmlInput] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchAnimationsList();
      setItems(list);
      setHasLoaded(true);
    } catch {
      setLoadError('অ্যানিমেশন তালিকা লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!hasLoaded) {
      void loadList();
    }
  }, [open, hasLoaded, loadList]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        if (playingItem) {
          setPlayingItem(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, playingItem, onClose]);

  const exitFullscreenIfActive = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
  };

  const handleCloseAll = () => {
    void exitFullscreenIfActive();
    setPlayingItem(null);
    setPlayingHtml('');
    setPayloadError(null);
    onClose();
  };

  const handleBackToGallery = () => {
    void exitFullscreenIfActive();
    setPlayingItem(null);
    setPlayingHtml('');
    setPayloadError(null);
  };

  const handleOpenPlayer = async (item: AnimationMetaItem) => {
    setPlayingItem(item);
    setPlayingHtml('');
    setPayloadError(null);
    setReplayKey((k) => k + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    void recordAnimationView(item.id).then((counted) => {
      if (!counted) return;
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id ? { ...it, viewCount: it.viewCount + 1 } : it,
        ),
      );
      setPlayingItem((prev) =>
        prev && prev.id === item.id
          ? { ...prev, viewCount: prev.viewCount + 1 }
          : prev,
      );
    });

    if (item.sourceType === 'url') {
      return;
    }

    setLoadingPayload(true);
    try {
      const rawHtml = await fetchAnimationPayload(item.id);
      setPlayingHtml(buildProtectedSrcDoc(rawHtml));
    } catch (err) {
      setPayloadError(
        err instanceof Error && err.message
          ? err.message
          : 'অ্যানিমেশনটি লোড করা যায়নি। আবার চেষ্টা করুন।',
      );
    } finally {
      setLoadingPayload(false);
    }
  };

  const handleToggleFullscreen = async () => {
    const el = playerContainerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
    } catch {
      onToast('এই ব্রাউজারে ফুলস্ক্রিন চালু করা যায়নি।');
    }
  };

  const resetForm = () => {
    setEditingItem(null);
    setSourceType('url');
    setTitle('');
    setTopic('');
    setDescription('');
    setUrlInput('');
    setHtmlInput('');
    setUploadedFileName('');
    setFormError('');
    setFormOpen(false);
  };

  const openAddForm = () => {
    setEditingItem(null);
    setSourceType('url');
    setTitle('');
    setTopic(activeTopic !== 'all' ? activeTopic : 'গণিত ও পাটিগণিত');
    setDescription('');
    setUrlInput('');
    setHtmlInput('');
    setUploadedFileName('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (item: AnimationMetaItem) => {
    setEditingItem(item);
    setSourceType(item.sourceType);
    setTitle(item.title);
    setTopic(item.topic);
    setDescription(item.description);
    setUrlInput(item.url);
    setHtmlInput('');
    setUploadedFileName('');
    setFormError('');
    setFormOpen(true);
  };

  const handleFilePick = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.html') && !lower.endsWith('.htm')) {
      setFormError('শুধুমাত্র .html বা .htm ফাইল আপলোড করুন।');
      return;
    }
    try {
      const text = await file.text();
      const bytes = getUtf8Bytes(text);
      setUploadedFileName(file.name);
      setHtmlInput(text);
      if (bytes > MAX_ANIMATION_HTML_BYTES) {
        setFormError(
          `ফাইলটির সাইজ ${Math.round(bytes / 1024)} KB (সর্বোচ্চ ২৫০ KB)। বড় ফাইলের জন্য "GitHub Pages লিংক" মোড ব্যবহার করুন।`,
        );
      } else {
        setFormError('');
      }
      if (!title.trim()) {
        const cleanTitle = file.name.replace(/\.(html|htm)$/i, '').replace(/[-_]+/g, ' ').trim();
        if (cleanTitle) setTitle(cleanTitle);
      }
    } catch {
      setFormError('ফাইলটি পড়া যায়নি। আবার চেষ্টা করুন।');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editingItem) {
        const updated = await updateAnimation(editingItem, {
          title,
          topic,
          description,
          sourceType,
          url: urlInput,
          html: htmlInput,
        });
        setItems((prev) => prev.map((it) => (it.id === editingItem.id ? updated : it)));
        onToast('অ্যানিমেশনটি আপডেট হয়েছে।');
      } else {
        const created = await createAnimation({
          title,
          topic,
          description,
          sourceType,
          url: urlInput,
          html: htmlInput,
        });
        setItems((prev) => [created, ...prev]);
        onToast('নতুন অ্যানিমেশন যোগ করা হয়েছে।');
      }
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message && !err.message.startsWith('{')
          ? err.message
          : 'সংরক্ষণ করা যায়নি। আপনি অ্যাডমিন হিসেবে লগইন আছেন কি না যাচাই করুন।',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (item: AnimationMetaItem) => {
    setDeletingId(item.id);
    setPendingDeleteId(null);
    try {
      await deleteAnimation(item);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      if (editingItem?.id === item.id) {
        resetForm();
      }
      if (playingItem?.id === item.id) {
        handleBackToGallery();
      }
      onToast('অ্যানিমেশনটি মুছে ফেলা হয়েছে।');
    } catch {
      onToast('অ্যানিমেশনটি মোছা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setDeletingId(null);
    }
  };

  const topicTabs = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (it.topic.trim()) set.add(it.topic.trim());
    });
    return ['all', ...Array.from(set)];
  }, [items]);

  const filtered = useMemo(
    () =>
      activeTopic === 'all'
        ? items
        : items.filter((it) => it.topic.trim() === activeTopic),
    [items, activeTopic],
  );

  const htmlBytes = useMemo(
    () => (htmlInput ? getUtf8Bytes(htmlInput) : 0),
    [htmlInput],
  );

  const normalizedPreviewUrl = useMemo(
    () => normalizeAnimationUrl(urlInput),
    [urlInput],
  );

  if (!open) return null;

  return (
    <div
      ref={playerContainerRef}
      onContextMenu={(e) => e.preventDefault()}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[70] flex h-screen w-screen flex-col bg-[#0b1612]'
          : 'animate-soft-enter mx-auto w-full max-w-5xl space-y-4 pb-8'
      }
    >
      {/* Header */}
      <div
        className={`flex items-center justify-between gap-2 shrink-0 ${
          playingItem
            ? isFullscreen
              ? 'border-b-2 border-brass bg-emerald-deep px-3.5 sm:px-5 py-3 text-white rounded-none'
              : 'border-b-2 border-brass bg-emerald-deep px-3.5 sm:px-5 py-3 text-white rounded-2xl shadow-sm'
            : 'editorial-banner relative overflow-hidden rounded-3xl p-5 sm:p-6'
        }`}
      >
        {!playingItem && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-emerald-brand/10 dark:bg-emerald-brand/15"
          />
        )}
        {playingItem ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={handleBackToGallery}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">গ্যালারি</span>
              </button>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold truncate">
                  {playingItem.title}
                </h2>
                <p className="flex items-center gap-1.5 text-[11px] text-white/75 truncate tabular-nums">
                  <span className="truncate">{playingItem.topic}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <Eye className="h-3 w-3" />
                    {toBanglaDigits(playingItem.viewCount)} ভিউ
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setReplayKey((k) => k + 1)}
                title="পুনরায় দেখুন"
                aria-label="পুনরায় দেখুন"
                className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">রিপ্লে</span>
              </button>
              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                title={isFullscreen ? 'ফুলস্ক্রিন বন্ধ করুন' : 'ফুলস্ক্রিন'}
                aria-label={isFullscreen ? 'ফুলস্ক্রিন বন্ধ করুন' : 'ফুলস্ক্রিন'}
                className="rounded-full p-2 text-white/85 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="relative flex items-start sm:items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleCloseAll}
                aria-label="প্রশ্নব্যাংকে ফিরুন"
                className="editorial-back-btn mt-0.5 sm:mt-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-deep dark:text-[#7de0b7]">
                  <Film className="h-3.5 w-3.5 text-brass shrink-0" />
                  <span>ভিজ্যুয়াল লেসন</span>
                </div>
                <h2 className="inline-block text-xl sm:text-2xl font-bold text-emerald-deep dark:text-ink leading-tight truncate">
                  অ্যানিমেশন ক্লাস
                  <span className="editorial-underline" />
                </h2>
                <p className="mt-1 text-xs sm:text-[13px] text-ink-muted">
                  সহজে বোঝার জন্য ইন্টারেক্টিভ অ্যানিমেশন ও ভিজ্যুয়াল লেসন
                </p>
              </div>
            </div>
            <div className="relative flex items-center gap-2 shrink-0 self-start sm:self-center">
              {isAdmin && (
                <button
                  type="button"
                  onClick={openAddForm}
                  className="btn-primary h-10 rounded-full px-4 text-xs font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>নতুন</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadList()}
                disabled={loading}
                aria-label="রিফ্রেশ করুন"
                title="রিফ্রেশ করুন"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-emerald-brand/25 bg-surface/90 text-emerald-deep dark:text-ink hover:border-emerald-brand/55 hover:bg-surface disabled:opacity-50 transition cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Video-Style Sandboxed Player Body */}
      {playingItem ? (
        <div className={isFullscreen ? 'flex flex-1 flex-col min-h-0' : 'space-y-3'}>
          <div
            className={`relative bg-[#0b1612] overflow-hidden select-none ${
              isFullscreen
                ? 'flex-1 w-full'
                : 'h-[68vh] min-h-[420px] max-h-[760px] w-full rounded-2xl border border-brass-line shadow-sm'
            }`}
            onContextMenu={(e) => e.preventDefault()}
          >
            {loadingPayload ? (
              <div className="flex h-full items-center justify-center p-6 text-sm font-semibold text-white/85">
                অ্যানিমেশন লোড হচ্ছে...
              </div>
            ) : payloadError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm font-semibold text-bad bg-bad-bg px-4 py-2.5 rounded-xl border border-bad-line">
                  {payloadError}
                </p>
                <button
                  type="button"
                  onClick={() => void handleOpenPlayer(playingItem)}
                  className="btn-secondary h-9 px-4 text-xs"
                >
                  আবার চেষ্টা করুন
                </button>
              </div>
            ) : playingItem.sourceType === 'url' ? (
              <iframe
                key={`${playingItem.id}-${replayKey}`}
                title={playingItem.title}
                src={playingItem.url}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                className="h-full w-full border-0 bg-white"
              />
            ) : (
              <iframe
                key={`${playingItem.id}-${replayKey}`}
                title={playingItem.title}
                srcDoc={playingHtml}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                className="h-full w-full border-0 bg-white"
              />
            )}

            {/* Subtle Corner Watermark */}
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute bottom-3 right-3 rounded-lg bg-[#061811]/35 px-2.5 py-1 text-[11px] font-bold tracking-wide text-white/65 backdrop-blur-[1px]"
            >
              প্রজ্ঞাচর্চা
            </div>
          </div>

          {!isFullscreen && playingItem.description && (
            <div className="rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink-soft">
              {playingItem.description}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Topic Filter Tabs */}
          {topicTabs.length > 1 && (
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto overflow-y-hidden pb-0.5 sm:flex-wrap sm:overflow-visible">
              {topicTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTopic(tab)}
                  className={`shrink-0 min-h-[38px] rounded-full border px-4 py-1.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    activeTopic === tab
                      ? 'hero-surface border-emerald-deep text-white shadow-xs'
                      : 'border-brass-line/80 bg-brass-tint/55 text-ink hover:border-emerald-brand/50 hover:bg-surface dark:bg-brass/12 dark:border-brass/30'
                  }`}
                >
                  {tab === 'all' ? `সবগুলো (${toBanglaDigits(items.length)})` : tab}
                </button>
              ))}
            </div>
          )}

          {/* Gallery & Admin Form Body */}
          <div className="space-y-4">
              {isAdmin && formOpen && (
                <form
                  onSubmit={(e) => void handleSave(e)}
                  className="rounded-2xl border border-emerald-brand/40 bg-emerald-tint/20 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-emerald-deep">
                      {editingItem ? 'অ্যানিমেশন এডিট করুন' : 'নতুন অ্যানিমেশন যোগ করুন'}
                    </h4>
                    <button
                      type="button"
                      onClick={resetForm}
                      className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                    >
                      বাতিল
                    </button>
                  </div>

                  {/* Source Mode Switch */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSourceType('url');
                        setFormError('');
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        sourceType === 'url'
                          ? 'border-emerald-deep bg-emerald-deep text-white'
                          : 'border-line bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Globe className="h-3.5 w-3.5" />
                      GitHub Pages লিংক
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceType('upload');
                        setFormError('');
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                        sourceType === 'upload'
                          ? 'border-emerald-deep bg-emerald-deep text-white'
                          : 'border-line bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      .html ফাইল আপলোড
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">
                        শিরোনাম
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={160}
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">
                        টপিক / বিষয়
                      </label>
                      <input
                        type="text"
                        list="animation-topic-list"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        maxLength={100}
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                      />
                      <datalist id="animation-topic-list">
                        {ANIMATION_TOPIC_SUGGESTIONS.map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">
                        সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)
                      </label>
                      <textarea
                        rows={2}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={500}
                        className="w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                      />
                    </div>

                    {sourceType === 'url' ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label className="text-xs font-bold text-ink">
                            HTTPS লিংক বা ফাইলের নাম
                          </label>
                          <button
                            type="button"
                            onClick={() => setUrlInput(GITHUB_ANIMATIONS_BASE_URL)}
                            className="text-[11px] font-bold text-emerald-deep hover:underline cursor-pointer"
                          >
                            প্রজ্ঞাচর্চা GitHub বেস বসান
                          </button>
                        </div>
                        <input
                          type="text"
                          value={urlInput}
                          onChange={(e) => setUrlInput(e.target.value)}
                          maxLength={1000}
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-emerald-brand focus:outline-none"
                        />
                        {urlInput.trim() && !urlInput.trim().startsWith('https://') && (
                          <p className="text-[11px] text-ink-muted break-all">
                            পূর্ণ লিংক: {normalizedPreviewUrl}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-bold text-ink">
                            HTML ফাইল (সর্বোচ্চ ২৫০ KB)
                          </label>
                          <label className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-brand/50 bg-surface px-3 py-1.5 text-xs font-bold text-emerald-deep cursor-pointer hover:bg-emerald-tint/40">
                            <Upload className="h-3.5 w-3.5" />
                            <span>ফাইল বাছাই করুন</span>
                            <input
                              type="file"
                              accept=".html,.htm,text/html"
                              hidden
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  void handleFilePick(file);
                                  e.target.value = '';
                                }
                              }}
                            />
                          </label>
                        </div>
                        {(uploadedFileName || htmlInput) && (
                          <p className="text-[11.5px] font-semibold text-emerald-deep">
                            {uploadedFileName ? `${uploadedFileName} · ` : ''}
                            সাইজ: {toBanglaDigits((htmlBytes / 1024).toFixed(1))} KB
                          </p>
                        )}
                        <textarea
                          rows={4}
                          value={htmlInput}
                          onChange={(e) => setHtmlInput(e.target.value)}
                          className="w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[11.5px] text-ink focus:border-emerald-brand focus:outline-none"
                        />
                        {editingItem?.sourceType === 'upload' && !htmlInput && (
                          <p className="text-[11px] text-ink-muted">
                            নতুন HTML না দিলে আগের আপলোড করা ফাইলটিই অপরিবর্তিত থাকবে।
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {formError && (
                    <p className="rounded-xl border border-bad-line bg-bad-bg px-3 py-2 text-xs font-semibold text-bad">
                      {formError}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={resetForm}
                      disabled={saving}
                      className="btn-secondary h-9 px-4 text-xs"
                    >
                      বাতিল
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="btn-primary h-9 px-5 text-xs"
                    >
                      {saving ? 'সংরক্ষণ হচ্ছে...' : editingItem ? 'আপডেট করুন' : 'সংরক্ষণ করুন'}
                    </button>
                  </div>
                </form>
              )}

              {loadError && (
                <div className="rounded-2xl border border-bad-line bg-bad-bg p-4 text-center text-sm text-bad space-y-2.5">
                  <p>{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadList()}
                    className="btn-secondary h-9 px-4 text-xs"
                  >
                    আবার চেষ্টা করুন
                  </button>
                </div>
              )}

              {loading && !hasLoaded && !loadError ? (
                <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
                  অ্যানিমেশন তালিকা লোড হচ্ছে...
                </div>
              ) : !loadError && filtered.length === 0 ? (
                <div className="rounded-2xl border border-line bg-surface p-8 text-center space-y-3">
                  <p className="text-sm font-bold text-ink">
                    এখনো কোনো অ্যানিমেশন যোগ করা হয়নি।
                  </p>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={openAddForm}
                      className="btn-primary h-9 px-4 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      প্রথম অ্যানিমেশন যোগ করুন
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filtered.map((item) => {
                    const isConfirming = pendingDeleteId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs transition hover:border-emerald-brand/50"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="inline-block rounded-md bg-emerald-tint px-2 py-0.5 text-[10.5px] font-bold text-emerald-deep">
                              {item.topic}
                            </span>
                            {isAdmin && (
                              <span className="rounded-md bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                                {item.sourceType === 'url'
                                  ? 'GitHub লিংক'
                                  : `${toBanglaDigits(item.sizeKb)} KB`}
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm sm:text-[15px] font-bold text-ink leading-snug break-words">
                            {item.title}
                          </h4>
                          {item.description && (
                            <p className="text-xs text-ink-muted leading-relaxed line-clamp-2 break-words">
                              {item.description}
                            </p>
                          )}
                        </div>

                        {isAdmin && isConfirming && (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-bad-line bg-bad-bg px-3 py-2 text-xs">
                            <span className="font-semibold text-bad">মুছে ফেলবেন?</span>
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
                                onClick={() => void handleConfirmDelete(item)}
                                disabled={deletingId === item.id}
                                className="rounded-lg bg-bad px-2.5 py-1 font-bold text-white cursor-pointer"
                              >
                                মুছুন
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => void handleOpenPlayer(item)}
                              className="btn-primary h-9 px-4 text-xs shrink-0"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                              <span>দেখুন</span>
                            </button>
                            <span
                              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-ink-muted tabular-nums whitespace-nowrap"
                              title="মোট ভিউ"
                            >
                              <Eye className="h-3.5 w-3.5 text-emerald-brand/80 shrink-0" />
                              {toBanglaDigits(item.viewCount)} ভিউ
                            </span>
                          </div>

                          {isAdmin && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditForm(item)}
                                aria-label="এডিট করুন"
                                title="এডিট করুন"
                                className="rounded-lg border border-line bg-canvas p-1.5 text-ink-soft transition hover:border-emerald-brand hover:text-emerald-deep cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingDeleteId((prev) =>
                                    prev === item.id ? null : item.id,
                                  )
                                }
                                disabled={deletingId === item.id}
                                aria-label="ডিলিট করুন"
                                title="ডিলিট করুন"
                                className="rounded-lg border border-line bg-canvas p-1.5 text-ink-soft transition hover:border-bad hover:text-bad disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
    </div>
  );
};
