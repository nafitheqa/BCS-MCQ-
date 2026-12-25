import React, { useEffect, useState } from 'react';
import {
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import { GoogleIcon } from './GoogleIcon';
import { normalizeUsername, validateUsername } from '../lib/gamification';

export type LoginMode = 'login' | 'signup' | 'reset';

interface LoginModalProps {
  open: boolean;
  busy: boolean;
  error?: string;
  notice?: string;
  initialMode?: LoginMode;
  onClose: () => void;
  onClearFeedback: () => void;
  onGoogleSignIn: () => void;
  onEmailSignIn: (email: string, password: string) => void;
  onEmailSignUp: (
    email: string,
    password: string,
    displayName: string,
    username?: string,
  ) => void;
  onCheckUsernameAvailability?: (rawUsername: string) => Promise<{
    clean: string;
    validError: string | null;
    available: boolean;
    ownedByMe: boolean;
  }>;
  onPasswordReset: (email: string) => Promise<boolean>;
  onApplyResetCode: (linkOrCode: string, newPassword: string) => Promise<void>;
}

/**
 * Unified authentication dialog supporting Google Sign-In,
 * Email/Password login & registration, and password reset emails.
 */
export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  busy,
  error,
  notice,
  initialMode = 'login',
  onClose,
  onClearFeedback,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onCheckUsernameAvailability,
  onPasswordReset,
  onApplyResetCode,
}) => {
  const [mode, setMode] = useState<LoginMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [checkingUser, setCheckingUser] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [localError, setLocalError] = useState('');
  const [resetCooldown, setResetCooldown] = useState(0);
  const [useCodeMode, setUseCodeMode] = useState(false);
  const [resetLinkInput, setResetLinkInput] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResetCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resetCooldown]);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setLocalError('');
      setShowPass(false);
      setUseCodeMode(false);
      setUsernameStatus(null);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open || mode !== 'signup') return;
    const clean = normalizeUsername(username);
    if (!clean) {
      setUsernameStatus(null);
      setCheckingUser(false);
      return;
    }
    const err = validateUsername(clean);
    if (err) {
      setUsernameStatus({ ok: false, text: err });
      setCheckingUser(false);
      return;
    }
    if (!onCheckUsernameAvailability) {
      setUsernameStatus(null);
      return;
    }
    let cancelled = false;
    setCheckingUser(true);
    const timer = window.setTimeout(() => {
      void onCheckUsernameAvailability(clean).then((res) => {
        if (cancelled) return;
        setCheckingUser(false);
        if (res.validError) {
          setUsernameStatus({ ok: false, text: res.validError });
        } else if (res.available) {
          setUsernameStatus({ ok: true, text: `@${res.clean} ব্যবহার করা যাবে ✓` });
        } else {
          setUsernameStatus({
            ok: false,
            text: `@${res.clean} আগেই নেওয়া হয়ে গেছে। অন্য একটি দিন।`,
          });
        }
      });
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, mode, username, onCheckUsernameAvailability]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const switchMode = (next: LoginMode) => {
    setMode(next);
    setLocalError('');
    setUseCodeMode(false);
    onClearFeedback();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    onClearFeedback();

    if (mode === 'reset' && useCodeMode) {
      if (!resetLinkInput.trim()) {
        setLocalError('ইমেইলের রিসেট লিংক বা কোড পেস্ট করুন।');
        return;
      }
      if (resetNewPass.length < 8) {
        setLocalError('নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।');
        return;
      }
      await onApplyResetCode(resetLinkInput, resetNewPass);
      setResetLinkInput('');
      setResetNewPass('');
      setUseCodeMode(false);
      setMode('login');
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('সঠিক ইমেইল ঠিকানা দিন।');
      return;
    }

    if (mode === 'reset') {
      if (resetCooldown > 0) return;
      const sent = await onPasswordReset(cleanEmail);
      if (sent) {
        setResetCooldown(60);
      }
      return;
    }

    if (password.length < (mode === 'signup' ? 8 : 6)) {
      setLocalError(
        mode === 'signup'
          ? 'নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।'
          : 'পাসওয়ার্ড লিখুন।',
      );
      return;
    }

    if (mode === 'signup') {
      const cleanName = displayName.trim();
      if (cleanName.length < 2) {
        setLocalError('আপনার নাম লিখুন (অন্তত ২ অক্ষর)।');
        return;
      }
      const cleanUsername = normalizeUsername(username);
      if (cleanUsername) {
        const uErr = validateUsername(cleanUsername);
        if (uErr) {
          setLocalError(uErr);
          return;
        }
        if (usernameStatus && !usernameStatus.ok) {
          setLocalError(usernameStatus.text);
          return;
        }
      }
      onEmailSignUp(cleanEmail, password, cleanName, cleanUsername || undefined);
      return;
    }

    onEmailSignIn(cleanEmail, password);
  };

  const activeError = localError || error;

  const heading =
    mode === 'signup'
      ? 'নতুন একাউন্ট খুলুন'
      : mode === 'reset'
        ? 'পাসওয়ার্ড রিসেট করুন'
        : 'একাউন্টে লগইন করুন';

  const subtitle =
    mode === 'signup'
      ? 'প্রোফাইল, স্ট্রিক ও র‍্যাংকিংয়ে যুক্ত হোন'
      : mode === 'reset'
        ? 'আপনার ইমেইলে রিসেট লিংক পাঠানো হবে'
        : 'প্রজ্ঞাচর্চা · আপনার নিজস্ব প্রাইভেট স্পেস';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071610]/55 backdrop-blur-[3px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div className="animate-modal-enter relative flex max-h-[92vh] w-full max-w-[448px] flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-16px_rgba(7,22,16,0.4)]">
        {/* Top architectural emerald band */}
        <div className="hero-surface relative shrink-0 px-7 pt-6 pb-5 text-white">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="বন্ধ করুন"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3.5 pr-8">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brass text-[#11221c] font-bold text-sm shadow-[inset_0_1px_0_rgba(255,248,224,0.6),0_4px_12px_rgba(0,0,0,0.2)]">
              BCS
            </div>
            <div>
              <h2
                id="login-modal-title"
                className="text-lg font-bold leading-snug text-white"
              >
                {heading}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-white/80">{subtitle}</p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-7 py-5 space-y-4">
          {/* Mode Switcher */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1 border border-line">
            {(
              [
                { id: 'login', label: 'লগইন' },
                { id: 'signup', label: 'নতুন একাউন্ট' },
                { id: 'reset', label: 'রিসেট' },
              ] as { id: LoginMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => switchMode(item.id)}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  mode === item.id
                    ? 'bg-surface text-emerald-deep shadow-[0_1px_2px_rgba(17,34,28,0.08)] border border-line/80'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={busy}
                className="btn-google h-11 w-full px-5 text-[14.5px]"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-brand" />
                ) : (
                  <GoogleIcon className="h-5 w-5 shrink-0" />
                )}
                <span>Google দিয়ে চালিয়ে যান</span>
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-line" />
                <span className="mx-3 shrink-0 text-[11.5px] font-medium text-ink-soft">
                  অথবা ইমেইল দিয়ে
                </span>
                <div className="flex-grow border-t border-line" />
              </div>
            </>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {mode === 'signup' && (
              <>
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-semibold text-ink-muted mb-1"
                  >
                    আপনার নাম
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
                    <input
                      id="auth-display-name"
                      type="text"
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="আপনার পূর্ণ নাম লিখুন"
                      className="w-full rounded-xl border border-line bg-surface pl-9 pr-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-username"
                    className="block text-xs font-semibold text-ink-muted mb-1"
                  >
                    ইউজারনেম (ঐচ্ছিক — ইমেইল লুকিয়ে রাখতে)
                  </label>
                  <div className="relative">
                    <AtSign className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
                    <input
                      id="auth-username"
                      type="text"
                      autoComplete="username"
                      maxLength={24}
                      value={username}
                      onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                      placeholder="your_username (a-z, 0-9, _)"
                      className="w-full rounded-xl border border-line bg-surface pl-9 pr-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                    />
                  </div>
                  {checkingUser ? (
                    <p className="mt-1 text-[11px] text-ink-soft">ইউজারনেম যাচাই হচ্ছে…</p>
                  ) : usernameStatus ? (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        usernameStatus.ok ? 'text-ok' : 'text-bad'
                      }`}
                    >
                      {usernameStatus.text}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-ink-soft">
                      লিডারবোর্ডে অন্যদের সামনে ইমেইল নয়, শুধু @{username || 'username'} দেখাবে।
                    </p>
                  )}
                </div>
              </>
            )}

            {!(mode === 'reset' && useCodeMode) && (
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-ink-muted mb-1"
                >
                  ইমেইল ঠিকানা
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-line bg-surface pl-9 pr-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'reset' && useCodeMode && (
              <div className="space-y-3">
                <p className="rounded-xl border border-line bg-canvas px-3 py-2 text-[11.5px] text-ink-muted leading-relaxed">
                  অন্য ডিভাইসে ইমেইল লগইন না করেই রিসেট করতে: আপনার নিজের ফোনের Gmail থেকে সর্বশেষ রিসেট লিংকটি কপি করে এখানে পেস্ট করুন।
                </p>
                <div>
                  <label
                    htmlFor="auth-reset-link"
                    className="block text-xs font-semibold text-ink-muted mb-1"
                  >
                    রিসেট লিংক বা কোড (oobCode)
                  </label>
                  <input
                    id="auth-reset-link"
                    type="text"
                    value={resetLinkInput}
                    onChange={(e) => setResetLinkInput(e.target.value)}
                    placeholder="https://…firebaseapp.com/__/auth/action?… অথবা কোড"
                    className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-mono text-ink focus:border-emerald-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-reset-newpass"
                    className="block text-xs font-semibold text-ink-muted mb-1"
                  >
                    নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
                    <input
                      id="auth-reset-newpass"
                      type={showPass ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={resetNewPass}
                      onChange={(e) => setResetNewPass(e.target.value)}
                      placeholder="নতুন পাসওয়ার্ড লিখুন"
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
              </div>
            )}

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-ink-muted"
                  >
                    পাসওয়ার্ড
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-[11.5px] font-semibold text-emerald-brand hover:underline cursor-pointer"
                    >
                      ভুলে গেছেন?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
                  <input
                    id="auth-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'signup' ? 'অন্তত ৮ অক্ষরের পাসওয়ার্ড' : 'আপনার পাসওয়ার্ড'
                    }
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
            )}

            {activeError && (
              <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-[12.5px] font-medium text-bad leading-relaxed">
                {activeError}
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
              disabled={busy || (mode === 'reset' && !useCodeMode && resetCooldown > 0)}
              className="btn-primary h-11 w-full px-5 text-sm"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>অপেক্ষা করুন…</span>
                </>
              ) : mode === 'signup' ? (
                'একাউন্ট তৈরি করুন'
              ) : mode === 'reset' && useCodeMode ? (
                'পাসওয়ার্ড পরিবর্তন করুন'
              ) : mode === 'reset' ? (
                resetCooldown > 0
                  ? `${resetCooldown} সেকেন্ড পর আবার পাঠানো যাবে`
                  : 'রিসেট লিংক পাঠান'
              ) : (
                'ইমেইল দিয়ে লগইন'
              )}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setUseCodeMode((v) => !v);
                  setLocalError('');
                  onClearFeedback();
                }}
                className="w-full rounded-xl py-1.5 text-xs font-semibold text-emerald-brand hover:bg-emerald-tint/60 transition-colors cursor-pointer"
              >
                {useCodeMode
                  ? 'আগে ইমেইলে রিসেট লিংক পাঠান'
                  : 'ইমেইলের লিংক/কোড পেয়ে গেছেন? এখানে পেস্ট করে পাসওয়ার্ড সেট করুন'}
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="w-full rounded-xl py-1.5 text-[12.5px] font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink disabled:opacity-50 cursor-pointer"
          >
            পরে করব, এখন অতিথি হিসেবে দেখি
          </button>
        </div>
      </div>
    </div>
  );
};
