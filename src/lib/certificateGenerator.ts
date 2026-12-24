import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { Contest, ContestResultEntry } from '../types';
import {
  ensureAppFontsLoaded,
  formatDhakaDate,
  formatPositionBn,
  formatScoreBn,
  PUBLIC_SITE_URL,
  toBanglaDigits,
  triggerBlobDownload,
} from './bangladesh';
import { canvasToPngBlob, drawProggachorchaSeal } from './printAssets';

interface CertTheme {
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  primary: string;
  secondary: string;
  accent: string;
  bandBg: string;
  bandBorder: string;
  ribbonBg: string;
  badgeText: string;
  headingBn: string;
  rankTagBn: string;
}

function getCertificateTheme(rank: number): CertTheme {
  if (rank === 1) {
    return {
      bgStart: '#fffdf4',
      bgMid: '#ffffff',
      bgEnd: '#f9ebc0',
      primary: '#6e4704',
      secondary: '#96650d',
      accent: '#c8921e',
      bandBg: '#fdf6df',
      bandBorder: '#d2a238',
      ribbonBg: '#8c5c09',
      badgeText: 'FIRST PLACE • GOLD HONOUR',
      headingBn: 'শ্রেষ্ঠত্ব ও সাফল্য সনদপত্র',
      rankTagBn: '১ম স্থান',
    };
  }
  if (rank === 2) {
    return {
      bgStart: '#f8fafc',
      bgMid: '#ffffff',
      bgEnd: '#e2e8f0',
      primary: '#1e293b',
      secondary: '#475569',
      accent: '#64748b',
      bandBg: '#f1f5f9',
      bandBorder: '#94a3b8',
      ribbonBg: '#334155',
      badgeText: 'SECOND PLACE • SILVER HONOUR',
      headingBn: 'সাফল্য ও সম্মাননা সনদপত্র',
      rankTagBn: '২য় স্থান',
    };
  }
  if (rank === 3) {
    return {
      bgStart: '#fdf8f3',
      bgMid: '#ffffff',
      bgEnd: '#f0d8c2',
      primary: '#5c2d10',
      secondary: '#85461e',
      accent: '#b46936',
      bandBg: '#faf0e6',
      bandBorder: '#c47c48',
      ribbonBg: '#7a3f1a',
      badgeText: 'THIRD PLACE • BRONZE HONOUR',
      headingBn: 'কৃতিত্ব ও সম্মাননা সনদপত্র',
      rankTagBn: '৩য় স্থান',
    };
  }
  return {
    bgStart: '#f4faf7',
    bgMid: '#ffffff',
    bgEnd: '#dff0e8',
    primary: '#054434',
    secondary: '#066149',
    accent: '#b07d22',
    bandBg: '#edf6f2',
    bandBorder: '#0b7054',
    ribbonBg: '#064e3b',
    badgeText: 'CERTIFICATE OF PARTICIPATION',
    headingBn: 'অংশগ্রহণ সনদপত্র',
    rankTagBn: 'সম্মানিত অংশগ্রহণকারী',
  };
}

