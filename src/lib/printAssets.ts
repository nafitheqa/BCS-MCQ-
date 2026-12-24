import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import type {
  Contest,
  ContestAnswerKeyItem,
  ContestAttempt,
  ContestQuestionFull,
  ContestResultEntry,
} from '../types';
import {
  BN_OPTION_LABELS,
  buildContestLayout,
  ensureAppFontsLoaded,
  formatDhakaDateCompact,
  formatDhakaDateTime,
  formatScoreBn,
  toBanglaDigits,
  triggerBlobDownload,
} from './bangladesh';

/**
 * Draws an original, dignified round seal for প্রজ্ঞাচর্চা.
 * Does NOT copy any other institution's name, logo, or seal.
 */
export function drawProggachorchaSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color = '#064e3b',
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  // Outer double ring
  ctx.lineWidth = Math.max(2, radius * 0.055);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = Math.max(1.2, radius * 0.024);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.87, 0, Math.PI * 2);
  ctx.stroke();

  // Inner ring
  ctx.lineWidth = Math.max(1.2, radius * 0.028);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.52, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle decorative dots around ring
  for (let i = 0; i < 16; i++) {
    const ang = (i * Math.PI * 2) / 16;
    const dx = Math.cos(ang) * radius * 0.935;
    const dy = Math.sin(ang) * radius * 0.935;
    ctx.beginPath();
    ctx.arc(dx, dy, Math.max(1, radius * 0.022), 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized open book / nib motif inside center
  ctx.lineWidth = Math.max(1.5, radius * 0.032);
  ctx.beginPath();
  ctx.moveTo(0, -radius * 0.22);
  ctx.lineTo(-radius * 0.24, -radius * 0.08);
  ctx.lineTo(-radius * 0.24, radius * 0.14);
  ctx.lineTo(0, radius * 0.02);
  ctx.lineTo(radius * 0.24, radius * 0.14);
  ctx.lineTo(radius * 0.24, -radius * 0.08);
  ctx.closePath();
  ctx.stroke();

  // Center text lines
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(radius * 0.19)}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText('প্রজ্ঞাচর্চা', 0, -radius * 0.67);

  ctx.font = `600 ${Math.round(radius * 0.135)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('OFFICIAL SEAL', 0, radius * 0.68);

  ctx.font = `700 ${Math.round(radius * 0.13)}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText('অনলাইন পরীক্ষা', 0, radius * 0.28);

  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = line + ' ' + words[i];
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

export interface OmrRenderOptions {
  contest: Contest;
  attempt: ContestAttempt;
  /** Number of options per question (default 4). */
  optionLists?: string[][];
  /** Only passed when results are published (or admin preview). */
  revealResults: boolean;
  answerKey?: ContestAnswerKeyItem[];
  result?: ContestResultEntry;
}

/**
 * Generates a realistic Bangladeshi A4 portrait OMR sheet PNG
 * with magenta-red print (#c2185b), corner & timing marks, auto-filled
 * 6-digit Roll & Set Code bubbles, 30 or 50 numbered bubble columns,
 * signature lines, and original প্রজ্ঞাচর্চা seal.
 */
export async function renderOmrSheetCanvas(opts: OmrRenderOptions): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const W = 1654; // A4 portrait at 200 DPI
  const H = 2339;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const M = '#c2185b'; // Magenta-red print ink
  const M_SOFT = 'rgba(194, 24, 91, 0.10)';
  const M_LIGHT = 'rgba(194, 24, 91, 0.25)';
  const PEN = '#1f2937'; // Dark graphite/black ballpoint pen fill
  const GREEN = '#15803d';
  const RED = '#b91c1c';

  // Pure white A4 background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Outer registration border
  ctx.strokeStyle = M;
  ctx.lineWidth = 4;
  ctx.strokeRect(58, 58, W - 116, H - 116);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(68, 68, W - 136, H - 136);

  // Four solid corner registration marks (real Bangladeshi OMR style)
  const cm = 36;
  ctx.fillStyle = '#111111';
  ctx.fillRect(32, 32, cm, cm);
  ctx.fillRect(W - 32 - cm, 32, cm, cm);
  ctx.fillRect(32, H - 32 - cm, cm, cm);
  ctx.fillRect(W - 32 - cm, H - 32 - cm, cm, cm);

  // Left-edge optical timing tracks
  for (let y = 180; y < H - 180; y += 56) {
    ctx.fillStyle = '#111111';
    ctx.fillRect(34, y, 22, 10);
    ctx.fillRect(W - 56, y, 22, 10);
  }

  // Header Banner
  ctx.textAlign = 'center';
  ctx.fillStyle = M;
  ctx.font = '700 46px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W / 2, 148);

  ctx.font = '600 26px "Noto Sans Bengali", sans-serif';
  ctx.fillText('বহুনির্বাচনী উত্তরপত্র (OMR SHEET)', W / 2, 192);

  const clipToWidth = (text: string, maxW: number): string => {
    const raw = (text || '').trim();
    if (ctx.measureText(raw).width <= maxW) return raw;
    let s = raw;
    while (s.length > 3 && ctx.measureText(`${s}…`).width > maxW) {
      s = s.slice(0, -1).trimEnd();
    }
    return `${s}…`;
  };

  ctx.font = '700 30px "Noto Sans Bengali", sans-serif';
  ctx.fillStyle = '#111111';
  ctx.fillText(clipToWidth(opts.contest.title, W - 220), W / 2, 238);

  // Decorative divider
  ctx.strokeStyle = M;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(100, 260);
  ctx.lineTo(W - 100, 260);
  ctx.stroke();

  // Top Metadata Grid: Left (Candidate Info + Instructions), Right (Roll + Set Code Bubbles)
  const topY = 285;

  // Left Info Box
  const infoX = 100;
  const infoW = 790;
  ctx.fillStyle = M_SOFT;
  ctx.fillRect(infoX, topY, infoW, 190);
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(infoX, topY, infoW, 190);

  ctx.textAlign = 'left';
  const rows: [string, string][] = [
    ['পরীক্ষার্থীর নাম:', opts.attempt.fullName],
    ['পরীক্ষার নাম:', opts.contest.title],
    ['তারিখ (BST):', formatDhakaDateCompact(opts.contest.startAtMs)],
    ['রোল নম্বর:', toBanglaDigits(opts.attempt.roll) + `   |   সেট কোড: ${opts.attempt.setCode}`],
  ];
  rows.forEach(([label, val], idx) => {
    const ry = topY + 42 + idx * 42;
    ctx.fillStyle = M;
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(label, infoX + 20, ry);
    ctx.fillStyle = '#111111';
    ctx.font = '600 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(clipToWidth(val, infoW - 236), infoX + 215, ry);
    ctx.strokeStyle = M_LIGHT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(infoX + 210, ry + 8);
    ctx.lineTo(infoX + infoW - 18, ry + 8);
    ctx.stroke();
  });

  // Instructions Box below Info
  const instY = topY + 210;
  ctx.strokeStyle = M;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(infoX, instY, infoW, 250);
  ctx.fillStyle = M;
  ctx.fillRect(infoX, instY, infoW, 42);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('পরীক্ষার্থীদের জন্য নির্দেশাবলি', infoX + infoW / 2, instY + 29);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#222222';
  ctx.font = '400 20px "Noto Sans Bengali", sans-serif';
  const instructions = [
    '১. এটি স্বয়ংক্রিয়ভাবে পূরণকৃত ডিজিটাল OMR উত্তরপত্র।',
    '২. প্রতিটি প্রশ্নের জন্য চারটি বৃত্ত (ক, খ, গ, ঘ) থেকে একটি নির্ধারিত।',
    '৩. ভুল উত্তরের জন্য নেগেটিভ মার্কিং প্রযোজ্য (যদি নির্ধারিত থাকে)।',
    '৪. ফলাফল প্রকাশের পর সঠিক উত্তর সবুজ বৃত্তে চিহ্নিত থাকবে।',
    '৫. প্রতিটি প্রশ্নের মান: ' +
      formatScoreBn(opts.contest.marksPerQuestion) +
      '  |  নেগেটিভ মার্ক: ' +
      formatScoreBn(opts.contest.negativeMark),
  ];
  instructions.forEach((line, idx) => {
    ctx.fillText(line, infoX + 20, instY + 80 + idx * 36);
  });

  // Result Score Stamp Box (ONLY when revealResults is true!)
  if (opts.revealResults && opts.result) {
    const sbX = infoX;
    const sbY = instY + 268;
    ctx.fillStyle = '#ecfdf5';
    ctx.fillRect(sbX, sbY, infoW, 88);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(sbX, sbY, infoW, 88);
    ctx.textAlign = 'center';
    ctx.fillStyle = GREEN;
    ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      `প্রাপ্ত নম্বর: ${formatScoreBn(opts.result.score)} / ${formatScoreBn(opts.result.fullMarks)}   •   মেধাক্রম: ${toBanglaDigits(opts.result.rank)}`,
      sbX + infoW / 2,
      sbY + 36,
    );
    ctx.fillStyle = '#111111';
    ctx.font = '600 21px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      `সঠিক: ${toBanglaDigits(opts.result.correct)}   |   ভুল: ${toBanglaDigits(opts.result.wrong)}   |   অনুত্তরিত: ${toBanglaDigits(opts.result.skipped)}`,
      sbX + infoW / 2,
      sbY + 70,
    );
  }

  // Right Box: Auto-filled 6-Digit Roll Grid
  const rollX = 918;
  const rollW = 450;
  const rollH = 550;
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(rollX, topY, rollW, rollH);
  ctx.fillStyle = M;
  ctx.fillRect(rollX, topY, rollW, 44);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
  ctx.fillText('রোল নম্বর (ROLL NUMBER)', rollX + rollW / 2, topY + 30);

  const rollDigits = opts.attempt.roll.padStart(6, '0').slice(0, 6).split('');
  const colW = rollW / 6;
  for (let c = 0; c < 6; c++) {
    const cx = rollX + c * colW + colW / 2;
    // Top digit box
    ctx.strokeStyle = M;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(rollX + c * colW + 8, topY + 56, colW - 16, 48);
    ctx.fillStyle = '#111111';
    ctx.font = '700 28px "IBM Plex Mono", monospace';
    ctx.fillText(rollDigits[c], cx, topY + 90);

    // 0..9 bubbles (centered vertically in space below digit box)
    const target = Number(rollDigits[c]);
    for (let d = 0; d <= 9; d++) {
      const cy = topY + 140 + d * 41;
      const r = 15.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (d === target) {
        ctx.fillStyle = PEN;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      } else {
        ctx.strokeStyle = M;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = M;
      }
      ctx.font = '600 18px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(d), cx, cy + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }

  // Far-Right Box: Set Code Bubbles (ক/খ/গ/ঘ)
  const setX = 1390;
  const setW = 164;
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(setX, topY, setW, 330);
  ctx.fillStyle = M;
  ctx.fillRect(setX, topY, setW, 44);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
  ctx.fillText('সেট কোড', setX + setW / 2, topY + 30);

  // Set code box
  ctx.strokeStyle = M;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(setX + 32, topY + 58, setW - 64, 48);
  ctx.fillStyle = '#111111';
  ctx.font = '700 28px "Noto Sans Bengali", sans-serif';
  ctx.fillText(opts.attempt.setCode, setX + setW / 2, topY + 92);

  (['ক', 'খ', 'গ', 'ঘ'] as const).forEach((code, idx) => {
    const cy = topY + 148 + idx * 46;
    const cx = setX + setW / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    if (opts.attempt.setCode === code) {
      ctx.fillStyle = PEN;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
    } else {
      ctx.strokeStyle = M;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = M;
    }
    ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
  });

  // Mini seal placed below set code box
  drawProggachorchaSeal(ctx, setX + setW / 2, topY + 448, 72, M);

  // Section header for Answer Bubbles
  const gridTop = 875;
  ctx.fillStyle = M;
  ctx.fillRect(100, gridTop, W - 200, 44);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '700 24px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    `বহুনির্বাচনী উত্তর বৃত্ত (${toBanglaDigits(opts.contest.questionCount)}টি প্রশ্ন)`,
    W / 2,
    gridTop + 30,
  );

  // Build deterministic mapping matching the user's exam shuffle
  const totalQ = opts.contest.questionCount;
  const dummyLists =
    opts.optionLists && opts.optionLists.length === totalQ
      ? opts.optionLists
      : Array.from({ length: totalQ }, () => ['', '', '', '']);
  const layout = buildContestLayout(opts.contest.id, opts.attempt.uid, dummyLists);
  const ansMap = new Map<number, number>();
  if (opts.revealResults && opts.answerKey) {
    opts.answerKey.forEach((k) => ansMap.set(k.idx, k.ans));
  }

  // Draw 2 columns for 30Q (15 each), 3 columns for 50Q (17, 17, 16)
  const numCols = totalQ === 50 ? 3 : 2;
  const perCol = Math.ceil(totalQ / numCols);
  const areaX = 100;
  const areaW = W - 200;
  const gap = 28;
  const panelW = (areaW - gap * (numCols - 1)) / numCols;
  const panelY = gridTop + 58;
  const rowH = totalQ === 50 ? 58 : 66;
  const panelH = perCol * rowH + 26;

  for (let col = 0; col < numCols; col++) {
    const px = areaX + col * (panelW + gap);
    ctx.strokeStyle = M;
    ctx.lineWidth = 2;
    ctx.strokeRect(px, panelY, panelW, panelH);

    // Subtle alternating shading & rows
    for (let r = 0; r < perCol; r++) {
      const dispIdx = col * perCol + r;
      if (dispIdx >= totalQ) break;
      const ry = panelY + 14 + r * rowH;

      if (r % 2 === 1) {
        ctx.fillStyle = M_SOFT;
        ctx.fillRect(px + 2, ry, panelW - 4, rowH);
      }

      const origIdx = layout.questionOrder[dispIdx] ?? dispIdx;
      const optPerm = layout.optionOrders[dispIdx] || [0, 1, 2, 3];
      const pickedOrigOpt = opts.attempt.answers[String(origIdx)];
      const correctOrigOpt = ansMap.get(origIdx);

      // Question number
      ctx.fillStyle = M;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
      ctx.fillText(toBanglaDigits(dispIdx + 1) + '.', px + 62, ry + rowH / 2);

      // 4 bubbles (ক, খ, গ, ঘ) — symmetrically centered in panel
      const bubbleStart = px + (numCols === 3 ? 116 : 132);
      const bubbleStep = numCols === 3 ? 84 : 136;
      const bubbleR = numCols === 3 ? 19 : 21;

      for (let dispOpt = 0; dispOpt < 4; dispOpt++) {
        const origOpt = optPerm[dispOpt] ?? dispOpt;
        const bx = bubbleStart + dispOpt * bubbleStep;
        const by = ry + rowH / 2;
        const isPicked = pickedOrigOpt === origOpt;
        const isCorrect = opts.revealResults && correctOrigOpt === origOpt;

        // If revealed & correct, draw bold green outer ring around the correct bubble
        if (isCorrect) {
          ctx.beginPath();
          ctx.arc(bx, by, bubbleR + 5.5, 0, Math.PI * 2);
          ctx.strokeStyle = GREEN;
          ctx.lineWidth = 4;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(bx, by, bubbleR, 0, Math.PI * 2);
        if (isPicked) {
          if (opts.revealResults) {
            ctx.fillStyle = isCorrect ? GREEN : RED;
          } else {
            ctx.fillStyle = PEN;
          }
          ctx.fill();
          ctx.fillStyle = '#ffffff';
        } else {
          ctx.strokeStyle = M;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.fillStyle = M;
        }

        ctx.textAlign = 'center';
        ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
        ctx.fillText(BN_OPTION_LABELS[dispOpt], bx, by + 1);
      }

      // Tick or cross mark after publish
      if (opts.revealResults && correctOrigOpt !== undefined) {
        const markX = px + panelW - 30;
        const markY = ry + rowH / 2;
        ctx.textAlign = 'center';
        ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
        if (pickedOrigOpt === undefined) {
          ctx.fillStyle = '#6b7280';
          ctx.fillText('—', markX, markY + 1);
        } else if (pickedOrigOpt === correctOrigOpt) {
          ctx.fillStyle = GREEN;
          ctx.fillText('✓', markX, markY + 1);
        } else {
          ctx.fillStyle = RED;
          ctx.fillText('×', markX, markY + 1);
        }
      }
      ctx.textBaseline = 'alphabetic';
    }
  }

  // Digital Verification Footer (no empty wet-signature lines for online exams)
  const footY = H - 250;
  ctx.strokeStyle = M_LIGHT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(100, footY - 30);
  ctx.lineTo(W - 100, footY - 30);
  ctx.stroke();

  // Left: Digital Submission Verification Box
  ctx.fillStyle = M_SOFT;
  ctx.fillRect(110, footY - 6, 560, 128);
  ctx.strokeStyle = M;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(110, footY - 6, 560, 128);

  ctx.textAlign = 'left';
  ctx.fillStyle = M;
  ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
  ctx.fillText('ডিজিটাল জমাকরণ প্রত্যয়ন', 132, footY + 30);

  ctx.fillStyle = '#111827';
  ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
  const subTimeText = opts.attempt.submittedAtMs
    ? formatDhakaDateTime(opts.attempt.submittedAtMs)
    : formatDhakaDateCompact(opts.contest.startAtMs);
  ctx.fillText(`জমার সময়: ${subTimeText}`, 132, footY + 66);

  ctx.fillStyle = '#374151';
  ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
  ctx.fillText('অনলাইন পরীক্ষায় হাতে স্বাক্ষরের প্রয়োজন নেই।', 132, footY + 100);

  // Center: Official Seal
  drawProggachorchaSeal(ctx, W / 2, footY + 56, 78, '#064e3b');

  // Right: Authorized Digital Signature ("Nafi" in Great Vibes)
  const sigCenterX = W - 335;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#111827';
  ctx.font = '400 84px "Great Vibes", cursive';
  ctx.fillText('Nafi', sigCenterX, footY + 46);

  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sigCenterX - 185, footY + 64);
  ctx.lineTo(sigCenterX + 185, footY + 64);
  ctx.stroke();

  ctx.fillStyle = M;
  ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রধান সমন্বয়ক, প্রজ্ঞাচর্চা', sigCenterX, footY + 96);
  ctx.fillStyle = '#4b5563';
  ctx.font = '500 17px "Noto Sans Bengali", sans-serif';
  ctx.fillText('(ডিজিটালভাবে প্রত্যয়িত)', sigCenterX, footY + 122);

  // Footer note
  ctx.fillStyle = '#6b7280';
  ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    opts.revealResults
      ? 'প্রজ্ঞাচর্চা অনলাইন পরীক্ষা • ফলাফল প্রকাশিত উত্তরপত্র (সবুজ বৃত্ত = সঠিক উত্তর)'
      : 'প্রজ্ঞাচর্চা অনলাইন পরীক্ষা • পরীক্ষার্থীর জমাকৃত উত্তরপত্র (ফলাফল প্রকাশের পর সঠিক উত্তর দেখা যাবে)',
    W / 2,
    H - 86,
  );

  return canvas;
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG তৈরি করা যায়নি।'));
    }, 'image/png');
  });
}

