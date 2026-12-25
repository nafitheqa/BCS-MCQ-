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
  formatDurationBn,
  formatScoreBn,
  getContestDurationMinutes,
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
 * Generates an A4 portrait OMR sheet PNG matching the classic bordered
 * প্রজ্ঞাচর্চা layout (side timing tracks, outer magenta frame, left info +
 * instructions boxes, Roll Number grid, Set Code + crimson seal, full-width
 * answer banner, zebra rows, digital submission box, center emerald seal,
 * and coordinator signature) while using bold black-filled user bubbles,
 * thick green outer rings on correct answers, and right-side green ✓ / red ×
 * marks when results are published.
 */
export async function renderOmrSheetCanvas(opts: OmrRenderOptions): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const W = 1654; // A4 portrait at 200 DPI
  const H = 2339;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const M = '#b91c4c'; // Classic crimson-magenta OMR ink
  const M_DARK = '#9f1239';
  const M_TINT = 'rgba(185, 28, 76, 0.055)';
  const M_SOFT = 'rgba(185, 28, 76, 0.08)';
  const PEN = '#111827'; // Solid black ballpoint fill
  const GREEN = '#16a34a'; // Crisp emerald green ring & tick
  const RED = '#dc2626'; // Crisp red cross
  const SEAL_GREEN = '#065f46';

  // Pure white A4 background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Side black rectangular timing tracks (left & right margins)
  const trackW = 24;
  const trackH = 11;
  ctx.fillStyle = '#18181b';
  for (let ty = 64; ty <= H - 72; ty += 56) {
    ctx.fillRect(32, ty, trackW, trackH);
    ctx.fillRect(W - 32 - trackW, ty, trackW, trackH);
  }

  // Outer crimson-magenta rectangular border enclosing the full sheet
  const frameX = 74;
  const frameY = 34;
  const frameW = W - frameX * 2;
  const frameH = H - frameY * 2;
  ctx.strokeStyle = M;
  ctx.lineWidth = 2.6;
  ctx.strokeRect(frameX, frameY, frameW, frameH);

  // Inner subtle gray hairline framing margin
  ctx.strokeStyle = 'rgba(185, 28, 76, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(frameX + 6, frameY + 6, frameW - 12, frameH - 12);

  const innerX = 104;
  const innerW = W - innerX * 2; // 1446

  const clipToWidth = (text: string, maxW: number): string => {
    const raw = (text || '').trim();
    if (ctx.measureText(raw).width <= maxW) return raw;
    let s = raw;
    while (s.length > 3 && ctx.measureText(`${s}…`).width > maxW) {
      s = s.slice(0, -1).trimEnd();
    }
    return `${s}…`;
  };

  // ==================== HEADER ====================
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = M;
  ctx.font = '800 56px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W / 2, 114);

  ctx.fillStyle = '#475569';
  ctx.font = '700 25px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
  ctx.fillText('বহুনির্বাচনী উত্তরপত্র (OMR SHEET)', W / 2, 158);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 29px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(clipToWidth(opts.contest.title, innerW - 60), W / 2, 200);

  // Crisp crimson divider line below header
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, 220);
  ctx.lineTo(innerX + innerW, 220);
  ctx.stroke();

  // ==================== TOP 3-COLUMN METADATA SECTION ====================
  const topY = 246;
  const colGapTop = 26;
  const leftW = 760;
  const rollW = 464;
  const setW = innerW - leftW - rollW - colGapTop * 2; // 170

  // 1) LEFT COLUMN: Info Box + Instructions Box
  const infoH = 206;
  ctx.fillStyle = M_TINT;
  ctx.fillRect(innerX, topY, leftW, infoH);
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, topY, leftW, infoH);

  const infoRows: Array<[string, string]> = [
    ['পরীক্ষার্থীর নাম:', opts.attempt.fullName],
    ['পরীক্ষার নাম:', opts.contest.title],
    ['তারিখ (BST):', formatDhakaDateCompact(opts.contest.startAtMs)],
    ['রোল নম্বর:', `${toBanglaDigits(opts.attempt.roll)}   |   সেট কোড: ${opts.attempt.setCode}`],
  ];

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  infoRows.forEach(([label, val], idx) => {
    const ry = topY + 34 + idx * 45;
    ctx.fillStyle = M;
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(label, innerX + 24, ry);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 22px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(clipToWidth(val, leftW - 235), innerX + 210, ry);
  });

  // Instructions Box underneath Info Box
  const instY = topY + infoH + 22;
  const instH = 300;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(innerX, instY, leftW, instH);
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, instY, leftW, instH);

  // Solid crimson header banner
  ctx.fillStyle = M;
  ctx.fillRect(innerX, instY, leftW, 46);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 23px "Noto Sans Bengali", sans-serif';
  ctx.fillText('পরীক্ষার্থীদের জন্য নির্দেশাবলি', innerX + leftW / 2, instY + 24);

  const instItems = opts.revealResults
    ? [
        '১. এটি স্বয়ংক্রিয়ভাবে পূরণকৃত ডিজিটাল OMR উত্তরপত্র।',
        '২. প্রতিটি প্রশ্নের জন্য চারটি বৃত্ত (ক, খ, গ, ঘ) থেকে একটি নির্ধারিত।',
        '৩. ভুল উত্তরের জন্য নেগেটিভ মার্কিং প্রযোজ্য (যদি নির্ধারিত থাকে)।',
        '৪. কালো গোল আপনার প্রদত্ত উত্তর ও সবুজ বৃত্ত সঠিক উত্তর নির্দেশ করে।',
        `৫. প্রতিটি প্রশ্নের মান: ${formatScoreBn(opts.contest.marksPerQuestion)}  |  নেগেটিভ মার্ক: ${formatScoreBn(opts.contest.negativeMark)}`,
      ]
    : [
        '১. এটি স্বয়ংক্রিয়ভাবে পূরণকৃত ডিজিটাল OMR উত্তরপত্র।',
        '২. প্রতিটি প্রশ্নের জন্য চারটি বৃত্ত (ক, খ, গ, ঘ) থেকে একটি নির্ধারিত।',
        '৩. ভুল উত্তরের জন্য নেগেটিভ মার্কিং প্রযোজ্য (যদি নির্ধারিত থাকে)।',
        '৪. ফলাফল প্রকাশের পর সঠিক উত্তর সবুজ বৃত্তে চিহ্নিত থাকবে।',
        `৫. প্রতিটি প্রশ্নের মান: ${formatScoreBn(opts.contest.marksPerQuestion)}  |  নেগেটিভ মার্ক: ${formatScoreBn(opts.contest.negativeMark)}`,
      ];

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1f2937';
  ctx.font = '500 20px "Noto Sans Bengali", sans-serif';
  instItems.forEach((line, idx) => {
    ctx.fillText(clipToWidth(line, leftW - 44), innerX + 24, instY + 88 + idx * 42);
  });

  // 2) MIDDLE COLUMN: Roll Number Grid (English digits inside box & bubbles)
  const rollX = innerX + leftW + colGapTop;
  const rollH = infoH + 22 + instH; // 528
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(rollX, topY, rollW, rollH);
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(rollX, topY, rollW, rollH);

  // Solid crimson header
  ctx.fillStyle = M;
  ctx.fillRect(rollX, topY, rollW, 44);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 21px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
  ctx.fillText('রোল নম্বর (ROLL NUMBER)', rollX + rollW / 2, topY + 23);

  const rollDigits = opts.attempt.roll.padStart(6, '0').slice(0, 6).split('');
  const rollColW = rollW / 6;

  // Vertical dividers inside Roll grid
  ctx.strokeStyle = 'rgba(185, 28, 76, 0.22)';
  ctx.lineWidth = 1;
  for (let c = 1; c < 6; c++) {
    const lx = rollX + c * rollColW;
    ctx.beginPath();
    ctx.moveTo(lx, topY + 44);
    ctx.lineTo(lx, topY + rollH);
    ctx.stroke();
  }

  for (let c = 0; c < 6; c++) {
    const cx = rollX + c * rollColW + rollColW / 2;
    // Digit box header
    ctx.strokeStyle = M;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(rollX + c * rollColW + 9, topY + 58, rollColW - 18, 52);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(rollDigits[c], cx, topY + 85);

    // 0..9 bubbles
    const target = Number(rollDigits[c]);
    for (let d = 0; d <= 9; d++) {
      const cy = topY + 148 + d * 37;
      const r = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (d === target) {
        ctx.fillStyle = PEN;
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      } else {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#334155';
      }
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(String(d), cx, cy + 1);
    }
  }

  // 3) RIGHT COLUMN: Set Code Box + Crimson Official Seal
  const setX = rollX + rollW + colGapTop;
  const setH = 342;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(setX, topY, setW, setH);
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(setX, topY, setW, setH);

  // Solid crimson header
  ctx.fillStyle = M;
  ctx.fillRect(setX, topY, setW, 44);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
  ctx.fillText('সেট কোড', setX + setW / 2, topY + 23);

  // Boxed selected set code
  ctx.strokeStyle = M;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(setX + 26, topY + 58, setW - 52, 52);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
  ctx.fillText(opts.attempt.setCode, setX + setW / 2, topY + 85);

  (['ক', 'খ', 'গ', 'ঘ'] as const).forEach((code, idx) => {
    const cy = topY + 148 + idx * 50;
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
    ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
    ctx.fillText(code, cx, cy + 1);
  });

  // Crimson Official Seal below Set Code box
  drawProggachorchaSeal(ctx, setX + setW / 2, topY + setH + 94, 78, M_DARK);

  // ==================== FULL-WIDTH ANSWER GRID BANNER & BOX ====================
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

  let calcCorrect = 0;
  let calcWrong = 0;
  let calcSkipped = 0;

  const gridBannerY = 804;
  const bannerH = 48;
  ctx.fillStyle = M;
  ctx.fillRect(innerX, gridBannerY, innerW, bannerH);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 24px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    `বহুনির্বাচনী উত্তর বৃত্ত (${toBanglaDigits(totalQ)}টি প্রশ্ন)`,
    innerX + innerW / 2,
    gridBannerY + bannerH / 2 + 1,
  );

  // 2 columns for 30Q (15 each), 3 columns for 50Q (17, 17, 16)
  const numCols = totalQ === 50 ? 3 : 2;
  const perCol = Math.ceil(totalQ / numCols);
  const colW = innerW / numCols;
  const gridY = gridBannerY + bannerH;
  const rowH = numCols === 3 ? 62 : 70;
  const gridH = perCol * rowH + 18;

  // White grid background & crisp outer border
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(innerX, gridY, innerW, gridH);

  // Alternating soft pink zebra rows across the whole grid width
  for (let r = 0; r < perCol; r++) {
    if (r % 2 === 1) {
      ctx.fillStyle = M_TINT;
      ctx.fillRect(innerX + 1, gridY + 9 + r * rowH, innerW - 2, rowH);
    }
  }

  // Outer crimson grid border
  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, gridY, innerW, gridH);

  // Vertical column separator lines
  ctx.strokeStyle = 'rgba(185, 28, 76, 0.5)';
  ctx.lineWidth = 1.6;
  for (let c = 1; c < numCols; c++) {
    const lx = innerX + c * colW;
    ctx.beginPath();
    ctx.moveTo(lx, gridY);
    ctx.lineTo(lx, gridY + gridH);
    ctx.stroke();
  }

  for (let col = 0; col < numCols; col++) {
    const cx0 = innerX + col * colW;

    for (let r = 0; r < perCol; r++) {
      const dispIdx = col * perCol + r;
      if (dispIdx >= totalQ) break;
      const ry = gridY + 9 + r * rowH;
      const midY = ry + rowH / 2;

      const origIdx = layout.questionOrder[dispIdx] ?? dispIdx;
      const optPerm = layout.optionOrders[dispIdx] || [0, 1, 2, 3];
      const pickedOrigOpt = opts.attempt.answers[String(origIdx)];
      const correctOrigOpt = ansMap.get(origIdx);

      if (opts.revealResults && correctOrigOpt !== undefined) {
        if (pickedOrigOpt === undefined) calcSkipped++;
        else if (pickedOrigOpt === correctOrigOpt) calcCorrect++;
        else calcWrong++;
      }

      // Question number in bold crimson with dot (matching attached reference)
      ctx.fillStyle = M;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${numCols === 3 ? 21 : 23}px "Noto Sans Bengali", sans-serif`;
      ctx.fillText(`${toBanglaDigits(dispIdx + 1)}.`, cx0 + (numCols === 3 ? 64 : 88), midY + 1);

      // 4 bubbles (ক, খ, গ, ঘ) — KEEP the new correct/wrong marking style!
      const bubbleStart = cx0 + (numCols === 3 ? 118 : 178);
      const bubbleStep = numCols === 3 ? 80 : 124;
      const bubbleR = numCols === 3 ? 20 : 23;

      for (let dispOpt = 0; dispOpt < 4; dispOpt++) {
        const origOpt = optPerm[dispOpt] ?? dispOpt;
        const bx = bubbleStart + dispOpt * bubbleStep;
        const isPicked = pickedOrigOpt === origOpt;
        const isCorrect = opts.revealResults && correctOrigOpt === origOpt;

        // Bold green outer ring with crisp white gap for the correct option
        if (isCorrect) {
          ctx.beginPath();
          ctx.arc(bx, midY, bubbleR + 6, 0, Math.PI * 2);
          ctx.strokeStyle = GREEN;
          ctx.lineWidth = 5.6;
          ctx.stroke();
        }

        // Inner bubble: solid black fill when picked, magenta outline otherwise
        ctx.beginPath();
        ctx.arc(bx, midY, bubbleR, 0, Math.PI * 2);
        if (isPicked) {
          ctx.fillStyle = PEN;
          ctx.fill();
          ctx.fillStyle = '#ffffff';
        } else {
          ctx.strokeStyle = M;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.fillStyle = M;
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${numCols === 3 ? 18 : 20}px "Noto Sans Bengali", sans-serif`;
        ctx.fillText(BN_OPTION_LABELS[dispOpt], bx, midY + 1);
      }

      // Crisp vector green ✓ or red × on the right (blank when skipped)
      if (opts.revealResults && correctOrigOpt !== undefined && pickedOrigOpt !== undefined) {
        const markX = cx0 + colW - (numCols === 3 ? 38 : 66);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (pickedOrigOpt === correctOrigOpt) {
          ctx.strokeStyle = GREEN;
          ctx.lineWidth = 4.8;
          ctx.beginPath();
          ctx.moveTo(markX - 10, midY + 1);
          ctx.lineTo(markX - 2, midY + 9);
          ctx.lineTo(markX + 12, midY - 8);
          ctx.stroke();
        } else {
          ctx.strokeStyle = RED;
          ctx.lineWidth = 4.4;
          ctx.beginPath();
          ctx.moveTo(markX - 8, midY - 8);
          ctx.lineTo(markX + 8, midY + 8);
          ctx.moveTo(markX + 8, midY - 8);
          ctx.lineTo(markX - 8, midY + 8);
          ctx.stroke();
        }
      }
    }
  }

  // ==================== OPTIONAL PUBLISHED SCORE SUMMARY ====================
  const hasAnswerCounts = Boolean(opts.result) || (opts.revealResults && ansMap.size > 0);
  if (opts.revealResults && hasAnswerCounts) {
    const finalCorrect = opts.result ? opts.result.correct : calcCorrect;
    const finalWrong = opts.result ? opts.result.wrong : calcWrong;
    const finalSkipped = opts.result ? opts.result.skipped : calcSkipped;
    const fullMarks = opts.result
      ? opts.result.fullMarks
      : totalQ * opts.contest.marksPerQuestion;
    const finalScore = opts.result
      ? opts.result.score
      : Math.round(
          (finalCorrect * opts.contest.marksPerQuestion -
            finalWrong * opts.contest.negativeMark) *
            100,
        ) / 100;

    const sumBoxY = gridY + gridH + 22;
    const sumBoxH = 74;
    ctx.fillStyle = M_SOFT;
    ctx.fillRect(innerX, sumBoxY, innerW, sumBoxH);
    ctx.strokeStyle = 'rgba(185, 28, 76, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(innerX, sumBoxY, innerW, sumBoxH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#09090b';
    ctx.font = '800 26px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      `সঠিক: ${toBanglaDigits(finalCorrect)}   ভুল: ${toBanglaDigits(finalWrong)}   ফাঁকা: ${toBanglaDigits(finalSkipped)}   স্কোর: ${formatScoreBn(finalScore)} / ${formatScoreBn(fullMarks)}`,
      W / 2,
      sumBoxY + 26,
    );

    ctx.fillStyle = '#475569';
    ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
    ctx.fillText(
      opts.result
        ? `মেধাক্রম: ${toBanglaDigits(opts.result.rank)}  ·  কালো গোল: আপনার উত্তর  ·  সবুজ বৃত্ত: সঠিক উত্তর`
        : 'কালো গোল: আপনার উত্তর  ·  সবুজ বৃত্ত: সঠিক উত্তর',
      W / 2,
      sumBoxY + 55,
    );
  }

  // ==================== FOOTER: DIGITAL BOX | EMERALD SEAL | SIGNATURE ====================
  const footMidY = 2132;

  // Left: Digital Submission Verification Box
  const certW = 500;
  const certH = 148;
  const certY = footMidY - certH / 2;
  ctx.fillStyle = M_TINT;
  ctx.fillRect(innerX, certY, certW, certH);
  ctx.strokeStyle = M;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(innerX, certY, certW, certH);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = M;
  ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
  ctx.fillText('ডিজিটাল জমাকরণ প্রত্যয়ন', innerX + 22, certY + 42);

  const subTimeText = opts.attempt.submittedAtMs
    ? formatDhakaDateTime(opts.attempt.submittedAtMs)
    : formatDhakaDateCompact(opts.contest.startAtMs);
  const subTimeLabel = subTimeText.includes('(BST)') ? subTimeText : `${subTimeText} (BST)`;
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 20px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(clipToWidth(`জমার সময়: ${subTimeLabel}`, certW - 44), innerX + 22, certY + 84);

  ctx.fillStyle = '#334155';
  ctx.font = '500 19px "Noto Sans Bengali", sans-serif';
  ctx.fillText('অনলাইন পরীক্ষায় হাতে স্বাক্ষরের প্রয়োজন নেই।', innerX + 22, certY + 118);

  // Center: Dignified Emerald Green Official Seal
  drawProggachorchaSeal(ctx, W / 2, footMidY, 82, SEAL_GREEN);

  // Right: Cursive Coordinator Signature ("Nafi")
  const sigCenterX = innerX + innerW - 210;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0f172a';
  ctx.font = '400 94px "Great Vibes", "Brush Script MT", "Segoe Script", cursive';
  ctx.fillText('Nafi', sigCenterX, footMidY - 8);

  ctx.strokeStyle = M;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sigCenterX - 185, footMidY + 14);
  ctx.lineTo(sigCenterX + 185, footMidY + 14);
  ctx.stroke();

  ctx.fillStyle = M;
  ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রধান সমন্বয়ক, প্রজ্ঞাচর্চা', sigCenterX, footMidY + 46);

  ctx.fillStyle = '#475569';
  ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
  ctx.fillText('(ডিজিটালভাবে প্রত্যয়িত)', sigCenterX, footMidY + 74);

  // Very bottom subtle caption inside outer frame
  ctx.strokeStyle = 'rgba(185, 28, 76, 0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(innerX, 2232);
  ctx.lineTo(innerX + innerW, 2232);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '500 19px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    opts.revealResults
      ? 'প্রজ্ঞাচর্চা অনলাইন পরীক্ষা • ফলাফল প্রকাশিত (কালো গোল: আপনার উত্তর · সবুজ বৃত্ত: সঠিক উত্তর)'
      : 'প্রজ্ঞাচর্চা অনলাইন পরীক্ষা • পরীক্ষার্থীর জমাকৃত উত্তরপত্র (ফলাফল প্রকাশের পর সঠিক উত্তর দেখা যাবে)',
    W / 2,
    2268,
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
 * Draws a crisp circular Bangla option badge (ক, খ, গ, ঘ) matching authentic
 * Bangladeshi MCQ question papers & guide books.
 */
function drawOptionCircleBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  letter: string,
  filled: boolean,
  fillColor = '#0f172a',
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  if (filled) {
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
  } else {
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 1.65;
    ctx.stroke();
    ctx.fillStyle = '#1c1917';
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(radius * 1.18)}px "Noto Sans Bengali", sans-serif`;
  ctx.fillText(letter, cx, cy + 1);
  ctx.restore();
}

/**
 * Generates high-resolution (250 DPI) A4 portrait Bangladeshi board-style
 * cream-paper Question Paper & Solution PNG pages (2 columns with vertical divider).
 */
export async function renderQuestionPaperPngs(
  contest: Contest,
  questions: ContestQuestionFull[],
  includeAnswers: boolean,
): Promise<Blob[]> {
  await ensureAppFontsLoaded(true);

  const W = 1654; // Logical layout coordinates (A4 200 DPI base)
  const H = 2339;
  const DPI_SCALE = 1.25; // Render at 2068x2924 (250 DPI) for razor-sharp Bengali glyphs
  const marginX = 92;
  const colGap = 56;
  const colW = (W - marginX * 2 - colGap) / 2;
  const footerY = H - 96;
  const fullMarks = contest.questionCount * contest.marksPerQuestion;
  const durationLabel = formatDurationBn(getContestDurationMinutes(contest));

  const PAPER_BG = '#f7f2e3'; // Warm newsprint / Bangladeshi guide-book paper tint
  const PAPER_CARD = '#efe8d3';
  const INK = '#111827';
  const INK_MUTED = '#44403c';
  const RULE = '#bfb191';
  const ACCENT = '#0b4634';

  const pages: HTMLCanvasElement[] = [];

  const paintPaperBase = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = PAPER_BG;
    ctx.fillRect(0, 0, W, H);

    // Subtle crisp diagonal watermark across page
    ctx.save();
    for (let wy = 240; wy < H; wy += 420) {
      for (let wx = 260; wx < W; wx += 520) {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate((-28 * Math.PI) / 180);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(28, 25, 23, 0.038)';
        ctx.font = '700 32px "Noto Sans Bengali", sans-serif';
        ctx.fillText('প্রজ্ঞাচর্চা', 0, -4);
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('PROGGACHORCHA', 0, 20);
        ctx.restore();
      }
    }
    ctx.restore();
  };

  const createPage = (isFirst: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * DPI_SCALE);
    canvas.height = Math.round(H * DPI_SCALE);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(DPI_SCALE, DPI_SCALE);

    paintPaperBase(ctx);

    let contentTop = 128;
    if (isFirst) {
      // Top corner metadata strip (authentic board paper look)
      ctx.fillStyle = INK_MUTED;
      ctx.font = '600 18px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('প্রজ্ঞাচর্চা', marginX, 72);

      ctx.textAlign = 'center';
      ctx.fillText(
        includeAnswers ? 'গুরুত্বপূর্ণ MCQ প্রশ্নোত্তর ও সমাধান' : 'বহুনির্বাচনী অভীক্ষা',
        W / 2,
        72,
      );

      ctx.textAlign = 'right';
      const codeStr = contest.id.slice(-4).toUpperCase();
      ctx.fillText(
        `${toBanglaDigits(new Date(contest.startAtMs || Date.now()).getFullYear())} · ${codeStr}`,
        W - marginX,
        72,
      );

      if (includeAnswers) {
        // Sample 2/3/5 style Guide Book Header Banner
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(marginX, 92, W - marginX * 2, 10);

        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.font = '800 44px "Noto Sans Bengali", sans-serif';
        ctx.fillText(contest.title, W / 2, 152);

        // Dark pill sub-banner ("উত্তরমালা ও ব্যাখ্যাসহ সমাধান")
        const pillW = 410;
        const pillH = 38;
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(W / 2 - pillW / 2, 168, pillW, pillH);
        ctx.fillStyle = '#f7f2e3';
        ctx.textBaseline = 'middle';
        ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
        ctx.fillText('উত্তরমালা ও ব্যাখ্যাসহ সমাধান', W / 2, 168 + pillH / 2 + 1);

        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = INK_MUTED;
        ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(
          `মোট প্রশ্ন: ${toBanglaDigits(contest.questionCount)}টি • সময়: ${durationLabel}`,
          marginX,
          236,
        );
        ctx.textAlign = 'right';
        ctx.fillText(
          `পূর্ণমান: ${formatScoreBn(fullMarks)} • নেগেটিভ: ${formatScoreBn(contest.negativeMark)}`,
          W - marginX,
          236,
        );

        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(marginX, 250);
        ctx.lineTo(W - marginX, 250);
        ctx.stroke();

        ctx.strokeStyle = RULE;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(marginX, 256);
        ctx.lineTo(W - marginX, 256);
        ctx.stroke();

        contentTop = 286;
      } else {
        // Sample 1 style Board Question Paper Header + Framed Subject/Set Box
        const boxW = 352;
        const boxH = 128;
        const boxX = W - marginX - boxW;
        const boxY = 94;

        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.font = '800 38px "Noto Sans Bengali", sans-serif';
        const titleSpaceCenter = marginX + (boxX - marginX) / 2;
        ctx.fillText(contest.title, titleSpaceCenter, 134);

        ctx.fillStyle = INK_MUTED;
        ctx.font = '600 21px "Noto Sans Bengali", sans-serif';
        ctx.fillText(
          `সময়—${durationLabel}        পূর্ণমান—${formatScoreBn(fullMarks)}`,
          titleSpaceCenter,
          174,
        );

        ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
        ctx.fillText('বহুনির্বাচনী অভীক্ষা · প্রজ্ঞাচর্চা', titleSpaceCenter, 208);

        // Board-style Set / Code Box on top right
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 2;
        ctx.strokeRect(boxX, boxY, boxW, boxH);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = INK;
        ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
        ctx.fillText('প্রশ্ন সংখ্যা:', boxX + 20, boxY + 38);

        // Digit boxes (like বিষয় কোড in Sample 1)
        const countDigits = String(contest.questionCount).padStart(2, '0').split('');
        countDigits.forEach((d, di) => {
          const dx = boxX + 195 + di * 44;
          const dy = boxY + 18;
          ctx.strokeStyle = '#1c1917';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(dx, dy, 40, 38);
          ctx.textAlign = 'center';
          ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
          ctx.fillText(toBanglaDigits(d), dx + 20, dy + 20);
        });

        ctx.textAlign = 'left';
        ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
        ctx.fillText('সেট কোড:', boxX + 20, boxY + 92);
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(boxX + 195, boxY + 72, 46, 38);
        ctx.textAlign = 'center';
        ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
        ctx.fillText('ক', boxX + 218, boxY + 92);

        // Notice rule
        ctx.textBaseline = 'alphabetic';
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(marginX, 240);
        ctx.lineTo(W - marginX, 240);
        ctx.stroke();

        ctx.fillStyle = INK;
        ctx.textAlign = 'left';
        ctx.font = '500 17.5px "Noto Sans Bengali", sans-serif';
        const noteText = `[বিশেষ দ্রষ্টব্য]: সরবরাহকৃত উত্তরপত্রে প্রশ্নের ক্রমিক নম্বরের বিপরীতে সঠিক উত্তরের বৃত্তটি সম্পূর্ণ ভরাট কর। প্রতিটি প্রশ্নের মান ${formatScoreBn(contest.marksPerQuestion)} (ভুল উত্তরের জন্য ${formatScoreBn(contest.negativeMark)} নম্বর কাটা যাবে)।`;
        const noteLines = wrapTextLines(ctx, noteText, W - marginX * 2).slice(0, 2);
        noteLines.forEach((ln, li) => {
          ctx.fillText(ln, marginX, 266 + li * 25);
        });

        const ruleAfterNote = 266 + noteLines.length * 25 + 6;
        ctx.textAlign = 'center';
        ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
        ctx.fillText('প্রশ্নপত্রে কোনো প্রকার দাগ/চিহ্ন দেয়া যাবে না।', W / 2, ruleAfterNote + 14);

        ctx.strokeStyle = RULE;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(marginX, ruleAfterNote + 28);
        ctx.lineTo(W - marginX, ruleAfterNote + 28);
        ctx.stroke();

        contentTop = ruleAfterNote + 54;
      }
    } else {
      // Sample 3/4 style clean running top header bar on page 2+
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(marginX, 54, 170, 34);
      ctx.fillStyle = PAPER_BG;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 18px "Noto Sans Bengali", sans-serif';
      ctx.fillText(includeAnswers ? 'সমাধান ও উত্তর' : 'প্রশ্নপত্র', marginX + 85, 72);

      ctx.fillStyle = INK;
      ctx.textAlign = 'left';
      ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
      ctx.fillText(contest.title, marginX + 186, 72);

      ctx.fillStyle = INK_MUTED;
      ctx.textAlign = 'right';
      ctx.font = '600 17px "Noto Sans Bengali", sans-serif';
      ctx.fillText('প্রজ্ঞাচর্চা', W - marginX, 72);

      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(marginX, 96);
      ctx.lineTo(W - marginX, 96);
      ctx.stroke();
      ctx.textBaseline = 'alphabetic';
    }

    // Center vertical divider line (authentic 2-col Bengali exam/guide sheet)
    ctx.strokeStyle = RULE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W / 2, contentTop - 8);
    ctx.lineTo(W / 2, footerY - 18);
    ctx.stroke();

    pages.push(canvas);
    return { canvas, ctx, contentTop };
  };

  let cur = createPage(true);
  let col = 0;
  let y = cur.contentTop;
  const maxY = footerY - 30;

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
    ctx.textBaseline = 'alphabetic';

    // Measure question stem
    ctx.font = '700 21.5px "Noto Sans Bengali", sans-serif';
    const qLines = wrapTextLines(ctx, `${toBanglaDigits(idx + 1)}. ${item.q}`, colW - 8);

    const cleanOpts = item.opts.slice(0, 4).map((o) => (o || '').trim());
    const useTwoColOpts = cleanOpts.every((o) => o.length <= 16);

    ctx.font = '500 19.5px "Noto Sans Bengali", sans-serif';
    const badgeR = 11.5;
    const optWrapped: string[][] = [];
    let optBlockH = 0;

    if (useTwoColOpts) {
      const subW = (colW - 58) / 2;
      for (let oi = 0; oi < cleanOpts.length; oi += 2) {
        const leftL = wrapTextLines(ctx, cleanOpts[oi], subW);
        const rightL = cleanOpts[oi + 1] ? wrapTextLines(ctx, cleanOpts[oi + 1], subW) : [];
        optWrapped.push(leftL, rightL);
        optBlockH += Math.max(leftL.length, rightL.length) * 28 + 2;
      }
    } else {
      cleanOpts.forEach((o) => {
        const ls = wrapTextLines(ctx, o, colW - 54);
        optWrapped.push(ls);
        optBlockH += ls.length * 28 + 2;
      });
    }

    const ansRowH = includeAnswers ? 30 : 0;
    const expLines =
      includeAnswers && item.exp
        ? (() => {
            ctx.font = '500 17.5px "Noto Sans Bengali", sans-serif';
            return wrapTextLines(ctx, item.exp, colW - 44);
          })()
        : [];
    const expBoxH = expLines.length > 0 ? expLines.length * 24 + 34 : 0;

    const estH = qLines.length * 29 + 6 + optBlockH + ansRowH + expBoxH + 18;

    if (y + estH > maxY && y > cur.contentTop + 10) {
      advanceColumn();
    }

    const activeCtx = cur.ctx;
    const x = marginX + col * (colW + colGap);

    // Draw question stem
    activeCtx.fillStyle = INK;
    activeCtx.textAlign = 'left';
    activeCtx.textBaseline = 'alphabetic';
    activeCtx.font = '700 21.5px "Noto Sans Bengali", sans-serif';
    qLines.forEach((ln) => {
      activeCtx.fillText(ln, x, y);
      y += 29;
    });
    y += 4;

    // Draw options with crisp circular Bangla badges
    if (useTwoColOpts) {
      const subW = (colW - 58) / 2;
      const col2Offset = 28 + subW + 24;
      for (let oi = 0; oi < cleanOpts.length; oi += 2) {
        const leftL = optWrapped[oi] || [];
        const rightL = optWrapped[oi + 1] || [];
        const leftRight = includeAnswers && oi === item.ans;
        const rightRight = includeAnswers && oi + 1 === item.ans;

        // Left circle + text
        drawOptionCircleBadge(
          activeCtx,
          x + 22,
          y - 7,
          badgeR,
          BN_OPTION_LABELS[oi],
          leftRight,
          ACCENT,
        );
        activeCtx.fillStyle = leftRight ? ACCENT : '#1c1917';
        activeCtx.font = `${leftRight ? 700 : 500} 19.5px "Noto Sans Bengali", sans-serif`;
        leftL.forEach((ln, li) => {
          activeCtx.fillText(ln, x + 40, y + li * 28);
        });

        // Right circle + text
        if (rightL.length > 0) {
          drawOptionCircleBadge(
            activeCtx,
            x + col2Offset,
            y - 7,
            badgeR,
            BN_OPTION_LABELS[oi + 1],
            rightRight,
            ACCENT,
          );
          activeCtx.fillStyle = rightRight ? ACCENT : '#1c1917';
          activeCtx.font = `${rightRight ? 700 : 500} 19.5px "Noto Sans Bengali", sans-serif`;
          rightL.forEach((ln, li) => {
            activeCtx.fillText(ln, x + col2Offset + 18, y + li * 28);
          });
        }

        y += Math.max(leftL.length, rightL.length) * 28 + 2;
      }
    } else {
      cleanOpts.forEach((_, oi) => {
        const ls = optWrapped[oi] || [];
        const isRight = includeAnswers && oi === item.ans;
        drawOptionCircleBadge(
          activeCtx,
          x + 22,
          y - 7,
          badgeR,
          BN_OPTION_LABELS[oi],
          isRight,
          ACCENT,
        );
        activeCtx.fillStyle = isRight ? ACCENT : '#1c1917';
        activeCtx.font = `${isRight ? 700 : 500} 19.5px "Noto Sans Bengali", sans-serif`;
        ls.forEach((ln) => {
          activeCtx.fillText(ln, x + 40, y);
          y += 28;
        });
        y += 2;
      });
    }

    // Inline right-aligned "উত্তর : ●" badge (Sample 2 & 4 authentic style)
    if (includeAnswers) {
      const rightLabelX = x + colW - 36;
      activeCtx.fillStyle = '#1c1917';
      activeCtx.textAlign = 'right';
      activeCtx.font = '700 18.5px "Noto Sans Bengali", sans-serif';
      activeCtx.fillText('উত্তর:', rightLabelX - 18, y + 2);
      drawOptionCircleBadge(
        activeCtx,
        rightLabelX + 4,
        y - 4,
        12,
        BN_OPTION_LABELS[item.ans] || '—',
        true,
        '#1c1917',
      );
      activeCtx.textAlign = 'left';
      y += 26;
    }

    // Explanation box with dark "ব্যাখ্যা" badge (Sample 5 inspired)
    if (expLines.length > 0) {
      const boxH = expLines.length * 24 + 34;
      activeCtx.fillStyle = PAPER_CARD;
      activeCtx.fillRect(x + 12, y - 6, colW - 16, boxH);
      activeCtx.strokeStyle = RULE;
      activeCtx.lineWidth = 1.4;
      activeCtx.strokeRect(x + 12, y - 6, colW - 16, boxH);

      // Left accent bar
      activeCtx.fillStyle = '#1c1917';
      activeCtx.fillRect(x + 12, y - 6, 4, boxH);

      // Dark "ব্যাখ্যা" pill + text
      activeCtx.fillStyle = '#1c1917';
      activeCtx.fillRect(x + 22, y + 1, 66, 22);
      activeCtx.fillStyle = PAPER_BG;
      activeCtx.textAlign = 'center';
      activeCtx.textBaseline = 'middle';
      activeCtx.font = '700 14.5px "Noto Sans Bengali", sans-serif';
      activeCtx.fillText('ব্যাখ্যা', x + 55, y + 12);

      activeCtx.textAlign = 'left';
      activeCtx.textBaseline = 'alphabetic';
      activeCtx.fillStyle = '#292524';
      activeCtx.font = '500 17.5px "Noto Sans Bengali", sans-serif';
      let ey = y + 44;
      expLines.forEach((ln) => {
        activeCtx.fillText(ln, x + 22, ey);
        ey += 24;
      });
      y += boxH + 4;
    }

    y += 16;
  });

  // Bottom book footer bar on every page
  const blobs: Blob[] = [];
  for (let i = 0; i < pages.length; i++) {
    const pCanvas = pages[i];
    const pCtx = pCanvas.getContext('2d')!;

    pCtx.strokeStyle = RULE;
    pCtx.lineWidth = 1.5;
    pCtx.beginPath();
    pCtx.moveTo(marginX, footerY - 8);
    pCtx.lineTo(W - marginX, footerY - 8);
    pCtx.stroke();

    pCtx.fillStyle = INK_MUTED;
    pCtx.font = '600 17px "Noto Sans Bengali", sans-serif';
    pCtx.textAlign = 'left';
    pCtx.fillText('প্রজ্ঞাচর্চা • অনলাইন প্রস্তুতি ও পরীক্ষা', marginX, H - 52);

    pCtx.fillStyle = INK;
    pCtx.textAlign = 'center';
    pCtx.font = '700 18.5px "Noto Sans Bengali", sans-serif';
    pCtx.fillText(
      `পৃষ্ঠা ${toBanglaDigits(i + 1)} / ${toBanglaDigits(pages.length)}`,
      W / 2,
      H - 52,
    );

    pCtx.fillStyle = ACCENT;
    pCtx.textAlign = 'right';
    pCtx.font = '600 17px "Plus Jakarta Sans", sans-serif';
    pCtx.fillText('proggachorcha.github.io/BCS-MCQ-', W - marginX, H - 52);

    blobs.push(await canvasToPngBlob(pCanvas));
  }
  return blobs;
}

/**
 * Generates and downloads a real A4 portrait PDF file for the Question Paper
 * or Answer Key — uses high-quality 250-DPI JPEG pages + yielding + triggerBlobDownload.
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
      c.width = img.naturalWidth || 2068;
      c.height = img.naturalHeight || 2924;
      const cx = c.getContext('2d')!;
      cx.fillStyle = '#f7f2e3';
      cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(img, 0, 0);
      const jpeg = c.toDataURL('image/jpeg', 0.94);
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