function drawRoyalCorner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
  primary: string,
  accent: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);

  // Outer bracket
  ctx.strokeStyle = primary;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 155);
  ctx.lineTo(0, 18);
  ctx.quadraticCurveTo(0, 0, 18, 0);
  ctx.lineTo(155, 0);
  ctx.stroke();

  // Inner ornamental curl
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(22, 128);
  ctx.lineTo(22, 34);
  ctx.quadraticCurveTo(22, 22, 34, 22);
  ctx.lineTo(128, 22);
  ctx.stroke();

  // Corner rosette diamond
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(46, 22);
  ctx.lineTo(58, 34);
  ctx.lineTo(46, 46);
  ctx.lineTo(34, 34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = primary;
  ctx.beginPath();
  ctx.arc(46, 34, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Side accent dots
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(105, 22, 5, 0, Math.PI * 2);
  ctx.arc(22, 105, 5, 0, Math.PI * 2);
  ctx.fill();

  // Decorative diagonal corner triangle
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(92, 0);
  ctx.lineTo(0, 92);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

export function buildCertificateVerifyUrl(contestId: string, roll: string): string {
  return `${PUBLIC_SITE_URL}?verify=${encodeURIComponent(`${contestId}-${roll}`)}`;
}

/**
 * Renders a stylish, high-resolution A4 landscape PNG certificate (2339 x 1654 px)
 * with bold, legible, professional typography sized cleanly for mobile and print.
 * Uses existing app fonts everywhere, and Great Vibes ONLY for the "Nafi" signature.
 */
export async function renderCertificateCanvas(
  contest: Contest,
  entry: ContestResultEntry,
): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const W = 2339;
  const H = 1654;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const theme = getCertificateTheme(entry.rank);

  // Rich parchment gradient background
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, theme.bgStart);
  grad.addColorStop(0.5, theme.bgMid);
  grad.addColorStop(1, theme.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle corner radial glow
  const glow = ctx.createRadialGradient(W / 2, H * 0.42, 120, W / 2, H * 0.42, 1080);
  glow.addColorStop(0, 'rgba(255,255,255,0.65)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Subtle ornamental side-stripes (top-left & bottom-right)
  ctx.save();
  ctx.fillStyle = theme.primary;
  ctx.globalAlpha = 0.08;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(420, 0);
  ctx.lineTo(0, 420);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, H);
  ctx.lineTo(W - 420, H);
  ctx.lineTo(W, H - 420);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Background guilloché watermark rings
  ctx.save();
  ctx.strokeStyle = theme.accent;
  ctx.globalAlpha = 0.06;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.5, 440, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.5, 390, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Triple Classic Ornamental Frame
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 14;
  ctx.strokeRect(46, 46, W - 92, H - 92);

  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 5;
  ctx.strokeRect(74, 74, W - 148, H - 148);

  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 2;
  ctx.strokeRect(94, 94, W - 188, H - 188);

  // Four Royal Corners
  drawRoyalCorner(ctx, 102, 102, 1, 1, theme.primary, theme.accent);
  drawRoyalCorner(ctx, W - 102, 102, -1, 1, theme.primary, theme.accent);
  drawRoyalCorner(ctx, 102, H - 102, 1, -1, theme.primary, theme.accent);
  drawRoyalCorner(ctx, W - 102, H - 102, -1, -1, theme.primary, theme.accent);

  // Top Metadata Row (Larger, crisp, high contrast)
  ctx.fillStyle = '#334155';
  ctx.font = '600 28px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Serial: ${entry.certSerial}`, 165, 168);

  ctx.textAlign = 'right';
  ctx.font = '700 29px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    `তারিখ: ${formatDhakaDate(contest.resultsPublishedAtMs || contest.resultAtMs || Date.now())}`,
    W - 165,
    168,
  );

  // Institution Brand Header
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.primary;
  ctx.font = '700 88px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W / 2, 290);

  ctx.fillStyle = theme.secondary;
  ctx.font = '700 27px "Cinzel", Georgia, serif';
  ctx.fillText('PROGGACHORCHA  •  ONLINE COMPETITIVE EXAMINATION', W / 2, 342);

  // Rank Honour Ribbon Banner
  const bw = 780;
  const bh = 72;
  drawRoundedRect(ctx, W / 2 - bw / 2, 376, bw, bh, 36);
  ctx.fillStyle = theme.ribbonBg;
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
  ctx.fillText(theme.badgeText, W / 2, 422);

  // Main Certificate Heading
  ctx.fillStyle = theme.primary;
  ctx.font = '700 68px "Noto Sans Bengali", sans-serif';
  ctx.fillText(theme.headingBn, W / 2, 534);

  // Small ornamental rule below heading
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 310, 560);
  ctx.lineTo(W / 2 + 310, 560);
  ctx.stroke();

  // Formal Intro
  ctx.fillStyle = '#334155';
  ctx.font = '600 36px "Noto Sans Bengali", sans-serif';
  ctx.fillText('এই মর্মে প্রত্যয়ন করা যাচ্ছে যে,', W / 2, 628);

  // Recipient Name (Auto-sized boldly so it never overflows)
  let nameFontSize = 86;
  ctx.font = `700 ${nameFontSize}px "Noto Sans Bengali", "Cormorant Garamond", serif`;
  while (ctx.measureText(entry.fullName).width > W - 460 && nameFontSize > 48) {
    nameFontSize -= 4;
    ctx.font = `700 ${nameFontSize}px "Noto Sans Bengali", "Cormorant Garamond", serif`;
  }
  ctx.fillStyle = '#0f172a';
  ctx.fillText(entry.fullName, W / 2, 738);

  // Elegant underline under Recipient Name
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 480, 766);
  ctx.lineTo(W / 2 + 480, 766);
  ctx.stroke();

  // Roll & Set Code line (clear, large)
  ctx.fillStyle = theme.secondary;
  ctx.font = '700 34px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    `রোল নম্বর: ${toBanglaDigits(entry.roll)}    |    সেট কোড: ${entry.setCode}`,
    W / 2,
    822,
  );

  // Contest Name (Wrapped cleanly so long names look crisp & centered)
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 37px "Noto Sans Bengali", sans-serif';
  const bodyLines = wrapLines(
    ctx,
    `তিনি প্রজ্ঞাচর্চা কর্তৃক আয়োজিত “${contest.title}” প্রতিযোগিতায় অংশগ্রহণ করে`,
    W - 420,
  ).slice(0, 2);
  let yCursor = 888;
  bodyLines.forEach((ln) => {
    ctx.fillText(ln, W / 2, yCursor);
    yCursor += 50;
  });

  // Framed Highlight Band for Position & Score
  const bandW = 1520;
  const bandH = 86;
  const bandY = yCursor + 6;
  drawRoundedRect(ctx, W / 2 - bandW / 2, bandY, bandW, bandH, 18);
  ctx.fillStyle = theme.bandBg;
  ctx.fill();
  ctx.strokeStyle = theme.bandBorder;
  ctx.lineWidth = 3;
  ctx.stroke();

  const posText =
    entry.rank <= 3
      ? `${formatPositionBn(entry.rank)} অর্জন করেছেন`
      : `মেধাক্রম ${toBanglaDigits(entry.rank)} অর্জন করেছেন`;

  ctx.fillStyle = theme.primary;
  ctx.font = '700 40px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    `প্রাপ্ত নম্বর: ${formatScoreBn(entry.score)} / ${formatScoreBn(entry.fullMarks)}   •   ${posText}`,
    W / 2,
    bandY + 56,
  );

  // Closing blessing
  ctx.fillStyle = '#334155';
  ctx.font = '500 32px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    'আমরা তাঁর উত্তরোত্তর সাফল্য ও উজ্জ্বল ভবিষ্যৎ কামনা করি।',
    W / 2,
    bandY + 138,
  );

  // Bottom Row: QR Verification (Left), Original Seal (Center), "Nafi" Great Vibes Signature (Right)
  const bottomY = 1296;

  // 1. Left: QR Verification Code
  const verifyUrl = buildCertificateVerifyUrl(contest.id, entry.roll);
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, verifyUrl, {
    width: 214,
    margin: 1,
    color: { dark: '#11221c', light: '#ffffff' },
  });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(218, bottomY - 122, 232, 232);
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(218, bottomY - 122, 232, 232);
  ctx.drawImage(qrCanvas, 227, bottomY - 113, 214, 214);

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.primary;
  ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
  ctx.fillText('QR স্ক্যান করে যাচাই করুন', 334, bottomY + 148);
  ctx.fillStyle = '#475569';
  ctx.font = '600 21px "IBM Plex Mono", monospace';
  ctx.fillText(entry.certSerial, 334, bottomY + 180);

  // 2. Center: Official Seal
  drawProggachorchaSeal(ctx, W / 2, bottomY - 6, 132, theme.primary);

  // 3. Right: "Nafi" signature strictly in Great Vibes
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = '400 148px "Great Vibes", cursive';
  ctx.fillText('Nafi', W - 380, bottomY + 26);

  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(W - 600, bottomY + 56);
  ctx.lineTo(W - 160, bottomY + 56);
  ctx.stroke();

  ctx.fillStyle = theme.primary;
  ctx.font = '700 31px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রতিষ্ঠাতা ও প্রধান সমন্বয়ক', W - 380, bottomY + 102);
  ctx.fillStyle = '#475569';
  ctx.font = '700 27px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W - 380, bottomY + 140);

  // Bottom verification domain line
  ctx.fillStyle = '#475569';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Verified at: proggachorcha.github.io/BCS-MCQ-', W / 2, H - 124);

  return canvas;
}

