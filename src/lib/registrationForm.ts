import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import type { Contest, ContestRegistration } from '../types';
import {
  ensureAppFontsLoaded,
  formatDhakaDateTime,
  formatDurationBn,
  formatScoreBn,
  getContestDurationMinutes,
  toBanglaDigits,
  triggerBlobDownload,
} from './bangladesh';
import { buildContestShareUrl } from './contestsApi';
import { canvasToPngBlob, drawProggachorchaSeal } from './printAssets';

const CONTEST_TYPE_BN: Record<string, string> = {
  weekly: 'সাপ্তাহিক',
  monthly: 'মাসিক',
  special: 'বিশেষ',
  model: 'মডেল টেস্ট',
};

const REG_STATUS_BN: Record<string, string> = {
  approved: 'অনুমোদিত',
  pending: 'অনুমোদনের অপেক্ষায়',
  rejected: 'প্রত্যাখ্যাত',
};

function drawRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 0,
): void {
  if (r <= 0) {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.closePath();
    return;
  }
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

function drawBookStarEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#b98622';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(4, -14);
  ctx.lineTo(14, -10);
  ctx.lineTo(4, -6);
  ctx.lineTo(0, 4);
  ctx.lineTo(-4, -6);
  ctx.lineTo(-14, -10);
  ctx.lineTo(-4, -14);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#064e3b';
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

/**
 * Renders an authentic A4 portrait (1654 x 2339 px) Bangladeshi institutional
 * Contest Registration Form / Admit Card.
 * - Pass `registration` for a pre-filled candidate Admit Card / Registration Form
 * - Omit `registration` for a blank printable Registration Form
 * Strictly zero email PII. Uses existing app fonts; Great Vibes ONLY for "Nafi".
 */
export async function renderRegistrationFormCanvas(
  contest: Contest,
  registration?: ContestRegistration,
): Promise<HTMLCanvasElement> {
  await ensureAppFontsLoaded(true);

  const W = 1654;
  const H = 2339;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Pure white A4 paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Classic institutional double border (emerald outer, gold hairline inner)
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 6;
  ctx.strokeRect(56, 56, W - 112, H - 112);

  ctx.strokeStyle = '#b98622';
  ctx.lineWidth = 2;
  ctx.strokeRect(70, 70, W - 140, H - 140);

  // Small corner registration marks
  ctx.fillStyle = '#064e3b';
  ctx.fillRect(50, 50, 22, 6);
  ctx.fillRect(50, 50, 6, 22);
  ctx.fillRect(W - 72, 50, 22, 6);
  ctx.fillRect(W - 56, 50, 6, 22);
  ctx.fillRect(50, H - 56, 22, 6);
  ctx.fillRect(50, H - 72, 6, 22);
  ctx.fillRect(W - 72, H - 56, 22, 6);
  ctx.fillRect(W - 56, H - 72, 6, 22);

  // 1. Header Band
  const isFilled = Boolean(registration);
  drawBookStarEmblem(ctx, W / 2, 134);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#064e3b';
  ctx.font = '700 58px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W / 2, 214);

  ctx.fillStyle = '#475569';
  ctx.font = '600 21px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রিলিমিনারি অনুশীলন ও অনলাইন প্রতিযোগিতা', W / 2, 248);

  // Formal Form Title Bar
  drawRect(ctx, 210, 274, W - 420, 62, 8);
  ctx.fillStyle = '#064e3b';
  ctx.fill();
  ctx.strokeStyle = '#b98622';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#f8e6b0';
  ctx.font = '700 31px "Noto Sans Bengali", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    isFilled ? 'নিবন্ধন ফরম ও প্রবেশপত্র' : 'প্রতিযোগিতার নিবন্ধন ফরম (খালি)',
    W / 2,
    306,
  );
  ctx.textBaseline = 'alphabetic';

  // Contest Title
  ctx.fillStyle = '#0f172a';
  let tSize = 35;
  ctx.font = `700 ${tSize}px "Noto Sans Bengali", sans-serif`;
  while (ctx.measureText(contest.title).width > W - 260 && tSize > 23) {
    tSize -= 2;
    ctx.font = `700 ${tSize}px "Noto Sans Bengali", sans-serif`;
  }
  ctx.fillText(truncateText(ctx, contest.title, W - 240), W / 2, 386);

  // Horizontal divider under header
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(116, 412);
  ctx.lineTo(W - 116, 412);
  ctx.stroke();

  // 2. Roll Number Boxes + QR Verification Block
  const rowTop = 436;
  const rollDigits = (registration?.roll || '').padEnd(6, ' ').slice(0, 6).split('');

  ctx.textAlign = 'left';
  ctx.fillStyle = '#064e3b';
  ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
  ctx.fillText('স্থায়ী ৬-অঙ্কের রোল নম্বর (Roll No.):', 116, rowTop + 34);

  const boxSize = 78;
  const boxGap = 12;
  rollDigits.forEach((ch, idx) => {
    const bx = 116 + idx * (boxSize + boxGap);
    const by = rowTop + 56;
    drawRect(ctx, bx, by, boxSize, boxSize, 8);
    ctx.fillStyle = ch.trim() ? '#f1f7f4' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (ch.trim()) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#053b2c';
      ctx.font = '700 44px "Noto Sans Bengali", "IBM Plex Mono", sans-serif';
      ctx.fillText(toBanglaDigits(ch), bx + boxSize / 2, by + boxSize / 2 + 2);
      ctx.textBaseline = 'alphabetic';
    }
  });

  // Status Stamp next to Roll Boxes
  ctx.textAlign = 'left';
  if (registration) {
    const statusText = REG_STATUS_BN[registration.status] || 'নিবন্ধিত';
    const isOk = registration.status === 'approved';
    const isBad = registration.status === 'rejected';
    drawRect(ctx, 116, rowTop + 158, 360, 48, 8);
    ctx.fillStyle = isOk ? '#e8f5ee' : isBad ? '#fdecec' : '#fef6e4';
    ctx.fill();
    ctx.strokeStyle = isOk ? '#0b6e4f' : isBad ? '#b91c1c' : '#b45309';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = isOk ? '#064e3b' : isBad ? '#991b1b' : '#92400e';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(`অবস্থা: ${statusText}`, 138, rowTop + 183);
    ctx.textBaseline = 'alphabetic';
  } else {
    ctx.fillStyle = '#475569';
    ctx.font = '600 21px "Noto Sans Bengali", sans-serif';
    ctx.fillText('অবস্থা:   ☐ অনুমোদিত   ☐ অপেক্ষমান', 116, rowTop + 186);
  }

  // Right side: QR Code for direct contest access / verification
  const shareUrl = buildContestShareUrl(contest.id);
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, shareUrl, {
    width: 162,
    margin: 1,
    color: { dark: '#053b2c', light: '#ffffff' },
  });
  drawRect(ctx, W - 310, rowTop + 14, 194, 194, 10);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#b98622';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.drawImage(qrCanvas, W - 294, rowTop + 30, 162, 162);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#334155';
  ctx.font = '600 17px "Noto Sans Bengali", sans-serif';
  ctx.fillText('QR স্ক্যান করে প্রতিযোগিতায় যান', W - 213, rowTop + 232);

  // 3. Candidate Information Table (Formal Ruled Rows)
  const tblX = 116;
  const tblW = W - 232;
  let cy = 700;

  // Section header
  drawRect(ctx, tblX, cy, tblW, 46, 6);
  ctx.fillStyle = '#edf5f1';
  ctx.fill();
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#064e3b';
  ctx.font = '700 23px "Noto Sans Bengali", sans-serif';
  ctx.fillText('ক. পরীক্ষার্থীর তথ্য (Candidate Information)', tblX + 20, cy + 24);
  ctx.textBaseline = 'alphabetic';
  cy += 56;

  const drawFormRow = (label: string, value: string, h = 64) => {
    drawRect(ctx, tblX, cy, tblW, h, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Vertical split line
    ctx.beginPath();
    ctx.moveTo(tblX + 430, cy);
    ctx.lineTo(tblX + 430, cy + h);
    ctx.stroke();

    // Subtle tint on label cell
    ctx.fillStyle = '#f8faf9';
    ctx.fillRect(tblX + 1, cy + 1, 428, h - 2);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1e293b';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText(label, tblX + 20, cy + h / 2 + 1);

    ctx.fillStyle = value ? '#0f172a' : '#94a3b8';
    ctx.font = `${value ? 700 : 500} 24px "Noto Sans Bengali", "IBM Plex Mono", sans-serif`;
    ctx.fillText(
      truncateText(ctx, value || '................................................................', tblW - 470),
      tblX + 454,
      cy + h / 2 + 1,
    );
    ctx.textBaseline = 'alphabetic';
    cy += h;
  };

  drawFormRow('পূর্ণ নাম (সনদপত্রে মুদ্রিত হবে)', registration?.fullName || '');
  drawFormRow(
    'ইউজারনেম (ঐচ্ছিক)',
    registration?.username ? `@${registration.username}` : '',
  );
  drawFormRow(
    'নিবন্ধনের তারিখ ও সময়',
    registration?.registeredAtMs
      ? formatDhakaDateTime(registration.registeredAtMs)
      : '',
  );
  drawFormRow(
    'নিবন্ধনের মাধ্যম',
    registration
      ? registration.addedByAdmin
        ? 'অ্যাডমিন কর্তৃক যুক্ত (বিলম্বিত নিবন্ধন)'
        : 'অনলাইন নিবন্ধন (প্রজ্ঞাচর্চা)'
      : '☐ অনলাইন নিবন্ধন    ☐ বিলম্বিত নিবন্ধন',
  );

  // 4. Contest & Exam Schedule Table
  cy += 30;
  drawRect(ctx, tblX, cy, tblW, 46, 6);
  ctx.fillStyle = '#edf5f1';
  ctx.fill();
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#064e3b';
  ctx.font = '700 23px "Noto Sans Bengali", sans-serif';
  ctx.fillText('খ. প্রতিযোগিতা ও পরীক্ষার বিবরণ (Examination Details)', tblX + 20, cy + 24);
  ctx.textBaseline = 'alphabetic';
  cy += 56;

  const fullMarks = contest.questionCount * contest.marksPerQuestion;
  const durationLabel = formatDurationBn(getContestDurationMinutes(contest));

  drawFormRow('প্রতিযোগিতার নাম', contest.title);
  drawFormRow('প্রতিযোগিতার ধরন', CONTEST_TYPE_BN[contest.type] || contest.type);
  drawFormRow('পরীক্ষা শুরুর সময় (BST)', formatDhakaDateTime(contest.startAtMs));
  drawFormRow('পরীক্ষা শেষের সময় (BST)', formatDhakaDateTime(contest.endAtMs));
  drawFormRow('নিবন্ধনের শেষ সময় (BST)', formatDhakaDateTime(contest.regDeadlineMs));
  drawFormRow(
    'প্রশ্ন সংখ্যা, সময় ও পূর্ণমান',
    `${toBanglaDigits(contest.questionCount)} টি প্রশ্ন  •  ${durationLabel}  •  পূর্ণমান ${formatScoreBn(fullMarks)}`,
  );
  drawFormRow(
    'প্রতিটি প্রশ্নের মান / নেগেটিভ মার্ক',
    `সঠিক: +${formatScoreBn(contest.marksPerQuestion)}  •  ভুল: −${formatScoreBn(contest.negativeMark)}`,
  );
  drawFormRow('ফলাফল প্রকাশের সম্ভাব্য সময়', formatDhakaDateTime(contest.resultAtMs));

  // 5. Rules & Instructions Box
  cy += 30;
  const rulesH = 250;
  drawRect(ctx, tblX, cy, tblW, rulesH, 10);
  ctx.fillStyle = '#fcfaf4';
  ctx.fill();
  ctx.strokeStyle = '#b98622';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8b5e0f';
  ctx.font = '700 24px "Noto Sans Bengali", sans-serif';
  ctx.fillText('গ. পরীক্ষার্থীর জন্য জরুরি নির্দেশনা:', tblX + 24, cy + 40);

  const rules = [
    '১. অনুমোদিত নিবন্ধিত পরীক্ষার্থীরাই কেবল নির্ধারিত সময়ে পরীক্ষায় প্রবেশ করতে পারবেন।',
    '২. একজন পরীক্ষার্থী কেবল একবারই পরীক্ষায় অংশ নিতে পারবেন; শেষ সময়ের পরে প্রবেশ করা যাবে না।',
    '৩. পরীক্ষা চলাকালীন ট্যাব বা অ্যাপ পরিবর্তন করলে ১ বার সতর্ক করা হবে, ২য় বার উত্তরপত্র স্বয়ংক্রিয়ভাবে জমা হবে।',
    '৪. প্রতিটি উত্তর সাথে সাথে সংরক্ষিত হয়। আপনার প্রশ্নপত্র ও অপশনক্রম সম্পূর্ণ স্বতন্ত্রভাবে সাজানো থাকবে।',
    '৫. ফলাফল প্রকাশের পর মেধাতালিকা, প্রশ্নপত্র ও উত্তরপত্র, OMR শিট এবং QR যাচাইকৃত সনদপত্র সংগ্রহ করা যাবে।',
  ];
  ctx.fillStyle = '#1e293b';
  ctx.font = '500 21px "Noto Sans Bengali", sans-serif';
  let ry = cy + 84;
  rules.forEach((ln) => {
    ctx.fillText(truncateText(ctx, ln, tblW - 48), tblX + 24, ry);
    ry += 38;
  });

  // 6. Footer: Digital Verification / Signature Line | Seal | Founder Signature
  const footerY = H - 224;

  if (isFilled) {
    // Digital Registration Verification Box (no wet-ink signature needed!)
    drawRect(ctx, 116, footerY - 76, 430, 146, 10);
    ctx.fillStyle = '#f4f9f6';
    ctx.fill();
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#064e3b';
    ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
    ctx.fillText('ডিজিটাল নিবন্ধন প্রত্যয়ন', 140, footerY - 34);
    ctx.fillStyle = '#334155';
    ctx.font = '500 18px "Noto Sans Bengali", sans-serif';
    ctx.fillText('অনলাইন নিবন্ধনে হাতে স্বাক্ষরের প্রয়োজন নেই।', 140, footerY + 2);
    ctx.fillText(
      `রোল: ${toBanglaDigits(registration?.roll || '')}  •  ${registration?.status === 'approved' ? 'যাচাইকৃত' : 'অপেক্ষমান'}`,
      140,
      footerY + 36,
    );
  } else {
    // Blank printable form: neat line for offline applicant signature/date
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(116, footerY + 22);
    ctx.lineTo(506, footerY + 22);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1e293b';
    ctx.font = '700 21px "Noto Sans Bengali", sans-serif';
    ctx.fillText('আবেদনকারীর স্বাক্ষর ও তারিখ', 311, footerY + 56);
  }

  // Center Official Seal
  drawProggachorchaSeal(ctx, W / 2, footerY - 6, 82, '#064e3b');

  // Right: Authorized "Nafi" signature strictly in Great Vibes
  ctx.textAlign = 'center';
  ctx.fillStyle = '#053b2c';
  ctx.font = '400 104px "Great Vibes", cursive';
  ctx.fillText('Nafi', W - 311, footerY + 8);

  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(W - 506, footerY + 22);
  ctx.lineTo(W - 116, footerY + 22);
  ctx.stroke();

  ctx.fillStyle = '#064e3b';
  ctx.font = '700 22px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রতিষ্ঠাতা ও প্রধান সমন্বয়ক', W - 311, footerY + 56);
  ctx.fillStyle = '#475569';
  ctx.font = '600 19px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W - 311, footerY + 86);

  // Bottom Site URL
  ctx.textAlign = 'center';
  ctx.fillStyle = '#475569';
  ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('proggachorcha.github.io/BCS-MCQ-', W / 2, H - 96);

  return canvas;
}

