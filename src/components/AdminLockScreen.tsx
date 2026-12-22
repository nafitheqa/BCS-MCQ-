import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { GoogleIcon } from './GoogleIcon';

interface AdminLockScreenProps {
  adminEmail: string;
  hasPassword: boolean;
  hasGoogle: boolean;
  pendingTicketCount?: number;
  onUnlock: (password: string) => Promise<void>;
  onSetupPassword: (newPassword: string) => Promise<void>;
  onResetWithGoogle: (newPassword: string) => Promise<void>;
  onSendReset: (email: string) => Promise<void>;
}

/**
 * Secondary Admin Panel security gate verified exclusively by Firebase Auth servers
 * via reauthenticateWithCredential (or linkWithCredential on first-time setup).
 * Includes instant Google-reauthenticated password recovery when email links fail.
 * Unlocked state lives strictly in React memory — never persisted in browser storage.
 */
export const AdminLockScreen: React.FC<AdminLockScreenProps> = ({
  adminEmail,
  hasPassword,
  hasGoogle,
  pendingTicketCount = 0,
  onUnlock,
  onSetupPassword,
  onResetWithGoogle,
  onSendReset,
}) => {
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isSettingNew = !hasPassword || recoveryMode;

  React.useEffect(() => {
    if (resetCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResetCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resetCooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (password.length < (isSettingNew ? 8 : 1)) {
      setError(
        isSettingNew
          ? 'নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।'
          : 'Admin পাসওয়ার্ড লিখুন।',
      );
      return;
    }

    if (isSettingNew && password !== confirmPass) {
      setError('দুটি পাসওয়ার্ড একরকম হয়নি। আবার মিলিয়ে লিখুন।');
      return;
    }

    setBusy(true);
    try {
      if (recoveryMode) {
        await onResetWithGoogle(password);
      } else if (hasPassword) {
        await onUnlock(password);
      } else {
        await onSetupPassword(password);
      }
      setPassword('');
      setConfirmPass('');
      setRecoveryMode(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg) setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleResetEmail = async () => {
    if (resetCooldown > 0) return;
    setError('');
    setNotice('');
    setResetBusy(true);
    try {
      await onSendReset(adminEmail);
      setResetCooldown(60);
      setNotice(
        'আপনার নিবন্ধিত অ্যাডমিন ইমেইলে রিসেট লিংক পাঠানো হয়েছে। লিংক কাজ না করলে উপরের "Google দিয়ে যাচাই করে নতুন পাসওয়ার্ড সেট করুন" ব্যবহার করুন—ইমেইল লিংক ছাড়াই সাথে সাথে পরিবর্তন হবে।',
      );
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'রিসেট ইমেইল পাঠানো যায়নি।',
      );
    } finally {
      setResetBusy(false);
    }
  };

  const maskedEmail = React.useMemo(() => {
    if (!adminEmail || !adminEmail.includes('@')) return 'admin@***';
    const [local, domain] = adminEmail.split('@');
    if (local.length <= 2) return `${local[0]}***@${domain}`;
    return `${local[0]}***${local[local.length - 1]}@${domain}`;
  }, [adminEmail]);

  return (
    <div className="animate-soft-enter mx-auto max-w-md py-4 sm:py-8">
      <div className="surface-card overflow-hidden rounded-3xl">
        <div className="hero-surface px-7 py-6 text-white text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brass text-[#11221c] shadow-[inset_0_1px_0_rgba(255,248,224,0.6),0_6px_16px_rgba(0,0,0,0.24)]">
            {isSettingNew ? (
              <ShieldCheck className="h-6 w-6" />
            ) : (
              <Lock className="h-6 w-6" />
            )}
          </div>
          <h2 className="text-xl font-bold text-white">
            {recoveryMode
              ? 'Google দিয়ে নতুন পাসওয়ার্ড'
              : hasPassword
                ? 'Admin প্যানেল লক করা আছে'
                : 'Admin পাসওয়ার্ড সেট করুন'}
          </h2>
          <p className="mt-1 text-[13px] text-white/80 leading-relaxed">
            {recoveryMode
              ? 'নতুন পাসওয়ার্ড লিখে নিচে ক্লিক করুন—Google পপ-আপে যাচাই হলেই পাসওয়ার্ড আপডেট হয়ে যাবে।'
              : hasPassword
                ? 'অতিরিক্ত নিরাপত্তার জন্য আপনার পাসওয়ার্ড দিয়ে প্রবেশ করুন।'
                : 'একবার আলাদা Admin পাসওয়ার্ড সেট করলে প্রতিবার এই পাসওয়ার্ড দিয়ে প্যানেলে প্রবেশ করতে পারবেন।'}
          </p>
          {pendingTicketCount > 0 && (
            <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-brass/95 px-2.5 py-1 text-[11.5px] font-bold text-[#11221c] tabular-nums">
              {pendingTicketCount}টি নতুন ইউজার টিকেট / রিপ্লাই অপেক্ষমান
            </p>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-7 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-ink-muted">
                Admin অ্যাকাউন্ট
              </label>
              <span className="text-[11px] text-emerald-brand font-medium">নিরাপদ ও সুরক্ষিত</span>
            </div>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
              <input
                type="text"
                value={maskedEmail}
                readOnly
                aria-label="অ্যাডমিন ইমেইল (সুরক্ষিত)"
                className="w-full rounded-xl border border-line bg-canvas pl-9 pr-3.5 py-2.5 text-sm font-medium text-ink-muted cursor-default select-none tracking-wider"
              />
            </div>
            <p className="mt-1 text-[11px] text-ink-soft">
              প্রাইভেসির স্বার্থে পুরো ইমেইল ঠিকানা সবার কাছ থেকে গোপন রাখা হয়েছে।
            </p>
          </div>

          <div>
            <label
              htmlFor="admin-gate-pass"
              className="block text-xs font-semibold text-ink-muted mb-1"
            >
              {isSettingNew ? 'নতুন Admin পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'Admin পাসওয়ার্ড'}
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
              <input
                id="admin-gate-pass"
                type={showPass ? 'text' : 'password'}
                autoComplete={isSettingNew ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSettingNew ? 'শক্তিশালী পাসওয়ার্ড লিখুন' : 'পাসওয়ার্ড লিখুন'}
                className="w-full rounded-xl border border-line bg-surface pl-9 pr-10 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                {showPass ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {isSettingNew && (
            <div>
              <label
                htmlFor="admin-gate-confirm"
                className="block text-xs font-semibold text-ink-muted mb-1"
              >
                পাসওয়ার্ড পুনরায় লিখুন
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
                <input
                  id="admin-gate-confirm"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="একই পাসওয়ার্ড আবার লিখুন"
                  className="w-full rounded-xl border border-line bg-surface pl-9 pr-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-[12.5px] font-medium text-bad leading-relaxed">
              {error}
            </p>
          )}

          {notice && (
            <p className="flex items-start gap-2 rounded-xl border border-ok-line bg-ok-bg px-3.5 py-2.5 text-[12.5px] font-medium text-ok leading-relaxed">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={busy || resetBusy}
            className="btn-primary h-11 w-full text-sm"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>যাচাই হচ্ছে…</span>
              </>
            ) : recoveryMode ? (
              <>
                <GoogleIcon className="h-4 w-4" />
                <span>Google যাচাই করে সেভ ও আনলক</span>
              </>
            ) : hasPassword ? (
              'Admin প্যানেল আনলক করুন'
            ) : (
              'পাসওয়ার্ড সেট করে প্রবেশ করুন'
            )}
          </button>

          {recoveryMode && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRecoveryMode(false);
                setPassword('');
                setConfirmPass('');
                setError('');
              }}
              className="w-full rounded-xl py-2 text-xs font-semibold text-ink-muted hover:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
            >
              আগের পাসওয়ার্ড দিয়ে আনলক করতে ফিরে যান
            </button>
          )}

          {hasPassword && !recoveryMode && (
            <div className="space-y-2 pt-1 border-t border-line">
              {hasGoogle && (
                <button
                  type="button"
                  disabled={busy || resetBusy}
                  onClick={() => {
                    setRecoveryMode(true);
                    setPassword('');
                    setConfirmPass('');
                    setError('');
                    setNotice('');
                  }}
                  className="btn-google h-10 w-full text-xs"
                >
                  <GoogleIcon className="h-4 w-4" />
                  <span>Google দিয়ে যাচাই করে নতুন পাসওয়ার্ড সেট করুন</span>
                </button>
              )}

              <button
                type="button"
                disabled={busy || resetBusy || resetCooldown > 0}
                onClick={() => void handleResetEmail()}
                className="w-full rounded-xl py-2 text-xs font-semibold text-emerald-brand hover:bg-emerald-tint/60 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {resetBusy
                  ? 'রিসেট লিংক পাঠানো হচ্ছে…'
                  : resetCooldown > 0
                    ? `${resetCooldown} সেকেন্ড পর আবার ইমেইল পাঠানো যাবে`
                    : 'অথবা ইমেইলে রিসেট লিংক পাঠান'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
