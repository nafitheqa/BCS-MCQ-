import React, { useEffect, useState } from 'react';
import { Award, Download, Loader2, Printer, ShieldCheck, X } from 'lucide-react';
import { jsPDF } from 'jspdf';
import type { User } from 'firebase/auth';
import { triggerBlobDownload } from '../lib/bangladesh';
import { sanitizePublicDisplayName } from '../lib/gamification';

interface MembershipCertificateModalProps {
  open: boolean;
  user: User;
  username?: string;
  onClose: () => void;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCornerFlourish(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  sx: number,
  sy: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, sy);

  // Soft gold corner fan accent
  ctx.fillStyle = 'rgba(196, 150, 53, 0.10)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(138, 0);
  ctx.lineTo(0, 138);
  ctx.closePath();
  ctx.fill();

  // Outer antique gold L-bracket
  ctx.strokeStyle = '#b9892d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 118);
  ctx.lineTo(0, 18);
  ctx.quadraticCurveTo(0, 0, 18, 0);
  ctx.lineTo(118, 0);
  ctx.stroke();

  // Inner deep emerald filigree bracket
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(22, 92);
  ctx.lineTo(22, 30);
  ctx.quadraticCurveTo(22, 22, 30, 22);
  ctx.lineTo(92, 22);
  ctx.stroke();

  // Curved leaf scroll flourish
  ctx.strokeStyle = '#c99b3b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(38, 62);
  ctx.quadraticCurveTo(38, 38, 62, 38);
  ctx.stroke();

