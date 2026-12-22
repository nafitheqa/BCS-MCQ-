import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import { confirmResetPassword, formatAuthError, verifyResetCode } from '../lib/firebase';

interface ResetPasswordModalProps {
  oobCode: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

/**
 * In-app Firebase password reset handler triggered when the URL contains
 * ?mode=resetPassword&oobCode=... (for custom action URL setups).
 */
export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  oobCode,
  onClose,
  onSuccess,
}) => {
  const [verifying, setVerifying] = useState(true);
  const [email, setEmail] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!oobCode) return;
    let active = true;
    setVerifying(true);
    setError('');
    setDone(false);
    verifyResetCode(oobCode)
      .then((resolvedEmail) => {
        if (!active) return;
        setEmail(resolvedEmail);
      })
      .catch((err) => {
        if (!active) return;
        setError(formatAuthError(err));
      })
      .finally(() => {
        if (active) setVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [oobCode]);

  if (!oobCode) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPass.length < 8) {
      setError('নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।');
      return;
    }
    if (newPass !== confirmPass) {
      setError('দুটি পাসওয়ার্ড একরকম হয়নি।');
      return;
    }
    setBusy(true);
    try {
      await confirmResetPassword(oobCode, newPass);
      setDone(true);
      onSuccess();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#071610]/55 backdrop-blur-[3px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-modal-title"
    >
      <div className="animate-modal-enter relative w-full max-w-[430px] overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-16px_rgba(7,22,16,0.4)]">
        <div className="hero-surface relative px-6 py-5 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/85 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
          <h2 id="reset-modal-title" className="text-lg font-bold text-white pr-8">
            নতুন পাসওয়ার্ড সেট করুন
          </h2>
          {email && (
            <p className="mt-0.5 text-xs text-white/80 truncate">{email}</p>
          )}
        </div>

        <div className="p-6 space-y-4">
          {verifying ? (
            <div className="py-6 flex flex-col items-center gap-2 text-ink-muted">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-brand" />
              <span className="text-xs font-medium">লিংক যাচাই হচ্ছে…</span>
            </div>
          ) : done ? (
            <div className="space-y-4 text-center py-2">
              <CheckCircle2 className="mx-auto h-10 w-10 text-ok" />
              <p className="text-sm font-bold text-ink">
                পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!
              </p>
              <button
                type="button"
                onClick={onClose}
                className="btn-primary h-10 w-full text-xs"
              >
                এখন লগইন করুন
              </button>
            </div>
          ) : error && !email ? (
            <div className="space-y-4">
              <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-3 text-xs font-medium text-bad leading-relaxed">
                {error}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary h-10 w-full text-xs"
              >
                বন্ধ করুন
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="নতুন পাসওয়ার্ড লিখুন"
                    className="w-full rounded-xl border border-line bg-surface pl-9 pr-10 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle cursor-pointer"
                    aria-label={showPass ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  পাসওয়ার্ড পুনরায় লিখুন
                </label>
                <input
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="একই পাসওয়ার্ড আবার লিখুন"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-xs font-medium text-bad">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="btn-primary h-11 w-full text-sm"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'পাসওয়ার্ড সেভ করুন'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