export async function canvasToFastBlob(
  canvas: HTMLCanvasElement,
  quality = 0.93,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('ছবি তৈরি করা যায়নি।'));
      },
      'image/jpeg',
      quality,
    );
  });
}

export async function downloadOmrSheetPng(opts: OmrRenderOptions): Promise<void> {
  const canvas = await renderOmrSheetCanvas(opts);
  const blob = await canvasToPngBlob(canvas);
  triggerBlobDownload(blob, `OMR-${opts.contest.id.slice(-6)}-${opts.attempt.roll}.png`);
}

export async function downloadOmrSheetPdf(opts: OmrRenderOptions): Promise<void> {
  const canvas = await renderOmrSheetCanvas(opts);
  const imgData = canvas.toDataURL('image/jpeg', 0.92);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  doc.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  triggerBlobDownload(
    doc.output('blob'),
    `OMR-${opts.contest.id.slice(-6)}-${opts.attempt.roll}.pdf`,
  );
}

export async function downloadAllOmrZip(
  contest: Contest,
  attempts: ContestAttempt[],
  revealResults: boolean,
  answerKey?: ContestAnswerKeyItem[],
  results?: ContestResultEntry[],
  optionLists?: string[][],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const zip = new JSZip();
  const resByUid = new Map<string, ContestResultEntry>();
  (results || []).forEach((r) => resByUid.set(r.uid, r));

  for (let i = 0; i < attempts.length; i++) {
    const att = attempts[i];
    const canvas = await renderOmrSheetCanvas({
      contest,
      attempt: att,
      optionLists,
      revealResults,
      answerKey,
      result: resByUid.get(att.uid),
    });
    const blob = await canvasToPngBlob(canvas);
    zip.file(`OMR_${att.roll}_${att.fullName.replace(/[^a-zA-Z0-9\u0980-\u09FF]+/g, '_')}.png`, blob);
    onProgress?.(i + 1, attempts.length);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `OMR-Sheets-${contest.title.slice(0, 24)}.zip`);
}

