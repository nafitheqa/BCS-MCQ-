import {
  ensureAppFontsLoaded,
  formatDhakaDate,
  formatScoreBn,
  PUBLIC_SITE_URL,
  toBanglaDigits,
  triggerBlobDownload,
} from './bangladesh';
import { sanitizePublicDisplayName } from './gamification';
import { formatDuration } from './parser';
import type { ActiveSession } from '../types';

export interface ExamResultCardOptions {
  session: ActiveSession;
  learnerName: string;
  challengeTitle?: string;
}

export interface RenderedExamResultCard {
  blob: Blob;
  previewUrl: string;
  filename: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fill();
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function performanceRemark(accuracy: number): { label: string; color: string; bg: string; border: string } {
  if (accuracy >= 85) {
    return {
      label: 'অসাধারণ পারফরম্যান্স',
      color: '#065f46',
      bg: '#ecfdf5',
      border: '#a7f3d0',
    };
  }
  if (accuracy >= 65) {
    return {
      label: 'চমৎকার প্রস্তুতি',
      color: '#047857',
      bg: '#f0fdf4',
      border: '#bbf7d0',
    };
  }
  if (accuracy >= 45) {
    return {
      label: 'ভালো চেষ্টা — চালিয়ে যান',
      color: '#b45309',
      bg: '#fffbeb',
      border: '#fde68a',
    };
  }
  return {
    label: 'আরও অনুশীলন প্রয়োজন',
    color: '#b91c1c',
    bg: '#fef2f2',
    border: '#fecaca',
  };
}

export async function renderExamResultCardBlob({
  session,
  learnerName,
  challengeTitle,
}: ExamResultCardOptions): Promise<Blob> {
  await ensureAppFontsLoaded(true);

  const safeName = sanitizePublicDisplayName(learnerName, 'শিক্ষার্থী');
  const accuracy = session.max ? Math.round((session.c / session.max) * 100) : 0;
  const subjects = Object.entries(session.cm || {})
    .sort((a, b) => (b[1]?.[1] || 0) - (a[1]?.[1] || 0))
    .slice(0, 6);

  // Strict 4:4 (1:1 Square) editorial canvas @ 2x HiDPI => 2400×2400px ultra-smooth PNG
  const SCALE = 2;
  const W = 1200;
  const H = 1200;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ক্যানভাস তৈরি করা যায়নি।');
  }
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Warm Ivory Parchment Background + Subtle Ambient Radial Glow
  ctx.fillStyle = '#fbf7ec';
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, 220, 40, W / 2, 340, 760);
  glow.addColorStop(0, 'rgba(214, 173, 78, 0.14)');
  glow.addColorStop(0.55, 'rgba(6, 78, 59, 0.04)');
  glow.addColorStop(1, 'rgba(251, 247, 236, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 2. Architectural Double Frame Border (Outer Deep Emerald + Inner Gold Hairline)
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 3.5;
  drawRoundedRect(ctx, 22, 22, W - 44, H - 44, 30);
  ctx.stroke();

  ctx.strokeStyle = '#cfa242';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, 34, 34, W - 68, H - 68, 22);
  ctx.stroke();

  // Four Delicate Corner Gold Diamonds
  ctx.fillStyle = '#cfa242';
  drawDiamond(ctx, 34, 34, 5.5);
  drawDiamond(ctx, W - 34, 34, 5.5);
  drawDiamond(ctx, 34, H - 34, 5.5);
  drawDiamond(ctx, W - 34, H - 34, 5.5);

  // 3. Stylish Emerald-Gold Header Card
  const padX = 58;
  const contentW = W - padX * 2;
  const headerY = 58;
  const headerH = 224;

  const hdrGrad = ctx.createLinearGradient(padX, headerY, padX + contentW, headerY + headerH);
  hdrGrad.addColorStop(0, '#043326');
  hdrGrad.addColorStop(0.55, '#075840');
  hdrGrad.addColorStop(1, '#043d2d');
  ctx.fillStyle = hdrGrad;
  drawRoundedRect(ctx, padX, headerY, contentW, headerH, 24);
  ctx.fill();

  // Subtle Header Inner Gold Frame
  ctx.strokeStyle = 'rgba(235, 198, 110, 0.38)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, padX + 10, headerY + 10, contentW - 20, headerH - 20, 18);
  ctx.stroke();

  // Header Decorative Monogram Seal on Right
  const sealCx = W - padX - 88;
  const sealCy = headerY + headerH / 2;
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 210, 123, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sealCx, sealCy, 52, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(245, 210, 123, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sealCx, sealCy, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.arc(sealCx, sealCy, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5d27b';
  ctx.font = '700 22px "Noto Serif Bengali", "Hind Siliguri", sans-serif';
  ctx.fillText('প্রজ্ঞা', sealCx, sealCy - 10);
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = '600 12px "Cinzel", serif';
  ctx.fillText('SCORECARD', sealCx, sealCy + 16);
  ctx.restore();

  // Header Typography (Left)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#f3d078';
  ctx.font = '700 15px "Cinzel", "Plus Jakarta Sans", sans-serif';
  ctx.fillText('PROGGACHORCHA  ·  OFFICIAL RESULT CARD', padX + 34, headerY + 46);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px "Noto Serif Bengali", "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText(fitText(ctx, safeName, contentW - 210), padX + 34, headerY + 104);

  const modeLabel = challengeTitle
    ? `প্রজ্ঞাচর্চা · ${challengeTitle}`
    : session.exam
      ? 'বিসিএস প্রিলিমিনারি মডেল টেস্ট'
      : 'অধ্যায়ভিত্তিক অনুশীলন সেশন';
  ctx.fillStyle = 'rgba(247, 232, 187, 0.94)';
  ctx.font = '600 21px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText(fitText(ctx, modeLabel, contentW - 210), padX + 34, headerY + 152);

  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = '500 16px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  const metaText = `${formatDhakaDate(Date.now())}${
    session.exam && session.neg > 0
      ? `  •  প্রতি ভুলে ${toBanglaDigits(session.neg)} নেগেটিভ`
      : '  •  কোনো নেগেটিভ মার্ক নেই'
  }`;
  ctx.fillText(metaText, padX + 34, headerY + 188);

  // 4. Hero Score Showcase Card with Accuracy Gauge
  const heroY = headerY + headerH + 26;
  const heroH = 192;

  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, padX, heroY, contentW, heroH, 24);
  ctx.fill();
  ctx.strokeStyle = '#e4dac2';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left subtle gold vertical accent
  ctx.fillStyle = '#cfa242';
  drawRoundedRect(ctx, padX + 14, heroY + 24, 5, heroH - 48, 3);
  ctx.fill();

  // Score Readout (Left)
  ctx.fillStyle = '#6b7280';
  ctx.font = '600 17px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText('সর্বমোট প্রাপ্ত স্কোর', padX + 42, heroY + 46);

  ctx.fillStyle = '#064e3b';
  ctx.font = '800 62px "Plus Jakarta Sans", "Noto Serif Bengali", sans-serif';
  const scoreMain = formatScoreBn(session.score);
  const scoreMax = `/ ${toBanglaDigits(session.max)}`;
  ctx.fillText(scoreMain, padX + 42, heroY + 106);

  const mainW = ctx.measureText(scoreMain).width;
  ctx.fillStyle = '#6b7280';
  ctx.font = '600 28px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
  ctx.fillText(` ${scoreMax}`, padX + 46 + mainW, heroY + 114);

  // Remark Pill + Time Summary
  const remark = performanceRemark(accuracy);
  ctx.font = '700 15px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  const pillTextW = ctx.measureText(remark.label).width;
  const pillW = pillTextW + 28;
  ctx.fillStyle = remark.bg;
  drawRoundedRect(ctx, padX + 42, heroY + 140, pillW, 32, 10);
  ctx.fill();
  ctx.strokeStyle = remark.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = remark.color;
  ctx.fillText(remark.label, padX + 56, heroY + 157);

  ctx.fillStyle = '#4b5563';
  ctx.font = '600 16px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText(`ব্যয়িত সময়: ${formatDuration(session.secs)}`, padX + 42 + pillW + 18, heroY + 157);

  // Circular Radial Accuracy Gauge (Right)
  const gaugeCx = padX + contentW - 118;
  const gaugeCy = heroY + heroH / 2;
  const gaugeR = 64;

  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ece7d8';
  ctx.beginPath();
  ctx.arc(gaugeCx, gaugeCy, gaugeR, 0, Math.PI * 2);
  ctx.stroke();

  if (accuracy > 0) {
    const startA = -Math.PI / 2;
    const endA = startA + (Math.PI * 2 * Math.min(100, accuracy)) / 100;
    const arcGrad = ctx.createLinearGradient(
      gaugeCx - gaugeR,
      gaugeCy - gaugeR,
      gaugeCx + gaugeR,
      gaugeCy + gaugeR,
    );
    arcGrad.addColorStop(0, '#059669');
    arcGrad.addColorStop(1, '#cfa242');
    ctx.strokeStyle = arcGrad;
    ctx.beginPath();
    ctx.arc(gaugeCx, gaugeCy, gaugeR, startA, endA);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#064e3b';
  ctx.font = '800 32px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillText(`${toBanglaDigits(accuracy)}%`, gaugeCx, gaugeCy - 6);
  ctx.fillStyle = '#6b7280';
  ctx.font = '600 14px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText('নির্ভুলতা', gaugeCx, gaugeCy + 22);
  ctx.textAlign = 'left';

  // 5. Four Balanced KPI Metric Cards
  const kpiY = heroY + heroH + 24;
  const kpiGap = 18;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 148;

  const metrics: {
    label: string;
    value: string;
    sub: string;
    bg: string;
    border: string;
    color: string;
  }[] = [
    {
      label: 'সঠিক উত্তর',
      value: toBanglaDigits(session.c),
      sub: `${toBanglaDigits(session.max)}টি প্রশ্নের মধ্যে`,
      bg: '#ecfdf5',
      border: '#a7f3d0',
      color: '#065f46',
    },
    {
      label: 'ভুল উত্তর',
      value: toBanglaDigits(session.w),
      sub:
        session.exam && session.neg > 0
          ? `-${formatScoreBn(session.w * session.neg)} নম্বর কাটা`
          : 'নেগেটিভ কাটা হয়নি',
      bg: '#fef2f2',
      border: '#fecaca',
      color: '#b91c1c',
    },
    {
      label: 'বাদ দেওয়া',
      value: toBanglaDigits(session.s),
      sub: 'উত্তর দেওয়া হয়নি',
      bg: '#fffbeb',
      border: '#fde68a',
      color: '#b45309',
    },
    {
      label: 'মোট প্রশ্ন',
      value: toBanglaDigits(session.max),
      sub: `${toBanglaDigits(session.c + session.w)}টি দাগানো`,
      bg: '#f5f0e2',
      border: '#dfd3b7',
      color: '#1f2937',
    },
  ];

  metrics.forEach((m, idx) => {
    const x = padX + idx * (kpiW + kpiGap);
    ctx.fillStyle = m.bg;
    drawRoundedRect(ctx, x, kpiY, kpiW, kpiH, 20);
    ctx.fill();
    ctx.strokeStyle = m.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = m.color;
    ctx.font = '800 44px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
    ctx.fillText(m.value, x + kpiW / 2, kpiY + 52);

    ctx.font = '700 18px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.fillText(m.label, x + kpiW / 2, kpiY + 95);

    ctx.fillStyle = '#6b7280';
    ctx.font = '500 14px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.fillText(fitText(ctx, m.sub, kpiW - 20), x + kpiW / 2, kpiY + 123);
  });
  ctx.textAlign = 'left';

  // 6. Subject Breakdown Card (Fills Remaining Square Space Gracefully up to Footer)
  const subY = kpiY + kpiH + 24;
  const footerTop = H - 84;
  const subH = footerTop - subY - 22;

  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, padX, subY, contentW, subH, 24);
  ctx.fill();
  ctx.strokeStyle = '#e4dac2';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (subjects.length > 0) {
    ctx.fillStyle = '#064e3b';
    ctx.font = '700 22px "Noto Serif Bengali", "Hind Siliguri", sans-serif';
    ctx.fillText('বিষয়ভিত্তিক পারফরম্যান্স বিশ্লেষণ', padX + 30, subY + 42);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#6b7280';
    ctx.font = '600 15px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      `শীর্ষ ${toBanglaDigits(subjects.length)}টি বিষয়`,
      padX + contentW - 30,
      subY + 42,
    );
    ctx.textAlign = 'left';

    // Subtle divider under section heading
    ctx.strokeStyle = '#efe8d6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX + 30, subY + 66);
    ctx.lineTo(padX + contentW - 30, subY + 66);
    ctx.stroke();

    const colGap = 34;
    const colW = (contentW - 60 - colGap) / 2;
    const rows = Math.max(1, Math.ceil(subjects.length / 2));
    const availH = subH - 90;
    const rowStep = Math.min(92, Math.floor(availH / rows));
    const startRowsY = subY + 84 + Math.max(0, (availH - rowStep * rows) / 2);

    subjects.forEach(([cat, [correct, total]], i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const sx = padX + 30 + col * (colW + colGap);
      const sy = startRowsY + row * rowStep;
      const ratio = total > 0 ? Math.min(1, correct / total) : 0;
      const pct = Math.round(ratio * 100);

      ctx.fillStyle = '#1f2937';
      ctx.font = '600 17px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
      ctx.fillText(fitText(ctx, cat, colW - 140), sx, sy + 14);

      ctx.textAlign = 'right';
      ctx.fillStyle = pct >= 70 ? '#065f46' : pct >= 45 ? '#b45309' : '#b91c1c';
      ctx.font = '700 16px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
      ctx.fillText(
        `${toBanglaDigits(correct)}/${toBanglaDigits(total)} (${toBanglaDigits(pct)}%)`,
        sx + colW,
        sy + 14,
      );
      ctx.textAlign = 'left';

      ctx.fillStyle = '#eef2ee';
      drawRoundedRect(ctx, sx, sy + 34, colW, 14, 7);
      ctx.fill();

      if (pct > 0) {
        ctx.fillStyle = pct >= 70 ? '#059669' : pct >= 45 ? '#d97706' : '#dc2626';
        drawRoundedRect(ctx, sx, sy + 34, Math.max(14, colW * ratio), 14, 7);
        ctx.fill();
      }
    });
  } else {
    // Graceful editorial summary if no category breakdown is available
    ctx.textAlign = 'center';
    ctx.fillStyle = '#064e3b';
    ctx.font = '700 24px "Noto Serif Bengali", "Hind Siliguri", sans-serif';
    ctx.fillText('নিয়মিত অনুশীলনই সাফল্যের চাবিকাঠি', W / 2, subY + subH / 2 - 22);
    ctx.fillStyle = '#4b5563';
    ctx.font = '500 17px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      `মোট ${toBanglaDigits(session.max)}টি প্রশ্নের মধ্যে ${toBanglaDigits(session.c)}টি সঠিক উত্তর (${toBanglaDigits(accuracy)}% নির্ভুলতা)`,
      W / 2,
      subY + subH / 2 + 18,
    );
    ctx.textAlign = 'left';
  }

  // 7. Clean Editorial Footer Band
  ctx.strokeStyle = '#dfd4ba';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerTop);
  ctx.lineTo(W - padX, footerTop);
  ctx.stroke();

  ctx.fillStyle = '#064e3b';
  ctx.font = '700 18px "Noto Serif Bengali", "Hind Siliguri", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা · বিসিএস ও প্রিলিমিনারি প্রস্তুতি', padX, footerTop + 28);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6b7280';
  ctx.font = '600 15px "IBM Plex Mono", "Plus Jakarta Sans", monospace';
  ctx.fillText(PUBLIC_SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, ''), W - padX, footerTop + 28);
  ctx.textAlign = 'left';

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG তৈরি করা যায়নি।'));
      },
      'image/png',
      1,
    );
  });
}

export async function renderExamResultCardAsset(
  options: ExamResultCardOptions,
): Promise<RenderedExamResultCard> {
  const blob = await renderExamResultCardBlob(options);
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `Proggachorcha-Result-4x4-${stamp}.png`;
  const previewUrl = URL.createObjectURL(blob);
  return { blob, previewUrl, filename };
}

export function downloadExamResultCardBlob(blob: Blob, filename: string): void {
  triggerBlobDownload(blob, filename);
}

export async function shareExamResultCardBlob(
  blob: Blob,
  filename: string,
  session: ActiveSession,
): Promise<'shared' | 'unsupported' | 'cancelled'> {
  const file = new File([blob], filename, { type: 'image/png' });
  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    (typeof navigator.canShare !== 'function' ||
      navigator.canShare({ files: [file] }));

  if (canShareFiles) {
    try {
      await navigator.share({
        title: 'প্রজ্ঞাচর্চা ফলাফল কার্ড',
        text: `প্রজ্ঞাচর্চায় আমার স্কোর: ${formatScoreBn(session.score)}/${toBanglaDigits(session.max)}!`,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  return 'unsupported';
}

export async function shareOrDownloadExamResultCard(
  options: ExamResultCardOptions,
): Promise<'shared' | 'unsupported' | 'cancelled'> {
  const { blob, filename, previewUrl } = await renderExamResultCardAsset(options);
  URL.revokeObjectURL(previewUrl);
  return shareExamResultCardBlob(blob, filename, options.session);
}
