import JSZip from 'jszip';
import QRCode from 'qrcode';
import type { Contest, ContestRegistration, ContestResultEntry } from '../types';
import {
  ensureAppFontsLoaded,
  formatDhakaDate,
  formatDhakaDateTime,
  formatPositionBn,
  formatScoreBn,
  toBanglaDigits,
  triggerBlobDownload,
} from './bangladesh';
import { buildCertificateVerifyUrl } from './certificateGenerator';
import { buildContestShareUrl } from './contestsApi';
import { canvasToPngBlob, drawProggachorchaSeal } from './printAssets';

export type PosterAspect = '4:5' | '1:1' | '16:9';

export const POSTER_ASPECT_META: Record<
  PosterAspect,
  { labelBn: string; subBn: string; w: number; h: number; suffix: string }
> = {
  '4:5': { labelBn: '৪:৫ ফিড', subBn: '1200×1500', w: 1200, h: 1500, suffix: '4x5' },
  '1:1': { labelBn: '১:১ স্কয়ার', subBn: '1200×1200', w: 1200, h: 1200, suffix: '1x1' },
  '16:9': { labelBn: '১৬:৯ ল্যান্ডস্কেপ', subBn: '1600×900', w: 1600, h: 900, suffix: '16x9' },
};

const CONTEST_TYPE_BN: Record<string, string> = {
  weekly: 'সাপ্তাহিক প্রতিযোগিতা',
  monthly: 'মাসিক প্রতিযোগিতা',
  special: 'বিশেষ প্রতিযোগিতা',
  model: 'মডেল টেস্ট প্রতিযোগিতা',
};

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (ctx.measureText(clipped).width > maxWidth && clipped.length > 4) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        if (clipped !== rest) clipped += '…';
        lines.push(clipped);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  const raw = (text || '').trim();
  if (ctx.measureText(raw).width <= maxWidth) return raw;
  let s = raw;
  while (s.length > 3 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1).trimEnd();
  }
  return `${s}…`;
}

function drawBookStarCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  ctx.fillStyle = '#f8e3a1';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(4.2, -13.5);
  ctx.lineTo(14.5, -9.5);
  ctx.lineTo(4.2, -5.5);
  ctx.lineTo(0, 5);
  ctx.lineTo(-4.2, -5.5);
  ctx.lineTo(-14.5, -9.5);
  ctx.lineTo(-4.2, -13.5);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#f0cb72';
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-24, 5);
  ctx.quadraticCurveTo(-12, 1, 0, 8);
  ctx.lineTo(0, 25);
  ctx.quadraticCurveTo(-12, 20, -24, 22);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(24, 5);
  ctx.quadraticCurveTo(12, 1, 0, 8);
  ctx.lineTo(0, 25);
  ctx.quadraticCurveTo(12, 20, 24, 22);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

