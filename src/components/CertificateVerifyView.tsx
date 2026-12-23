import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, ArrowLeft, XCircle } from 'lucide-react';
import type { CertificateVerification } from '../types';
import { fetchCertificateVerification } from '../lib/contestsApi';
import { formatDhakaDate, formatPositionBn } from '../lib/bangladesh';

interface CertificateVerifyViewProps {
  certId: string;
  onGoHome: () => void;
}

/**
 * Public QR Verification Page.
 * Intentionally displays ONLY name, contest title, rank, serial, and issued date — ZERO emails or private PII.
 */
export const CertificateVerifyView: React.FC<CertificateVerifyViewProps> = ({
  certId,
  onGoHome,
}) => {
  const [data, setData] = useState<CertificateVerification | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchCertificateVerification(certId)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [certId]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--color-canvas)] px-4 py-10">
      <div className="surface-card w-full max-w-md overflow-hidden rounded-2xl text-center">
        <div className="hero-surface px-5 py-6 text-white">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
            <Award className="h-6 w-6 text-[#f5d27b]" />
          </div>
          <h1 className="text-xl font-bold">প্রজ্ঞাচর্চা</h1>
          <p className="mt-0.5 text-xs text-white/80">সনদপত্র যাচাইকরণ (Certificate Verification)</p>
        </div>

        <div className="p-6">
          {loading ? (
            <p className="py-6 text-sm text-[var(--color-ink-muted)]">যাচাই করা হচ্ছে...</p>
          ) : !data ? (
            <div className="space-y-3 py-4">
              <XCircle className="mx-auto h-12 w-12 text-[var(--color-bad)]" />
              <h2 className="text-base font-bold text-[var(--color-ink)]">
                সনদপত্র পাওয়া যায়নি
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">
                এই QR কোড বা সিরিয়াল নম্বরটি বৈধ নয় অথবা এখনো প্রকাশিত হয়নি।
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-ok-bg)] px-3 py-1 text-xs font-bold text-[var(--color-ok)]">
                <CheckCircle2 className="h-4 w-4" />
                বৈধ ও যাচাইকৃত সনদপত্র
              </div>

              <div className="space-y-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-4 text-left text-sm">
                <div>
                  <span className="block text-[11px] font-semibold text-[var(--color-ink-muted)]">
                    অংশগ্রহণকারীর নাম
                  </span>
                  <span className="text-base font-bold text-[var(--color-ink)]">
                    {data.name}
                  </span>
                </div>
                <div className="border-t border-[var(--color-line)] pt-2.5">
                  <span className="block text-[11px] font-semibold text-[var(--color-ink-muted)]">
                    প্রতিযোগিতার নাম
                  </span>
                  <span className="font-bold text-[var(--color-emerald-deep)]">
                    {data.contestTitle}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[var(--color-line)] pt-2.5">
                  <div>
                    <span className="block text-[11px] font-semibold text-[var(--color-ink-muted)]">
                      অবস্থান / মেধাক্রম
                    </span>
                    <span className="font-bold text-[var(--color-brass)]">
                      {formatPositionBn(data.rank)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] font-semibold text-[var(--color-ink-muted)]">
                      প্রকাশের তারিখ
                    </span>
                    <span className="text-xs font-semibold text-[var(--color-ink)]">
                      {formatDhakaDate(data.issuedDateMs)}
                    </span>
                  </div>
                </div>
                <div className="border-t border-[var(--color-line)] pt-2 text-center">
                  <span className="font-mono text-[11.5px] font-semibold text-[var(--color-ink-muted)]">
                    Serial: {data.serial}
                  </span>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onGoHome}
            className="btn-secondary mt-5 w-full justify-center"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            মূল অ্যাপে ফিরে যান
          </button>
        </div>
      </div>
    </div>
  );
};