/**
 * Generates crisp A4 portrait black-on-white Question Paper PNG pages (2 columns with vertical divider).
 * Admin-only usage; supports both question-only and answer key with explanations.
 */
export async function renderQuestionPaperPngs(
  contest: Contest,
  questions: ContestQuestionFull[],
  includeAnswers: boolean,
): Promise<Blob[]> {
  await ensureAppFontsLoaded(false);

  const W = 1654;
  const H = 2339;
  const marginX = 95;
  const colGap = 54;
  const colW = (W - marginX * 2 - colGap) / 2;
  const footerY = H - 82;
  const fullMarks = contest.questionCount * contest.marksPerQuestion;
  const durationMin = Math.max(
    1,
    Math.round((contest.endAtMs - contest.startAtMs) / 60000),
  );

  const pages: HTMLCanvasElement[] = [];

  const createPage = (isFirst: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';

    let contentTop = 100;
    if (isFirst) {
      ctx.textAlign = 'center';
      ctx.font = '700 40px "Noto Sans Bengali", sans-serif';
      ctx.fillText('প্রজ্ঞাচর্চা', W / 2, 128);

      ctx.font = '700 30px "Noto Sans Bengali", sans-serif';
      ctx.fillText(
        includeAnswers ? `${contest.title} — উত্তরমালা ও ব্যাখ্যা` : contest.title,
        W / 2,
        176,
      );

      ctx.font = '500 21px "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`সময়: ${toBanglaDigits(durationMin)} মিনিট`, marginX, 224);
      ctx.textAlign = 'right';
      ctx.fillText(`পূর্ণমান: ${formatScoreBn(fullMarks)}`, W - marginX, 224);

      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(marginX, 240);
      ctx.lineTo(W - marginX, 240);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '500 19px "Noto Sans Bengali", sans-serif';
      ctx.fillText(
        `[নির্দেশনা: প্রতিটি প্রশ্নের মান ${formatScoreBn(contest.marksPerQuestion)}। ভুল উত্তরে কাটা যাবে ${formatScoreBn(contest.negativeMark)} নম্বর।]`,
        W / 2,
        270,
      );

      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(marginX, 286);
      ctx.lineTo(W - marginX, 286);
      ctx.stroke();

      contentTop = 318;
    }

    // Center vertical divider line
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(W / 2, contentTop - 6);
    ctx.lineTo(W / 2, footerY - 26);
    ctx.stroke();

    pages.push(canvas);
    return { canvas, ctx, contentTop };
  };

  let cur = createPage(true);
  let col = 0;
  let y = cur.contentTop;
  const maxY = footerY - 40;

  const advanceColumn = () => {
    if (col === 0) {
      col = 1;
      y = cur.contentTop;
    } else {
      cur = createPage(false);
      col = 0;
      y = cur.contentTop;
    }
  };

  questions.forEach((item, idx) => {
    const ctx = cur.ctx;
    ctx.textAlign = 'left';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    const qLines = wrapTextLines(ctx, `${toBanglaDigits(idx + 1)}. ${item.q}`, colW - 10);

    ctx.font = '400 20px "Noto Sans Bengali", sans-serif';
    const optLineGroups = item.opts.slice(0, 4).map((o, oi) =>
      wrapTextLines(ctx, `${BN_OPTION_LABELS[oi]}) ${o}`, colW - 28),
    );

    const ansLines = includeAnswers
      ? wrapTextLines(
          ctx,
          `উত্তর: ${BN_OPTION_LABELS[item.ans] || '—'}${item.exp ? ` — ${item.exp}` : ''}`,
          colW - 22,
        )
      : [];

    const estH =
      qLines.length * 30 +
      optLineGroups.reduce((s, g) => s + g.length * 26 + 3, 0) +
      (includeAnswers ? ansLines.length * 24 + 14 : 0) +
      22;

    if (y + estH > maxY && y > cur.contentTop + 10) {
      advanceColumn();
    }

    const activeCtx = cur.ctx;
    const x = marginX + col * (colW + colGap);

    activeCtx.fillStyle = '#000000';
    activeCtx.textAlign = 'left';
    activeCtx.font = '700 22px "Noto Sans Bengali", sans-serif';
    qLines.forEach((ln) => {
      activeCtx.fillText(ln, x, y);
      y += 30;
    });

    activeCtx.font = '400 20px "Noto Sans Bengali", sans-serif';
    optLineGroups.forEach((grp, oi) => {
      const isRight = includeAnswers && oi === item.ans;
      activeCtx.font = isRight
        ? '700 20px "Noto Sans Bengali", sans-serif'
        : '400 20px "Noto Sans Bengali", sans-serif';
      grp.forEach((ln) => {
        activeCtx.fillText(ln, x + 16, y);
        y += 26;
      });
      y += 3;
    });

    if (includeAnswers && ansLines.length > 0) {
      activeCtx.font = '600 18px "Noto Sans Bengali", sans-serif';
      activeCtx.fillStyle = '#222222';
      y += 4;
      ansLines.forEach((ln) => {
        activeCtx.fillText(ln, x + 14, y);
        y += 24;
      });
      y += 6;
    }

    y += 18;
  });

  // Add page numbers at bottom center
  const blobs: Blob[] = [];
  for (let i = 0; i < pages.length; i++) {
    const pCanvas = pages[i];
    const pCtx = pCanvas.getContext('2d')!;
    pCtx.fillStyle = '#000000';
    pCtx.textAlign = 'center';
    pCtx.font = '500 20px "Noto Sans Bengali", sans-serif';
    pCtx.fillText(
      `পৃষ্ঠা ${toBanglaDigits(i + 1)} / ${toBanglaDigits(pages.length)}`,
      W / 2,
      H - 42,
    );
    blobs.push(await canvasToPngBlob(pCanvas));
  }
  return blobs;
}

