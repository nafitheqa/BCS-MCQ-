import React, { useEffect, useState } from 'react';
import {
  Award,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  Image as ImageIcon,
  Play,
  Share2,
  ShieldCheck,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  Contest,
  ContestAnswerKeyItem,
  ContestAttempt,
  ContestQuestionFull,
  ContestRegistration,
  ContestResultEntry,
  ContestRollProfile,
  Question,
  ReportMistakeTarget,
} from '../types';
import {
  formatDhakaDateTime,
  formatPositionBn,
  formatScoreBn,
  toBanglaDigits,
} from '../lib/bangladesh';
import {
  buildContestShareUrl,
  fetchContestAnswerKey,
  fetchContestExamBundle,
  fetchContestResults,
  fetchContests,
  fetchMyAttempt,
  fetchMyRegistration,
  fetchPublishedContestPaper,
  fetchUserContestProfile,
  registerForContest,
} from '../lib/contestsApi';
import { ContestExamRunner } from './ContestExamRunner';
import { AdminContestPanel } from './AdminContestPanel';
import { OmrSheetModal } from './OmrSheetModal';
import { CertificateModal } from './CertificateModal';
import { QuestionPaperModal } from './QuestionPaperModal';
import { ContestPosterModal } from './ContestPosterModal';
import { RegistrationFormModal } from './RegistrationFormModal';

interface ContestViewProps {
  user: User | null;
  username: string;
  isAdmin: boolean;
  bankQuestions: Question[];
  initialContestId?: string | null;
  onClearInitialContest?: () => void;
  onRequireLogin: () => void;
  onReportMistake?: (target: ReportMistakeTarget) => void;
  onToast: (msg: string) => void;
}

const TYPE_BN: Record<string, string> = {
  weekly: 'সাপ্তাহিক',
  monthly: 'মাসিক',
  special: 'বিশেষ',
  model: 'মডেল টেস্ট',
};

