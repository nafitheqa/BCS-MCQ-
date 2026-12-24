import React, { useMemo, useState } from 'react';
import { Copy, Play, Share2, Swords, X } from 'lucide-react';
import { countCategories, shuffleArray } from '../lib/parser';
import { toBanglaDigits } from '../lib/bangladesh';
import { buildChallengeShareUrl } from '../lib/studyTools';
import type { Question } from '../types';

interface ChallengeModalProps {
  open: boolean;
  onClose: () => void;
  questions: Question[];
  creatorName: string;
  onStartChallenge: (pickedQuestions: Question[], label: string) => void;
  onToast: (msg: string) => void;
}

export const ChallengeModal: React.FC<ChallengeModalProps> = ({
  open,
  onClose,
  questions,
  creatorName,
  onStartChallenge,
  onToast,
}) => {
  const [count, setCount] = useState<10 | 20>(10);
  const [cat, setCat] = useState('');

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );

  const pool = useMemo(
    () => (cat ? questions.filter((q) => q.cat === cat) : questions),
    [questions, cat],
  );

  if (!open) return null;

  const pickChallengeQuestions = () => shuffleArray(pool).slice(0, Math.min(count, pool.length));

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('চ্যালেঞ্জ লিংক কপি হয়েছে — বন্ধুকে পাঠিয়ে দিন!');
    } catch {
      onToast('লিংক কপি করা যায়নি।');
    }
  };

  const handleShareNow = async () => {
    const picked = pickChallengeQuestions();
    if (!picked.length) return;
    const label = cat || 'মিশ্র কুইজ';
    const url = buildChallengeShareUrl({
      c: creatorName || 'বন্ধু',
      ids: picked.map((q) => q.id),
      t: picked.length,
      l: label,
    });
    const shareText = `প্রজ্ঞাচর্চা ১-বনাম-১ চ্যালেঞ্জ (${label}, ${toBanglaDigits(picked.length)} প্রশ্ন)! পারলে আমার চেয়ে বেশি নম্বর পেয়ে দেখাও: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: '১-বনাম-১ বিসিএস চ্যালেঞ্জ', text: shareText, url });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    await copyText(url);
  };

  const handlePlayAndChallenge = () => {
    const picked = pickChallengeQuestions();
    if (!picked.length) return;
    const label = cat || 'মিশ্র কুইজ';
    onClose();
    onStartChallenge(picked, label);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="১-বনাম-১ চ্যালেঞ্জ"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter surface-card w-full max-w-md overflow-hidden rounded-2xl">
        <div className="hero-surface flex items-center justify-between gap-3 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#f5d27b]">
              <Swords className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold leading-tight">১-বনাম-১ চ্যালেঞ্জ</h3>
              <p className="text-xs text-white/80">বন্ধুর সাথে একই প্রশ্নে প্রতিযোগিতা করুন</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-2">
              প্রশ্ন সংখ্যা
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {([10, 20] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`h-11 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                    count === n
                      ? 'border-emerald-brand bg-emerald-tint text-emerald-deep'
                      : 'border-line bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  {toBanglaDigits(n)}টি প্রশ্ন
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-2">
              বিষয় নির্বাচন
            </label>
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink focus:border-emerald-brand focus:outline-none"
            >
              <option value="">সব বিষয় মিশ্র ({toBanglaDigits(questions.length)})</option>
              {catNames.map((name) => (
                <option key={name} value={name}>
                  {name} ({toBanglaDigits(catCounts[name])})
                </option>
              ))}
            </select>
          </div>

          <p className="text-xs leading-relaxed text-ink-muted">
            নিজে আগে খেললে ফলাফল স্ক্রিন থেকে আপনার নম্বরসহ চ্যালেঞ্জ লিংক পাঠাতে পারবেন—বন্ধু একই প্রশ্নে খেলে তুলনা দেখতে পাবে!
          </p>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              disabled={!pool.length}
              onClick={handlePlayAndChallenge}
              className="btn-primary h-11 w-full text-sm"
            >
              <Play className="h-4 w-4 fill-current" />
              আগে নিজে খেলুন ও চ্যালেঞ্জ পাঠান
            </button>
            <button
              type="button"
              disabled={!pool.length}
              onClick={() => void handleShareNow()}
              className="btn-brass h-10 w-full text-xs sm:text-sm"
            >
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                <Share2 className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              সরাসরি চ্যালেঞ্জ লিংক শেয়ার করুন
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
