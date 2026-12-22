import React, { useEffect, useState } from 'react';
import { Award, Download, Loader2, Printer, ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';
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

  // Outer brass L-bracket
  ctx.strokeStyle = '#b9892d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 74);
  ctx.lineTo(0, 14);
  ctx.quadraticCurveTo(0, 0, 14, 0);
  ctx.lineTo(74, 0);
  ctx.stroke();

  // Inner filigree diamond & curve
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(18, 56);
  ctx.lineTo(18, 22);
  ctx.quadraticCurveTo(18, 18, 22, 18);
  ctx.lineTo(56, 18);
  ctx.stroke();

  ctx.fillStyle = '#c99b3b';
  ctx.beginPath();
  ctx.moveTo(18, 8);
  ctx.lineTo(25, 18);
  ctx.lineTo(18, 28);
  ctx.lineTo(11, 18);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawOfficialSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Ribbon tails
  ctx.fillStyle = '#064e3b';
  ctx.beginPath();
  ctx.moveTo(-34, 54);
  ctx.lineTo(-52, 134);
  ctx.lineTo(-24, 114);
  ctx.lineTo(-4, 136);
  ctx.lineTo(-4, 56);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#046c4e';
  ctx.beginPath();
  ctx.moveTo(34, 54);
  ctx.lineTo(52, 134);
  ctx.lineTo(24, 114);
  ctx.lineTo(4, 136);
  ctx.lineTo(4, 56);
  ctx.closePath();
  ctx.fill();

  // Scalloped gold foil rosette
  const points = 24;
  const outerR = 82;
  const innerR = 72;
  const goldGrad = ctx.createRadialGradient(-18, -20, 8, 0, 0, outerR);
  goldGrad.addColorStop(0, '#f8e3a1');
  goldGrad.addColorStop(0.55, '#d4a33d');
  goldGrad.addColorStop(1, '#9b6e18');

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

  ctx.strokeStyle = '#7c550f';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner dark emerald medallion
  ctx.fillStyle = '#053b2c';
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#f0d07a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 51, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4d987';
  ctx.font = '700 20px "Kohinoor Bangla", "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞা', 0, -10);

  ctx.fillStyle = '#ffffff';
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('VERIFIED', 0, 14);
  ctx.fillText('MEMBER', 0, 28);

  ctx.restore();
}