export const ContestView: React.FC<ContestViewProps> = ({
  user,
  username,
  isAdmin,
  bankQuestions,
  initialContestId,
  onClearInitialContest,
  onRequireLogin,
  onReportMistake,
  onToast,
}) => {
  const [contests, setContests] = useState<Contest[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'list' | 'admin'>('list');
  const [profile, setProfile] = useState<ContestRollProfile | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const [myRegs, setMyRegs] = useState<Record<string, ContestRegistration | null>>({});
  const [myAttempts, setMyAttempts] = useState<Record<string, ContestAttempt | null>>({});

  // Registration modal
  const [regTarget, setRegTarget] = useState<Contest | null>(null);
  const [fullNameInput, setFullNameInput] = useState('');
  const [regBusy, setRegBusy] = useState(false);

  // Live Exam runner
  const [liveContest, setLiveContest] = useState<Contest | null>(null);

  // Merit list / Results modal
  const [resultContest, setResultContest] = useState<Contest | null>(null);
  const [meritList, setMeritList] = useState<ContestResultEntry[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);

  // OMR & Certificate modals
  const [omrContest, setOmrContest] = useState<Contest | null>(null);
  const [omrAnsKey, setOmrAnsKey] = useState<ContestAnswerKeyItem[]>([]);
  const [omrOptLists, setOmrOptLists] = useState<string[][] | undefined>(undefined);
  const [omrResult, setOmrResult] = useState<ContestResultEntry | undefined>(undefined);
  const [certContest, setCertContest] = useState<Contest | null>(null);
  const [certEntry, setCertEntry] = useState<ContestResultEntry | null>(null);

  // Published Question Paper & Answer Key modal
  const [paperContest, setPaperContest] = useState<Contest | null>(null);
  const [paperItems, setPaperItems] = useState<ContestQuestionFull[]>([]);
  const [paperBusyId, setPaperBusyId] = useState<string | null>(null);

  // Facebook Promo & Merit List Poster modal
  const [posterState, setPosterState] = useState<{
    mode: 'promo' | 'merit';
    contest: Contest;
    meritEntries?: ContestResultEntry[];
  } | null>(null);

  // Registration Form / Admit Card modal (pre-filled or blank)
  const [regFormState, setRegFormState] = useState<{
    contest: Contest;
    registration?: ContestRegistration;
  } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const list = await fetchContests(isAdmin);
      setContests(list);
      if (user) {
        const prof = await fetchUserContestProfile(user.uid);
        setProfile(prof);
        if (prof?.fullName) setFullNameInput(prof.fullName);
        else if (user.displayName) setFullNameInput(user.displayName);

        const regs: Record<string, ContestRegistration | null> = {};
        const atts: Record<string, ContestAttempt | null> = {};
        await Promise.all(
          list.slice(0, 20).map(async (c) => {
            const [r, a] = await Promise.all([
              fetchMyRegistration(c.id, user.uid),
              fetchMyAttempt(c.id, user.uid),
            ]);
            regs[c.id] = r;
            atts[c.id] = a;
          }),
        );
        setMyRegs(regs);
        setMyAttempts(atts);
      }
    } catch {
      onToast('প্রতিযোগিতার তথ্য লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, isAdmin]);

  // Handle shareable deep link (?contest=<id>)
  useEffect(() => {
    if (!initialContestId || loading || contests.length === 0) return;
    const match = contests.find((c) => c.id === initialContestId && c.status === 'published');
    if (match) {
      setMode('list');
      setHighlightId(match.id);
      window.setTimeout(() => {
        const el = document.getElementById(`contest-card-${match.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
      window.setTimeout(() => setHighlightId(null), 5000);
      onClearInitialContest?.();
    }
  }, [initialContestId, loading, contests, onClearInitialContest]);

  const handleShareContest = async (c: Contest) => {
    const shareUrl = buildContestShareUrl(c.id);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${c.title} — প্রজ্ঞাচর্চা`,
          text: `প্রজ্ঞাচর্চার “${c.title}” প্রতিযোগিতায় অংশ নিন!`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported — fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      onToast('প্রতিযোগিতার লিংক কপি করা হয়েছে! যেকোনো জায়গায় শেয়ার করুন।');
    } catch {
      onToast(shareUrl);
    }
  };

  const handleOpenPublishedPaper = async (c: Contest) => {
    if (!user) {
      onToast('প্রশ্নপত্র ও উত্তরপত্র দেখতে অনুগ্রহ করে লগইন করুন।');
      onRequireLogin();
      return;
    }
    setPaperBusyId(c.id);
    try {
      const merged = await fetchPublishedContestPaper(c.id);
      if (merged.length === 0) {
        onToast('প্রশ্নপত্র ও উত্তরপত্র এখনো পাওয়া যায়নি।');
        return;
      }
      setPaperItems(merged);
      setPaperContest(c);
    } catch {
      onToast('ফলাফল প্রকাশের পর প্রশ্নপত্র ও উত্তরপত্র পাওয়া যাবে।');
    } finally {
      setPaperBusyId(null);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !regTarget) return;
    setRegBusy(true);
    try {
      const created = await registerForContest(
        user,
        regTarget.id,
        fullNameInput,
        username || undefined,
      );
      setMyRegs((prev) => ({ ...prev, [regTarget.id]: created }));
      setProfile({
        uid: user.uid,
        fullName: created.fullName,
        username: created.username,
        roll: created.roll,
      });
      setRegTarget(null);
      onToast(`নিবন্ধন সফল হয়েছে! আপনার স্থায়ী রোল নম্বর: ${toBanglaDigits(created.roll)}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'নিবন্ধন করা যায়নি।');
    } finally {
      setRegBusy(false);
    }
  };

  const openResultsModal = async (c: Contest) => {
    const canSee = c.resultsPublished || Date.now() >= c.resultAtMs || isAdmin;
    if (!canSee) {
      onToast(`ফলাফল এখনো প্রকাশিত হয়নি। সম্ভাব্য সময়: ${formatDhakaDateTime(c.resultAtMs)}`);
      return;
    }
    setResultContest(c);
    setLoadingResults(true);
    try {
      const list = await fetchContestResults(c.id);
      setMeritList(list);
    } catch {
      setMeritList([]);
      onToast('ফলাফল এখনো প্রস্তুত হয়নি।');
    } finally {
      setLoadingResults(false);
    }
  };

  const openMyOmr = async (c: Contest) => {
    const att = myAttempts[c.id];
    if (!att) return;
    const revealed = c.resultsPublished || Date.now() >= c.resultAtMs;
    setOmrContest(c);
    setOmrAnsKey([]);
    setOmrResult(undefined);
    setOmrOptLists(undefined);
    try {
      const bundle = await fetchContestExamBundle(c.id).catch(() => []);
      if (bundle.length === c.questionCount) {
        setOmrOptLists(bundle.map((q) => q.opts));
      }
      if (revealed) {
        const [key, resList] = await Promise.all([
          fetchContestAnswerKey(c.id).catch(() => []),
          fetchContestResults(c.id).catch(() => []),
        ]);
        setOmrAnsKey(key);
        setOmrResult(resList.find((r) => r.uid === att.uid));
      }
    } catch {
      // Render own answers cleanly even without answer key
    }
  };

  const openMyCertificate = async (c: Contest) => {
    if (!user) return;
    const revealed = c.resultsPublished || Date.now() >= c.resultAtMs;
    if (!revealed) return;
    const list = await fetchContestResults(c.id).catch(() => []);
    const mine = list.find((r) => r.uid === user.uid);
    if (!mine) {
      onToast('আপনার সনদপত্র এখনো প্রস্তুত হয়নি।');
      return;
    }
    setCertContest(c);
    setCertEntry(mine);
  };

  if (liveContest && user && myRegs[liveContest.id]) {
    return (
      <ContestExamRunner
        contest={liveContest}
        registration={myRegs[liveContest.id]!}
        existingAttempt={myAttempts[liveContest.id] || null}
        onFinished={(done) => {
          setMyAttempts((prev) => ({ ...prev, [liveContest.id]: done }));
          setLiveContest(null);
        }}
        onExit={() => setLiveContest(null)}
        onReportMistake={onReportMistake}
        onToast={onToast}
      />
    );
  }

  return (
    <section className="animate-soft-enter mx-auto max-w-4xl space-y-5 pb-10">
      {/* Header Banner */}
      <div className="hero-surface rounded-2xl p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold">
              <Trophy className="h-3.5 w-3.5 text-[#f5d27b]" />
              বাংলাদেশ সময় (BST) অনুযায়ী পরিচালিত
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">প্রতিযোগিতা (Contest)</h1>
            <p className="mt-1 text-xs text-white/80">
              নিবন্ধন করে স্থায়ী ৬-অঙ্কের রোল নম্বর নিন, নির্ধারিত সময়ে পরীক্ষা দিন এবং OMR ও সনদপত্র সংগ্রহ করুন।
            </p>
          </div>
          {profile && (
            <div className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-center">
              <div className="text-[10.5px] text-white/75">আপনার স্থায়ী রোল</div>
              <div className="font-mono text-xl font-bold tracking-wider text-[#f5d27b]">
                {toBanglaDigits(profile.roll)}
              </div>
            </div>
          )}
        </div>
        {isAdmin && (
          <div className="mt-4 flex gap-2 border-t border-white/15 pt-3">
            <button
              type="button"
              onClick={() => setMode('list')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                mode === 'list' ? 'bg-white text-[var(--color-emerald-deep)]' : 'bg-white/15 text-white'
              }`}
            >
              পরীক্ষার্থীর ভিউ
            </button>
            <button
              type="button"
              onClick={() => setMode('admin')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                mode === 'admin' ? 'bg-[#f5d27b] text-[#11221c]' : 'bg-white/15 text-white'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              অ্যাডমিন পরিচালনা
            </button>
          </div>
        )}
      </div>

      {isAdmin && mode === 'admin' && user ? (
        <AdminContestPanel
          user={user}
          contests={contests}
          bankQuestions={bankQuestions}
          onRefreshContests={loadAll}
          onToast={onToast}
        />
      ) : loading ? (
        <div className="surface-card rounded-2xl p-10 text-center text-sm text-[var(--color-ink-muted)]">
          প্রতিযোগিতার তালিকা লোড হচ্ছে...
        </div>
      ) : contests.filter((c) => c.status === 'published').length === 0 ? (
        <div className="surface-card rounded-2xl p-10 text-center text-sm text-[var(--color-ink-muted)]">
          বর্তমানে কোনো প্রকাশিত প্রতিযোগিতা নেই। খুব শীঘ্রই নতুন প্রতিযোগিতা আসছে!
        </div>
      ) : (
        <div className="space-y-3.5">
          {contests
            .filter((c) => c.status === 'published')
            .map((c) => {
              const now = Date.now();
              const reg = user ? myRegs[c.id] : null;
              const att = user ? myAttempts[c.id] : null;
              const isLive = now >= c.startAtMs && now <= c.endAtMs;
              const isEnded = now > c.endAtMs;
              const isRegOpen = now <= c.regDeadlineMs;
              const resultsVisible = c.resultsPublished || now >= c.resultAtMs;

              return (
                <div
                  key={c.id}
                  id={`contest-card-${c.id}`}
                  className={`surface-card rounded-2xl p-4 sm:p-5 transition-all ${
                    highlightId === c.id
                      ? 'ring-2 ring-[var(--color-brass)] shadow-[0_0_0_6px_rgba(217,172,75,0.18)]'
                      : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void openResultsModal(c)}
                          className="text-left text-lg font-bold text-[var(--color-emerald-deep)] hover:underline"
                        >
                          {c.title}
                        </button>
                        <span className="rounded bg-[var(--color-surface-subtle)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--color-ink-muted)]">
                          {TYPE_BN[c.type] || c.type}
                        </span>
                        {isLive && (
                          <span className="rounded bg-[var(--color-bad-bg)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--color-bad)]">
                            ● চলছে
                          </span>
                        )}
                        {resultsVisible && (
                          <span className="rounded bg-[var(--color-ok-bg)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--color-ok)]">
                            ফলাফল প্রকাশিত
                          </span>
                        )}
                      </div>
                      {c.description && (
                        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                          {c.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPosterState({ mode: 'promo', contest: c })}
                        title="প্রচার পোস্টার (ছবি) ডাউনলোড"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--color-line-strong)] bg-white px-2.5 text-[11px] font-bold text-[var(--color-emerald-deep)] hover:bg-[var(--color-emerald-tint)]"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">ছবি</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareContest(c)}
                        title="প্রতিযোগিতার লিংক শেয়ার/কপি করুন"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--color-line-strong)] bg-white px-2.5 text-[11px] font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface-subtle)]"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">লিংক</span>
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 rounded-xl bg-[var(--color-canvas)] p-3 text-xs text-[var(--color-ink)] sm:grid-cols-2">
                    <div className="flex items-center gap-1.5">
                      <CalendarClock className="h-3.5 w-3.5 text-[var(--color-emerald-brand)]" />
                      <span>শুরু: {formatDhakaDateTime(c.startAtMs)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <CalendarClock className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" />
                      <span>শেষ: {formatDhakaDateTime(c.endAtMs)}</span>
                    </div>
                    <div>
                      <strong>প্রশ্ন:</strong> {toBanglaDigits(c.questionCount)}টি • <strong>মান:</strong> {formatScoreBn(c.marksPerQuestion)} • <strong>নেগেটিভ:</strong> {formatScoreBn(c.negativeMark)}
                    </div>
                    <div>
                      <strong>নিবন্ধন শেষ:</strong> {formatDhakaDateTime(c.regDeadlineMs)}
                    </div>
                  </div>

                  {/* Action Bar */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    {!user ? (
                      <button type="button" onClick={onRequireLogin} className="btn-primary">
                        লগইন করে অংশ নিন
                      </button>
                    ) : !reg && isRegOpen && !isEnded ? (
                      <button
                        type="button"
                        onClick={() => setRegTarget(c)}
                        className="btn-primary"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        নিবন্ধন করুন
                      </button>
                    ) : reg ? (
                      <>
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                            reg.status === 'approved'
                              ? 'bg-[var(--color-ok-bg)] text-[var(--color-ok)]'
                              : reg.status === 'rejected'
                                ? 'bg-[var(--color-bad-bg)] text-[var(--color-bad)]'
                                : 'bg-[var(--color-warn-bg)] text-[var(--color-warn)]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          রোল {toBanglaDigits(reg.roll)} (
                          {reg.status === 'approved'
                            ? 'অনুমোদিত'
                            : reg.status === 'rejected'
                              ? 'প্রত্যাখ্যাত'
                              : 'অনুমোদনের অপেক্ষায়'}
                          )
                        </span>
                        <button
                          type="button"
                          onClick={() => setRegFormState({ contest: c, registration: reg })}
                          className="btn-secondary"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          নিবন্ধন ফরম
                        </button>
                      </>
                    ) : null}

                    {/* Enter Live Exam */}
                    {user && reg?.status === 'approved' && isLive && att?.status !== 'submitted' && (
                      <button
                        type="button"
                        onClick={() => setLiveContest(c)}
                        className="btn-primary"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {att?.status === 'in_progress' ? 'পরীক্ষা চালিয়ে যান' : 'পরীক্ষায় প্রবেশ করুন'}
                      </button>
                    )}

                    {/* Own OMR Sheet */}
                    {user && att?.status === 'submitted' && (
                      <button
                        type="button"
                        onClick={() => void openMyOmr(c)}
                        className="btn-secondary"
                      >
                        <ClipboardList className="h-3.5 w-3.5" />
                        আমার OMR
                      </button>
                    )}

                    {/* Merit list, Question Paper & Certificate after publish */}
                    {resultsVisible && (
                      <>
                        <button
                          type="button"
                          onClick={() => void openResultsModal(c)}
                          className="btn-secondary"
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          মেধাতালিকা দেখুন
                        </button>
                        <button
                          type="button"
                          disabled={paperBusyId === c.id}
                          onClick={() => void handleOpenPublishedPaper(c)}
                          className="btn-secondary"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {paperBusyId === c.id ? 'খুলছে...' : 'প্রশ্ন ও উত্তরপত্র'}
                        </button>
                        {user && att?.status === 'submitted' && (
                          <button
                            type="button"
                            onClick={() => void openMyCertificate(c)}
                            className="btn-brass"
                          >
                            <Award className="h-3.5 w-3.5" />
                            আমার সনদপত্র
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* Registration Modal */}
      {regTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleRegister}
            className="surface-card w-full max-w-md space-y-4 rounded-2xl p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--color-ink)]">
                প্রতিযোগিতায় নিবন্ধন
              </h3>
              <button type="button" onClick={() => setRegTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--color-ink-muted)]">
              <strong>{regTarget.title}</strong> — নিবন্ধন করলে আপনি একটি স্থায়ী ৬-অঙ্কের অনন্য রোল নম্বর পাবেন (অন্য কোনো ইমেইল প্রকাশ হবে না)।
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold">আপনার পূর্ণ নাম (সনদপত্রে মুদ্রিত হবে) *</label>
              <input
                value={fullNameInput}
                onChange={(e) => setFullNameInput(e.target.value)}
                required
                minLength={2}
                placeholder="যেমন: মো. রাশেদুল ইসলাম"
                className="w-full rounded-xl border border-[var(--color-line-strong)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setRegFormState({ contest: regTarget })}
                className="inline-flex items-center gap-1 text-xs font-bold text-[var(--color-emerald-deep)] underline hover:opacity-80"
              >
                <FileText className="h-3.5 w-3.5" />
                খালি নিবন্ধন ফরম (A4)
              </button>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRegTarget(null)} className="btn-secondary">
                  বাতিল
                </button>
                <button type="submit" disabled={regBusy} className="btn-primary">
                  {regBusy ? 'নিবন্ধন হচ্ছে...' : 'নিবন্ধন নিশ্চিত করুন'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Merit List / Results Modal */}
      {resultContest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]">
          <div className="surface-card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
            <div className="hero-surface flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-white">
              <div className="min-w-0">
                <h3 className="text-base font-bold">{resultContest.title} — মেধাতালিকা</h3>
                <p className="text-[11px] text-white/80">
                  মোট অংশগ্রহণকারী: {toBanglaDigits(meritList.length)} জন
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {meritList.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPosterState({
                        mode: 'merit',
                        contest: resultContest,
                        meritEntries: meritList,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#f5d27b] px-2.5 py-1.5 text-[11px] font-bold text-[#1a1303] hover:brightness-105"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    ছবি ডাউনলোড
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleOpenPublishedPaper(resultContest)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/25"
                >
                  <FileText className="h-3.5 w-3.5" />
                  প্রশ্ন ও উত্তর
                </button>
                <button
                  type="button"
                  onClick={() => setResultContest(null)}
                  className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {loadingResults ? (
                <p className="py-8 text-center text-sm text-[var(--color-ink-muted)]">লোড হচ্ছে...</p>
              ) : meritList.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--color-ink-muted)]">
                  এখনো কোনো ফলাফল প্রকাশিত হয়নি।
                </p>
              ) : (
                <div className="space-y-2">
                  {meritList.map((r) => {
                    const isMe = user?.uid === r.uid;
                    return (
                      <div
                        key={r.uid}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                          isMe
                            ? 'border-[var(--color-emerald-brand)] bg-[var(--color-emerald-tint)]'
                            : 'border-[var(--color-line)] bg-white'
                        }`}
                      >
                        <div>
                          <span className="font-bold text-[var(--color-brass)]">
                            {formatPositionBn(r.rank)}
                          </span>{' '}
                          • <strong>{r.fullName}</strong>{' '}
                          {isMe && <span className="text-[var(--color-emerald-deep)] font-bold">(আপনি)</span>}
                          <div className="text-[11px] text-[var(--color-ink-muted)]">
                            রোল: {toBanglaDigits(r.roll)} • সঠিক: {toBanglaDigits(r.correct)} • ভুল: {toBanglaDigits(r.wrong)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-[var(--color-ink)]">
                            {formatScoreBn(r.score)} / {formatScoreBn(r.fullMarks)}
                          </div>
                          {isMe && (
                            <button
                              type="button"
                              onClick={() => {
                                setCertContest(resultContest);
                                setCertEntry(r);
                              }}
                              className="mt-0.5 text-[11px] font-bold text-[var(--color-emerald-deep)] underline"
                            >
                              সনদপত্র ডাউনলোড
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* OMR Sheet Modal */}
      {omrContest && myAttempts[omrContest.id] && (
        <OmrSheetModal
          open={Boolean(omrContest)}
          onClose={() => setOmrContest(null)}
          contest={omrContest}
          attempt={myAttempts[omrContest.id]!}
          revealResults={omrContest.resultsPublished || Date.now() >= omrContest.resultAtMs}
          answerKey={omrAnsKey}
          result={omrResult}
          optionLists={omrOptLists}
        />
      )}

      {/* Certificate Modal */}
      {certContest && certEntry && (
        <CertificateModal
          open={Boolean(certContest && certEntry)}
          onClose={() => {
            setCertContest(null);
            setCertEntry(null);
          }}
          contest={certContest}
          entry={certEntry}
        />
      )}

      {/* Published Question Paper & Answer Key Modal */}
      {paperContest && (
        <QuestionPaperModal
          open={Boolean(paperContest)}
          onClose={() => {
            setPaperContest(null);
            setPaperItems([]);
          }}
          contest={paperContest}
          questions={paperItems}
        />
      )}

      {/* Facebook Promo & Merit List Poster Modal */}
      {posterState && (
        <ContestPosterModal
          open={Boolean(posterState)}
          mode={posterState.mode}
          contest={posterState.contest}
          meritEntries={posterState.meritEntries}
          onClose={() => setPosterState(null)}
          onToast={onToast}
        />
      )}

      {/* A4 Registration Form / Admit Card Modal */}
      {regFormState && (
        <RegistrationFormModal
          open={Boolean(regFormState)}
          onClose={() => setRegFormState(null)}
          contest={regFormState.contest}
          registration={regFormState.registration}
          onToast={onToast}
        />
      )}
    </section>
  );
};