export async function downloadCertificatePng(
  contest: Contest,
  entry: ContestResultEntry,
): Promise<void> {
  const canvas = await renderCertificateCanvas(contest, entry);
  const blob = await canvasToPngBlob(canvas);
  triggerBlobDownload(blob, `Certificate-${entry.roll}-${contest.id.slice(-5)}.png`);
}

export async function downloadCertificatePdf(
  contest: Contest,
  entry: ContestResultEntry,
): Promise<void> {
  const canvas = await renderCertificateCanvas(contest, entry);
  const imgData = canvas.toDataURL('image/jpeg', 0.92);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  doc.addImage(imgData, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
  triggerBlobDownload(
    doc.output('blob'),
    `Certificate-${entry.roll}-${contest.id.slice(-5)}.pdf`,
  );
}

export async function downloadAllCertificatesZip(
  contest: Contest,
  entries: ContestResultEntry[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const zip = new JSZip();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const canvas = await renderCertificateCanvas(contest, entry);
    const blob = await canvasToPngBlob(canvas);
    zip.file(
      `Rank_${String(entry.rank).padStart(3, '0')}_${entry.roll}_${entry.fullName.replace(/[^a-zA-Z0-9\u0980-\u09FF]+/g, '_')}.png`,
      blob,
    );
    onProgress?.(i + 1, entries.length);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `Certificates-${contest.title.slice(0, 24)}.zip`);
}