async function ensureCertificateFontsLoaded() {
  if (!document.fonts) return;
  await Promise.allSettled([
    document.fonts.load('700 72px "Cinzel"'),
    document.fonts.load('600 24px "Cinzel"'),
    document.fonts.load('700 84px "Cormorant Garamond"'),
    document.fonts.load('italic 500 36px "Cormorant Garamond"'),
    document.fonts.load('400 62px "Great Vibes"'),
    document.fonts.load('600 34px "Noto Sans Bengali"'),
    document.fonts.load('600 24px "Plus Jakarta Sans"'),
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

  // 1. Warm archival parchment backdrop
  ctx.fillStyle = '#fcf8ee';
  ctx.fillRect(0, 0, W, H);

  const bgGlow = ctx.createRadialGradient(W / 2, H / 2 - 40, 120, W / 2, H / 2, 1180);
  bgGlow.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
  bgGlow.addColorStop(0.6, 'rgba(248, 240, 218, 0.36)');
  bgGlow.addColorStop(1, 'rgba(229, 216, 184, 0.32)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, W, H);

  // Subtle corner emerald geometric accent bands
  ctx.fillStyle = '#053b2c';
  ctx.fillRect(0, 0, W, 24);
  ctx.fillRect(0, H - 24, W, 24);
  ctx.fillRect(0, 0, 24, H);
  ctx.fillRect(W - 24, 0, 24, H);

  // Outer brass double frame
  ctx.strokeStyle = '#c49635';
  ctx.lineWidth = 6;
  ctx.strokeRect(56, 56, W - 112, H - 112);

  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(74, 74, W - 148, H - 148);

  ctx.strokeStyle = 'rgba(196, 150, 53, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(88, 88, W - 176, H - 176);

  // 4 Corner flourishes
  drawCornerFlourish(ctx, 110, 110, 1, 1);
  drawCornerFlourish(ctx, W - 110, 110, -1, 1);
  drawCornerFlourish(ctx, 110, H - 110, 1, -1);
  drawCornerFlourish(ctx, W - 110, H - 110, -1, -1);

  // Subtle central circular emblem watermark
  ctx.save();
  ctx.translate(W / 2, H / 2 - 20);
  ctx.strokeStyle = 'rgba(6, 78, 59, 0.045)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(0, 0, 360, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 325, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 2. Top Academy Crest Badge
  ctx.save();
  drawRoundedRectPath(ctx, W / 2 - 110, 158, 220, 66, 16);
  const crestGrad = ctx.createLinearGradient(W / 2 - 110, 158, W / 2 + 110, 224);
  crestGrad.addColorStop(0, '#053e2f');
  crestGrad.addColorStop(1, '#076349');
  ctx.fillStyle = crestGrad;
  ctx.fill();
  ctx.strokeStyle = '#d4a33d';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f2d37c';
  ctx.font = '700 28px "Kohinoor Bangla", "Noto Sans Bengali", sans-serif';
  ctx.fillText('প্রজ্ঞাচর্চা', W / 2, 193);
  ctx.restore();

  // 3. Header Titles
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = '#064e3b';
  ctx.font = '600 22px "Cinzel", Georgia, serif';
  ctx.fillText('PROGGACHORCHA  ·  OFFICIAL MEMBER CREDENTIAL', W / 2, 276);

  ctx.fillStyle = '#072c22';
  ctx.font = '700 76px "Cinzel", Georgia, serif';
  ctx.fillText('CERTIFICATE OF MEMBERSHIP', W / 2, 374);

  // Thin ornamental divider under title
  ctx.strokeStyle = '#c49635';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 360, 408);
  ctx.lineTo(W / 2 - 30, 408);
  ctx.moveTo(W / 2 + 30, 408);
  ctx.lineTo(W / 2 + 360, 408);
  ctx.stroke();

  ctx.fillStyle = '#c49635';
  ctx.beginPath();
  ctx.moveTo(W / 2, 398);
  ctx.lineTo(W / 2 + 12, 408);
  ctx.lineTo(W / 2, 418);
  ctx.lineTo(W / 2 - 12, 408);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#8b6114';
  ctx.font = '600 34px "Kohinoor Bangla", "Noto Sans Bengali", sans-serif';
  ctx.fillText('সদস্যপদ সনদ', W / 2, 472);

  // 4. Presentation & Recipient Name
  ctx.fillStyle = '#4e5e57';
  ctx.font = 'italic 500 40px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('This distinguished certificate is proudly presented to', W / 2, 606);

  const rawDisplay = sanitizePublicDisplayName(
    user.displayName || user.email?.split('@')[0],
    'Proggachorcha Member',
  );
  let nameSize = 104;
  ctx.font = `700 ${nameSize}px "Cormorant Garamond", "Kohinoor Bangla", "Noto Sans Bengali", Georgia, serif`;
  while (ctx.measureText(rawDisplay).width > 1680 && nameSize > 52) {
    nameSize -= 4;
    ctx.font = `700 ${nameSize}px "Cormorant Garamond", "Kohinoor Bangla", "Noto Sans Bengali", Georgia, serif`;
  }
  ctx.fillStyle = '#053b2c';
  ctx.fillText(rawDisplay, W / 2, 744);

  // Golden underline under member name
  const nameLineHalf = Math.min(720, Math.max(360, ctx.measureText(rawDisplay).width * 0.56));
  ctx.strokeStyle = 'rgba(185, 137, 45, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - nameLineHalf, 776);
  ctx.lineTo(W / 2 + nameLineHalf, 776);
  ctx.stroke();

  // Member Handle + ID (strictly zero email PII!)
  const memberCode = `PRG-${user.uid.slice(0, 8).toUpperCase()}`;
  const identityLine = username
    ? `@${username}   ·   MEMBER ID: ${memberCode}`
    : `MEMBER ID: ${memberCode}`;
  ctx.fillStyle = '#046c4e';
  ctx.font = '600 26px "IBM Plex Mono", "Plus Jakarta Sans", monospace';
  ctx.fillText(identityLine, W / 2, 838);

  // Citation copy
  ctx.fillStyle = '#2f4039';
  ctx.font = '500 36px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(
    'In recognition of verified membership, dedication, and continuous pursuit of excellence',
    W / 2,
    944,
  );
  ctx.fillText(
    'in Bangladesh Civil Service (BCS) Preliminary preparation.',
    W / 2,
    998,
  );

  // Subtle ornamental rule below citation
  ctx.strokeStyle = 'rgba(196, 150, 53, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 140, 1068);
  ctx.lineTo(W / 2 - 18, 1068);
  ctx.moveTo(W / 2 + 18, 1068);
  ctx.lineTo(W / 2 + 140, 1068);
  ctx.stroke();

  ctx.fillStyle = '#c49635';
  ctx.beginPath();
  ctx.moveTo(W / 2, 1060);
  ctx.lineTo(W / 2 + 8, 1068);
  ctx.lineTo(W / 2, 1076);
  ctx.lineTo(W / 2 - 8, 1068);
  ctx.closePath();
  ctx.fill();

  // 5. Footer: Issue Date | Gold Seal | Founder Signature
  const footerBaselineY = 1396;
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
  ctx.font = '600 32px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(formattedDate, 480, footerBaselineY - 24);

  ctx.strokeStyle = 'rgba(6, 78, 59, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(290, footerBaselineY);
  ctx.lineTo(670, footerBaselineY);
  ctx.stroke();

  ctx.fillStyle = '#6c7a74';
  ctx.font = '600 20px "Cinzel", Georgia, serif';
  ctx.fillText('MEMBER SINCE', 480, footerBaselineY + 38);

  // Center Seal
  drawOfficialSeal(ctx, W / 2, 1326);

  // Right: Signature
  ctx.fillStyle = '#053b2c';
  ctx.font = '400 72px "Great Vibes", cursive';
  ctx.fillText('Nafi', W - 480, footerBaselineY - 22);

  ctx.strokeStyle = 'rgba(6, 78, 59, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W - 670, footerBaselineY);
  ctx.lineTo(W - 290, footerBaselineY);
  ctx.stroke();

  ctx.fillStyle = '#6c7a74';
  ctx.font = '600 20px "Cinzel", Georgia, serif';
  ctx.fillText('FOUNDER & ADMIN · PROGGACHORCHA', W - 480, footerBaselineY + 38);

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

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!certDataUrl || rendering}
              onClick={handleDownloadPng}
              className="btn-primary h-8 px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              PNG ডাউনলোড
            </button>
            <button
              type="button"
              disabled={!certDataUrl || rendering}
              onClick={() => window.print()}
              className="btn-secondary h-8 px-3 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              প্রিন্ট / PDF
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
        <div className="overflow-y-auto bg-[#eceae2] p-3 sm:p-6 flex-1 flex items-center justify-center">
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
