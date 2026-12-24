import { jsPDF } from 'jspdf';
import { ensureAppFontsLoaded, triggerBlobDownload } from './bangladesh';
import { sanitizePublicDisplayName } from './gamification';

export interface MemberCertInput {
  uid: string;
  displayName?: string | null;
  username?: string;
  memberSinceMs?: number;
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

  ctx.fillStyle = 'rgba(196, 150, 53, 0.10)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(138, 0);
  ctx.lineTo(0, 138);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#b9892d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 118);
  ctx.lineTo(0, 18);
  ctx.quadraticCurveTo(0, 0, 18, 0);
  ctx.lineTo(118, 0);
  ctx.stroke();

  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(22, 92);
  ctx.lineTo(22, 30);
  ctx.quadraticCurveTo(22, 22, 30, 22);
  ctx.lineTo(92, 22);
  ctx.stroke();

  ctx.strokeStyle = '#c99b3b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(38, 62);
  ctx.quadraticCurveTo(38, 38, 62, 38);
  ctx.stroke();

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

  ctx.save();
  ctx.fillStyle = 'rgba(5, 43, 32, 0.14)';
  ctx.beginPath();
  ctx.arc(0, 6, 106, 0, Math.PI * 2);
  ctx.fill();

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

  ctx.strokeStyle = '#f8e5a4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 81, 0, Math.PI * 2);
  ctx.stroke();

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

export async function buildMembershipCertificateDataUrl(
  member: MemberCertInput,
  format: 'png' | 'jpeg' = 'png',
): Promise<string> {
  await ensureAppFontsLoaded(true);

  const W = 2400;
  const H = 1700;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = '#fdfaf2';
  ctx.fillRect(0, 0, W, H);

  const bgGlow = ctx.createRadialGradient(W / 2, H * 0.44, 140, W / 2, H / 2, 1260);
  bgGlow.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  bgGlow.addColorStop(0.55, 'rgba(249, 241, 220, 0.48)');
  bgGlow.addColorStop(1, 'rgba(227, 212, 174, 0.42)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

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

  ctx.fillStyle = '#053b2c';
  ctx.fillRect(0, 0, W, 28);
  ctx.fillRect(0, H - 28, W, 28);
  ctx.fillRect(0, 0, 28, H);
  ctx.fillRect(W - 28, 0, 28, H);

  ctx.strokeStyle = '#c49635';
  ctx.lineWidth = 7;
  ctx.strokeRect(52, 52, W - 104, H - 104);

  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 3;
  ctx.strokeRect(72, 72, W - 144, H - 144);

  ctx.strokeStyle = 'rgba(196, 150, 53, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(86, 86, W - 172, H - 172);

  drawMidEdgeDiamond(ctx, W / 2, 72, true);
  drawMidEdgeDiamond(ctx, W / 2, H - 72, true);
  drawMidEdgeDiamond(ctx, 72, H / 2, false);
  drawMidEdgeDiamond(ctx, W - 72, H / 2, false);

  drawCornerFlourish(ctx, 98, 98, 1, 1);
  drawCornerFlourish(ctx, W - 98, 98, -1, 1);
  drawCornerFlourish(ctx, 98, H - 98, 1, -1);
  drawCornerFlourish(ctx, W - 98, H - 98, -1, -1);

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

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#064e3b';
  ctx.font = '600 28px "Cinzel", Georgia, serif';
  ctx.fillText('PROGGACHORCHA  ·  OFFICIAL MEMBER CREDENTIAL', W / 2, 286);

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

  ctx.fillStyle = '#364840';
  ctx.font = 'italic 600 50px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('This distinguished certificate is proudly presented to', W / 2, 588);

  const rawDisplay = sanitizePublicDisplayName(
    member.displayName || member.username,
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

  const nameLineHalf = Math.min(760, Math.max(400, ctx.measureText(rawDisplay).width * 0.56));
  drawOrnamentalDivider(ctx, W / 2, 756, nameLineHalf, 0.9);

  const memberCode = `PRG-${(member.uid || 'PROGGACH').slice(0, 8).toUpperCase()}`;
  const identityLine = member.username
    ? `@${member.username}   ·   MEMBER ID: ${memberCode}`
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

  const footerBaselineY = 1412;
  const createdTime = member.memberSinceMs ? new Date(member.memberSinceMs) : new Date();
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

  drawOfficialSeal(ctx, W / 2, 1344);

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

  ctx.fillStyle = '#53665e';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('proggachorcha.github.io/BCS-MCQ-', W / 2, 1574);

  return format === 'jpeg'
    ? canvas.toDataURL('image/jpeg', 0.98)
    : canvas.toDataURL('image/png');
}

export function memberSlug(member: MemberCertInput): string {
  return (
    sanitizePublicDisplayName(member.username || member.displayName || 'member', 'member')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '') || 'member'
  );
}

export async function downloadMembershipCertificatePng(
  member: MemberCertInput,
): Promise<void> {
  const dataUrl = await buildMembershipCertificateDataUrl(member, 'png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `Proggachorcha-Certificate-${memberSlug(member)}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadMembershipCertificateJpg(
  member: MemberCertInput,
): Promise<void> {
  const dataUrl = await buildMembershipCertificateDataUrl(member, 'jpeg');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `Proggachorcha-Certificate-${memberSlug(member)}.jpg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadMembershipCertificatePdf(
  member: MemberCertInput,
): Promise<void> {
  const dataUrl = await buildMembershipCertificateDataUrl(member, 'jpeg');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  doc.addImage(dataUrl, 'JPEG', 0, 0, 297, 210, undefined, 'SLOW');
  triggerBlobDownload(
    doc.output('blob'),
    `Proggachorcha-Certificate-${memberSlug(member)}.pdf`,
  );
}