/**
 * Generates and downloads a real A4 portrait PDF file for the Question Paper
 * or Answer Key — uses JPEG + yielding + triggerBlobDownload so mobile and iframes never freeze.
 */
export async function downloadQuestionPaperPdf(
  contest: Contest,
  questions: ContestQuestionFull[],
  includeAnswers: boolean,
): Promise<void> {
  const blobs = await renderQuestionPaperPngs(contest, questions, includeAnswers);
  if (blobs.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const blobToJpegDataUrl = async (blob: Blob): Promise<string> => {
    const bmpUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('PDF ছবি পড়তে সমস্যা হয়েছে।'));
        el.src = bmpUrl;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 1654;
      c.height = img.naturalHeight || 2339;
      const cx = c.getContext('2d')!;
      cx.fillStyle = '#ffffff';
      cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(img, 0, 0);
      const jpeg = c.toDataURL('image/jpeg', 0.92);
      c.width = 0;
      c.height = 0;
      return jpeg;
    } finally {
      URL.revokeObjectURL(bmpUrl);
    }
  };

  for (let i = 0; i < blobs.length; i++) {
    if (i > 0) doc.addPage('a4', 'portrait');
    const dataUrl = await blobToJpegDataUrl(blobs[i]);
    doc.addImage(dataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    await new Promise((r) => window.setTimeout(r, 0));
  }

  const safePrefix = includeAnswers ? 'AnswerKey' : 'QuestionPaper';
  const safeId = contest.id.slice(-6).replace(/[^a-zA-Z0-9_-]/g, '');
  triggerBlobDownload(doc.output('blob'), `${safePrefix}-${safeId}.pdf`);
}
