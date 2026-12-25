import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import type { Contest, ContestRegistration, ContestResultEntry } from '../types';
import { toBanglaDigits, triggerBlobDownload } from '../lib/bangladesh';
import { buildContestShareUrl } from '../lib/contestsApi';
import { canvasToFastBlob } from '../lib/printAssets';
import {
  downloadAllAttendancePostersZip,
  downloadAllMeritPostersZip,
  getAttendancePosterPageCount,
  getMeritPosterPageCount,
  POSTER_ASPECT_META,
  renderAttendancePosterCanvas,
  renderContestPromoPosterCanvas,
  renderMeritListPosterCanvas,
  renderPersonalScorecardCanvas,
  type AttendanceListKind,
  type PosterAspect,
} from '../lib/contestPosters';

export type PosterModalMode = 'promo' | 'merit' | 'scorecard' | AttendanceListKind;

interface ContestPosterModalProps {
  open: boolean;
  mode: PosterModalMode;
  contest: Contest;
  meritEntries?: ContestResultEntry[];
  attendanceEntries?: ContestRegistration[];
  scorecardEntry?: ContestResultEntry;
  totalParticipants?: number;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

const ASPECT_OPTIONS: PosterAspect[] = ['1:1', '4:5', '16:9'];
const EMPTY_MERIT: ContestResultEntry[] = [];
const EMPTY_ATTENDANCE: ContestRegistration[] = [];

const MODE_TITLES: Record<PosterModalMode, string> = {
  promo: 'প্রতিযোগিতা প্রচার পোস্টার',
  merit: 'মেধাতালিকার পোস্টার',
  scorecard: 'ব্যক্তিগত রেজাল্ট কার্ড',
  registered: 'নিবন্ধিত পরীক্ষার্থীর তালিকা (ছবি)',
  present: 'উপস্থিত পরীক্ষার্থীর তালিকা (ছবি)',
  absent: 'অনুপস্থিত পরীক্ষার্থীর তালিকা (ছবি)',
};

const ATTENDANCE_SLUGS: Record<AttendanceListKind, string> = {
  registered: 'Registered',
  present: 'Present',
  absent: 'Absent',
};

interface CachedPoster {
  url: string;
  blob: Blob;
}

export const ContestPosterModal: React.FC<ContestPosterModalProps> = ({
  open,
  mode,
  contest,
  meritEntries,
  attendanceEntries,
  scorecardEntry,
  totalParticipants = 0,
  onClose,
  onToast,
}) => {
  const safeMerit = meritEntries ?? EMPTY_MERIT;
  const safeAttendance = attendanceEntries ?? EMPTY_ATTENDANCE;

  const [aspect, setAspect] = useState<PosterAspect>('1:1');
  const [pageIndex, setPageIndex] = useState(0);
  const [previewUrl, setPreviewUrl] = useState('');
  const [rendering, setRendering] = useState(false);
  const [busyDownload, setBusyDownload] = useState(false);
  const [copied, setCopied] = useState(false);

  // Keep latest callbacks/data in refs so inline parent arrows never restart rendering
  const onCloseRef = useRef(onClose);
  const onToastRef = useRef(onToast);
  const contestRef = useRef(contest);
  const meritRef = useRef(safeMerit);
  const attendanceRef = useRef(safeAttendance);
  const scorecardRef = useRef(scorecardEntry);
  const totalParticipantsRef = useRef(totalParticipants);
  onCloseRef.current = onClose;
  onToastRef.current = onToast;
  contestRef.current = contest;
  meritRef.current = safeMerit;
  attendanceRef.current = safeAttendance;
  scorecardRef.current = scorecardEntry;
  totalParticipantsRef.current = totalParticipants;

  // Cache rendered PNG blobs + object URLs per (mode|contest|aspect|page|dataKey) for instant frame switching
  const cacheRef = useRef<Map<string, CachedPoster>>(new Map());

  const isAttendance =
    mode === 'registered' || mode === 'present' || mode === 'absent';

  const totalPages =
    mode === 'merit'
      ? getMeritPosterPageCount(safeMerit.length, aspect)
      : isAttendance
        ? getAttendancePosterPageCount(safeAttendance.length, aspect)
        : 1;

  const safePageIndex = Math.min(pageIndex, Math.max(0, totalPages - 1));

  // Stable primitive signatures avoid re-rendering when parent re-creates identical arrays/objects
  const contestKey = useMemo(
    () =>
      [
        contest.id,
        contest.title,
        contest.type,
        contest.description || '',
        contest.questionCount,
        contest.marksPerQuestion,
        contest.negativeMark,
        contest.regDeadlineMs,
        contest.startAtMs,
        contest.endAtMs,
        contest.resultAtMs,
        contest.resultsPublishedAtMs || 0,
      ].join('|'),
    [
      contest.id,
      contest.title,
      contest.type,
      contest.description,
      contest.questionCount,
      contest.marksPerQuestion,
      contest.negativeMark,
      contest.regDeadlineMs,
      contest.startAtMs,
      contest.endAtMs,
      contest.resultAtMs,
      contest.resultsPublishedAtMs,
    ],
  );

  const entriesKey = useMemo(() => {
    if (mode === 'promo') return 'promo';
    if (mode === 'scorecard') {
      return scorecardEntry
        ? `sc:${scorecardEntry.roll}:${scorecardEntry.rank}:${scorecardEntry.score}:${scorecardEntry.correct}:${scorecardEntry.wrong}:${totalParticipants}`
        : 'sc:none';
    }
    if (mode === 'merit') {
      return `m:${safeMerit.length}:${safeMerit
        .map((e) => `${e.roll}:${e.rank}:${e.score}`)
        .join(',')}`;
    }
    return `a:${safeAttendance.length}:${safeAttendance
      .map((r) => `${r.roll}:${r.status}:${r.fullName}`)
      .join(',')}`;
  }, [mode, safeMerit, safeAttendance, scorecardEntry, totalParticipants]);

  const currentCacheKey = `${mode}|${contestKey}|${aspect}|${safePageIndex}|${entriesKey}`;

  // Reset page index only when contest/mode/open actually changes
  useEffect(() => {
    setPageIndex(0);
  }, [open, mode, contest.id]);

  // Revoke cached object URLs on unmount or when data identity changes
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      cache.forEach((entry) => URL.revokeObjectURL(entry.url));
      cache.clear();
    };
  }, [contestKey, entriesKey, mode]);

  // Escape key handler + body scroll lock
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Render poster once per unique key, serving cached ObjectURL instantly when toggling back
  useEffect(() => {
    if (!open) return;

    const cached = cacheRef.current.get(currentCacheKey);
    if (cached) {
      setPreviewUrl(cached.url);
      setRendering(false);
      return;
    }

    let cancelled = false;
    setRendering(true);

    // Yield one animation frame so the active frame button & spinner paint immediately
    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      const c = contestRef.current;
      const task =
        mode === 'promo'
          ? renderContestPromoPosterCanvas(c, aspect)
          : mode === 'scorecard'
            ? scorecardRef.current
              ? renderPersonalScorecardCanvas(
                  c,
                  scorecardRef.current,
                  totalParticipantsRef.current,
                  aspect,
                )
              : Promise.reject(new Error('Missing scorecard entry'))
            : mode === 'merit'
              ? renderMeritListPosterCanvas(c, meritRef.current, safePageIndex, aspect)
              : renderAttendancePosterCanvas(
                  c,
                  mode,
                  attendanceRef.current,
                  safePageIndex,
                  aspect,
                );

      task
        .then((canvas) => canvasToFastBlob(canvas, 0.93))
        .then((blob) => {
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          cacheRef.current.set(currentCacheKey, { url, blob });
          setPreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) onToastRef.current?.('ছবি তৈরি করা যায়নি।');
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [open, currentCacheKey, mode, aspect, safePageIndex]);

  if (!open) return null;

  const shareUrl = buildContestShareUrl(contest.id);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onToastRef.current?.('প্রতিযোগিতার লিংক কপি করা হয়েছে!');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToastRef.current?.(shareUrl);
    }
  };

  const handleAspectSelect = (opt: PosterAspect) => {
    if (opt === aspect) return;
    setPageIndex(0);
    setAspect(opt);
  };

  const handleDownloadCurrent = async () => {
    setBusyDownload(true);
    try {
      const suffix = POSTER_ASPECT_META[aspect].suffix;
      const pageSuffix = totalPages > 1 ? `-Page${safePageIndex + 1}` : '';
      const filename =
        mode === 'promo'
          ? `Contest-Poster-${contest.id.slice(-5)}-${suffix}.jpg`
          : mode === 'scorecard'
            ? `Scorecard-${scorecardEntry?.roll || 'me'}-${contest.id.slice(-5)}-${suffix}.jpg`
            : mode === 'merit'
              ? `MeritList-${contest.id.slice(-5)}-${suffix}${pageSuffix}.jpg`
              : `${ATTENDANCE_SLUGS[mode]}-${contest.id.slice(-5)}-${suffix}${pageSuffix}.jpg`;

      const cached = cacheRef.current.get(currentCacheKey);
      if (cached) {
        triggerBlobDownload(cached.blob, filename);
      } else {
        const canvas =
          mode === 'promo'
            ? await renderContestPromoPosterCanvas(contest, aspect)
            : mode === 'scorecard'
              ? await renderPersonalScorecardCanvas(
                  contest,
                  scorecardEntry!,
                  totalParticipants,
                  aspect,
                )
              : mode === 'merit'
                ? await renderMeritListPosterCanvas(contest, safeMerit, safePageIndex, aspect)
                : await renderAttendancePosterCanvas(
                    contest,
                    mode,
                    safeAttendance,
                    safePageIndex,
                    aspect,
                  );
        const blob = await canvasToFastBlob(canvas, 0.93);
        triggerBlobDownload(blob, filename);
      }
      onToastRef.current?.(
        `${MODE_TITLES[mode]} (${POSTER_ASPECT_META[aspect].labelBn}) ডাউনলোড হয়েছে!`,
      );
    } catch {
      onToastRef.current?.('ডাউনলোড করা যায়নি।');
    } finally {
      setBusyDownload(false);
    }
  };

  const handleDownloadAllZip = async () => {
    setBusyDownload(true);
    try {
      if (mode === 'merit') {
        await downloadAllMeritPostersZip(contest, safeMerit, aspect);
      } else if (isAttendance) {
        await downloadAllAttendancePostersZip(
          contest,
          mode,
          safeAttendance,
          aspect,
        );
      }
      onToastRef.current?.('সব পৃষ্ঠা ZIP আকারে ডাউনলোড হয়েছে!');
    } catch {
      onToastRef.current?.('ZIP তৈরি করা যায়নি।');
    } finally {
      setBusyDownload(false);
    }
  };

  const modalUi = (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#061811]/82 p-2.5 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-enter flex max-h-[calc(100dvh-20px)] sm:max-h-[calc(100dvh-40px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-tint text-emerald-deep">
              <ImageIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-ink">
                {MODE_TITLES[mode]}
              </h3>
              <p className="truncate text-[11px] text-ink-muted">{contest.title}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="বন্ধ করুন"
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Aspect Ratio Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-bold text-ink-muted">ফ্রেম:</span>
            {ASPECT_OPTIONS.map((opt) => {
              const meta = POSTER_ASPECT_META[opt];
              const active = aspect === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => handleAspectSelect(opt)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'bg-[var(--color-emerald-brand)] text-white shadow-sm'
                      : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink)] hover:bg-[var(--color-emerald-tint)]'
                  }`}
                >
                  {meta.labelBn}{' '}
                  <span className="font-normal opacity-75">({meta.subBn})</span>
                </button>
              );
            })}
          </div>
          {rendering && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-brand">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              তৈরি হচ্ছে...
            </span>
          )}
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDownloadCurrent()}
              disabled={rendering || busyDownload || !previewUrl}
              className="btn-primary"
            >
              <Download className="h-3.5 w-3.5" />
              {busyDownload
                ? 'ডাউনলোড হচ্ছে...'
                : totalPages > 1
                  ? `পৃষ্ঠা ${toBanglaDigits(safePageIndex + 1)} ডাউনলোড`
                  : 'ছবি ডাউনলোড'}
            </button>

            {mode !== 'promo' && mode !== 'scorecard' && totalPages > 1 && (
              <button
                type="button"
                onClick={() => void handleDownloadAllZip()}
                disabled={rendering || busyDownload}
                className="btn-brass"
              >
                <Download className="h-3.5 w-3.5" />
                সব পৃষ্ঠা (ZIP)
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="btn-secondary"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-ok" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? 'কপি হয়েছে' : 'লিংক কপি'}
            </button>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1 text-xs font-bold">
              <button
                type="button"
                disabled={safePageIndex === 0}
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                className="rounded-lg border border-line bg-surface p-1 text-ink disabled:opacity-40"
                aria-label="আগের পৃষ্ঠা"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 text-ink">
                {toBanglaDigits(safePageIndex + 1)} / {toBanglaDigits(totalPages)}
              </span>
              <button
                type="button"
                disabled={safePageIndex >= totalPages - 1}
                onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                className="rounded-lg border border-line bg-surface p-1 text-ink disabled:opacity-40"
                aria-label="পরের পৃষ্ঠা"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* High-res Canvas Image Stage */}
        <div className="relative flex min-h-0 items-center justify-center overflow-auto bg-[#e8e4da] dark:bg-[#0b1310] p-3 sm:p-4">
          {!previewUrl ? (
            <div className="flex flex-col items-center gap-2 py-16 text-xs font-medium text-ink-muted">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-brand" />
              <span>
                হাই-কোয়ালিটি পোস্টার ({POSTER_ASPECT_META[aspect].labelBn}) তৈরি হচ্ছে...
              </span>
            </div>
          ) : (
            <img
              src={previewUrl}
              alt={MODE_TITLES[mode]}
              className={`max-h-[calc(100dvh-220px)] w-auto max-w-full rounded-xl border border-[#cfc5ad] object-contain shadow-[0_18px_40px_-10px_rgba(4,34,25,0.35)] transition-opacity ${
                rendering ? 'opacity-60' : 'opacity-100'
              }`}
            />
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalUi, document.body) : modalUi;
};