function drawOrnamentalLine(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  halfW: number,
  color = '#d9ac4b',
): void {
  ctx.save();
  const gL = ctx.createLinearGradient(cx - halfW, y, cx - 18, y);
  gL.addColorStop(0, 'rgba(217, 172, 75, 0)');
  gL.addColorStop(1, color);
  ctx.strokeStyle = gL;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - halfW, y);
  ctx.lineTo(cx - 18, y);
  ctx.stroke();

  const gR = ctx.createLinearGradient(cx + 18, y, cx + halfW, y);
  gR.addColorStop(0, color);
  gR.addColorStop(1, 'rgba(217, 172, 75, 0)');
  ctx.strokeStyle = gR;
  ctx.beginPath();
  ctx.moveTo(cx + 18, y);
  ctx.lineTo(cx + halfW, y);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, y - 8);
  ctx.lineTo(cx + 10, y);
  ctx.lineTo(cx, y + 8);
  ctx.lineTo(cx - 10, y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCornerAccent(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
  color: string,
  subColor: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);

  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 62);
  ctx.lineTo(0, 12);
  ctx.quadraticCurveTo(0, 0, 12, 0);
  ctx.lineTo(62, 0);
  ctx.stroke();

  ctx.strokeStyle = subColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, 44);
  ctx.lineTo(14, 18);
  ctx.quadraticCurveTo(14, 14, 18, 14);
  ctx.lineTo(44, 14);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(22, 10);
  ctx.lineTo(30, 18);
  ctx.lineTo(22, 26);
  ctx.lineTo(14, 18);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawEmeraldPosterBase(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  spotX: number,
  spotY: number,
): void {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#043225');
  bg.addColorStop(0.45, '#064e3b');
  bg.addColorStop(1, '#02261c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const spot = ctx.createRadialGradient(spotX, spotY, 40, spotX, spotY, Math.max(W, H) * 0.5);
  spot.addColorStop(0, 'rgba(245, 210, 123, 0.22)');
  spot.addColorStop(0.55, 'rgba(20, 130, 96, 0.14)');
  spot.addColorStop(1, 'rgba(4, 50, 37, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = 'rgba(245, 210, 123, 0.065)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(spotX, spotY, Math.min(W, H) * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(spotX, spotY, Math.min(W, H) * 0.26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([6, 12]);
  ctx.beginPath();
  ctx.arc(spotX, spotY, Math.min(W, H) * 0.44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = '#d9ac4b';
  ctx.lineWidth = 5;
  roundedRect(ctx, 26, 26, W - 52, H - 52, 24);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(248, 227, 161, 0.38)';
  ctx.lineWidth = 1.8;
  roundedRect(ctx, 40, 40, W - 80, H - 80, 16);
  ctx.stroke();

  drawCornerAccent(ctx, 52, 52, 1, 1, '#f2d37c', 'rgba(242,211,124,0.45)');
  drawCornerAccent(ctx, W - 52, 52, -1, 1, '#f2d37c', 'rgba(242,211,124,0.45)');
  drawCornerAccent(ctx, 52, H - 52, 1, -1, '#f2d37c', 'rgba(242,211,124,0.45)');
  drawCornerAccent(ctx, W - 52, H - 52, -1, -1, '#f2d37c', 'rgba(242,211,124,0.45)');
}

function buildPromoCards(contest: Contest) {
  const fullMarks = contest.questionCount * contest.marksPerQuestion;
  const durationMin = Math.max(
    1,
    Math.round((contest.endAtMs - contest.startAtMs) / 60000),
  );
  return [
    {
      label: 'প্রশ্ন ও পূর্ণমান',
      val: `${toBanglaDigits(contest.questionCount)} টি • ${formatScoreBn(fullMarks)} নম্বর`,
    },
    {
      label: 'সময় ও নেগেটিভ মার্ক',
      val: `${toBanglaDigits(durationMin)} মিনিট • −${formatScoreBn(contest.negativeMark)}`,
    },
    {
      label: 'নিবন্ধনের শেষ সময়',
      val: formatDhakaDateTime(contest.regDeadlineMs).replace(' (BST)', ''),
    },
    {
      label: 'ফলাফল প্রকাশ',
      val: formatDhakaDateTime(contest.resultAtMs).replace(' (BST)', ''),
    },
  ];
}

/**
 * Generates an editorial, social-ready promotional poster for a contest
 * in 4:5 (Feed), 1:1 (Square), or 16:9 (Landscape) with purpose-built layouts.
 */
export async function renderContestPromoPosterCanvas(
  contest: Contest,
  aspect: PosterAspect = '4:5',
): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const { w: W, h: H } = POSTER_ASPECT_META[aspect];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const shareUrl = buildContestShareUrl(contest.id);
  const qrCanvas = document.createElement('canvas');
  const qrSize = aspect === '16:9' ? 148 : aspect === '1:1' ? 136 : 150;
  await QRCode.toCanvas(qrCanvas, shareUrl, {
    width: qrSize,
    margin: 1,
    color: { dark: '#053b2c', light: '#ffffff' },
  });

  const typeLabel = CONTEST_TYPE_BN[contest.type] || 'বিশেষ প্রতিযোগিতা';
  const cards = buildPromoCards(contest);

  // =========================================================================
  // 16:9 LANDSCAPE EDITORIAL SPLIT LAYOUT (1600 x 900)
  // =========================================================================
  if (aspect === '16:9') {
    drawEmeraldPosterBase(ctx, W, H, 420, H / 2 - 40);

    // Subtle vertical divider between left hero & right info grid
    ctx.strokeStyle = 'rgba(242, 211, 124, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(820, 96);
    ctx.lineTo(820, H - 102);
    ctx.stroke();

    // --- LEFT COLUMN (Brand + Title + Schedule + Perks) ---
    drawBookStarCrest(ctx, 130, 120, 1.05);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f6dc8d';
    ctx.font = '700 40px "Noto Sans Bengali", sans-serif';
    ctx.fillText('প্রজ্ঞাচর্চা', 176, 126);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '600 15px "Cinzel", Georgia, serif';
    ctx.fillText('PROGGACHORCHA · BCS CONTEST', 176, 152);

    // Type pill
    roundedRect(ctx, 90, 198, 330, 46, 23);
    const bgGrad = ctx.createLinearGradient(90, 198, 420, 244);
    bgGrad.addColorStop(0, '#c89427');
    bgGrad.addColorStop(0.5, '#f2d37c');
    bgGrad.addColorStop(1, '#c89427');
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1f1604';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(typeLabel, 255, 222);

    // Title
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    let tSize = 56;
    ctx.font = `700 ${tSize}px "Noto Sans Bengali", "Cormorant Garamond", serif`;
    let lines = wrapLines(ctx, contest.title, 680, 3);
    if (lines.length >= 3) {
      tSize = 46;
      ctx.font = `700 ${tSize}px "Noto Sans Bengali", "Cormorant Garamond", serif`;
      lines = wrapLines(ctx, contest.title, 680, 3);
    }
    let ty = 324;
    lines.forEach((ln) => {
      ctx.fillText(ln, 90, ty);
      ty += tSize + 14;
    });

    if (contest.description && contest.description.trim()) {
      ctx.fillStyle = 'rgba(232,245,239,0.86)';
      ctx.font = '500 22px "Noto Sans Bengali", sans-serif';
      wrapLines(ctx, contest.description, 680, 2).forEach((dl) => {
        ctx.fillText(dl, 90, ty + 2);
        ty += 30;
      });
    }

    // Schedule box on left (adapts cleanly for both short & wrapped titles)
    const schedY = Math.min(542, Math.max(ty + 26, 466));
    roundedRect(ctx, 90, schedY, 680, 126, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = '#f2d37c';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = '#f6dc8d';
    ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
    ctx.fillText('পরীক্ষার সময়সূচি (বাংলাদেশ সময়)', 118, schedY + 38);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 27px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`শুরু: ${formatDhakaDateTime(contest.startAtMs)}`, 118, schedY + 78);
    ctx.fillStyle = 'rgba(232,245,239,0.85)';
    ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`শেষ: ${formatDhakaDateTime(contest.endAtMs)}`, 118, schedY + 108);

    ctx.fillStyle = '#e7f5ee';
    ctx.font = '600 20px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      '✦ ৬-অঙ্কের স্থায়ী রোল   ✦ ডিজিটাল OMR   ✦ QR সনদপত্র',
      90,
      Math.max(schedY + 174, H - 122),
    );

    // --- RIGHT COLUMN (2x2 Info Cards + CTA/QR Registration Card) ---
    const rx = 868;
    const rW = W - rx - 82;
    const gap = 20;
    const cW = (rW - gap) / 2;
    const cH = 132;

    cards.forEach((card, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = rx + col * (cW + gap);
      const cy = 152 + row * (cH + gap);

      roundedRect(ctx, cx, cy, cW, cH, 16);
      ctx.fillStyle = 'rgba(3,35,26,0.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(242,211,124,0.38)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#f2d37c';
      ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
      ctx.fillText(card.label, cx + cW / 2, cy + 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
      ctx.fillText(truncateText(ctx, card.val, cW - 28), cx + cW / 2, cy + 88);
    });

    // CTA & QR Registration Box
    const ctaY = 486;
    const ctaH = 228;
    roundedRect(ctx, rx, ctaY, rW, ctaH, 22);
    ctx.fillStyle = '#fcf8ee';
    ctx.fill();
    ctx.strokeStyle = '#d9ac4b';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    roundedRect(ctx, rx + 26, ctaY + 34, 158, 158, 12);
    ctx.fill();
    ctx.strokeStyle = '#c49635';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.drawImage(qrCanvas, rx + 31, ctaY + 39, 148, 148);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#064e3b';
    ctx.font = '700 32px "Noto Sans Bengali", sans-serif';
    ctx.fillText('এখনই নিবন্ধন করুন!', rx + 214, ctaY + 78);
    ctx.fillStyle = '#334155';
    ctx.font = '600 21px "Noto Sans Bengali", sans-serif';
    ctx.fillText('QR স্ক্যান করে অথবা নিচের লিংকে', rx + 214, ctaY + 120);
    ctx.fillText('ভিজিট করে স্থায়ী রোল সংগ্রহ করুন।', rx + 214, ctaY + 152);
    ctx.fillStyle = '#8a5b08';
    ctx.font = '600 18px "IBM Plex Mono", "Plus Jakarta Sans", monospace';
    ctx.fillText('proggachorcha.github.io/BCS-MCQ-', rx + 214, ctaY + 190);

    // Bottom footer bar
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(246,220,141,0.86)';
    ctx.font = '600 17px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      'আয়োজনে: প্রজ্ঞাচর্চা  •  প্রিলিমিনারি অনুশীলন ও মডেল টেস্ট',
      W / 2,
      H - 58,
    );
    return canvas;
  }

  // =========================================================================
  // 4:5 FEED (1200 x 1500) & 1:1 SQUARE (1200 x 1200) VERTICAL LAYOUTS
  // =========================================================================
  const isSq = aspect === '1:1';
  drawEmeraldPosterBase(ctx, W, H, W / 2, isSq ? 310 : 390);

  drawBookStarCrest(ctx, W / 2, isSq ? 96 : 118, isSq ? 1.05 : 1.3);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f6dc8d';
  ctx.font = `700 ${isSq ? 36 : 44}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText('প্রজ্ঞাচর্চা', W / 2, isSq ? 162 : 198);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.font = `600 ${isSq ? 15 : 18}px "Cinzel", Georgia, serif`;
  ctx.fillText('PROGGACHORCHA  ·  BCS ONLINE CONTEST', W / 2, isSq ? 190 : 232);

  // Type Badge
  const badgeW = isSq ? 320 : 360;
  const badgeH = isSq ? 44 : 52;
  const badgeY = isSq ? 214 : 268;
  roundedRect(ctx, W / 2 - badgeW / 2, badgeY, badgeW, badgeH, badgeH / 2);
  const badgeGrad = ctx.createLinearGradient(
    W / 2 - badgeW / 2,
    badgeY,
    W / 2 + badgeW / 2,
    badgeY + badgeH,
  );
  badgeGrad.addColorStop(0, '#c89427');
  badgeGrad.addColorStop(0.5, '#f2d37c');
  badgeGrad.addColorStop(1, '#c89427');
  ctx.fillStyle = badgeGrad;
  ctx.fill();

  ctx.fillStyle = '#1f1604';
  ctx.font = `700 ${isSq ? 21 : 24}px "Noto Sans Bengali", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(typeLabel, W / 2, badgeY + badgeH / 2 + 1);

  // Main Title
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  let titleSize = isSq ? 52 : 62;
  ctx.font = `700 ${titleSize}px "Noto Sans Bengali", "Cormorant Garamond", serif`;
  let titleLines = wrapLines(ctx, contest.title, W - 180, isSq ? 2 : 3);
  if (titleLines.length >= 3) {
    titleSize = isSq ? 44 : 52;
    ctx.font = `700 ${titleSize}px "Noto Sans Bengali", "Cormorant Garamond", serif`;
    titleLines = wrapLines(ctx, contest.title, W - 180, 3);
  }
  let ty = isSq ? 324 : 398;
  titleLines.forEach((line) => {
    ctx.fillText(line, W / 2, ty);
    ty += titleSize + (isSq ? 12 : 18);
  });

  if (contest.description && contest.description.trim() && !isSq) {
    ctx.fillStyle = 'rgba(232, 245, 239, 0.88)';
    ctx.font = '500 24px "Noto Sans Bengali", sans-serif';
    wrapLines(ctx, contest.description, W - 210, 2).forEach((dl) => {
      ctx.fillText(dl, W / 2, ty + 2);
      ty += 34;
    });
  }

  const ctaH = isSq ? 174 : 196;
  const ctaY = H - (isSq ? 256 : 298);

  const ruleY = Math.max(ty + (isSq ? 8 : 16), isSq ? 404 : 500);
  drawOrnamentalLine(ctx, W / 2, ruleY, 300, '#f2d37c');

  // Distribute schedule strip, 2x2 info cards & perks evenly between ruleY and ctaY
  const schedW = W - 140;
  const schedH = isSq ? 112 : 126;
  const gap = isSq ? 16 : 22;
  const cardW = (schedW - gap) / 2;
  const cardH = isSq ? 96 : 112;
  const schedGap = isSq ? 20 : 26;
  const midBlockH = schedH + schedGap + cardH * 2 + gap + (isSq ? 0 : 48);
  const availMid = ctaY - ruleY;
  const schedY = ruleY + Math.max(isSq ? 20 : 26, Math.round((availMid - midBlockH) / 2));

  roundedRect(ctx, 70, schedY, schedW, schedH, 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fill();
  ctx.strokeStyle = '#f2d37c';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.fillStyle = '#f6dc8d';
  ctx.font = `700 ${isSq ? 19 : 21}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText('পরীক্ষার সময়সূচি (বাংলাদেশ সময়)', W / 2, schedY + (isSq ? 34 : 40));
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${isSq ? 26 : 29}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText(`শুরু: ${formatDhakaDateTime(contest.startAtMs)}`, W / 2, schedY + (isSq ? 70 : 82));
  ctx.fillStyle = 'rgba(232, 245, 239, 0.86)';
  ctx.font = `600 ${isSq ? 18 : 20}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText(`শেষ: ${formatDhakaDateTime(contest.endAtMs)}`, W / 2, schedY + (isSq ? 96 : 112));

  // 2x2 Info Cards
  const gridTop = schedY + schedH + schedGap;

  cards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = 70 + col * (cardW + gap);
    const cy = gridTop + row * (cardH + gap);

    roundedRect(ctx, cx, cy, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(3, 35, 26, 0.56)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242, 211, 124, 0.35)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2d37c';
    ctx.font = `600 ${isSq ? 18 : 20}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText(card.label, cx + cardW / 2, cy + (isSq ? 34 : 40));
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${isSq ? 22 : 24}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText(
      truncateText(ctx, card.val, cardW - 30),
      cx + cardW / 2,
      cy + (isSq ? 70 : 80),
    );
  });

  if (!isSq) {
    const gridBottom = gridTop + cardH * 2 + gap;
    const perkY = Math.round((gridBottom + ctaY) / 2) + 7;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e7f5ee';
    ctx.font = '600 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      '✦ স্থায়ী ৬-অঙ্কের রোল   ✦ ডিজিটাল OMR ও প্রশ্নপত্র   ✦ QR যাচাইকৃত সনদপত্র',
      W / 2,
      perkY,
    );
  }

  // Bottom CTA + QR Card
  roundedRect(ctx, 70, ctaY, schedW, ctaH, 22);
  ctx.fillStyle = '#fcf8ee';
  ctx.fill();
  ctx.strokeStyle = '#d9ac4b';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  const qrBoxSize = qrSize + 8;
  ctx.fillStyle = '#ffffff';
  roundedRect(ctx, 96, ctaY + (ctaH - qrBoxSize) / 2, qrBoxSize, qrBoxSize, 12);
  ctx.fill();
  ctx.strokeStyle = '#c49635';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.drawImage(qrCanvas, 100, ctaY + (ctaH - qrBoxSize) / 2 + 4, qrSize, qrSize);

  const txStart = 96 + qrBoxSize + 34;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#064e3b';
  ctx.font = `700 ${isSq ? 28 : 32}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText('এখনই নিবন্ধন করুন!', txStart, ctaY + (isSq ? 52 : 66));

  ctx.fillStyle = '#334155';
  ctx.font = `600 ${isSq ? 20 : 22}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText('QR স্ক্যান করুন অথবা নিচের লিংকে ভিজিট করে', txStart, ctaY + (isSq ? 88 : 108));
  ctx.fillText('আপনার স্থায়ী ৬-অঙ্কের রোল নম্বর সংগ্রহ করুন।', txStart, ctaY + (isSq ? 116 : 138));

  ctx.fillStyle = '#8a5b08';
  ctx.font = `600 ${isSq ? 18 : 20}px "IBM Plex Mono", "Plus Jakarta Sans", monospace`;
  ctx.fillText('proggachorcha.github.io/BCS-MCQ-', txStart, ctaY + (isSq ? 150 : 174));

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(246, 220, 141, 0.85)';
  ctx.font = '600 18px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    'আয়োজনে: প্রজ্ঞাচর্চা  •  প্রিলিমিনারি অনুশীলন ও মডেল টেস্ট',
    W / 2,
    H - (isSq ? 56 : 64),
  );

  return canvas;
}

/**
 * Returns how many poster pages are needed for the merit list in the given aspect ratio.
 */
export function getMeritPosterPageCount(
  totalEntries: number,
  aspect: PosterAspect = '4:5',
): number {
  const firstPageMax = aspect === '1:1' ? 8 : aspect === '16:9' ? 11 : 12;
  const nextPageMax = aspect === '1:1' ? 11 : aspect === '16:9' ? 16 : 15;
  if (totalEntries <= firstPageMax) return 1;
  return 1 + Math.ceil((totalEntries - firstPageMax) / nextPageMax);
}

/**
 * Generates an editorial, social-ready Merit List Poster in 4:5, 1:1, or 16:9.
 * Zero email PII — shows only rank, full name, permanent 6-digit roll, and score.
 */
export async function renderMeritListPosterCanvas(
  contest: Contest,
  entries: ContestResultEntry[],
  pageIndex = 0,
  aspect: PosterAspect = '4:5',
): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const { w: W, h: H } = POSTER_ASPECT_META[aspect];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const totalPages = getMeritPosterPageCount(entries.length, aspect);
  const safePage = Math.max(0, Math.min(totalPages - 1, pageIndex));

  const firstPageMax = aspect === '1:1' ? 8 : aspect === '16:9' ? 11 : 12;
  const nextPageMax = aspect === '1:1' ? 11 : aspect === '16:9' ? 16 : 15;

  // Parchment base
  ctx.fillStyle = '#fcf8ee';
  ctx.fillRect(0, 0, W, H);
  const bgGlow = ctx.createRadialGradient(W / 2, H * 0.52, 80, W / 2, H * 0.52, Math.max(W, H) * 0.7);
  bgGlow.addColorStop(0, 'rgba(255,255,255,0.92)');
  bgGlow.addColorStop(1, 'rgba(229,215,180,0.42)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#053b2c';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.strokeStyle = '#c49635';
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, W - 68, H - 68);

  const fullMarks = contest.questionCount * contest.marksPerQuestion;
  const pubDate = formatDhakaDate(contest.resultsPublishedAtMs || contest.resultAtMs || Date.now());

  // =========================================================================
  // 16:9 LANDSCAPE MERIT LIST (1600 x 900)
  // =========================================================================
  if (aspect === '16:9') {
    const headerH = 148;
    const hGrad = ctx.createLinearGradient(0, 0, W, headerH);
    hGrad.addColorStop(0, '#043225');
    hGrad.addColorStop(0.5, '#06503c');
    hGrad.addColorStop(1, '#043225');
    ctx.fillStyle = hGrad;
    ctx.fillRect(36, 36, W - 72, headerH);
    ctx.fillStyle = '#d9ac4b';
    ctx.fillRect(36, 36 + headerH, W - 72, 5);

    drawBookStarCrest(ctx, 104, 106, 0.85);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f6dc8d';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      totalPages > 1
        ? `প্রজ্ঞাচর্চা  •  অফিশিয়াল মেধাতালিকা (পৃষ্ঠা ${toBanglaDigits(safePage + 1)}/${toBanglaDigits(totalPages)})`
        : 'প্রজ্ঞাচর্চা  •  অফিশিয়াল মেধাতালিকা',
      146,
      90,
    );
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 36px "Noto Sans Bengali", sans-serif';
    ctx.fillText(truncateText(ctx, contest.title, 860), 146, 138);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8e6b0';
    ctx.font = '600 20px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`তারিখ: ${pubDate}`, W - 72, 92);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(
      `মোট: ${toBanglaDigits(entries.length)} জন  •  পূর্ণমান: ${formatScoreBn(fullMarks)}`,
      W - 72,
      132,
    );

    const bodyTop = 36 + headerH + 28;
    const footerY = H - 86;

    if (safePage === 0) {
      // Left: Stacked Top 3 Champions Cards
      const podiumColors = [
        { bg: '#fff9e6', border: '#c8921e', pill: '#8c5c09', label: '★ ১ম স্থান ★' },
        { bg: '#f1f5f9', border: '#94a3b8', pill: '#334155', label: '২য় স্থান' },
        { bg: '#fdf2e9', border: '#c47c48', pill: '#7a3f1a', label: '৩য় স্থান' },
      ];
      let py = bodyTop;
      podiumColors.forEach((pc, idx) => {
        const entry = entries[idx];
        const ch = 152;
        roundedRect(ctx, 68, py, 510, ch, 16);
        ctx.fillStyle = pc.bg;
        ctx.fill();
        ctx.strokeStyle = pc.border;
        ctx.lineWidth = idx === 0 ? 3.5 : 2.2;
        ctx.stroke();

        roundedRect(ctx, 90, py + 16, 154, 34, 17);
        ctx.fillStyle = pc.pill;
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
        ctx.fillText(pc.label, 167, py + 34);

        ctx.textBaseline = 'alphabetic';
        if (entry) {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#0f172a';
          ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
          ctx.fillText(truncateText(ctx, entry.fullName, 340), 92, py + 94);
          ctx.fillStyle = '#475569';
          ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
          ctx.fillText(`রোল: ${toBanglaDigits(entry.roll)}`, 92, py + 128);

          ctx.textAlign = 'right';
          ctx.fillStyle = pc.pill;
          ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
          ctx.fillText(
            `${formatScoreBn(entry.score)} / ${formatScoreBn(entry.fullMarks)}`,
            552,
            py + 106,
          );
        } else {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 22px "Noto Sans Bengali", sans-serif';
          ctx.fillText('—', 323, py + 92);
        }
        py += ch + 22;
      });

      // Right: Merit Table ranks 4..11
      const rows = entries.slice(3, 11);
      const tx = 610;
      const tw = W - tx - 68;
      roundedRect(ctx, tx, bodyTop, tw, 46, 10);
      ctx.fillStyle = '#064e3b';
      ctx.fill();
      ctx.fillStyle = '#f6dc8d';
      ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('স্থান', tx + 22, bodyTop + 24);
      ctx.fillText('পরীক্ষার্থীর নাম', tx + 136, bodyTop + 24);
      ctx.textAlign = 'center';
      ctx.fillText('রোল', tx + tw - 240, bodyTop + 24);
      ctx.textAlign = 'right';
      ctx.fillText('নম্বর', tx + tw - 22, bodyTop + 24);

      let ry = bodyTop + 54;
      rows.forEach((row, i) => {
        const rh = 55;
        roundedRect(ctx, tx, ry, tw, rh - 6, 9);
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f4efe2';
        ctx.fill();
        ctx.strokeStyle = 'rgba(196,150,53,0.28)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const midY = ry + (rh - 6) / 2 + 1;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#8b5e0f';
        ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
        ctx.fillText(formatPositionBn(row.rank), tx + 22, midY);
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
        ctx.fillText(truncateText(ctx, row.fullName, tw - 430), tx + 136, midY);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#334155';
        ctx.font = '600 19px "IBM Plex Mono", "Noto Sans Bengali", monospace';
        ctx.fillText(toBanglaDigits(row.roll), tx + tw - 240, midY);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#064e3b';
        ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
        ctx.fillText(
          `${formatScoreBn(row.score)}/${formatScoreBn(row.fullMarks)}`,
          tx + tw - 22,
          midY,
        );
        ry += rh;
      });
    } else {
      // Subsequent page 16:9: 2-column table (16 entries per page)
      const startIdx = firstPageMax + (safePage - 1) * nextPageMax;
      const pageRows = entries.slice(startIdx, startIdx + nextPageMax);
      const colW = (W - 168) / 2;
      [0, 1].forEach((col) => {
        const rows = pageRows.slice(col * 8, col * 8 + 8);
        if (rows.length === 0) return;
        const tx = 68 + col * (colW + 32);
        roundedRect(ctx, tx, bodyTop, colW, 46, 10);
        ctx.fillStyle = '#064e3b';
        ctx.fill();
        ctx.fillStyle = '#f6dc8d';
        ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillText('স্থান', tx + 18, bodyTop + 24);
        ctx.fillText('নাম', tx + 118, bodyTop + 24);
        ctx.textAlign = 'right';
        ctx.fillText('রোল / নম্বর', tx + colW - 18, bodyTop + 24);

        let ry = bodyTop + 54;
        rows.forEach((row, i) => {
          const rh = 55;
          roundedRect(ctx, tx, ry, colW, rh - 6, 9);
          ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f4efe2';
          ctx.fill();
          ctx.strokeStyle = 'rgba(196,150,53,0.28)';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          const midY = ry + (rh - 6) / 2 + 1;
          ctx.textAlign = 'left';
          ctx.fillStyle = '#8b5e0f';
          ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
          ctx.fillText(formatPositionBn(row.rank), tx + 18, midY);
          ctx.fillStyle = '#0f172a';
          ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
          ctx.fillText(truncateText(ctx, row.fullName, colW - 320), tx + 118, midY);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#064e3b';
          ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
          ctx.fillText(
            `#${toBanglaDigits(row.roll)} • ${formatScoreBn(row.score)}`,
            tx + colW - 18,
            midY,
          );
          ry += rh;
        });
      });
    }

    // Horizontal footer
    ctx.strokeStyle = 'rgba(196,150,53,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(68, footerY - 38);
    ctx.lineTo(W - 68, footerY - 38);
    ctx.stroke();

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#064e3b';
    ctx.font = '700 19px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('proggachorcha.github.io/BCS-MCQ-', 72, footerY + 4);

    drawProggachorchaSeal(ctx, W / 2, footerY - 4, 34, '#064e3b');

    ctx.textAlign = 'right';
    ctx.fillStyle = '#053b2c';
    ctx.font = '400 54px "Great Vibes", cursive';
    ctx.fillText('Nafi', W - 76, footerY + 6);
    return canvas;
  }

  // =========================================================================
  // 4:5 FEED (1200 x 1500) & 1:1 SQUARE (1200 x 1200) VERTICAL LAYOUTS
  // =========================================================================
  const isSq = aspect === '1:1';
  const headerH = safePage === 0 ? (isSq ? 246 : 296) : isSq ? 164 : 210;
  const hGrad = ctx.createLinearGradient(0, 0, W, headerH);
  hGrad.addColorStop(0, '#043225');
  hGrad.addColorStop(0.5, '#06503c');
  hGrad.addColorStop(1, '#043225');
  ctx.fillStyle = hGrad;
  ctx.fillRect(36, 36, W - 72, headerH);

  ctx.fillStyle = '#d9ac4b';
  ctx.fillRect(36, 36 + headerH, W - 72, 6);

  ctx.textAlign = 'center';
  if (safePage === 0) {
    drawBookStarCrest(ctx, W / 2, isSq ? 78 : 88, isSq ? 0.8 : 0.9);
    ctx.fillStyle = '#f6dc8d';
    ctx.font = `700 ${isSq ? 28 : 31}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText('প্রজ্ঞাচর্চা  •  অফিশিয়াল মেধাতালিকা', W / 2, isSq ? 134 : 150);

    ctx.fillStyle = '#ffffff';
    let tSize = isSq ? 38 : 42;
    ctx.font = `700 ${tSize}px "Noto Sans Bengali", serif`;
    while (ctx.measureText(contest.title).width > W - 160 && tSize > 28) {
      tSize -= 2;
      ctx.font = `700 ${tSize}px "Noto Sans Bengali", serif`;
    }
    ctx.fillText(truncateText(ctx, contest.title, W - 140), W / 2, isSq ? 186 : 208);

    const metaText = `${pubDate}   •   মোট অংশগ্রহণকারী: ${toBanglaDigits(entries.length)} জন   •   পূর্ণমান: ${formatScoreBn(fullMarks)}`;
    const pillY = isSq ? 212 : 238;
    const pillH = isSq ? 44 : 50;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundedRect(ctx, 100, pillY, W - 200, pillH, pillH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(242,211,124,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#f8e6b0';
    ctx.font = `600 ${isSq ? 20 : 22}px "Noto Sans Bengali", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, metaText, W - 240), W / 2, pillY + pillH / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  } else {
    ctx.fillStyle = '#f6dc8d';
    ctx.font = `700 ${isSq ? 24 : 28}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText(
      `প্রজ্ঞাচর্চা  •  মেধাতালিকা (পৃষ্ঠা ${toBanglaDigits(safePage + 1)} / ${toBanglaDigits(totalPages)})`,
      W / 2,
      isSq ? 100 : 118,
    );
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${isSq ? 34 : 38}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText(truncateText(ctx, contest.title, W - 140), W / 2, isSq ? 156 : 186);
  }

  let cursorY = 36 + headerH + (isSq ? 32 : 34);

  if (safePage === 0) {
    const podiumEntries = [entries[1], entries[0], entries[2]];
    const podiumH1 = isSq ? 218 : 244;
    const podiumH2 = isSq ? 190 : 212;
    const podiumConfigs = [
      { rank: 2, x: 74, y: cursorY + (podiumH1 - podiumH2), w: 326, h: podiumH2, bg: '#f1f5f9', border: '#94a3b8', headBg: '#334155', accent: '#475569', label: '২য় স্থান' },
      { rank: 1, x: 424, y: cursorY, w: 352, h: podiumH1, bg: '#fff9e6', border: '#c8921e', headBg: '#8c5c09', accent: '#6e4704', label: '১ম স্থান' },
      { rank: 3, x: 800, y: cursorY + (podiumH1 - podiumH2), w: 326, h: podiumH2, bg: '#fdf2e9', border: '#c47c48', headBg: '#7a3f1a', accent: '#5c2d10', label: '৩য় স্থান' },
    ];

    podiumConfigs.forEach((cfg, idx) => {
      const entry = podiumEntries[idx];
      ctx.save();
      ctx.shadowColor = 'rgba(6, 45, 34, 0.12)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      roundedRect(ctx, cfg.x, cfg.y, cfg.w, cfg.h, 18);
      ctx.fillStyle = cfg.bg;
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = cfg.border;
      ctx.lineWidth = cfg.rank === 1 ? 4 : 2.6;
      roundedRect(ctx, cfg.x, cfg.y, cfg.w, cfg.h, 18);
      ctx.stroke();

      roundedRect(ctx, cfg.x + 18, cfg.y - 18, cfg.w - 36, 40, 20);
      ctx.fillStyle = cfg.headBg;
      ctx.fill();
      ctx.strokeStyle = '#f8e3a1';
      ctx.lineWidth = cfg.rank === 1 ? 2.4 : 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${cfg.rank === 1 ? 22 : 20}px "Noto Sans Bengali", sans-serif`;
      ctx.fillText(
        cfg.rank === 1 ? `★ ${cfg.label} ★` : cfg.label,
        cfg.x + cfg.w / 2,
        cfg.y + 3,
      );

      ctx.textBaseline = 'alphabetic';
      if (entry) {
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 ${cfg.rank === 1 ? 27 : 24}px "Noto Sans Bengali", sans-serif`;
        ctx.fillText(
          truncateText(ctx, entry.fullName, cfg.w - 32),
          cfg.x + cfg.w / 2,
          cfg.y + (isSq ? 82 : cfg.rank === 1 ? 102 : 90),
        );
        ctx.fillStyle = '#475569';
        ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
        ctx.fillText(
          `রোল: ${toBanglaDigits(entry.roll)}`,
          cfg.x + cfg.w / 2,
          cfg.y + (isSq ? 114 : cfg.rank === 1 ? 140 : 126),
        );

        const pillW = cfg.w - 72;
        const pillH = isSq ? 46 : cfg.rank === 1 ? 56 : 50;
        const pillY = cfg.y + cfg.h - pillH - (isSq ? 18 : 24);
        roundedRect(ctx, cfg.x + 36, pillY, pillW, pillH, 14);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = cfg.border;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = cfg.accent;
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${cfg.rank === 1 ? 26 : 23}px "Noto Sans Bengali", sans-serif`;
        ctx.fillText(
          `${formatScoreBn(entry.score)} / ${formatScoreBn(entry.fullMarks)}`,
          cfg.x + cfg.w / 2,
          pillY + pillH / 2 + 1,
        );
        ctx.textBaseline = 'alphabetic';
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 22px "Noto Sans Bengali", sans-serif';
        ctx.fillText('—', cfg.x + cfg.w / 2, cfg.y + cfg.h / 2 + 10);
      }
    });

    cursorY += podiumH1 + (isSq ? 24 : 28);
  }

  const tableRows =
    safePage === 0
      ? entries.slice(3, firstPageMax)
      : entries.slice(
          firstPageMax + (safePage - 1) * nextPageMax,
          firstPageMax + safePage * nextPageMax,
        );

  const tableX = 72;
  const tableW = W - 144;
  const rowH = isSq ? 62 : safePage === 0 ? 60 : 62;

  if (tableRows.length > 0) {
    roundedRect(ctx, tableX, cursorY, tableW, 52, 12);
    ctx.fillStyle = '#064e3b';
    ctx.fill();

    ctx.fillStyle = '#f6dc8d';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('স্থান', tableX + 28, cursorY + 27);
    ctx.fillText('পরীক্ষার্থীর নাম', tableX + 168, cursorY + 27);
    ctx.textAlign = 'center';
    ctx.fillText('রোল', tableX + 750, cursorY + 27);
    ctx.textAlign = 'right';
    ctx.fillText('প্রাপ্ত নম্বর', tableX + tableW - 28, cursorY + 27);

    let ry = cursorY + 58;
    tableRows.forEach((row, idx) => {
      roundedRect(ctx, tableX, ry, tableW, rowH - 6, 10);
      ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f4efe2';
      ctx.fill();
      ctx.strokeStyle = 'rgba(196, 150, 53, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const midY = ry + (rowH - 6) / 2 + 1;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8b5e0f';
      ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
      ctx.fillText(formatPositionBn(row.rank), tableX + 28, midY);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 23px "Noto Sans Bengali", sans-serif';
      ctx.fillText(truncateText(ctx, row.fullName, 500), tableX + 168, midY);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#334155';
      ctx.font = '600 21px "IBM Plex Mono", "Noto Sans Bengali", monospace';
      ctx.fillText(toBanglaDigits(row.roll), tableX + 750, midY);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#064e3b';
      ctx.font = '700 23px "Noto Sans Bengali", sans-serif';
      ctx.fillText(
        `${formatScoreBn(row.score)} / ${formatScoreBn(row.fullMarks)}`,
        tableX + tableW - 28,
        midY,
      );

      ry += rowH;
    });
  } else if (safePage === 0 && entries.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = '600 26px "Noto Sans Bengali", sans-serif';
    ctx.fillText('এখনো কোনো ফলাফল প্রকাশিত হয়নি।', W / 2, cursorY + 100);
  }

  // Footer
  const footerY = H - (isSq ? 104 : 122);
  ctx.strokeStyle = 'rgba(196, 150, 53, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, footerY - (isSq ? 46 : 56));
  ctx.lineTo(W - 72, footerY - (isSq ? 46 : 56));
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#064e3b';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('proggachorcha.github.io/BCS-MCQ-', 78, footerY - 8);
  ctx.fillStyle = '#64748b';
  ctx.font = '600 18px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    totalPages > 1
      ? `পৃষ্ঠা ${toBanglaDigits(safePage + 1)} / ${toBanglaDigits(totalPages)}  •  বাংলাদেশ সময় (BST)`
      : 'সকল উত্তীর্ণ পরীক্ষার্থীকে আন্তরিক অভিনন্দন!',
    78,
    footerY + 24,
  );

  drawProggachorchaSeal(ctx, W / 2, footerY + 2, isSq ? 44 : 54, '#064e3b');

  ctx.textAlign = 'right';
  ctx.fillStyle = '#053b2c';
  ctx.font = `400 ${isSq ? 64 : 72}px "Great Vibes", cursive`;
  ctx.fillText('Nafi', W - 82, footerY + 2);
  ctx.fillStyle = '#475569';
  ctx.font = '600 17px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রধান সমন্বয়ক, প্রজ্ঞাচর্চা', W - 82, footerY + 28);

  return canvas;
}