  // Corner diamond rosette
  ctx.fillStyle = '#c99b3b';
  ctx.beginPath();
  ctx.moveTo(34, 18);
  ctx.lineTo(48, 34);
  ctx.lineTo(34, 50);
  ctx.lineTo(20, 34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#053b2c';
  ctx.beginPath();
  ctx.arc(34, 34, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Side pearl accents
  ctx.fillStyle = '#c99b3b';
  ctx.beginPath();
  ctx.arc(82, 22, 4.5, 0, Math.PI * 2);
  ctx.arc(22, 82, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMidEdgeDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  horizontal: boolean,
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (!horizontal) ctx.rotate(Math.PI / 2);

  // Small backdrop clear so line doesn't cut awkwardly
  ctx.fillStyle = '#fcf8ee';
  ctx.fillRect(-26, -10, 52, 20);

  ctx.fillStyle = '#c49635';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(14, 0);
  ctx.lineTo(0, 10);
  ctx.lineTo(-14, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#064e3b';
  ctx.beginPath();
  ctx.arc(-20, 0, 3.5, 0, Math.PI * 2);
  ctx.arc(20, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawOrnamentalDivider(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  halfSpan: number,
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const gradL = ctx.createLinearGradient(cx - halfSpan, y, cx - 22, y);
  gradL.addColorStop(0, 'rgba(196, 150, 53, 0)');
  gradL.addColorStop(0.45, 'rgba(196, 150, 53, 0.85)');
  gradL.addColorStop(1, '#c49635');
  ctx.strokeStyle = gradL;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - halfSpan, y);
  ctx.lineTo(cx - 24, y);
  ctx.stroke();

  const gradR = ctx.createLinearGradient(cx + 22, y, cx + halfSpan, y);
  gradR.addColorStop(0, '#c49635');
  gradR.addColorStop(0.55, 'rgba(196, 150, 53, 0.85)');
  gradR.addColorStop(1, 'rgba(196, 150, 53, 0)');
  ctx.strokeStyle = gradR;
  ctx.beginPath();
  ctx.moveTo(cx + 24, y);
  ctx.lineTo(cx + halfSpan, y);
  ctx.stroke();

  // Center diamond + flanking dots
  ctx.fillStyle = '#c49635';
  ctx.beginPath();
  ctx.moveTo(cx, y - 10);
  ctx.lineTo(cx + 12, y);
  ctx.lineTo(cx, y + 10);
  ctx.lineTo(cx - 12, y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#064e3b';
  ctx.beginPath();
  ctx.arc(cx, y, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCrestEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle gold star above open book (inspired by Proggachorcha icon)
  ctx.fillStyle = '#f8e3a1';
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

  // Stylized open book
  ctx.strokeStyle = '#f0cb72';
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-24, 4);
  ctx.quadraticCurveTo(-12, 1, 0, 7);
  ctx.lineTo(0, 24);
  ctx.quadraticCurveTo(-12, 19, -24, 21);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(24, 4);
  ctx.quadraticCurveTo(12, 1, 0, 7);
  ctx.lineTo(0, 24);
  ctx.quadraticCurveTo(12, 19, 24, 21);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

function drawOfficialSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Soft elevation shadow under seal
  ctx.save();
  ctx.shadowColor = 'rgba(5, 43, 32, 0.24)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;

  // Satin ribbon tails (emerald + antique gold edge)
  const leftRibbon = ctx.createLinearGradient(-56, 60, -8, 168);
  leftRibbon.addColorStop(0, '#043829');
  leftRibbon.addColorStop(1, '#086348');
  ctx.fillStyle = leftRibbon;
  ctx.beginPath();
  ctx.moveTo(-42, 68);
  ctx.lineTo(-68, 168);
  ctx.lineTo(-34, 146);
  ctx.lineTo(-6, 170);
  ctx.lineTo(-6, 68);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d4a33d';
  ctx.lineWidth = 2;
  ctx.stroke();

  const rightRibbon = ctx.createLinearGradient(6, 60, 68, 168);
  rightRibbon.addColorStop(0, '#054433');
  rightRibbon.addColorStop(1, '#097355');
  ctx.fillStyle = rightRibbon;
  ctx.beginPath();
  ctx.moveTo(42, 68);
  ctx.lineTo(68, 168);
  ctx.lineTo(34, 146);
  ctx.lineTo(6, 170);
  ctx.lineTo(6, 68);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d4a33d';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Scalloped metallic gold foil rosette
  const points = 28;
  const outerR = 104;
  const innerR = 92;
  const goldGrad = ctx.createRadialGradient(-26, -26, 10, 0, 0, outerR);
  goldGrad.addColorStop(0, '#fff0bb');
  goldGrad.addColorStop(0.45, '#dfb04b');
  goldGrad.addColorStop(0.8, '#b98622');
  goldGrad.addColorStop(1, '#845b0e');

  ctx.fillStyle = goldGrad;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#6f4b0c';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Inner embossed gold bevel ring
  ctx.strokeStyle = '#f8e5a4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 81, 0, Math.PI * 2);
  ctx.stroke();

  // Deep royal emerald medallion core
  const medGrad = ctx.createRadialGradient(-16, -20, 6, 0, 0, 74);
  medGrad.addColorStop(0, '#09634a');
  medGrad.addColorStop(1, '#042e22');
  ctx.fillStyle = medGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#f2d37c';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, 65, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle dashed ring inside medallion
  ctx.save();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = 'rgba(242, 211, 124, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f7df94';
  ctx.font = '700 26px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞা', 0, -14);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px "Cinzel", Georgia, serif';
  ctx.fillText('VERIFIED', 0, 14);
  ctx.font = '600 14px "Cinzel", Georgia, serif';
  ctx.fillText('MEMBER', 0, 32);

  ctx.restore();
}

async function ensureCertificateFontsLoaded() {
  if (!document.fonts) return;
  await Promise.allSettled([
    document.fonts.load('700 76px "Cinzel"'),
    document.fonts.load('600 28px "Cinzel"'),
    document.fonts.load('700 96px "Cormorant Garamond"'),
    document.fonts.load('600 48px "Cormorant Garamond"'),
    document.fonts.load('italic 600 50px "Cormorant Garamond"'),
    document.fonts.load('400 128px "Great Vibes"'),
    document.fonts.load('700 42px "Noto Sans Bengali"'),
    document.fonts.load('600 30px "Noto Sans Bengali"'),
    document.fonts.load('600 30px "IBM Plex Mono"'),
    document.fonts.load('600 22px "Plus Jakarta Sans"'),
  ]);
  await document.fonts.ready;
}

async function buildCertificateDataUrl(
  user: User,
  username: string | undefined,
): Promise<string> {
  await ensureCertificateFontsLoaded();

  const W = 2400;
  const H = 1700;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // 1. Warm archival ivory parchment backdrop
  ctx.fillStyle = '#fdfaf2';
  ctx.fillRect(0, 0, W, H);

  const bgGlow = ctx.createRadialGradient(W / 2, H * 0.44, 140, W / 2, H / 2, 1260);
  bgGlow.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  bgGlow.addColorStop(0.55, 'rgba(249, 241, 220, 0.48)');
  bgGlow.addColorStop(1, 'rgba(227, 212, 174, 0.42)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

  // Subtle royal side diagonal sheen (top-left & bottom-right)
  ctx.save();
  ctx.fillStyle = 'rgba(6, 78, 59, 0.045)';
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

  // Outer royal emerald border band with fine inner gold edge
  ctx.fillStyle = '#053b2c';
  ctx.fillRect(0, 0, W, 28);
  ctx.fillRect(0, H - 28, W, 28);
  ctx.fillRect(0, 0, 28, H);
  ctx.fillRect(W - 28, 0, 28, H);

  // Beveled antique gold outer frame
  ctx.strokeStyle = '#c49635';
  ctx.lineWidth = 7;
  ctx.strokeRect(52, 52, W - 104, H - 104);

  // Inner deep emerald frame
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 3;
  ctx.strokeRect(72, 72, W - 144, H - 144);

  // Delicate inner antique gold hairline
  ctx.strokeStyle = 'rgba(196, 150, 53, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(86, 86, W - 172, H - 172);

  // Mid-edge diamond clasps
  drawMidEdgeDiamond(ctx, W / 2, 72, true);
  drawMidEdgeDiamond(ctx, W / 2, H - 72, true);
  drawMidEdgeDiamond(ctx, 72, H / 2, false);
  drawMidEdgeDiamond(ctx, W - 72, H / 2, false);

  // 4 Ornate corner flourishes
  drawCornerFlourish(ctx, 98, 98, 1, 1);
  drawCornerFlourish(ctx, W - 98, 98, -1, 1);
  drawCornerFlourish(ctx, 98, H - 98, 1, -1);
  drawCornerFlourish(ctx, W - 98, H - 98, -1, -1);

  // Subtle guilloché concentric watermark rings
  ctx.save();
  ctx.translate(W / 2, H * 0.49);
  ctx.strokeStyle = 'rgba(6, 78, 59, 0.042)';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(0, 0, 410, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(196, 150, 53, 0.065)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 368, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([8, 14]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 336, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 2. Top Royal Academy Crest Badge with Emblem
  ctx.save();
  const crestW = 350;
  const crestH = 78;
  const crestX = W / 2 - crestW / 2;
  const crestY = 148;
  drawRoundedRectPath(ctx, crestX, crestY, crestW, crestH, 20);
  const crestGrad = ctx.createLinearGradient(crestX, crestY, crestX + crestW, crestY + crestH);
  crestGrad.addColorStop(0, '#04382a');
  crestGrad.addColorStop(0.5, '#075e45');
  crestGrad.addColorStop(1, '#04382a');
  ctx.fillStyle = crestGrad;
  ctx.fill();
  ctx.strokeStyle = '#d9ac4b';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Fine inner border on crest
  drawRoundedRectPath(ctx, crestX + 6, crestY + 6, crestW - 12, crestH - 12, 15);
  ctx.strokeStyle = 'rgba(248, 227, 161, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawCrestEmblem(ctx, crestX + 76, crestY + 38);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f6dc8d';
  ctx.font = '700 38px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', crestX + 122, crestY + 41);
  ctx.restore();

  // 3. Header Titles (Refined, balanced, clearly readable)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#064e3b';
  ctx.font = '600 28px "Cinzel", Georgia, serif';
  ctx.fillText('PROGGACHORCHA  ·  OFFICIAL MEMBER CREDENTIAL', W / 2, 286);

  // Main Diploma Title (auto-fitted safely inside the frame)
  let titleSize = 74;
  ctx.font = `700 ${titleSize}px "Cinzel", Georgia, serif`;
  while (ctx.measureText('CERTIFICATE OF MEMBERSHIP').width > 1940 && titleSize > 52) {
    titleSize -= 2;
    ctx.font = `700 ${titleSize}px "Cinzel", Georgia, serif`;
  }
  ctx.fillStyle = '#072c22';
  ctx.fillText('CERTIFICATE OF MEMBERSHIP', W / 2, 384);

  drawOrnamentalDivider(ctx, W / 2, 418, 460);

  ctx.fillStyle = '#8b5e0f';
  ctx.font = '700 42px "Noto Sans Bengali", sans-serif';
  ctx.fillText('সদস্যপদ সনদপত্র', W / 2, 486);

  // 4. Presentation & Recipient Name
  ctx.fillStyle = '#364840';
  ctx.font = 'italic 600 50px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('This distinguished certificate is proudly presented to', W / 2, 588);

  const rawDisplay = sanitizePublicDisplayName(
    user.displayName || user.email?.split('@')[0],
    'Proggachorcha Member',
  );
  let nameSize = 98;
  ctx.font = `700 ${nameSize}px "Cormorant Garamond", "Noto Sans Bengali", Georgia, serif`;
  while (ctx.measureText(rawDisplay).width > 1760 && nameSize > 54) {
    nameSize -= 4;
    ctx.font = `700 ${nameSize}px "Cormorant Garamond", "Noto Sans Bengali", Georgia, serif`;
  }
  ctx.fillStyle = '#05382a';
  ctx.fillText(rawDisplay, W / 2, 720);

  // Elegant tapered golden flourish underline under member name
  const nameLineHalf = Math.min(760, Math.max(400, ctx.measureText(rawDisplay).width * 0.56));
  drawOrnamentalDivider(ctx, W / 2, 756, nameLineHalf, 0.9);

  // Member Handle + ID in a crisp beveled credential bar (strictly zero email PII!)
  const memberCode = `PRG-${user.uid.slice(0, 8).toUpperCase()}`;
  const identityLine = username
    ? `@${username}   ·   MEMBER ID: ${memberCode}`
    : `MEMBER ID: ${memberCode}`;
  ctx.font = '600 30px "IBM Plex Mono", "Plus Jakarta Sans", monospace';
  const idTextW = ctx.measureText(identityLine).width;
  const barW = Math.min(1680, Math.max(680, idTextW + 104));
  const barH = 66;
  const barY = 792;

  ctx.save();
  drawRoundedRectPath(ctx, W / 2 - barW / 2, barY, barW, barH, 16);
  ctx.fillStyle = 'rgba(6, 78, 59, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(185, 137, 45, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#05513b';
  ctx.fillText(identityLine, W / 2, barY + barH / 2 + 1);
  ctx.restore();

  // Citation copy (generous readable Cormorant Garamond + crisp Bangla subtitle)
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1f332c';
  ctx.font = '600 48px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(
    'In recognition of verified membership, dedication, and continuous pursuit of excellence',
    W / 2,
    944,
  );
  ctx.fillText(
    'in Bangladesh Civil Service (BCS) Preliminary preparation.',
    W / 2,
    1006,
  );

  ctx.fillStyle = '#3f524a';
  ctx.font = '600 30px "Noto Sans Bengali", sans-serif';
  ctx.fillText(
    'প্রজ্ঞাচর্চা পরিবারের একজন নিবন্ধিত ও সম্মানিত সদস্য হিসেবে স্বীকৃত।',
    W / 2,
    1070,
  );

  drawOrnamentalDivider(ctx, W / 2, 1122, 220, 0.75);

  // 5. Footer: Issue Date | Gold Seal | Founder Signature
  const footerBaselineY = 1412;
  const createdTime = user.metadata?.creationTime
    ? new Date(user.metadata.creationTime)
    : new Date();
  const formattedDate = Number.isNaN(createdTime.getTime())
    ? new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : createdTime.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

  // Left: Date
  ctx.fillStyle = '#072c22';
  ctx.font = '700 42px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(formattedDate, 490, footerBaselineY - 26);

  ctx.strokeStyle = 'rgba(6, 78, 59, 0.55)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(250, footerBaselineY);
  ctx.lineTo(730, footerBaselineY);
  ctx.stroke();

  ctx.fillStyle = '#3f524a';
  ctx.font = '700 26px "Cinzel", Georgia, serif';
  ctx.fillText('MEMBER SINCE', 490, footerBaselineY + 44);
  ctx.fillStyle = '#60726b';
  ctx.font = '600 22px "Noto Sans Bengali", sans-serif';
  ctx.fillText('যোগদানের তারিখ', 490, footerBaselineY + 80);

  // Center Gold Foil Seal
  drawOfficialSeal(ctx, W / 2, 1344);

  // Right: Executive Signature ("Nafi" strictly in Great Vibes)
  ctx.fillStyle = '#05382a';
  ctx.font = '400 128px "Great Vibes", cursive';
  ctx.fillText('Nafi', W - 490, footerBaselineY - 22);

  ctx.strokeStyle = 'rgba(6, 78, 59, 0.55)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(W - 730, footerBaselineY);
  ctx.lineTo(W - 250, footerBaselineY);
  ctx.stroke();

  ctx.fillStyle = '#3f524a';
  ctx.font = '700 26px "Cinzel", Georgia, serif';
  ctx.fillText('FOUNDER & ADMIN', W - 490, footerBaselineY + 44);
  ctx.fillStyle = '#60726b';
  ctx.font = '600 24px "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W - 490, footerBaselineY + 80);

  // Bottom verification domain line
  ctx.fillStyle = '#53665e';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('proggachorcha.github.io/BCS-MCQ-', W / 2, 1574);

  return canvas.toDataURL('image/png');
}

export const MembershipCertificateModal: React.FC<MembershipCertificateModalProps> = ({
  open,
  user,
  username,
  onClose,
}) => {
  const [certDataUrl, setCertDataUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRendering(true);
    void buildCertificateDataUrl(user, username)
      .then((url) => {
        if (!cancelled) setCertDataUrl(url);
      })
      .catch(() => {
        // ignore render edge failure
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, user, username, onClose]);

  if (!open) return null;

  const safeSlug = sanitizePublicDisplayName(
    username || user.displayName || 'member',
    'member',
  )
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '') || 'member';

  const handleDownloadPng = () => {
    if (!certDataUrl) return;
    const a = document.createElement('a');
    a.href = certDataUrl;
    a.download = `Proggachorcha-Certificate-${safeSlug}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadPdf = async () => {
    if (!certDataUrl) return;
    setPdfBusy(true);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = certDataUrl;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 2400;
      c.height = img.naturalHeight || 1700;
      const cx = c.getContext('2d')!;
      cx.fillStyle = '#fdfaf2';
      cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(img, 0, 0);
      const jpegData = c.toDataURL('image/jpeg', 0.92);
      c.width = 0;
      c.height = 0;

      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });
      doc.addImage(jpegData, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
      triggerBlobDownload(doc.output('blob'), `Proggachorcha-Certificate-${safeSlug}.pdf`);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div
      className="cert-print-root fixed inset-0 z-50 flex items-center justify-center bg-[#071610]/70 backdrop-blur-[4px] p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cert-modal-title"
    >
      <div className="animate-modal-enter relative flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_28px_70px_-16px_rgba(7,22,16,0.5)]">
        {/* Header Bar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brass-tint border border-brass-line text-[#8a5b08]">
              <Award className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 id="cert-modal-title" className="text-sm sm:text-base font-bold text-ink truncate">
                সদস্যপদ সনদ (Membership Certificate)
              </h2>
              <p className="text-[11px] text-ink-muted truncate">
                {username ? `@${username} · ` : ''}উচ্চ রেজোলিউশনে ডাউনলোড বা প্রিন্ট করুন
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!certDataUrl || rendering || pdfBusy}
              onClick={() => void handleDownloadPdf()}
              className="btn-primary !min-h-0 h-8 px-3 text-xs"
            >
              {pdfBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              {pdfBusy ? 'PDF হচ্ছে...' : 'PDF ডাউনলোড'}
            </button>
            <button
              type="button"
              disabled={!certDataUrl || rendering}
              onClick={handleDownloadPng}
              className="btn-secondary !min-h-0 h-8 px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              PNG
            </button>
            <button
              type="button"
              disabled={!certDataUrl || rendering}
              onClick={() => {
                try {
                  window.print();
                } catch {
                  // Ignore iframe print block
                }
              }}
              className="hidden sm:inline-flex btn-secondary !min-h-0 h-8 px-3 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              প্রিন্ট
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Certificate Canvas Stage */}
        <div className="overflow-y-auto bg-[#eceae2] dark:bg-[#0d1613] p-3 sm:p-6 flex-1 flex items-center justify-center">
          {rendering || !certDataUrl ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-20 text-xs font-medium text-ink-muted">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-brand" />
              <span>আপনার ব্যক্তিগত সদস্যপদ সনদ তৈরি হচ্ছে…</span>
            </div>
          ) : (
            <img
              src={certDataUrl}
              alt="প্রজ্ঞাচর্চা Membership Certificate"
              className="w-full max-w-[840px] h-auto rounded-xl shadow-[0_18px_45px_-12px_rgba(6,45,34,0.32)] border border-[#d6ccb4]"
            />
          )}
        </div>

        {/* Subtle footer note (hidden when printing) */}
        <div className="no-print flex items-center justify-between gap-2 border-t border-line bg-canvas/80 px-5 py-2.5 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-brand shrink-0" />
            সার্টিফিকেটে আপনার ইমেইল গোপন রাখা হয়েছে (Member ID: PRG-{user.uid.slice(0, 8).toUpperCase()})
          </span>
        </div>
      </div>
    </div>
  );
};
