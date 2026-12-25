import { jsPDF } from 'jspdf';
import type { Question } from '../types';
import { OPTION_LETTERS } from './constants';
import {
  ensureAppFontsLoaded,
  toBanglaDigits,
  triggerBlobDownload,
} from './bangladesh';

export interface GuideBookSection {
  name: string;
  items: Question[];
}

export interface GuideBookPdfOptions {
  sections: GuideBookSection[];
  categoryLabel: string;
  answerKeyMode: boolean;
  showExp: boolean;
  onProgress?: (page: number, statusText: string) => void;
  signal?: AbortSignal;
}

const BOOK_SITE_URL = 'proggachorcha.github.io/BCS-MCQ-';

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/**
 * Converts basic inline TeX formulas to readable plain unicode text for crisp canvas book rendering.
 */
function formatBookText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
    .replace(/\$([^$]+?)\$/g, '$1')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1/$2)')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\neq/g, '≠')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\approx/g, '≈')
    .replace(/\\pi/g, 'π')
    .replace(/\\theta/g, 'θ')
    .replace(/\\degree|\^\\circ/g, '°')
    .replace(/\\rightarrow|\\to/g, '→')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(' ').filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      // If a single long word overflows, break gracefully
      if (ctx.measureText(w).width > maxWidth) {
        let chunk = '';
        for (const ch of w) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        line = chunk;
      } else {
        line = w;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawGuideOptionBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  letter: string,
  filled: boolean,
  fillColor = '#0b4634',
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

function paintCreamPaperAndWatermark(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
): void {
  // Authentic cream guidebook paper
  ctx.fillStyle = '#f7f2e3';
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal "Nafi" + "PROGGACHORCHA" watermark grid
  ctx.save();
  for (let wy = 180; wy < H; wy += 360) {
    for (let wx = 190; wx < W; wx += 440) {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate((-28 * Math.PI) / 180);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(28, 25, 23, 0.048)';
      ctx.font = 'italic 700 44px Georgia, serif';
      ctx.fillText('Nafi', 0, -6);
      ctx.fillStyle = 'rgba(11, 70, 52, 0.048)';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('PROGGACHORCHA', 0, 22);
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawRunningChrome(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  marginX: number,
  categoryLabel: string,
  pageNumber: number,
  totalPages: number,
  showColumnRule: boolean,
): void {
  // Top running header
  ctx.save();
  ctx.fillStyle = '#292524';
  ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('প্রজ্ঞাচর্চা বিসিএস প্রিলিমিনারি গাইড বই', marginX, 74);

  ctx.fillStyle = '#57534e';
  ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'right';
  const truncatedCat =
    categoryLabel.length > 36 ? `${categoryLabel.slice(0, 34)}…` : categoryLabel;
  ctx.fillText(truncatedCat, W - marginX, 74);

  ctx.strokeStyle = '#cfc3a4';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(marginX, 90);
  ctx.lineTo(W - marginX, 90);
  ctx.stroke();

  if (showColumnRule) {
    ctx.strokeStyle = '#d6cab0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W / 2, 118);
    ctx.lineTo(W / 2, H - 118);
    ctx.stroke();
  }

  // Bottom running footer
  const footRuleY = H - 96;
  ctx.strokeStyle = '#cfc3a4';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(marginX, footRuleY);
  ctx.lineTo(W - marginX, footRuleY);
  ctx.stroke();

  ctx.fillStyle = '#57534e';
  ctx.font = '600 18px "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('সংকলন ও স্বত্বাধিকার: Nafi', marginX, H - 62);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#292524';
  ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    `পৃষ্ঠা ${toBanglaDigits(pageNumber)} / ${toBanglaDigits(totalPages)}`,
    W / 2,
    H - 62,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0b4634';
  ctx.font = '600 19px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(BOOK_SITE_URL, W - marginX, H - 62);
  ctx.restore();
}

function renderCoverDataUrl(
  W: number,
  H: number,
  categoryLabel: string,
  totalCount: number,
  answerKeyMode: boolean,
): string {
  const canvas = document.createElement('canvas');
  const scale = 1.25;
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  paintCreamPaperAndWatermark(ctx, W, H);

  // Outer classic dark frame
  ctx.strokeStyle = '#27272a';
  ctx.lineWidth = 6;
  ctx.strokeRect(110, 140, W - 220, H - 280);

  // Inner warm brass frame
  ctx.strokeStyle = 'rgba(140, 100, 25, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(132, 162, W - 264, H - 324);

  // Inner card subtle tint
  ctx.fillStyle = 'rgba(244, 238, 220, 0.65)';
  ctx.fillRect(134, 164, W - 268, H - 328);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#785312';
  ctx.font = '700 22px "Cinzel", Georgia, serif';
  ctx.fillText('PROGGACHORCHA  ·  BCS PRELIMINARY DIGEST', W / 2, 430);

  ctx.fillStyle = '#111827';
  ctx.font = '700 94px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা গাইড বই', W / 2, 575);

  ctx.fillStyle = '#44403c';
  ctx.font = '500 34px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    'বিষয়ভিত্তিক বহুনির্বাচনি প্রশ্ন, সঠিক উত্তর ও ব্যাখ্যামূলক সংকলন',
    W / 2,
    655,
  );

  // Ornamental divider
  ctx.strokeStyle = 'rgba(140, 100, 25, 0.7)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 220, 745);
  ctx.lineTo(W / 2 - 22, 745);
  ctx.moveTo(W / 2 + 22, 745);
  ctx.lineTo(W / 2 + 220, 745);
  ctx.stroke();

  ctx.fillStyle = '#8c6419';
  ctx.save();
  ctx.translate(W / 2, 745);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-7, -7, 14, 14);
  ctx.restore();

  // Category & count
  ctx.fillStyle = '#1c1917';
  ctx.font = '700 38px "Noto Sans Bengali", sans-serif';
  const catLines = wrapTextLines(
    ctx,
    `${categoryLabel} · ${toBanglaDigits(totalCount)}টি প্রশ্ন`,
    W - 420,
  ).slice(0, 2);
  let cy = 850;
  catLines.forEach((ln) => {
    ctx.fillText(ln, W / 2, cy);
    cy += 52;
  });

  ctx.fillStyle = '#57534e';
  ctx.font = '500 26px "Noto Sans Bengali", sans-serif';
  ctx.fillText(`প্রকাশকাল: ${new Date().toLocaleDateString('bn-BD')}`, W / 2, cy + 28);

  // Edition band
  const edText = answerKeyMode
    ? 'অনুশীলন সংস্করণ (উত্তরমালা পরিশিষ্টে সংযুক্ত)'
    : 'পাঠ ও প্রস্তুতি সংস্করণ (সঠিক উত্তর চিহ্নিত)';
  ctx.strokeStyle = '#cfc3a4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 360, cy + 92);
  ctx.lineTo(W / 2 + 360, cy + 92);
  ctx.moveTo(W / 2 - 360, cy + 150);
  ctx.lineTo(W / 2 + 360, cy + 150);
  ctx.stroke();

  ctx.fillStyle = '#0b4634';
  ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
  ctx.fillText(edText, W / 2, cy + 130);

  // Signature & Site URL
  ctx.fillStyle = '#1c1917';
  ctx.font = '400 108px "Great Vibes", cursive';
  ctx.fillText('Nafi', W / 2, H - 455);

  ctx.fillStyle = '#44403c';
  ctx.font = '600 24px "Noto Sans Bengali", sans-serif';
  ctx.fillText('সংকলন ও সম্পাদনা: Nafi · প্রজ্ঞাচর্চা', W / 2, H - 392);

  ctx.fillStyle = '#0b4634';
  ctx.font = '700 32px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(BOOK_SITE_URL, W / 2, H - 315);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

/**
 * Generates and downloads an authentic cream-paper A4 Guide Book PDF
 * using Canvas + jsPDF without freezing or calling window.print().
 */
export async function downloadGuideBookPdf(
  opts: GuideBookPdfOptions,
): Promise<void> {
  const { sections, categoryLabel, answerKeyMode, showExp, onProgress, signal } = opts;
  const totalCount = sections.reduce((sum, s) => sum + s.items.length, 0);
  if (totalCount === 0) {
    throw new Error('প্রিন্ট বা PDF করার মতো কোনো প্রশ্ন নেই।');
  }

  await ensureAppFontsLoaded(true);
  if (signal?.aborted) throw new Error('cancelled');

  const W = 1654;
  const H = 2339;
  const marginX = 94;
  const colGap = 58;
  const colW = (W - marginX * 2 - colGap) / 2;
  const topY = 128;
  const bottomLimit = H - 122;

  onProgress?.(1, 'প্রচ্ছদ পৃষ্ঠা তৈরি হচ্ছে...');
  await yieldToUi();

  // We render body pages first (without final page number), storing lightweight JPEG data URLs,
  // or render content onto page canvases, stamp header/footer with known totalPages? Wait:
  // If we stamp totalPages onto each canvas BEFORE converting to JPEG, we'd hold canvases in RAM.
  // To keep mobile RAM tiny (O(1) canvas bitmaps!), we stamp the header/watermark immediately
  // and add each finished JPEG page directly to jsPDF, OR stamp totalPages after knowing count
  // using jsPDF text? Actually jsPDF handles ASCII cleanly, or we can just render page number as
  // "পৃষ্ঠা ১", "পৃষ্ঠা ২"... OR compute exact layout dry-run? Wait: dry-run or drawing direct onto jsPDF!
  // Wait: a dry-run measuring lines on ONE single persistent scratch canvas takes ~40ms for 500 questions!
  // Or even simpler: "পৃষ্ঠা X" in Bengali digits looks crisp and authentic, AND we know cover is Page 1!
  // Wait: let's check — in real books footer says `পৃষ্ঠা ১`, `পৃষ্ঠা ২`, etc., OR we can stamp totalPages
  // with a fast pass? Wait: 1 scratch canvas dry-run or `পৃষ্ঠা ১`? Let's do a fast layout pass OR
  // wait: keeping ~40 JPEG strings (~150KB each = 6MB) is tiny, we don't keep canvases, and stamping
  // `পৃষ্ঠা X` is 100% clean, never flickers, and uses literally ONE canvas in total across 1,000+ questions!
  // Let's use 1 reusable canvas (`pageCanvas`), convert to JPEG after each page finishes, and add immediately to `doc`!

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // Page 1: Cover
  const coverUrl = renderCoverDataUrl(W, H, categoryLabel, totalCount, answerKeyMode);
  doc.addImage(coverUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');

  const pageCanvas = document.createElement('canvas');
  const pageScale = 1.25;
  pageCanvas.width = Math.round(W * pageScale);
  pageCanvas.height = Math.round(H * pageScale);
  const ctx = pageCanvas.getContext('2d')!;
  ctx.scale(pageScale, pageScale);

  let currentPageNum = 1; // cover was page 1
  let col = 0; // 0 = left, 1 = right
  let x = marginX;
  let y = topY;

  const startNewPage = (showRule: boolean) => {
    currentPageNum += 1;
    paintCreamPaperAndWatermark(ctx, W, H);
    drawRunningChrome(
      ctx,
      W,
      H,
      marginX,
      categoryLabel,
      currentPageNum,
      currentPageNum, // updated below cleanly as standalone page marker
      showRule,
    );
    // Overwrite center footer cleanly without totalPages denominator so single-pass O(1) RAM works cleanly
    ctx.save();
    ctx.fillStyle = '#f7f2e3';
    ctx.fillRect(W / 2 - 140, H - 90, 280, 42);
    ctx.fillStyle = '#292524';
    ctx.textAlign = 'center';
    ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`পৃষ্ঠা ${toBanglaDigits(currentPageNum)}`, W / 2, H - 62);
    ctx.restore();

    col = 0;
    x = marginX;
    y = topY;
  };

  const commitCurrentPage = async (label: string) => {
    const jpg = pageCanvas.toDataURL('image/jpeg', 0.93);
    doc.addPage('a4', 'portrait');
    doc.addImage(jpg, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    onProgress?.(currentPageNum, label);
    await yieldToUi();
    if (signal?.aborted) throw new Error('cancelled');
  };

  const advanceColumnOrPage = async (
    neededH: number,
    showRule: boolean,
    progressLabel: string,
  ) => {
    if (y + neededH <= bottomLimit) return;
    if (col === 0) {
      col = 1;
      x = marginX + colW + colGap;
      y = topY;
    } else {
      await commitCurrentPage(progressLabel);
      startNewPage(showRule);
    }
  };

  // Start Page 2 for Questions
  startNewPage(true);

  for (let secIdx = 0; secIdx < sections.length; secIdx++) {
    const sec = sections[secIdx];
    if (sec.items.length === 0) continue;

    // Chapter Header block inside current column
    await advanceColumnOrPage(
      95,
      true,
      `অধ্যায় ${toBanglaDigits(secIdx + 1)} · পৃষ্ঠা ${toBanglaDigits(currentPageNum)}`,
    );

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#785312';
    ctx.font = '700 20px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`অধ্যায় ${toBanglaDigits(secIdx + 1)}`, x, y + 22);

    ctx.fillStyle = '#1c1917';
    ctx.font = '700 28px "Noto Sans Bengali", sans-serif';
    const titleLines = wrapTextLines(ctx, sec.name, colW - 20).slice(0, 2);
    let ty = y + 54;
    titleLines.forEach((ln) => {
      ctx.fillText(ln, x, ty);
      ty += 34;
    });

    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, ty - 18);
    ctx.lineTo(x + colW, ty - 18);
    ctx.stroke();

    ctx.fillStyle = '#57534e';
    ctx.textAlign = 'right';
    ctx.font = '600 18px "Noto Sans Bengali", sans-serif';
    ctx.fillText(`${toBanglaDigits(sec.items.length)}টি প্রশ্ন`, x + colW, y + 22);
    ctx.restore();

    y = ty + 10;

    for (let idx = 0; idx < sec.items.length; idx++) {
      if (idx > 0 && idx % 18 === 0) {
        onProgress?.(
          currentPageNum,
          `পৃষ্ঠা ${toBanglaDigits(currentPageNum)} তৈরি হচ্ছে...`,
        );
        await yieldToUi();
        if (signal?.aborted) throw new Error('cancelled');
      }

      const item = sec.items[idx];
      const qNumText = `${toBanglaDigits(idx + 1)}. `;
      const qBody = formatBookText(item.q);

      ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
      const qLines = wrapTextLines(ctx, `${qNumText}${qBody}`, colW);

      const cleanOpts = item.opts.slice(0, 4).map((o) => formatBookText(o));
      const useTwoColOpts = cleanOpts.every((o) => o.length <= 16);

      ctx.font = '500 20px "Noto Sans Bengali", sans-serif';
      let optBlockH = 0;
      const optWrapped: string[][] = [];
      if (useTwoColOpts) {
        const subW = (colW - 58) / 2;
        for (let oi = 0; oi < cleanOpts.length; oi += 2) {
          const leftL = wrapTextLines(ctx, cleanOpts[oi], subW);
          const rightL = cleanOpts[oi + 1]
            ? wrapTextLines(ctx, cleanOpts[oi + 1], subW)
            : [];
          optWrapped.push(leftL, rightL);
          optBlockH += Math.max(leftL.length, rightL.length) * 28 + 2;
        }
      } else {
        cleanOpts.forEach((opt) => {
          const ls = wrapTextLines(ctx, opt, colW - 54);
          optWrapped.push(ls);
          optBlockH += ls.length * 28 + 2;
        });
      }

      const inlineAnsH = !answerKeyMode ? 28 : 0;

      let expLines: string[] = [];
      if (!answerKeyMode && showExp && item.exp) {
        ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
        expLines = wrapTextLines(ctx, formatBookText(item.exp), colW - 44);
      }

      const expBoxH = expLines.length > 0 ? expLines.length * 24 + 36 : 0;
      const blockH = qLines.length * 30 + optBlockH + inlineAnsH + expBoxH + 22;

      await advanceColumnOrPage(
        blockH,
        true,
        `পৃষ্ঠা ${toBanglaDigits(currentPageNum)} তৈরি হচ্ছে...`,
      );

      // Draw Question Stem
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#111827';
      ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
      qLines.forEach((ln) => {
        ctx.fillText(ln, x, y + 22);
        y += 30;
      });
      y += 4;

      // Draw Options with authentic circled Bangla badges
      const badgeR = 11.5;
      if (useTwoColOpts) {
        const subW = (colW - 58) / 2;
        const col2Offset = 28 + subW + 24;
        for (let oi = 0; oi < cleanOpts.length; oi += 2) {
          const leftLines = optWrapped[oi] || [];
          const rightLines = optWrapped[oi + 1] || [];
          const leftCorrect = !answerKeyMode && oi === item.ans;
          const rightCorrect = !answerKeyMode && oi + 1 === item.ans;

          drawGuideOptionBadge(
            ctx,
            x + 22,
            y + 13,
            badgeR,
            OPTION_LETTERS[oi],
            leftCorrect,
            '#0b4634',
          );
          ctx.fillStyle = leftCorrect ? '#0b4634' : '#292524';
          ctx.font = leftCorrect
            ? '700 20px "Noto Sans Bengali", sans-serif'
            : '500 20px "Noto Sans Bengali", sans-serif';
          leftLines.forEach((ln, li) => {
            ctx.fillText(ln, x + 40, y + 20 + li * 28);
          });

          if (rightLines.length > 0) {
            drawGuideOptionBadge(
              ctx,
              x + col2Offset,
              y + 13,
              badgeR,
              OPTION_LETTERS[oi + 1],
              rightCorrect,
              '#0b4634',
            );
            ctx.fillStyle = rightCorrect ? '#0b4634' : '#292524';
            ctx.font = rightCorrect
              ? '700 20px "Noto Sans Bengali", sans-serif'
              : '500 20px "Noto Sans Bengali", sans-serif';
            rightLines.forEach((ln, li) => {
              ctx.fillText(ln, x + col2Offset + 18, y + 20 + li * 28);
            });
          }

          y += Math.max(leftLines.length, rightLines.length) * 28 + 2;
        }
      } else {
        cleanOpts.forEach((_, oi) => {
          const ls = optWrapped[oi] || [];
          const isCorrect = !answerKeyMode && oi === item.ans;
          drawGuideOptionBadge(
            ctx,
            x + 22,
            y + 13,
            badgeR,
            OPTION_LETTERS[oi],
            isCorrect,
            '#0b4634',
          );
          ctx.fillStyle = isCorrect ? '#0b4634' : '#292524';
          ctx.font = isCorrect
            ? '700 20px "Noto Sans Bengali", sans-serif'
            : '500 20px "Noto Sans Bengali", sans-serif';
          ls.forEach((ln) => {
            ctx.fillText(ln, x + 40, y + 20);
            y += 28;
          });
          y += 2;
        });
      }

      // Inline right-aligned "উত্তর : ●" badge (when answers are shown inline)
      if (!answerKeyMode) {
        const rightLabelX = x + colW - 36;
        ctx.fillStyle = '#1c1917';
        ctx.textAlign = 'right';
        ctx.font = '700 18.5px "Noto Sans Bengali", sans-serif';
        ctx.fillText('উত্তর:', rightLabelX - 18, y + 18);
        drawGuideOptionBadge(
          ctx,
          rightLabelX + 4,
          y + 12,
          12,
          OPTION_LETTERS[item.ans] || '—',
          true,
          '#1c1917',
        );
        ctx.textAlign = 'left';
        y += 26;
      }

      // Draw Explanation Box with dark "ব্যাখ্যা" pill badge
      if (expLines.length > 0) {
        y += 4;
        const boxH = expLines.length * 24 + 34;
        ctx.fillStyle = 'rgba(239, 232, 211, 0.92)';
        ctx.fillRect(x + 14, y, colW - 18, boxH);
        ctx.strokeStyle = '#c8ba98';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x + 14, y, colW - 18, boxH);

        ctx.fillStyle = '#1c1917';
        ctx.fillRect(x + 14, y, 4, boxH);

        // Dark pill "ব্যাখ্যা"
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(x + 24, y + 7, 66, 22);
        ctx.fillStyle = '#f7f2e3';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 14.5px "Noto Sans Bengali", sans-serif';
        ctx.fillText('ব্যাখ্যা', x + 57, y + 18);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#292524';
        ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
        let ey = y + 48;
        expLines.forEach((ln) => {
          ctx.fillText(ln, x + 24, ey);
          ey += 24;
        });
        y += boxH;
      }

      y += 16;
      ctx.restore();
    }

    y += 16;
  }

  // Commit last question page
  await commitCurrentPage(`পৃষ্ঠা ${toBanglaDigits(currentPageNum)} সম্পন্ন`);

  // Optional Answer Key Appendix Pages
  if (answerKeyMode) {
    startNewPage(false);
    y = topY;

    ctx.save();
    ctx.fillStyle = '#1c1917';
    ctx.textAlign = 'left';
    ctx.font = '700 32px "Noto Sans Bengali", sans-serif';
    ctx.fillText('উত্তরমালা পরিশিষ্ট (Answer Key)', marginX, y + 26);
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(marginX, y + 44);
    ctx.lineTo(W - marginX, y + 44);
    ctx.stroke();
    ctx.restore();
    y += 74;

    const gridCols = 8;
    const cellGap = 12;
    const gridW = W - marginX * 2;
    const cellW = (gridW - cellGap * (gridCols - 1)) / gridCols;
    const cellH = 44;

    for (let s = 0; s < sections.length; s++) {
      const sec = sections[s];
      if (sec.items.length === 0) continue;

      if (y + 90 > bottomLimit) {
        await commitCurrentPage(`উত্তরমালা · পৃষ্ঠা ${toBanglaDigits(currentPageNum)}`);
        startNewPage(false);
        y = topY;
      }

      ctx.save();
      ctx.fillStyle = '#0b4634';
      ctx.textAlign = 'left';
      ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
      ctx.fillText(sec.name, marginX, y + 22);
      ctx.restore();
      y += 38;

      for (let i = 0; i < sec.items.length; i++) {
        const colIdx = i % gridCols;
        if (colIdx === 0 && y + cellH > bottomLimit) {
          await commitCurrentPage(`উত্তরমালা · পৃষ্ঠা ${toBanglaDigits(currentPageNum)}`);
          startNewPage(false);
          y = topY;
        }
        const cx = marginX + colIdx * (cellW + cellGap);
        ctx.save();
        ctx.fillStyle = 'rgba(251, 247, 236, 0.85)';
        ctx.fillRect(cx, y, cellW, cellH);
        ctx.strokeStyle = '#cfc3a4';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(cx, y, cellW, cellH);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1c1917';
        ctx.font = '700 19px "Noto Sans Bengali", sans-serif';
        const ansChar = OPTION_LETTERS[sec.items[i].ans] || '—';
        ctx.fillText(`${toBanglaDigits(i + 1)}. ${ansChar}`, cx + cellW / 2, y + cellH / 2 + 1);
        ctx.restore();

        if (colIdx === gridCols - 1 || i === sec.items.length - 1) {
          y += cellH + cellGap;
        }
      }
      y += 18;
    }

    await commitCurrentPage(`উত্তরমালা সম্পন্ন`);
  }

  // Release canvas memory
  pageCanvas.width = 0;
  pageCanvas.height = 0;

  if (signal?.aborted) throw new Error('cancelled');

  onProgress?.(currentPageNum, 'PDF ফাইল সংরক্ষণ হচ্ছে...');
  await yieldToUi();

  const pdfBlob = doc.output('blob');
  const safeName =
    categoryLabel
      .replace(/[^\u0980-\u09FFa-zA-Z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'All-Subjects';
  triggerBlobDownload(pdfBlob, `Proggachorcha-GuideBook-${safeName}.pdf`);
}