export async function downloadRegistrationFormPdf(
  contest: Contest,
  registration?: ContestRegistration,
): Promise<void> {
  const canvas = await renderRegistrationFormCanvas(contest, registration);
  const imgData = canvas.toDataURL('image/jpeg', 0.92);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  const nameTag = registration ? registration.roll : 'Blank';
  triggerBlobDownload(
    pdf.output('blob'),
    `RegistrationForm-${contest.id.slice(-5)}-${nameTag}.pdf`,
  );
}

export async function downloadRegistrationFormPng(
  contest: Contest,
  registration?: ContestRegistration,
): Promise<void> {
  const canvas = await renderRegistrationFormCanvas(contest, registration);
  const blob = await canvasToPngBlob(canvas);
  const nameTag = registration ? registration.roll : 'Blank';
  triggerBlobDownload(blob, `RegistrationForm-${contest.id.slice(-5)}-${nameTag}.png`);
}

export async function downloadAllRegistrationFormsZip(
  contest: Contest,
  registrations: ContestRegistration[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const zip = new JSZip();
  for (let i = 0; i < registrations.length; i++) {
    const reg = registrations[i];
    const canvas = await renderRegistrationFormCanvas(contest, reg);
    const blob = await canvasToPngBlob(canvas);
    const safeName = reg.fullName.replace(/[^a-zA-Z0-9\u0980-\u09FF]+/g, '_');
    zip.file(`Form_${reg.roll}_${safeName}.png`, blob);
    onProgress?.(i + 1, registrations.length);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `RegistrationForms-${contest.id.slice(-5)}.zip`);
}