export async function downloadPromoPosterPng(
  contest: Contest,
  aspect: PosterAspect = '4:5',
): Promise<void> {
  const canvas = await renderContestPromoPosterCanvas(contest, aspect);
  const blob = await canvasToPngBlob(canvas);
  triggerBlobDownload(
    blob,
    `Contest-Poster-${contest.id.slice(-5)}-${POSTER_ASPECT_META[aspect].suffix}.png`,
  );
}

export async function downloadMeritPosterPng(
  contest: Contest,
  entries: ContestResultEntry[],
  pageIndex = 0,
  aspect: PosterAspect = '4:5',
): Promise<void> {
  const canvas = await renderMeritListPosterCanvas(contest, entries, pageIndex, aspect);
  const blob = await canvasToPngBlob(canvas);
  const totalPages = getMeritPosterPageCount(entries.length, aspect);
  const suffix = totalPages > 1 ? `-Page${pageIndex + 1}` : '';
  triggerBlobDownload(
    blob,
    `MeritList-${contest.id.slice(-5)}-${POSTER_ASPECT_META[aspect].suffix}${suffix}.png`,
  );
}

export async function downloadAllMeritPostersZip(
  contest: Contest,
  entries: ContestResultEntry[],
  aspect: PosterAspect = '4:5',
): Promise<void> {
  const total = getMeritPosterPageCount(entries.length, aspect);
  const zip = new JSZip();
  for (let i = 0; i < total; i++) {
    const canvas = await renderMeritListPosterCanvas(contest, entries, i, aspect);
    const blob = await canvasToPngBlob(canvas);
    zip.file(`MeritList_${POSTER_ASPECT_META[aspect].suffix}_Page_${i + 1}.png`, blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(
    zipBlob,
    `MeritList-${contest.id.slice(-5)}-${POSTER_ASPECT_META[aspect].suffix}.zip`,
  );
}

// =========================================================================
// Attendance / Registration List Posters (Registered / Present / Absent)
// =========================================================================

export type AttendanceListKind = 'registered' | 'present' | 'absent';

const ATTENDANCE_META: Record<
  AttendanceListKind,
  {
    titleBn: string;
    fileSlug: string;
    hStart: string;
    hMid: string;
    hEnd: string;
    borderMain: string;
    trim: string;
    badgeBg: string;
    badgeText: string;
    statusDefault: string;
    statusBg: string;
    statusColor: string;
  }
> = {
  registered: {
    titleBn: 'নিবন্ধিত পরীক্ষার্থীর তালিকা',
    fileSlug: 'Registered',
    hStart: '#043225',
    hMid: '#06503c',
    hEnd: '#043225',
    borderMain: '#053b2c',
    trim: '#d9ac4b',
    badgeBg: '#f6dc8d',
    badgeText: '#1a1303',
    statusDefault: 'নিবন্ধিত',
    statusBg: '#e8f5ee',
    statusColor: '#065f46',
  },
  present: {
    titleBn: 'উপস্থিত পরীক্ষার্থীর তালিকা',
    fileSlug: 'Present',
    hStart: '#06402f',
    hMid: '#0b6b4d',
    hEnd: '#06402f',
    borderMain: '#0b5c42',
    trim: '#f2d37c',
    badgeBg: '#d1fae5',
    badgeText: '#064e3b',
    statusDefault: 'উপস্থিত',
    statusBg: '#dcfce7',
    statusColor: '#166534',
  },
  absent: {
    titleBn: 'অনুপস্থিত পরীক্ষার্থীর তালিকা',
    fileSlug: 'Absent',
    hStart: '#4c161d',
    hMid: '#73222d',
    hEnd: '#4c161d',
    borderMain: '#5c1d24',
    trim: '#d9ac4b',
    badgeBg: '#fde8e8',
    badgeText: '#7f1d1d',
    statusDefault: 'অনুপস্থিত',
    statusBg: '#fee2e2',
    statusColor: '#991b1b',
  },
};

export function getAttendancePosterPageCount(
  totalEntries: number,
  aspect: PosterAspect = '4:5',
): number {
  const perPage = aspect === '1:1' ? 10 : aspect === '16:9' ? 16 : 14;
  return Math.max(1, Math.ceil(totalEntries / perPage));
}

export async function renderAttendancePosterCanvas(
  contest: Contest,
  kind: AttendanceListKind,
  entries: ContestRegistration[],
  pageIndex = 0,
  aspect: PosterAspect = '4:5',
): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const meta = ATTENDANCE_META[kind];
  const { w: W, h: H } = POSTER_ASPECT_META[aspect];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const perPage = aspect === '1:1' ? 10 : aspect === '16:9' ? 16 : 14;
  const totalPages = getAttendancePosterPageCount(entries.length, aspect);
  const safePage = Math.max(0, Math.min(totalPages - 1, pageIndex));
  const startIdx = safePage * perPage;
  const pageRows = entries.slice(startIdx, startIdx + perPage);

  // Warm ivory parchment backdrop
  ctx.fillStyle = '#fcf8ee';
  ctx.fillRect(0, 0, W, H);
  const bgGlow = ctx.createRadialGradient(
    W / 2,
    H * 0.52,
    80,
    W / 2,
    H * 0.52,
    Math.max(W, H) * 0.72,
  );
  bgGlow.addColorStop(0, 'rgba(255,255,255,0.92)');
  bgGlow.addColorStop(1, 'rgba(229,215,180,0.40)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

  // Classic frame
  ctx.strokeStyle = meta.borderMain;
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.strokeStyle = meta.trim;
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, W - 68, H - 68);

  const isWide = aspect === '16:9';
  const isSq = aspect === '1:1';
  const headerH = isWide ? 154 : isSq ? 216 : 254;
  const hGrad = ctx.createLinearGradient(0, 0, W, headerH);
  hGrad.addColorStop(0, meta.hStart);
  hGrad.addColorStop(0.5, meta.hMid);
  hGrad.addColorStop(1, meta.hStart);
  ctx.fillStyle = hGrad;
  ctx.fillRect(36, 36, W - 72, headerH);

  ctx.fillStyle = meta.trim;
  ctx.fillRect(36, 36 + headerH, W - 72, 6);

  const dateLabel = formatDhakaDate(contest.startAtMs || Date.now());
  const countLabel = `মোট: ${toBanglaDigits(entries.length)} জন`;

  if (isWide) {
    drawBookStarCrest(ctx, 102, 108, 0.85);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8e6b0';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      totalPages > 1
        ? `প্রজ্ঞাচর্চা  •  ${meta.titleBn} (পৃষ্ঠা ${toBanglaDigits(safePage + 1)}/${toBanglaDigits(totalPages)})`
        : `প্রজ্ঞাচর্চা  •  ${meta.titleBn}`,
      146,
      92,
    );
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 36px "Noto Sans Bengali", sans-serif';
    ctx.fillText(truncateText(ctx, contest.title, 860), 146, 140);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8e6b0';
    ctx.font = '600 20px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`তারিখ: ${dateLabel}`, W - 72, 92);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 23px "Noto Sans Bengali", sans-serif';
    ctx.fillText(countLabel, W - 72, 134);
  } else {
    drawBookStarCrest(ctx, W / 2, isSq ? 78 : 88, isSq ? 0.78 : 0.88);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f6dc8d';
    ctx.font = `700 ${isSq ? 24 : 28}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText('প্রজ্ঞাচর্চা', W / 2, isSq ? 124 : 142);

    // Distinct badge for Registered / Present / Absent
    const bW = isSq ? 420 : 480;
    const bH = isSq ? 42 : 48;
    const bY = isSq ? 136 : 156;
    roundedRect(ctx, W / 2 - bW / 2, bY, bW, bH, bH / 2);
    ctx.fillStyle = meta.badgeBg;
    ctx.fill();
    ctx.fillStyle = meta.badgeText;
    ctx.font = `700 ${isSq ? 21 : 24}px "Noto Sans Bengali", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.titleBn, W / 2, bY + bH / 2 + 1);
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${isSq ? 30 : 35}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText(
      truncateText(ctx, contest.title, W - 150),
      W / 2,
      isSq ? 214 : 244,
    );

    if (!isSq) {
      ctx.fillStyle = '#f8e6b0';
      ctx.font = '600 20px "Noto Sans Bengali", sans-serif';
      ctx.fillText(
        `${dateLabel}   •   ${countLabel}${totalPages > 1 ? `   •   পৃষ্ঠা ${toBanglaDigits(safePage + 1)}/${toBanglaDigits(totalPages)}` : ''}`,
        W / 2,
        276,
      );
    }
  }

  const bodyTop = 36 + headerH + (isWide ? 24 : 30);
  const footerY = H - (isWide ? 82 : isSq ? 96 : 114);

  if (pageRows.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = '700 28px "Noto Sans Bengali", sans-serif';
    ctx.fillText('এই তালিকায় কোনো পরীক্ষার্থী নেই।', W / 2, (bodyTop + footerY) / 2);
  } else if (isWide) {
    // 2-column grid for 16:9 (up to 16 rows/page)
    const colW = (W - 168) / 2;
    [0, 1].forEach((col) => {
      const rows = pageRows.slice(col * 8, col * 8 + 8);
      if (rows.length === 0) return;
      const tx = 68 + col * (colW + 32);
      roundedRect(ctx, tx, bodyTop, colW, 46, 10);
      ctx.fillStyle = meta.borderMain;
      ctx.fill();

      ctx.fillStyle = '#f6dc8d';
      ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('ক্রম', tx + 18, bodyTop + 24);
      ctx.fillText('পরীক্ষার্থীর নাম', tx + 86, bodyTop + 24);
      ctx.textAlign = 'right';
      ctx.fillText('রোল', tx + colW - 18, bodyTop + 24);

      let ry = bodyTop + 54;
      rows.forEach((row, i) => {
        const rh = 55;
        roundedRect(ctx, tx, ry, colW, rh - 6, 9);
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f4efe2';
        ctx.fill();
        ctx.strokeStyle = 'rgba(196,150,53,0.28)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const midY = ry + (rh - 6) / 2 + 1;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#475569';
        ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
        ctx.fillText(toBanglaDigits(startIdx + col * 8 + i + 1), tx + 20, midY);

        ctx.fillStyle = '#0f172a';
        ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
        ctx.fillText(truncateText(ctx, row.fullName, colW - 240), tx + 86, midY);

        ctx.textAlign = 'right';
        ctx.fillStyle = meta.borderMain;
        ctx.font = '700 20px "IBM Plex Mono", "Noto Sans Bengali", monospace';
        ctx.fillText(toBanglaDigits(row.roll), tx + colW - 18, midY);
        ry += rh;
      });
    });
  } else {
    // Clean single-column table for 4:5 and 1:1
    const tableX = 72;
    const tableW = W - 144;
    const rowH = isSq ? 66 : 64;

    roundedRect(ctx, tableX, bodyTop, tableW, 54, 12);
    ctx.fillStyle = meta.borderMain;
    ctx.fill();

    ctx.fillStyle = '#f6dc8d';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('ক্রম', tableX + 26, bodyTop + 28);
    ctx.fillText('পরীক্ষার্থীর নাম', tableX + 112, bodyTop + 28);
    ctx.textAlign = 'center';
    ctx.fillText('রোল', tableX + 700, bodyTop + 28);
    ctx.textAlign = 'right';
    ctx.fillText('অবস্থা', tableX + tableW - 26, bodyTop + 28);

    let ry = bodyTop + 62;
    pageRows.forEach((row, idx) => {
      roundedRect(ctx, tableX, ry, tableW, rowH - 8, 10);
      ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f4efe2';
      ctx.fill();
      ctx.strokeStyle = 'rgba(196,150,53,0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const midY = ry + (rowH - 8) / 2 + 1;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#475569';
      ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
      ctx.fillText(toBanglaDigits(startIdx + idx + 1), tableX + 28, midY);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 23px "Noto Sans Bengali", sans-serif';
      ctx.fillText(truncateText(ctx, row.fullName, 490), tableX + 112, midY);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#1e293b';
      ctx.font = '700 22px "IBM Plex Mono", "Noto Sans Bengali", monospace';
      ctx.fillText(toBanglaDigits(row.roll), tableX + 700, midY);

      // Clean status chip
      const chipLabel =
        kind === 'registered'
          ? row.status === 'approved'
            ? 'অনুমোদিত'
            : row.status === 'rejected'
              ? 'প্রত্যাখ্যাত'
              : 'অপেক্ষমান'
          : meta.statusDefault;
      const chipBg =
        kind === 'registered'
          ? row.status === 'approved'
            ? '#dcfce7'
            : row.status === 'rejected'
              ? '#fee2e2'
              : '#fef3c7'
          : meta.statusBg;
      const chipFg =
        kind === 'registered'
          ? row.status === 'approved'
            ? '#166534'
            : row.status === 'rejected'
              ? '#991b1b'
              : '#92400e'
          : meta.statusColor;

      const chipW = 148;
      const chipH = 36;
      const chipX = tableX + tableW - chipW - 18;
      roundedRect(ctx, chipX, midY - chipH / 2, chipW, chipH, 18);
      ctx.fillStyle = chipBg;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = chipFg;
      ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
      ctx.fillText(chipLabel, chipX + chipW / 2, midY + 1);

      ry += rowH;
    });
  }

  // Footer
  ctx.strokeStyle = 'rgba(196, 150, 53, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, footerY - (isWide ? 36 : 48));
  ctx.lineTo(W - 72, footerY - (isWide ? 36 : 48));
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = meta.borderMain;
  ctx.font = `700 ${isWide ? 18 : 20}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('proggachorcha.github.io/BCS-MCQ-', 76, footerY - (isWide ? 0 : 8));
  if (!isWide) {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      totalPages > 1
        ? `পৃষ্ঠা ${toBanglaDigits(safePage + 1)} / ${toBanglaDigits(totalPages)}  •  ${countLabel}`
        : `${dateLabel}  •  ${countLabel}`,
      76,
      footerY + 24,
    );
  }

  drawProggachorchaSeal(ctx, W / 2, footerY + (isWide ? -4 : 2), isWide ? 32 : isSq ? 42 : 48, meta.borderMain);

  ctx.textAlign = 'right';
  ctx.fillStyle = meta.borderMain;
  ctx.font = `400 ${isWide ? 52 : isSq ? 60 : 68}px "Great Vibes", cursive`;
  ctx.fillText('Nafi', W - 80, footerY + (isWide ? 4 : 0));
  if (!isWide) {
    ctx.fillStyle = '#475569';
    ctx.font = '600 17px "Noto Sans Bengali", sans-serif';
    ctx.fillText('প্রধান সমন্বয়ক, প্রজ্ঞাচর্চা', W - 80, footerY + 26);
  }

  return canvas;
}

export async function downloadAttendancePosterPng(
  contest: Contest,
  kind: AttendanceListKind,
  entries: ContestRegistration[],
  pageIndex = 0,
  aspect: PosterAspect = '4:5',
): Promise<void> {
  const canvas = await renderAttendancePosterCanvas(contest, kind, entries, pageIndex, aspect);
  const blob = await canvasToPngBlob(canvas);
  const totalPages = getAttendancePosterPageCount(entries.length, aspect);
  const suffix = totalPages > 1 ? `-Page${pageIndex + 1}` : '';
  triggerBlobDownload(
    blob,
    `${ATTENDANCE_META[kind].fileSlug}-${contest.id.slice(-5)}-${POSTER_ASPECT_META[aspect].suffix}${suffix}.png`,
  );
}

export async function downloadAllAttendancePostersZip(
  contest: Contest,
  kind: AttendanceListKind,
  entries: ContestRegistration[],
  aspect: PosterAspect = '4:5',
): Promise<void> {
  const total = getAttendancePosterPageCount(entries.length, aspect);
  const slug = ATTENDANCE_META[kind].fileSlug;
  const zip = new JSZip();
  for (let i = 0; i < total; i++) {
    const canvas = await renderAttendancePosterCanvas(contest, kind, entries, i, aspect);
    const blob = await canvasToPngBlob(canvas);
    zip.file(`${slug}_${POSTER_ASPECT_META[aspect].suffix}_Page_${i + 1}.png`, blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(
    zipBlob,
    `${slug}-${contest.id.slice(-5)}-${POSTER_ASPECT_META[aspect].suffix}.zip`,
  );
}

// =========================================================================
// Feature 5: Personal Scorecard Poster (Facebook-ready individual result card)
// =========================================================================

export async function renderPersonalScorecardCanvas(
  contest: Contest,
  entry: ContestResultEntry,
  totalParticipants = 0,
  aspect: PosterAspect = '4:5',
): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const { w: W, h: H } = POSTER_ASPECT_META[aspect];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const isWide = aspect === '16:9';
  const isSq = aspect === '1:1';
  const totalQ = Math.max(1, entry.correct + entry.wrong + entry.skipped);
  const accuracyPct = Math.max(
    0,
    Math.min(100, Math.round((entry.correct / totalQ) * 100)),
  );
  const pubDate = formatDhakaDate(
    contest.resultsPublishedAtMs || contest.resultAtMs || Date.now(),
  );

  const verifyUrl = buildCertificateVerifyUrl(contest.id, entry.roll);
  const qrCanvas = document.createElement('canvas');
  const qrSize = isWide ? 116 : isSq ? 102 : 114;
  await QRCode.toCanvas(qrCanvas, verifyUrl, {
    width: qrSize,
    margin: 1,
    color: { dark: '#053b2c', light: '#ffffff' },
  });

  // Emerald & Gold spotlight backdrop
  drawEmeraldPosterBase(ctx, W, H, isWide ? 420 : W / 2, isWide ? H / 2 : H * 0.34);

  const statItems = [
    { label: 'সঠিক উত্তর', val: toBanglaDigits(entry.correct), fg: '#15803d', bg: '#ecfdf5', bd: '#86efac' },
    { label: 'ভুল উত্তর', val: toBanglaDigits(entry.wrong), fg: '#b91c1c', bg: '#fef2f2', bd: '#fca5a5' },
    { label: 'উত্তর বাদ', val: toBanglaDigits(entry.skipped), fg: '#92400e', bg: '#fffbeb', bd: '#fcd34d' },
    { label: 'নির্ভুলতা', val: `${toBanglaDigits(accuracyPct)}%`, fg: '#065f46', bg: '#e6f4ee', bd: '#6ee7b7' },
  ];

  const rankText = formatPositionBn(entry.rank);
  const scoreText = `${formatScoreBn(entry.score)} / ${formatScoreBn(entry.fullMarks)}`;
  const totalLabel =
    totalParticipants > 0
      ? `মোট ${toBanglaDigits(totalParticipants)} জনের মধ্যে`
      : 'প্রতিযোগিতার ফলাফল';

  if (isWide) {
    // -------------------------------------------------------------------
    // 16:9 LANDSCAPE SCORECARD (1600 x 900)
    // -------------------------------------------------------------------
    drawBookStarCrest(ctx, 120, 114, 0.98);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f6dc8d';
    ctx.font = '700 36px "Noto Sans Bengali", sans-serif';
    ctx.fillText('প্রজ্ঞাচর্চা', 164, 120);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '600 14px "Cinzel", Georgia, serif';
    ctx.fillText('PROGGACHORCHA  ·  OFFICIAL SCORECARD', 164, 146);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 36px "Noto Sans Bengali", sans-serif';
    const wideTitleLines = wrapLines(ctx, contest.title, 690, 2);
    wideTitleLines.forEach((ln, li) => {
      ctx.fillText(ln, 90, 212 + li * 46);
    });

    const pubY = wideTitleLines.length > 1 ? 308 : 268;
    ctx.fillStyle = '#f6dc8d';
    ctx.font = '600 20px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`প্রকাশের তারিখ: ${pubDate}`, 90, pubY);

    // Candidate Identity Box
    const idBoxY = pubY + 30;
    roundedRect(ctx, 90, idBoxY, 690, 214, 22);
    ctx.fillStyle = '#fcf8ee';
    ctx.fill();
    ctx.strokeStyle = '#d9ac4b';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = '#064e3b';
    ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
    ctx.fillText('পরীক্ষার্থীর নাম ও রোল', 124, idBoxY + 42);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 40px "Noto Sans Bengali", sans-serif';
    ctx.fillText(truncateText(ctx, entry.fullName, 610), 124, idBoxY + 100);

    ctx.fillStyle = '#475569';
    ctx.font = '700 24px "IBM Plex Mono", "Noto Sans Bengali", monospace';
    ctx.fillText(
      `রোল: ${toBanglaDigits(entry.roll)}   •   সেট: ${entry.setCode}`,
      124,
      idBoxY + 148,
    );
    ctx.fillStyle = '#8a5b08';
    ctx.font = '600 17px "IBM Plex Mono", sans-serif';
    ctx.fillText(`Serial: ${entry.certSerial}`, 124, idBoxY + 188);

    // Footer Left Seal + Nafi Signature (clearly clear of bottom-left corner accent)
    const sigY = Math.max(idBoxY + 290, 684);
    drawProggachorchaSeal(ctx, 144, sigY, 50, '#f2d37c');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8e6b0';
    ctx.font = '400 62px "Great Vibes", cursive';
    ctx.fillText('Nafi', 222, sigY + 6);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = '600 17px "Noto Sans Bengali", sans-serif';
    ctx.fillText('প্রধান সমন্বয়ক, প্রজ্ঞাচর্চা', 222, sigY + 36);

    ctx.fillStyle = 'rgba(246,220,141,0.85)';
    ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('proggachorcha.github.io/BCS-MCQ-', 136, H - 64);

    // Right Panel: Giant Rank + Score + 2x2 Stats + QR (vertically balanced inside border)
    const rx = 836;
    const rW = W - rx - 76;

    roundedRect(ctx, rx, 102, rW, 236, 24);
    const rankGrad = ctx.createLinearGradient(rx, 102, rx + rW, 338);
    rankGrad.addColorStop(0, '#c89427');
    rankGrad.addColorStop(0.5, '#f6dc8d');
    rankGrad.addColorStop(1, '#c89427');
    ctx.fillStyle = rankGrad;
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#241904';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(totalLabel, rx + rW / 2, 148);
    ctx.font = '700 62px "Noto Sans Bengali", sans-serif';
    ctx.fillText(rankText, rx + rW / 2, 228);

    roundedRect(ctx, rx + 96, 254, rW - 192, 60, 30);
    ctx.fillStyle = '#043225';
    ctx.fill();
    ctx.fillStyle = '#f8e6b0';
    ctx.textBaseline = 'middle';
    ctx.font = '700 28px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`প্রাপ্ত নম্বর: ${scoreText}`, rx + rW / 2, 285);
    ctx.textBaseline = 'alphabetic';

    // 2x2 Stat Tiles
    const gap = 18;
    const cW = (rW - gap) / 2;
    const cH = 120;
    statItems.forEach((st, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = rx + col * (cW + gap);
      const cy = 362 + row * (cH + gap);

      roundedRect(ctx, cx, cy, cW, cH, 16);
      ctx.fillStyle = st.bg;
      ctx.fill();
      ctx.strokeStyle = st.bd;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = st.fg;
      ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
      ctx.fillText(st.label, cx + cW / 2, cy + 44);
      ctx.font = '700 34px "Noto Sans Bengali", sans-serif';
      ctx.fillText(st.val, cx + cW / 2, cy + 92);
    });

    // Bottom QR strip on Right
    const qy = 642;
    roundedRect(ctx, rx, qy, rW, 148, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242,211,124,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    roundedRect(ctx, rx + 18, qy + 16, qrSize + 8, qrSize + 8, 10);
    ctx.fill();
    ctx.drawImage(qrCanvas, rx + 22, qy + 20, qrSize, qrSize);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f6dc8d';
    ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
    ctx.fillText('QR যাচাইকৃত ফলাফল কার্ড', rx + qrSize + 44, qy + 58);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 18px "Noto Sans Bengali", sans-serif';
    ctx.fillText('স্ক্যান করে অনলাইন যাচাই করুন', rx + qrSize + 44, qy + 92);
    ctx.fillStyle = 'rgba(246,220,141,0.78)';
    ctx.font = '500 15px "IBM Plex Mono", sans-serif';
    ctx.fillText(truncateText(ctx, `Serial: ${entry.certSerial}`, rW - qrSize - 68), rx + qrSize + 44, qy + 122);

    return canvas;
  }

  // ---------------------------------------------------------------------
  // 4:5 FEED (1200 x 1500) & 1:1 SQUARE (1200 x 1200) SCORECARD
  // ---------------------------------------------------------------------
  drawBookStarCrest(ctx, W / 2, isSq ? 82 : 104, isSq ? 0.95 : 1.15);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f6dc8d';
  ctx.font = `700 ${isSq ? 32 : 38}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText('প্রজ্ঞাচর্চা  •  ব্যক্তিগত স্কোরকার্ড', W / 2, isSq ? 140 : 176);

  ctx.fillStyle = '#ffffff';
  let tSize = isSq ? 33 : 40;
  ctx.font = `700 ${tSize}px "Noto Sans Bengali", serif`;
  let tLines = wrapLines(ctx, contest.title, W - 180, 2);
  if (tLines.length > 1 && isSq) {
    tSize = 28;
    ctx.font = `700 ${tSize}px "Noto Sans Bengali", serif`;
    tLines = wrapLines(ctx, contest.title, W - 180, 2);
  }
  let ty = isSq ? 190 : 240;
  tLines.forEach((ln) => {
    ctx.fillText(ln, W / 2, ty);
    ty += tSize + 10;
  });

  // Main Ivory Scorecard Panel — tight, symmetrical top/bottom internal padding & centered between title and footer
  const footerY = H - (isSq ? 156 : 182);
  const cardX = 80;
  const cardW = W - 160;
  const cardH = isSq ? 604 : 760;
  const topFloor = ty + (isSq ? 10 : 16);
  const bottomCeil = footerY - (isSq ? 24 : 34);
  const cardY = Math.max(topFloor, Math.round((topFloor + bottomCeil - cardH) / 2));

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  roundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = '#fcf8ee';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#d9ac4b';
  ctx.lineWidth = 4;
  roundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.stroke();

  // Rank Banner Ribbon inside Scorecard
  const ribW = isSq ? 420 : 480;
  const ribH = isSq ? 102 : 128;
  const ribX = W / 2 - ribW / 2;
  const ribY = cardY + (isSq ? 32 : 40);
  roundedRect(ctx, ribX, ribY, ribW, ribH, 22);
  const ribGrad = ctx.createLinearGradient(ribX, ribY, ribX + ribW, ribY + ribH);
  ribGrad.addColorStop(0, '#c89427');
  ribGrad.addColorStop(0.5, '#f6dc8d');
  ribGrad.addColorStop(1, '#c89427');
  ctx.fillStyle = ribGrad;
  ctx.fill();
  ctx.strokeStyle = '#8a5b08';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#241904';
  ctx.font = `700 ${isSq ? 18 : 21}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText(totalLabel, W / 2, ribY + (isSq ? 30 : 38));
  ctx.font = `700 ${isSq ? 46 : 56}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText(rankText, W / 2, ribY + (isSq ? 80 : 100));

  // Candidate Full Name + Roll + Set Code
  const nameY = ribY + ribH + (isSq ? 48 : 60);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${isSq ? 35 : 42}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText(truncateText(ctx, entry.fullName, cardW - 96), W / 2, nameY);

  ctx.fillStyle = '#475569';
  ctx.font = `700 ${isSq ? 21 : 23}px "IBM Plex Mono", "Noto Sans Bengali", monospace`;
  ctx.fillText(
    `স্থায়ী রোল: ${toBanglaDigits(entry.roll)}   •   সেট কোড: ${entry.setCode}`,
    W / 2,
    nameY + (isSq ? 34 : 42),
  );

  // Big Score Pill
  const spW = isSq ? 460 : 520;
  const spH = isSq ? 62 : 76;
  const spY = nameY + (isSq ? 54 : 68);
  roundedRect(ctx, W / 2 - spW / 2, spY, spW, spH, spH / 2);
  ctx.fillStyle = '#043225';
  ctx.fill();
  ctx.strokeStyle = '#d9ac4b';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#f8e6b0';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${isSq ? 28 : 33}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText(`প্রাপ্ত নম্বর: ${scoreText}`, W / 2, spY + spH / 2 + 1);
  ctx.textBaseline = 'alphabetic';

  // 4-Stat Grid (2x2 with symmetric 40px/32px bottom clearance matching top padding)
  const gridY = spY + spH + (isSq ? 26 : 36);
  const gridPad = 48;
  const gap = isSq ? 16 : 22;
  const boxW = (cardW - gridPad * 2 - gap) / 2;
  const boxH = isSq ? 102 : 126;

  statItems.forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = cardX + gridPad + col * (boxW + gap);
    const by = gridY + row * (boxH + gap);

    roundedRect(ctx, bx, by, boxW, boxH, 16);
    ctx.fillStyle = st.bg;
    ctx.fill();
    ctx.strokeStyle = st.bd;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = st.fg;
    ctx.font = `700 ${isSq ? 19 : 22}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText(st.label, bx + boxW / 2, by + (isSq ? 38 : 44));
    ctx.font = `700 ${isSq ? 32 : 39}px "Noto Sans Bengali", sans-serif`;
    ctx.fillText(st.val, bx + boxW / 2, by + (isSq ? 80 : 98));
  });

  // Footer below Scorecard — QR + Metadata on left, Seal centered between metadata & signature, Nafi on right
  const qrBox = qrSize + 8;
  const qrTop = footerY;
  ctx.fillStyle = '#ffffff';
  roundedRect(ctx, 88, qrTop, qrBox, qrBox, 10);
  ctx.fill();
  ctx.drawImage(qrCanvas, 92, qrTop + 4, qrSize, qrSize);

  const metaX = 88 + qrBox + 22;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f6dc8d';
  ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
  ctx.fillText(`তারিখ: ${pubDate}`, metaX, qrTop + 34);
  ctx.fillStyle = 'rgba(255,255,255,0.84)';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('proggachorcha.github.io/BCS-MCQ-', metaX, qrTop + 64);
  ctx.fillStyle = 'rgba(246,220,141,0.78)';
  ctx.font = '500 15px "IBM Plex Mono", sans-serif';
  ctx.fillText(truncateText(ctx, `Serial: ${entry.certSerial}`, 300), metaX, qrTop + 92);

  const sealCenterY = qrTop + qrBox / 2;
  drawProggachorchaSeal(ctx, 704, sealCenterY, isSq ? 42 : 48, '#f2d37c');

  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8e6b0';
  ctx.font = `400 ${isSq ? 58 : 66}px "Great Vibes", cursive`;
  ctx.fillText('Nafi', W - 92, sealCenterY + 6);
  ctx.fillStyle = 'rgba(255,255,255,0.84)';
  ctx.font = '600 16px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রধান সমন্বয়ক, প্রজ্ঞাচর্চা', W - 92, sealCenterY + 34);

  return canvas;
}

export async function downloadPersonalScorecardPng(
  contest: Contest,
  entry: ContestResultEntry,
  totalParticipants = 0,
  aspect: PosterAspect = '4:5',
): Promise<void> {
  const canvas = await renderPersonalScorecardCanvas(
    contest,
    entry,
    totalParticipants,
    aspect,
  );
  const blob = await canvasToPngBlob(canvas);
  triggerBlobDownload(
    blob,
    `Scorecard-${entry.roll}-${contest.id.slice(-5)}-${POSTER_ASPECT_META[aspect].suffix}.png`,
  );
}

