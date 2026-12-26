import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Unlock,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  Contest,
  ContestAttempt,
  ContestQuestionFull,
  ContestRegistration,
  ContestResultEntry,
  ContestType,
  LeaderboardEntry,
  Question,
} from '../types';
import {
  BN_OPTION_LABELS,
  dhakaInputToMs,
  formatDhakaDateTime,
  formatDurationBn,
  formatPositionBn,
  formatScoreBn,
  getContestDurationMinutes,
  msToDhakaInput,
  toBanglaDigits,
} from '../lib/bangladesh';
import {
  addLateRegistrationAdmin,
  autoPublishDueContestsIfAdmin,
  buildContestShareUrl,
  computeAndPublishResultsAdmin,
  copyContestAsDraft,
  deleteContestAdmin,
  fetchContestAnswerKey,
  fetchContestAttemptsAdmin,
  fetchContestExamBundle,
  fetchContestPaperAdmin,
  fetchContestRegistrationsAdmin,
  fetchContestResults,
  grantAttemptRetryAdmin,
  markContestRepeatCreatedAdmin,
  restoreContestAdmin,
  saveContestDraftOrPublish,
  setContestPaperPublishedAdmin,
  trashContestAdmin,
  updateContestDeadlineAdmin,
  updateRegistrationStatusAdmin,
} from '../lib/contestsApi';
import { fetchLeaderboard } from '../lib/firebase';
import { downloadAllOmrZip } from '../lib/printAssets';
import { downloadAllCertificatesZip } from '../lib/certificateGenerator';
import { downloadAllRegistrationFormsZip } from '../lib/registrationForm';
import { OmrSheetModal } from './OmrSheetModal';
import { CertificateModal } from './CertificateModal';
import { QuestionPaperModal } from './QuestionPaperModal';
import { ContestPosterModal, type PosterModalMode } from './ContestPosterModal';
import { RegistrationFormModal } from './RegistrationFormModal';
import { buildBalancedContestQuestions } from '../lib/bcsFeatures';

interface AdminContestPanelProps {
  user: User;
  contests: Contest[];
  bankQuestions: Question[];
  onRefreshContests: () => Promise<void>;
  onToast: (msg: string) => void;
}

type AdminSubTab = 'list' | 'trash' | 'editor' | 'manage';

const CONTEST_TYPE_LABELS: Record<ContestType, string> = {
  weekly: 'সাপ্তাহিক',
  monthly: 'মাসিক',
  special: 'বিশেষ',
  model: 'মডেল টেস্ট',
};

function submitReasonLabel(r?: string): string {
  if (r === 'manual') return 'নিজে জমা';
  if (r === 'auto_timeout') return 'সময় শেষ';
  if (r === 'auto_tab_leave') return 'ট্যাব ত্যাগ (২য় বার)';
  return 'চলমান';
}

export const AdminContestPanel: React.FC<AdminContestPanelProps> = ({
  user,
  contests,
  bankQuestions,
  onRefreshContests,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<AdminSubTab>('list');
  const [pendingContestAction, setPendingContestAction] = useState<{
    mode: 'trash' | 'permanent_delete';
    contest: Contest;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [autoDraftingCount, setAutoDraftingCount] = useState<30 | 50 | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingWasPublished, setEditingWasPublished] = useState(false);
  const [emergencyUnlock, setEmergencyUnlock] = useState(false);
  const [editingHasStarted, setEditingHasStarted] = useState(false);
  const [posterState, setPosterState] = useState<{
    mode: PosterModalMode;
    contest: Contest;
    meritEntries?: ContestResultEntry[];
    attendanceEntries?: ContestRegistration[];
  } | null>(null);
  const [regFormState, setRegFormState] = useState<{
    contest: Contest;
    registration?: ContestRegistration;
  } | null>(null);
  const isLocked = editingWasPublished && !emergencyUnlock;

  // Contest editor state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<ContestType>('weekly');
  const [questionCount, setQuestionCount] = useState<30 | 50>(30);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [marksPerQuestion, setMarksPerQuestion] = useState(1);
  const [negativeMark, setNegativeMark] = useState(0.5);
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [resultInput, setResultInput] = useState('');
  const [regInput, setRegInput] = useState('');
  const [autoRepeatWeekly, setAutoRepeatWeekly] = useState(false);
  const [paperItems, setPaperItems] = useState<ContestQuestionFull[]>([]);
  const [saving, setSaving] = useState(false);

  // Secret question composer inside editor
  const [secCat, setSecCat] = useState('বাংলাদেশ বিষয়াবলি');
  const [secQ, setSecQ] = useState('');
  const [secOpts, setSecOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [secAns, setSecAns] = useState(0);
  const [secExp, setSecExp] = useState('');

  // Bank picker filter
  const [bankFilter, setBankFilter] = useState('');
  const [bankCat, setBankCat] = useState('all');

  // Manage contest state
  const [selected, setSelected] = useState<Contest | null>(null);
  const [manageView, setManageView] = useState<'regs' | 'attempts' | 'results'>('regs');
  const [registrations, setRegistrations] = useState<ContestRegistration[]>([]);
  const [attempts, setAttempts] = useState<ContestAttempt[]>([]);
  const [results, setResults] = useState<ContestResultEntry[]>([]);
  const [learners, setLearners] = useState<LeaderboardEntry[]>([]);
  const [deadlineInput, setDeadlineInput] = useState('');
  const [lateUid, setLateUid] = useState('');
  const [lateName, setLateName] = useState('');
  const [lateUsername, setLateUsername] = useState('');
  const [certSearch, setCertSearch] = useState('');
  const [zipProgress, setZipProgress] = useState<string | null>(null);

  // Print/preview modals
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [paperModalItems, setPaperModalItems] = useState<ContestQuestionFull[]>([]);
  const [omrModalAttempt, setOmrModalAttempt] = useState<ContestAttempt | null>(null);
  const [omrModalAnsKey, setOmrModalAnsKey] = useState<{ idx: number; ans: number; exp: string }[]>([]);
  const [omrModalOptLists, setOmrModalOptLists] = useState<string[][] | undefined>(undefined);
  const [omrModalLoading, setOmrModalLoading] = useState(false);
  const [certModalEntry, setCertModalEntry] = useState<ContestResultEntry | null>(null);

  const activeContests = useMemo(
    () => contests.filter((c) => c.status !== 'trashed'),
    [contests],
  );
  const trashedContests = useMemo(
    () =>
      contests
        .filter((c) => c.status === 'trashed')
        .sort((a, b) => (b.trashedAtMs || b.updatedAtMs || 0) - (a.trashedAtMs || a.updatedAtMs || 0)),
    [contests],
  );

  // STRICT exclusion of submitted questions from contests!
  const eligibleBank = useMemo(
    () =>
      bankQuestions.filter(
        (q) => q.src !== 'submitted' && !q.excludeFromContests && q.opts.length >= 4,
      ),
    [bankQuestions],
  );

  const eligibleCats = useMemo(
    () => Array.from(new Set(eligibleBank.map((q) => q.cat).filter(Boolean))).sort(),
    [eligibleBank],
  );

  const filteredBank = useMemo(() => {
    const term = bankFilter.trim().toLowerCase();
    return eligibleBank
      .filter((q) => (bankCat === 'all' ? true : q.cat === bankCat))
      .filter((q) => !term || q.q.toLowerCase().includes(term) || q.cat.toLowerCase().includes(term))
      .slice(0, 60);
  }, [eligibleBank, bankCat, bankFilter]);

  // Auto-repeat weekly & auto-publish due contest results when admin opens the panel
  useEffect(() => {
    const checkAutoTasks = async () => {
      const now = Date.now();
      for (const c of contests) {
        if (c.autoRepeatWeekly && c.status === 'published' && !c.nextRepeatCreated && now > c.endAtMs) {
          try {
            await copyContestAsDraft(user.uid, c, 7, `${c.title} (পরবর্তী সপ্তাহ)`);
            await markContestRepeatCreatedAdmin(c.id);
            await onRefreshContests();
            onToast(`“${c.title}”-এর সাপ্তাহিক পরবর্তী খসড়া স্বয়ংক্রিয়ভাবে তৈরি হয়েছে।`);
          } catch {
            // Non-fatal
          }
          break;
        }
      }
      const published = await autoPublishDueContestsIfAdmin(contests);
      if (published.length > 0) {
        await onRefreshContests();
        onToast(
          `“${published[0]}”${published.length > 1 ? ` ও আরও ${published.length - 1}টি` : ''} — নির্ধারিত সময়ে ফলাফল, মেধাতালিকা ও সনদ স্বয়ংক্রিয়ভাবে প্রকাশিত হয়েছে!`,
        );
      }
    };
    void checkAutoTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contests.length]);

  const openNewEditor = () => {
    const now = Date.now();
    const start = now + 24 * 60 * 60 * 1000;
    const end = start + 30 * 60 * 1000;
    const res = end + 30 * 60 * 1000;
    const reg = start - 60 * 60 * 1000;
    setEditingId(null);
    setEditingWasPublished(false);
    setEmergencyUnlock(false);
    setEditingHasStarted(false);
    setTitle('');
    setDescription('');
    setType('weekly');
    setQuestionCount(30);
    setDurationMinutes(30);
    setMarksPerQuestion(1);
    setNegativeMark(0.5);
    setStartInput(msToDhakaInput(start));
    setEndInput(msToDhakaInput(end));
    setResultInput(msToDhakaInput(res));
    setRegInput(msToDhakaInput(reg));
    setAutoRepeatWeekly(false);
    setPaperItems([]);
    setSubTab('editor');
  };

  const handleAutoCreateContestDraft = async (targetCount: 30 | 50) => {
    if (autoDraftingCount !== null) return;
    if (eligibleBank.length < targetCount) {
      onToast(
        `অটো কনটেস্ট তৈরি করতে প্রশ্নব্যাংকে কমপক্ষে ${toBanglaDigits(targetCount)}টি যোগ্য প্রশ্ন প্রয়োজন (বর্তমানে ${toBanglaDigits(eligibleBank.length)}টি)।`,
      );
      return;
    }

    setAutoDraftingCount(targetCount);
    try {
      const recentTexts = new Set<string>();
      const recentContests = activeContests.slice(0, 2);
      for (const rc of recentContests) {
        try {
          const items = await fetchContestPaperAdmin(rc.id);
          items.forEach((it) => recentTexts.add(it.q.trim().toLowerCase()));
        } catch {
          // ignore read error for optional recent deduplication
        }
      }

      const picked = buildBalancedContestQuestions(eligibleBank, targetCount, recentTexts);
      if (picked.length < targetCount) {
        onToast(`পর্যাপ্ত প্রশ্ন বাছাই করা যায়নি (${toBanglaDigits(picked.length)}টি পাওয়া গেছে)।`);
        return;
      }

      // Schedule tomorrow at 8:00 PM Bangladesh Time (+06:00)
      const tomorrowDhakaMs = Date.now() + 24 * 60 * 60 * 1000 + 6 * 60 * 60 * 1000;
      const dt = new Date(tomorrowDhakaMs);
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      const startAtMs = Date.parse(`${y}-${m}-${d}T20:00:00+06:00`);
      const durationMin = targetCount;
      const endAtMs = startAtMs + durationMin * 60 * 1000;
      const regDeadlineMs = startAtMs - 15 * 60 * 1000;
      const resultAtMs = endAtMs + 5 * 60 * 1000;

      const dateLabel = new Intl.DateTimeFormat('bn-BD', {
        timeZone: 'Asia/Dhaka',
        day: 'numeric',
        month: 'short',
      }).format(new Date(startAtMs));

      const contestTitle =
        targetCount === 50
          ? `অটো বিসিএস মিক্সড মডেল কনটেস্ট (${dateLabel})`
          : `অটো সাপ্তাহিক মিক্সড কনটেস্ট (${dateLabel})`;

      const saved = await saveContestDraftOrPublish(
        user.uid,
        {
          title: contestTitle,
          description:
            'প্রশ্নব্যাংকের সকল বিষয় সমন্বয়ে স্বয়ংক্রিয়ভাবে প্রস্তুতকৃত ব্যালেন্সড লাইভ কনটেস্ট।',
          type: targetCount === 50 ? 'model' : 'weekly',
          status: 'draft',
          questionCount: targetCount,
          durationMinutes: durationMin,
          marksPerQuestion: 1,
          negativeMark: 0.5,
          startAtMs,
          endAtMs,
          resultAtMs,
          regDeadlineMs,
          autoRepeatWeekly: false,
          resultsPublished: false,
          paperPublished: false,
          questions: picked.map((q, i) => ({
            idx: i,
            cat: q.cat,
            q: q.q,
            opts: q.opts.slice(0, 4),
            ans: Math.max(0, Math.min(3, q.ans)),
            exp: q.exp || '',
            origin: 'bank' as const,
          })),
        },
        false,
        false,
      );

      await onRefreshContests();
      onToast(
        `“${saved.title}” খসড়া হিসেবে রেডি হয়েছে! প্রশ্ন যাচাই করে প্রকাশ করুন।`,
      );
      await openEditContest(saved);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'অটো কনটেস্ট খসড়া তৈরি করা যায়নি।');
    } finally {
      setAutoDraftingCount(null);
    }
  };

  const openEditContest = async (c: Contest) => {
    setEditingId(c.id);
    setEditingWasPublished(c.status === 'published');
    setEmergencyUnlock(false);
    setEditingHasStarted(c.status === 'published' && Date.now() >= c.startAtMs);
    setTitle(c.title);
    setDescription(c.description || '');
    setType(c.type);
    setQuestionCount(c.questionCount);
    setDurationMinutes(getContestDurationMinutes(c));
    setMarksPerQuestion(c.marksPerQuestion);
    setNegativeMark(c.negativeMark);
    setStartInput(msToDhakaInput(c.startAtMs));
    setEndInput(msToDhakaInput(c.endAtMs));
    setResultInput(msToDhakaInput(c.resultAtMs));
    setRegInput(msToDhakaInput(c.regDeadlineMs));
    setAutoRepeatWeekly(c.autoRepeatWeekly);
    try {
      const full = await fetchContestPaperAdmin(c.id);
      setPaperItems(full);
    } catch {
      setPaperItems([]);
    }
    setSubTab('editor');
  };

  const openManageContest = async (c: Contest) => {
    setSelected(c);
    setDeadlineInput(msToDhakaInput(c.regDeadlineMs));
    setSubTab('manage');
    const [regs, atts, resList, lb, paper] = await Promise.all([
      fetchContestRegistrationsAdmin(c.id),
      fetchContestAttemptsAdmin(c.id),
      fetchContestResults(c.id).catch(() => []),
      fetchLeaderboard(100).catch(() => []),
      fetchContestPaperAdmin(c.id).catch(() => []),
    ]);
    setRegistrations(regs);
    setAttempts(atts);
    setResults(resList);
    setLearners(lb);
    setPaperModalItems(paper);
  };

  const handleAddSecret = () => {
    if (isLocked) return;
    if (paperItems.length >= questionCount) {
      onToast(`সর্বোচ্চ ${toBanglaDigits(questionCount)}টি প্রশ্ন যোগ করা যাবে।`);
      return;
    }
    if (secQ.trim().length < 5 || secOpts.some((o) => !o.trim())) {
      onToast('গোপন প্রশ্ন এবং ৪টি অপশন সঠিকভাবে লিখুন।');
      return;
    }
    setPaperItems((prev) => [
      ...prev,
      {
        idx: prev.length,
        cat: secCat.trim() || 'সাধারণ',
        q: secQ.trim(),
        opts: secOpts.map((o) => o.trim()),
        ans: secAns,
        exp: secExp.trim(),
        origin: 'secret',
      },
    ]);
    setSecQ('');
    setSecOpts(['', '', '', '']);
    setSecAns(0);
    setSecExp('');
  };

  const handleAddFromBank = (q: Question) => {
    if (isLocked) return;
    if (paperItems.length >= questionCount) {
      onToast(`সর্বোচ্চ ${toBanglaDigits(questionCount)}টি প্রশ্ন পূর্ণ হয়েছে।`);
      return;
    }
    if (paperItems.some((p) => p.q.trim() === q.q.trim())) {
      onToast('এই প্রশ্নটি আগেই যুক্ত করা হয়েছে।');
      return;
    }
    setPaperItems((prev) => [
      ...prev,
      {
        idx: prev.length,
        cat: q.cat,
        q: q.q,
        opts: q.opts.slice(0, 4),
        ans: Math.max(0, Math.min(3, q.ans)),
        exp: q.exp || '',
        origin: 'bank',
      },
    ]);
  };

  const handleAutoFillFromBank = () => {
    if (isLocked) return;
    const needed = questionCount - paperItems.length;
    if (needed <= 0) return;
    const existingSet = new Set(paperItems.map((p) => p.q.trim()));
    const pool = eligibleBank
      .filter((q) => (bankCat === 'all' ? true : q.cat === bankCat))
      .filter((q) => !existingSet.has(q.q.trim()));
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, needed);
    if (shuffled.length === 0) {
      onToast('উপযুক্ত ব্যাংক প্রশ্ন পাওয়া যায়নি।');
      return;
    }
    setPaperItems((prev) => [
      ...prev,
      ...shuffled.map((q, i) => ({
        idx: prev.length + i,
        cat: q.cat,
        q: q.q,
        opts: q.opts.slice(0, 4),
        ans: Math.max(0, Math.min(3, q.ans)),
        exp: q.exp || '',
        origin: 'bank' as const,
      })),
    ]);
  };

  const handleSaveContest = async (status: 'draft' | 'published') => {
    const startAtMs = dhakaInputToMs(startInput);
    const endAtMs = dhakaInputToMs(endInput);
    const resultAtMs = dhakaInputToMs(resultInput);
    const regDeadlineMs = dhakaInputToMs(regInput);
    if (!startAtMs || !endAtMs || !resultAtMs || !regDeadlineMs) {
      onToast('সকল তারিখ ও সময় (বাংলাদেশ সময়) পূরণ করুন।');
      return;
    }
    if (status === 'published' && !isLocked && paperItems.length !== questionCount) {
      onToast(`প্রকাশ করতে ঠিক ${toBanglaDigits(questionCount)}টি প্রশ্ন প্রয়োজন।`);
      return;
    }
    setSaving(true);
    try {
      const existingContest = editingId ? contests.find((x) => x.id === editingId) : undefined;
      const safeDuration = Math.max(1, Math.min(240, Math.round(durationMinutes || questionCount)));
      const saved = await saveContestDraftOrPublish(
        user.uid,
        {
          id: editingId || undefined,
          title,
          description,
          type,
          status,
          questionCount,
          durationMinutes: safeDuration,
          marksPerQuestion,
          negativeMark,
          startAtMs,
          endAtMs,
          resultAtMs,
          regDeadlineMs,
          autoRepeatWeekly,
          resultsPublished: existingContest ? existingContest.resultsPublished : false,
          paperPublished: existingContest ? Boolean(existingContest.paperPublished) : false,
          questions: paperItems.map((it, i) => ({ ...it, idx: i })),
        },
        Boolean(editingId),
        isLocked,
      );
      await onRefreshContests();
      onToast(
        status === 'published'
          ? `“${saved.title}” সফলভাবে প্রকাশিত হয়েছে!`
          : `“${saved.title}” খসড়া হিসেবে সংরক্ষিত হয়েছে।`,
      );
      setSubTab('list');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenPaper = async (c: Contest) => {
    const items = await fetchContestPaperAdmin(c.id);
    setSelected(c);
    setPaperModalItems(items);
    setPaperModalOpen(true);
  };

  const getAttendanceList = (kind: 'registered' | 'present' | 'absent'): ContestRegistration[] => {
    const attSet = new Set(attempts.map((a) => a.uid));
    if (kind === 'registered') return registrations;
    if (kind === 'present') return registrations.filter((r) => attSet.has(r.uid));
    return registrations.filter((r) => r.status === 'approved' && !attSet.has(r.uid));
  };

  const handleComputeResults = async (publishNow: boolean) => {
    if (!selected) return;
    setSaving(true);
    try {
      const computed = await computeAndPublishResultsAdmin(selected, publishNow);
      setResults(computed);
      if (publishNow) {
        setSelected({ ...selected, resultsPublished: true, resultsPublishedAtMs: Date.now() });
      }
      await onRefreshContests();
      onToast(
        publishNow
          ? 'ফলাফল সফলভাবে প্রকাশিত হয়েছে এবং সনদ যাচাই কোড তৈরি হয়েছে!'
          : 'ফলাফল প্রস্তুত করা হয়েছে — নির্ধারিত সময়ে স্বয়ংক্রিয়ভাবে প্রকাশিত হবে।',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ফলাফল তৈরি করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaperPublished = async (c: Contest) => {
    const next = !c.paperPublished;
    setSaving(true);
    try {
      await setContestPaperPublishedAdmin(c.id, next);
      if (selected && selected.id === c.id) {
        setSelected({
          ...selected,
          paperPublished: next,
          paperPublishedAtMs: next ? Date.now() : selected.paperPublishedAtMs,
        });
      }
      await onRefreshContests();
      onToast(
        next
          ? 'প্রশ্নপত্র ও উত্তর সবার জন্য উন্মুক্ত করা হয়েছে — এখন সবাই ডাউনলোড করতে পারবে!'
          : 'প্রশ্নপত্র ও উত্তর সবার কাছ থেকে লুকিয়ে রাখা হয়েছে।',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'আপডেট করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const filteredCertResults = useMemo(() => {
    const term = certSearch.trim().toLowerCase();
    if (!term) return results;
    return results.filter(
      (r) =>
        r.fullName.toLowerCase().includes(term) ||
        r.roll.includes(term) ||
        (r.username || '').toLowerCase().includes(term),
    );
  }, [results, certSearch]);

  const handleAllOmrZip = async () => {
    if (!selected || attempts.length === 0) return;
    setZipProgress('OMR তৈরি হচ্ছে...');
    try {
      const isRevealed = selected.resultsPublished || Date.now() >= selected.resultAtMs;
      const [ansKey, optLists] = await Promise.all([
        isRevealed ? fetchContestAnswerKey(selected.id).catch(() => []) : Promise.resolve([]),
        paperModalItems.length === selected.questionCount
          ? Promise.resolve(paperModalItems.map((p) => p.opts))
          : fetchContestExamBundle(selected.id)
              .then((bundle) =>
                bundle.length === selected.questionCount ? bundle.map((b) => b.opts) : undefined,
              )
              .catch(() => undefined),
      ]);
      await downloadAllOmrZip(
        selected,
        attempts,
        isRevealed,
        ansKey,
        results,
        optLists,
        (d, t) => setZipProgress(`OMR ${toBanglaDigits(d)}/${toBanglaDigits(t)}`),
      );
      onToast('সকল OMR উত্তরপত্র ZIP আকারে ডাউনলোড হয়েছে।');
    } finally {
      setZipProgress(null);
    }
  };

  const handleAllCertsZip = async () => {
    if (!selected || results.length === 0) return;
    setZipProgress('সনদ তৈরি হচ্ছে...');
    try {
      await downloadAllCertificatesZip(selected, results, (d, t) =>
        setZipProgress(`সনদ ${toBanglaDigits(d)}/${toBanglaDigits(t)}`),
      );
      onToast('সকল সনদপত্র ZIP আকারে ডাউনলোড হয়েছে।');
    } finally {
      setZipProgress(null);
    }
  };

  const handleAllRegFormsZip = async () => {
    if (!selected || registrations.length === 0) return;
    setZipProgress('ফরম তৈরি হচ্ছে...');
    try {
      await downloadAllRegistrationFormsZip(selected, registrations, (d, t) =>
        setZipProgress(`ফরম ${toBanglaDigits(d)}/${toBanglaDigits(t)}`),
      );
      onToast('সকল নিবন্ধন ফরম ZIP আকারে ডাউনলোড হয়েছে।');
    } finally {
      setZipProgress(null);
    }
  };

  const handleConfirmContestAction = async () => {
    if (!pendingContestAction || actionBusy) return;
    setActionBusy(true);
    try {
      const { mode, contest } = pendingContestAction;
      if (mode === 'trash') {
        await trashContestAdmin(contest);
        await onRefreshContests();
        onToast('প্রতিযোগিতা ট্র্যাশে সরানো হয়েছে — চাইলে পুনরুদ্ধার করতে পারবেন।');
      } else {
        await deleteContestAdmin(contest.id);
        await onRefreshContests();
        onToast('প্রতিযোগিতা স্থায়ীভাবে মুছে ফেলা হয়েছে।');
      }
      setPendingContestAction(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'কাজটি সম্পন্ন করা যায়নি।');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRestoreContest = async (contest: Contest) => {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      const restoredTo = await restoreContestAdmin(contest);
      await onRefreshContests();
      onToast(
        restoredTo === 'published'
          ? 'প্রতিযোগিতাটি প্রকাশিত অবস্থায় পুনরুদ্ধার করা হয়েছে।'
          : 'প্রতিযোগিতাটি খসড়া হিসেবে পুনরুদ্ধার করা হয়েছে।',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'পুনরুদ্ধার করা যায়নি।');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              subTab === 'list'
                ? 'bg-[var(--color-emerald-brand)] text-white'
                : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)]'
            }`}
          >
            সকল প্রতিযোগিতা ({toBanglaDigits(activeContests.length)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('trash')}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
              subTab === 'trash'
                ? 'bg-[var(--color-bad)] text-white'
                : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)] hover:text-[var(--color-bad)]'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            ট্র্যাশ ({toBanglaDigits(trashedContests.length)})
          </button>
          <button
            type="button"
            onClick={openNewEditor}
            className="btn-primary"
          >
            <Plus className="h-3.5 w-3.5" />
            নতুন প্রতিযোগিতা
          </button>
          <button
            type="button"
            disabled={autoDraftingCount !== null}
            onClick={() => void handleAutoCreateContestDraft(30)}
            className="btn-secondary"
            title="প্রশ্নব্যাংক থেকে সব বিষয় মিলিয়ে ৩০ প্রশ্নের অটো কনটেস্ট খসড়া তৈরি করুন"
          >
            <Wand2 className="h-3.5 w-3.5 text-emerald-brand" />
            {autoDraftingCount === 30 ? 'রেডি হচ্ছে…' : 'অটো খসড়া (৩০)'}
          </button>
          <button
            type="button"
            disabled={autoDraftingCount !== null}
            onClick={() => void handleAutoCreateContestDraft(50)}
            className="btn-secondary"
            title="প্রশ্নব্যাংক থেকে সব বিষয় মিলিয়ে ৫০ প্রশ্নের অটো মডেল কনটেস্ট খসড়া তৈরি করুন"
          >
            <Wand2 className="h-3.5 w-3.5 text-brass" />
            {autoDraftingCount === 50 ? 'রেডি হচ্ছে…' : 'অটো খসড়া (৫০)'}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void onRefreshContests()}
          className="btn-secondary"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          রিফ্রেশ
        </button>
      </div>

      {/* LIST VIEW */}
      {subTab === 'list' && (
        <div className="space-y-3">
          {activeContests.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-center text-sm text-[var(--color-ink-muted)]">
              এখনো কোনো সক্রিয় প্রতিযোগিতা তৈরি করা হয়নি।
            </div>
          ) : (
            activeContests.map((c) => {
              const started = Date.now() >= c.startAtMs && c.status === 'published';
              return (
                <div key={c.id} className="surface-card rounded-2xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-base font-bold text-[var(--color-ink)]">
                          {c.title}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10.5px] font-bold ${
                            c.status === 'published'
                              ? 'bg-[var(--color-ok-bg)] text-[var(--color-ok)]'
                              : 'bg-[var(--color-warn-bg)] text-[var(--color-warn)]'
                          }`}
                        >
                          {c.status === 'published' ? 'প্রকাশিত' : 'খসড়া'}
                        </span>
                        {started && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[var(--color-surface-subtle)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                            <Lock className="h-2.5 w-2.5" /> লককৃত
                          </span>
                        )}
                        {c.resultsPublished && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[var(--color-ok-bg)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-ok)]">
                            ফলাফল প্রকাশিত
                          </span>
                        )}
                        {c.paperPublished && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[var(--color-emerald-tint)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-emerald-deep)]">
                            প্রশ্নপত্র উন্মুক্ত
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                        {CONTEST_TYPE_LABELS[c.type]} • {toBanglaDigits(c.questionCount)} প্রশ্ন • সময়: {formatDurationBn(getContestDurationMinutes(c))} (গোপন: {toBanglaDigits(c.secretCount)}, ব্যাংক: {toBanglaDigits(c.bankCount)}) • শুরু: {formatDhakaDateTime(c.startAtMs)}
                      </p>
                    </div>
                  </div>
                  {/* Primary actions */}
                  <div className="mt-3.5 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void openManageContest(c)} className="btn-primary">
                      <Users className="h-3.5 w-3.5" />
                      পরিচালনা ও ফলাফল
                    </button>
                    <button type="button" onClick={() => void openEditContest(c)} className="btn-secondary">
                      <Eye className="h-3.5 w-3.5" />
                      {c.status === 'published' ? 'দেখুন / লক' : 'সম্পাদনা'}
                    </button>
                    <button type="button" onClick={() => void handleOpenPaper(c)} className="btn-secondary">
                      <Printer className="h-3.5 w-3.5" />
                      প্রশ্নপত্র
                    </button>
                  </div>

                  {/* Clean utility bar */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPosterState({ mode: 'promo', contest: c })}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--color-canvas)] px-2.5 text-[11.5px] font-bold text-[var(--color-emerald-deep)] hover:bg-[var(--color-emerald-tint)]"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        প্রচার ছবি
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const url = buildContestShareUrl(c.id);
                          try {
                            await navigator.clipboard.writeText(url);
                            onToast('প্রতিযোগিতার লিংক কপি করা হয়েছে!');
                          } catch {
                            onToast(url);
                          }
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--color-canvas)] px-2.5 text-[11.5px] font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface-subtle)]"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        লিংক কপি
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyContestAsDraft(user.uid, c, 7).then(async (copied) => {
                            await onRefreshContests();
                            onToast('নতুন খসড়া তৈরি হয়েছে — নাম ও সময় পরিবর্তন করে প্রকাশ করুন।');
                            await openEditContest(copied);
                          })
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--color-canvas)] px-2.5 text-[11.5px] font-bold text-[var(--color-ink)] hover:bg-[var(--color-surface-subtle)]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        কপি
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingContestAction({ mode: 'trash', contest: c })}
                      title="ট্র্যাশে সরান"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-bad)] hover:bg-[var(--color-bad-bg)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TRASH VIEW */}
      {subTab === 'trash' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--color-warn-line)] bg-[var(--color-warn-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-warn)]">
            ট্র্যাশে থাকা প্রতিযোগিতাগুলো সাধারণ শিক্ষার্থীরা দেখতে পাবেন না। প্রয়োজনে যেকোনো সময় পুনরুদ্ধার করতে পারবেন অথবা স্থায়ীভাবে মুছে ফেলতে পারবেন।
          </div>
          {trashedContests.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-center text-sm text-[var(--color-ink-muted)]">
              ট্র্যাশ খালি রয়েছে। কোনো প্রতিযোগিতা মুছে ফেললে সেটি আগে এখানে সংরক্ষিত থাকবে।
            </div>
          ) : (
            trashedContests.map((c) => (
              <div key={c.id} className="surface-card rounded-2xl p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-base font-bold text-[var(--color-ink)]">
                        {c.title}
                      </span>
                      <span className="rounded bg-[var(--color-bad-bg)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--color-bad)]">
                        ট্র্যাশে আছে
                      </span>
                      <span className="rounded bg-[var(--color-surface-subtle)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                        আগে ছিল: {c.trashedFromStatus === 'published' ? 'প্রকাশিত' : 'খসড়া'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                      {CONTEST_TYPE_LABELS[c.type]} • {toBanglaDigits(c.questionCount)} প্রশ্ন • শুরু: {formatDhakaDateTime(c.startAtMs)}
                      {c.trashedAtMs ? ` • ট্র্যাশে নেওয়া: ${formatDhakaDateTime(c.trashedAtMs)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-line)] pt-3">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleRestoreContest(c)}
                    className="btn-primary disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    পুনরুদ্ধার করুন
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      setPendingContestAction({ mode: 'permanent_delete', contest: c })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-bad-line)] bg-[var(--color-bad-bg)] px-3 py-2 text-xs font-bold text-[var(--color-bad)] hover:brightness-95 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    স্থায়ীভাবে মুছুন
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* EDITOR VIEW */}
      {subTab === 'editor' && (
        <div className="surface-card space-y-4 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[var(--color-ink)]">
              {editingId ? 'প্রতিযোগিতা সম্পাদনা' : 'নতুন প্রতিযোগিতা তৈরি'}
              {isLocked && ' (প্রকাশিত — লককৃত)'}
            </h3>
            <button type="button" onClick={() => setSubTab('list')} className="btn-secondary">
              <X className="h-3.5 w-3.5" /> বন্ধ
            </button>
          </div>

          {editingWasPublished && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-warn-line)] bg-[var(--color-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--color-warn)]">
              <div className="flex items-center gap-2 font-semibold">
                {isLocked ? (
                  <Lock className="h-4 w-4 shrink-0" />
                ) : (
                  <Unlock className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {isLocked
                    ? 'নিয়ম অনুযায়ী একবার প্রকাশের পর নাম, তারিখ, সময় ও প্রশ্ন লক থাকে।'
                    : editingHasStarted
                      ? 'জরুরি আনলক চালু আছে — পরীক্ষা শুরু হয়ে গেছে, তাই খুব সতর্কতার সাথে শুধু ভুল সংশোধন করুন!'
                      : 'জরুরি আনলক চালু আছে — ভুল সংশোধন শেষে “সংরক্ষণ করুন” চাপুন।'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEmergencyUnlock((v) => !v)}
                className={isLocked ? 'btn-secondary text-[11px]' : 'btn-danger text-[11px]'}
              >
                {isLocked ? (
                  <>
                    <Unlock className="h-3 w-3" /> জরুরি আনলক
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" /> আবার লক করুন
                  </>
                )}
              </button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold">প্রতিযোগিতার নাম *</label>
              <input
                value={title}
                disabled={isLocked}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="যেমন: সাপ্তাহিক বিসিএস মডেল টেস্ট — পর্ব ০১"
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)] disabled:bg-[var(--color-surface-subtle)] disabled:opacity-70"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">ধরন</label>
              <select
                value={type}
                disabled={isLocked}
                onChange={(e) => setType(e.target.value as ContestType)}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:bg-[var(--color-surface-subtle)] disabled:opacity-70"
              >
                <option value="weekly">সাপ্তাহিক</option>
                <option value="monthly">মাসিক</option>
                <option value="special">বিশেষ</option>
                <option value="model">মডেল টেস্ট</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">মোট প্রশ্ন সংখ্যা</label>
              <select
                value={questionCount}
                disabled={isLocked}
                onChange={(e) => {
                  const nextCount = Number(e.target.value) === 50 ? 50 : 30;
                  setQuestionCount(nextCount);
                  setDurationMinutes((prev) => (prev === 30 || prev === 50 ? nextCount : prev));
                }}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:opacity-60"
              >
                <option value={30}>৩০টি প্রশ্ন</option>
                <option value={50}>৫০টি প্রশ্ন</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">পরীক্ষার সময়কাল (মিনিট)</label>
              <input
                type="number"
                step="1"
                min="1"
                max="240"
                disabled={isLocked}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:opacity-60"
              />
              <p className="mt-0.5 text-[10.5px] text-[var(--color-ink-muted)]">
                পরীক্ষা চলার উইন্ডো বড় হলেও প্রতি পরীক্ষার্থী এই নির্দিষ্ট সময়ই পাবেন।
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">প্রতি প্রশ্নের মান</label>
              <input
                type="number"
                step="0.25"
                min="0.25"
                disabled={isLocked}
                value={marksPerQuestion}
                onChange={(e) => setMarksPerQuestion(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">নেগেটিভ মার্ক</label>
              <input
                type="number"
                step="0.25"
                min="0"
                disabled={isLocked}
                value={negativeMark}
                onChange={(e) => setNegativeMark(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">নিবন্ধনের শেষ সময় (BST)</label>
              <input
                type="datetime-local"
                disabled={isLocked}
                value={regInput}
                onChange={(e) => setRegInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:bg-[var(--color-surface-subtle)] disabled:opacity-70"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">শুরুর সময় (BST)</label>
              <input
                type="datetime-local"
                disabled={isLocked}
                value={startInput}
                onChange={(e) => setStartInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:bg-[var(--color-surface-subtle)] disabled:opacity-70"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">শেষের সময় (BST)</label>
              <input
                type="datetime-local"
                disabled={isLocked}
                value={endInput}
                onChange={(e) => setEndInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:bg-[var(--color-surface-subtle)] disabled:opacity-70"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">ফলাফল প্রকাশের সময় (BST)</label>
              <input
                type="datetime-local"
                disabled={isLocked}
                value={resultInput}
                onChange={(e) => setResultInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:bg-[var(--color-surface-subtle)] disabled:opacity-70"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold sm:col-span-2">
              <input
                type="checkbox"
                disabled={isLocked}
                checked={autoRepeatWeekly}
                onChange={(e) => setAutoRepeatWeekly(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-emerald-brand)] disabled:opacity-60"
              />
              প্রতি সপ্তাহে স্বয়ংক্রিয়ভাবে পুনরাবৃত্তির খসড়া তৈরি করুন (Optional weekly auto repeat)
            </label>
          </div>

          {/* Question Mixing Section */}
          {!isLocked && (
            <div className="space-y-4 border-t border-[var(--color-line)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-[var(--color-ink)]">
                  নির্বাচিত প্রশ্ন: {toBanglaDigits(paperItems.length)} / {toBanglaDigits(questionCount)}
                </h4>
                <button
                  type="button"
                  onClick={handleAutoFillFromBank}
                  className="btn-secondary"
                >
                  বাকিগুলো ব্যাংক থেকে স্বয়ংক্রিয়ভাবে নিন
                </button>
              </div>
              <p className="text-[11px] text-[var(--color-ink-muted)]">
                নোট: ইউজারদের জমাকৃত (Submitted by @username) প্রশ্ন প্রতিযোগিতার প্রশ্ন ব্যাংকে দেখানো হয় না।
              </p>

              {/* Secret Question Composer */}
              <div className="rounded-xl border border-[var(--color-brass-line)] bg-[var(--color-brass-tint)]/50 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-[var(--color-warn)]">
                  + গোপন প্রশ্ন যোগ করুন (শুধুমাত্র অ্যাডমিন দেখতে পাবেন)
                </div>
                <input
                  value={secCat}
                  onChange={(e) => setSecCat(e.target.value)}
                  placeholder="বিষয়"
                  className="w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)]"
                />
                <textarea
                  rows={2}
                  value={secQ}
                  onChange={(e) => setSecQ(e.target.value)}
                  placeholder="গোপন প্রশ্নটি লিখুন..."
                  className="w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)]"
                />
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {([0, 1, 2, 3] as const).map((i) => (
                    <div key={i} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSecAns(i)}
                        className={`rounded px-2 py-1 text-[10.5px] font-bold cursor-pointer ${
                          secAns === i
                            ? 'bg-[var(--color-emerald-brand)] text-white'
                            : 'border border-[var(--color-line-strong)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                        }`}
                      >
                        {BN_OPTION_LABELS[i]}
                      </button>
                      <input
                        value={secOpts[i]}
                        onChange={(e) => {
                          const next: [string, string, string, string] = [...secOpts];
                          next[i] = e.target.value;
                          setSecOpts(next);
                        }}
                        placeholder={`অপশন ${BN_OPTION_LABELS[i]}`}
                        className="flex-1 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-1 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)]"
                      />
                    </div>
                  ))}
                </div>
                <input
                  value={secExp}
                  onChange={(e) => setSecExp(e.target.value)}
                  placeholder="ব্যাখ্যা (ঐচ্ছিক)"
                  className="w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)]"
                />
                <button type="button" onClick={handleAddSecret} className="btn-brass">
                  গোপন প্রশ্ন যুক্ত করুন
                </button>
              </div>

              {/* Bank Picker */}
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-3">
                <div className="mb-2 flex flex-wrap gap-2">
                  <input
                    value={bankFilter}
                    onChange={(e) => setBankFilter(e.target.value)}
                    placeholder="প্রশ্নব্যাংক থেকে খুঁজুন..."
                    className="min-w-[180px] flex-1 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)]"
                  />
                  <select
                    value={bankCat}
                    onChange={(e) => setBankCat(e.target.value)}
                    className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                  >
                    <option value="all">সব বিষয়</option>
                    {eligibleCats.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {filteredBank.map((q) => (
                    <div
                      key={q.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                    >
                      <span className="truncate">
                        <strong>[{q.cat}]</strong> {q.q}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAddFromBank(q)}
                        className="shrink-0 rounded bg-[var(--color-emerald-tint)] px-2 py-0.5 font-bold text-[var(--color-emerald-deep)] cursor-pointer"
                      >
                        + যোগ
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Selected Questions Preview */}
              {paperItems.length > 0 && (
                <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--color-line)] p-2.5">
                  {paperItems.map((it, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[var(--color-surface-subtle)] px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate">
                        <strong>{toBanglaDigits(i + 1)}.</strong>{' '}
                        <span
                          className={
                            it.origin === 'secret'
                              ? 'font-bold text-[var(--color-warn)]'
                              : 'text-[var(--color-emerald-deep)]'
                          }
                        >
                          [{it.origin === 'secret' ? 'গোপন' : 'ব্যাংক'}]
                        </span>{' '}
                        {it.q}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPaperItems((prev) => prev.filter((_, idx) => idx !== i))
                        }
                        className="text-[var(--color-bad)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--color-line)] pt-3">
            {isLocked ? (
              <button
                type="button"
                onClick={() => setSubTab('list')}
                className="btn-secondary"
              >
                বন্ধ করুন
              </button>
            ) : (
              <>
                {!editingWasPublished && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveContest('draft')}
                    className="btn-secondary"
                  >
                    খসড়া সংরক্ষণ
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveContest('published')}
                  className="btn-primary"
                >
                  {saving
                    ? 'সংরক্ষণ হচ্ছে...'
                    : editingWasPublished
                      ? 'সংশোধন সংরক্ষণ করুন'
                      : 'প্রকাশ করুন'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* MANAGE VIEW */}
      {subTab === 'manage' && selected && (
        <div className="surface-card space-y-4 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[var(--color-ink)]">{selected.title}</h3>
              <p className="text-xs text-[var(--color-ink-muted)]">
                নিবন্ধিত: {toBanglaDigits(registrations.length)} • অংশগ্রহণকারী: {toBanglaDigits(attempts.length)} • ফলাফল:{' '}
                {selected.resultsPublished ? 'প্রকাশিত' : 'নির্ধারিত সময়ে প্রকাশ হবে'} • প্রশ্নপত্র:{' '}
                {selected.paperPublished ? 'সবার জন্য উন্মুক্ত' : 'শুধু অ্যাডমিন (লুকানো)'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleTogglePaperPublished(selected)}
                className={selected.paperPublished ? 'btn-primary' : 'btn-secondary'}
              >
                {selected.paperPublished ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" /> প্রশ্নপত্র উন্মুক্ত ✓ (লুকান)
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" /> প্রশ্নপত্র সবার জন্য উন্মুক্ত করুন
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleOpenPaper(selected)}
                className="btn-secondary"
              >
                <FileText className="h-3.5 w-3.5" /> প্রশ্নপত্র (A4)
              </button>
              <button type="button" onClick={() => setSubTab('list')} className="btn-secondary">
                ফিরে যান
              </button>
            </div>
          </div>

          {zipProgress && (
            <div className="rounded-lg bg-[var(--color-emerald-tint)] px-3 py-2 text-xs font-bold text-[var(--color-emerald-deep)]">
              {zipProgress} — অনুগ্রহ করে অপেক্ষা করুন...
            </div>
          )}

          {/* Manage Sub-tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-[var(--color-line)] pb-2.5">
            <button
              type="button"
              onClick={() => setManageView('regs')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                manageView === 'regs'
                  ? 'bg-[var(--color-emerald-brand)] text-white'
                  : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)]'
              }`}
            >
              নিবন্ধন ({toBanglaDigits(registrations.length)})
            </button>
            <button
              type="button"
              onClick={() => setManageView('attempts')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                manageView === 'attempts'
                  ? 'bg-[var(--color-emerald-brand)] text-white'
                  : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)]'
              }`}
            >
              পরীক্ষা ও OMR ({toBanglaDigits(attempts.length)})
            </button>
            <button
              type="button"
              onClick={() => setManageView('results')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                manageView === 'results'
                  ? 'bg-[var(--color-emerald-brand)] text-white'
                  : 'bg-[var(--color-surface-subtle)] text-[var(--color-ink-muted)]'
              }`}
            >
              ফলাফল ও সনদ ({toBanglaDigits(results.length)})
            </button>
          </div>

          {/* REGISTRATIONS */}
          {manageView === 'regs' && (() => {
            const registeredList = getAttendanceList('registered');
            const presentList = getAttendanceList('present');
            const absentList = getAttendanceList('absent');
            const approvedCount = registrations.filter((r) => r.status === 'approved').length;
            const pendingCount = registrations.filter((r) => r.status === 'pending').length;

            return (
            <div className="space-y-4">
              {/* Compact KPI Summary Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-center">
                  <div className="text-[11px] font-semibold text-[var(--color-ink-muted)]">নিবন্ধিত</div>
                  <div className="text-lg font-bold text-[var(--color-ink)]">{toBanglaDigits(registeredList.length)}</div>
                </div>
                <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-ok-bg)] px-3 py-2 text-center">
                  <div className="text-[11px] font-semibold text-[var(--color-ok)]">অনুমোদিত / উপস্থিত</div>
                  <div className="text-lg font-bold text-[var(--color-ok)]">
                    {toBanglaDigits(approvedCount)} / {toBanglaDigits(presentList.length)}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-warn-bg)] px-3 py-2 text-center">
                  <div className="text-[11px] font-semibold text-[var(--color-warn)]">অপেক্ষমান</div>
                  <div className="text-lg font-bold text-[var(--color-warn)]">{toBanglaDigits(pendingCount)}</div>
                </div>
                <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bad-bg)] px-3 py-2 text-center">
                  <div className="text-[11px] font-semibold text-[var(--color-bad)]">অনুপস্থিত</div>
                  <div className="text-lg font-bold text-[var(--color-bad)]">{toBanglaDigits(absentList.length)}</div>
                </div>
              </div>

              {/* Card 1: Facebook Image Posters & A4 Registration Forms */}
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-3">
                <div>
                  <div className="text-xs font-bold text-[var(--color-ink)]">তালিকার ছবি (Facebook পোস্টার)</div>
                  <p className="text-[11px] text-[var(--color-ink-muted)]">
                    ৪:৫, ১:১ অথবা ১৬:৯ যেকোনো ফ্রেমে হাই-কোয়ালিটি ছবি ডাউনলোড করে শেয়ার করুন।
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() =>
                        setPosterState({
                          mode: 'registered',
                          contest: selected,
                          attendanceEntries: registeredList,
                        })
                      }
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--color-emerald-brand)]/30 bg-[var(--color-emerald-tint)] px-3 py-2 text-xs font-bold text-[var(--color-emerald-deep)] hover:brightness-95"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      নিবন্ধিত ছবি ({toBanglaDigits(registeredList.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPosterState({
                          mode: 'present',
                          contest: selected,
                          attendanceEntries: presentList,
                        })
                      }
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#059669]/30 bg-[var(--color-ok-bg)] px-3 py-2 text-xs font-bold text-[var(--color-ok)] hover:brightness-95"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      উপস্থিত ছবি ({toBanglaDigits(presentList.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPosterState({
                          mode: 'absent',
                          contest: selected,
                          attendanceEntries: absentList,
                        })
                      }
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#b91c1c]/25 bg-[var(--color-bad-bg)] px-3 py-2 text-xs font-bold text-[var(--color-bad)] hover:brightness-95"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      অনুপস্থিত ছবি ({toBanglaDigits(absentList.length)})
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2.5">
                  <span className="text-[11px] font-bold text-[var(--color-ink-muted)]">নিবন্ধন ফরম (A4 PDF / ZIP):</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setRegFormState({ contest: selected })}
                      className="btn-secondary"
                    >
                      <FileText className="h-3.5 w-3.5" /> খালি ফরম (A4)
                    </button>
                    <button
                      type="button"
                      disabled={registrations.length === 0 || Boolean(zipProgress)}
                      onClick={() => void handleAllRegFormsZip()}
                      className="btn-secondary"
                    >
                      <Download className="h-3.5 w-3.5" /> সকল ফরম (ZIP)
                    </button>
                  </div>
                </div>
              </div>

              {/* Card 2: Registration Deadline */}
              <div className="flex flex-wrap items-end justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-3.5">
                <div className="min-w-0 flex-1">
                  <label className="mb-1 block text-[11px] font-bold text-[var(--color-ink)]">
                    নিবন্ধনের শেষ সময় (বাংলাদেশ সময়)
                  </label>
                  <input
                    type="datetime-local"
                    value={deadlineInput}
                    onChange={(e) => setDeadlineInput(e.target.value)}
                    className="w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] sm:max-w-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const ms = dhakaInputToMs(deadlineInput);
                    if (!ms) return;
                    void updateContestDeadlineAdmin(selected.id, ms).then(() => {
                      setSelected({ ...selected, regDeadlineMs: ms });
                      onToast('নিবন্ধনের শেষ সময় আপডেট হয়েছে।');
                    });
                  }}
                  className="btn-primary"
                >
                  সময় আপডেট
                </button>
              </div>

              {/* Card 3: Add Late User */}
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-2">
                <div className="text-xs font-bold text-[var(--color-ink)]">বিলম্বিত (Late) শিক্ষার্থী যুক্ত করুন</div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    value={lateUid}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setLateUid(uid);
                      const found = learners.find((l) => l.uid === uid);
                      if (found) {
                        setLateName(found.displayName);
                        setLateUsername(found.username || '');
                      }
                    }}
                    className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                  >
                    <option value="">তালিকা থেকে বেছে নিন...</option>
                    {learners.map((l) => (
                      <option key={l.uid} value={l.uid}>
                        {l.displayName} {l.username ? `(@${l.username})` : ''}
                      </option>
                    ))}
                  </select>
                  <input
                    value={lateName}
                    onChange={(e) => setLateName(e.target.value)}
                    placeholder="পূর্ণ নাম"
                    className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!lateUid || !lateName.trim()) {
                        onToast('শিক্ষার্থী নির্বাচন করুন ও নাম লিখুন।');
                        return;
                      }
                      void addLateRegistrationAdmin(
                        selected.id,
                        lateUid,
                        lateName,
                        lateUsername || undefined,
                      ).then((reg) => {
                        setRegistrations((prev) => [
                          ...prev.filter((x) => x.uid !== reg.uid),
                          reg,
                        ]);
                        setLateUid('');
                        setLateName('');
                        setLateUsername('');
                        onToast('বিলম্বিত শিক্ষার্থী অনুমোদিতভাবে যুক্ত হয়েছে।');
                      });
                    }}
                    className="btn-primary"
                  >
                    + যুক্ত ও অনুমোদন
                  </button>
                </div>
              </div>

              {/* Registration List */}
              <div className="space-y-2">
                {registrations.map((r) => (
                  <div
                    key={r.uid}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-xs text-[var(--color-ink)]"
                  >
                    <div>
                      <span className="font-mono font-bold text-[var(--color-emerald-deep)]">
                        #{r.roll}
                      </span>{' '}
                      <strong>{r.fullName}</strong>{' '}
                      {r.username && <span className="text-[var(--color-ink-muted)]">@{r.username}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-2 py-0.5 font-bold ${
                          r.status === 'approved'
                            ? 'bg-[var(--color-ok-bg)] text-[var(--color-ok)]'
                            : r.status === 'rejected'
                              ? 'bg-[var(--color-bad-bg)] text-[var(--color-bad)]'
                              : 'bg-[var(--color-warn-bg)] text-[var(--color-warn)]'
                        }`}
                      >
                        {r.status === 'approved' ? 'অনুমোদিত' : r.status === 'rejected' ? 'প্রত্যাখ্যাত' : 'অপেক্ষমান'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRegFormState({ contest: selected, registration: r })}
                        className="inline-flex items-center gap-1 rounded border border-[var(--color-line-strong)] bg-[var(--color-surface-subtle)] px-2 py-1 text-[11px] font-bold text-[var(--color-emerald-deep)] hover:bg-[var(--color-emerald-tint)]"
                        title="নিবন্ধন ফরম ও প্রবেশপত্র"
                      >
                        <FileText className="h-3 w-3" /> ফরম
                      </button>
                      {r.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateRegistrationStatusAdmin(selected.id, r.uid, 'approved').then(() => {
                              setRegistrations((prev) =>
                                prev.map((x) => (x.uid === r.uid ? { ...x, status: 'approved' } : x)),
                              );
                            })
                          }
                          className="rounded bg-[var(--color-emerald-brand)] px-2 py-1 text-white"
                          title="অনুমোদন"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      )}
                      {r.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateRegistrationStatusAdmin(selected.id, r.uid, 'rejected').then(() => {
                              setRegistrations((prev) =>
                                prev.map((x) => (x.uid === r.uid ? { ...x, status: 'rejected' } : x)),
                              );
                            })
                          }
                          className="rounded bg-[var(--color-bad)] px-2 py-1 text-white"
                          title="প্রত্যাখ্যান"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            );
          })()}

          {/* ATTEMPTS & OMR */}
          {manageView === 'attempts' && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={attempts.length === 0 || Boolean(zipProgress)}
                  onClick={() => void handleAllOmrZip()}
                  className="btn-primary"
                >
                  <Download className="h-3.5 w-3.5" /> সকল OMR (ZIP)
                </button>
              </div>
              {attempts.map((a) => (
                <div
                  key={a.uid}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-[var(--color-ink)]">
                      রোল {toBanglaDigits(a.roll)} — {a.fullName} (সেট: {a.setCode})
                    </div>
                    <div className="text-[var(--color-ink-muted)]">
                      উত্তর: {toBanglaDigits(Object.keys(a.answers).length)} • কারণ: {submitReasonLabel(a.submitReason)} • সতর্কবার্তা: {toBanglaDigits(a.tabWarnings)} • রিট্রাই: {toBanglaDigits(a.retryCount)}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const isRevealed =
                          selected.resultsPublished || Date.now() >= selected.resultAtMs;
                        setOmrModalAttempt(a);
                        setOmrModalLoading(true);
                        setOmrModalAnsKey([]);
                        setOmrModalOptLists(
                          paperModalItems.length === selected.questionCount
                            ? paperModalItems.map((p) => p.opts)
                            : undefined,
                        );
                        try {
                          const [key, bundle] = await Promise.all([
                            isRevealed
                              ? fetchContestAnswerKey(selected.id).catch(() => [])
                              : Promise.resolve([]),
                            paperModalItems.length === selected.questionCount
                              ? Promise.resolve([])
                              : fetchContestExamBundle(selected.id).catch(() => []),
                          ]);
                          setOmrModalAnsKey(key);
                          if (bundle.length === selected.questionCount) {
                            setOmrModalOptLists(bundle.map((b) => b.opts));
                          }
                        } finally {
                          setOmrModalLoading(false);
                        }
                      }}
                      className="btn-secondary"
                    >
                      OMR দেখুন
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void grantAttemptRetryAdmin(
                          selected.id,
                          a.uid,
                          a.retryCount,
                          'Admin granted retry',
                        ).then(() => {
                          setAttempts((prev) =>
                            prev.map((x) =>
                              x.uid === a.uid
                                ? {
                                    ...x,
                                    status: 'in_progress',
                                    tabWarnings: 0,
                                    answers: {},
                                    submitReason: undefined,
                                    retryCount: x.retryCount + 1,
                                  }
                                : x,
                            ),
                          );
                          onToast('পরীক্ষার্থীকে পুনরায় অংশগ্রহণের অনুমতি দেওয়া হয়েছে।');
                        })
                      }
                      className="btn-secondary"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> রিট্রাই দিন
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* RESULTS & CERTIFICATES */}
          {manageView === 'results' && (
            <div className="space-y-3">
              <div className="space-y-2 rounded-xl bg-[var(--color-canvas)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleComputeResults(false)}
                      className="btn-secondary"
                    >
                      ফলাফল প্রস্তুত (নির্ধারিত সময়ে প্রকাশ)
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleComputeResults(true)}
                      className="btn-primary"
                    >
                      <Award className="h-3.5 w-3.5" /> এখনই ফলাফল প্রকাশ করুন
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={results.length === 0}
                      onClick={() =>
                        selected &&
                        setPosterState({
                          mode: 'merit',
                          contest: selected,
                          meritEntries: results,
                        })
                      }
                      className="btn-secondary"
                    >
                      <ImageIcon className="h-3.5 w-3.5" /> মেধাতালিকা ছবি (FB)
                    </button>
                    <button
                      type="button"
                      disabled={results.length === 0 || Boolean(zipProgress)}
                      onClick={() => void handleAllCertsZip()}
                      className="btn-brass"
                    >
                      <Download className="h-3.5 w-3.5" /> সকল সনদ (ZIP)
                    </button>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--color-ink-muted)]">
                  অ্যাপ খোলা থাকলেই নির্ধারিত সময়ে ফলাফল, মেধাতালিকা ও সনদ স্বয়ংক্রিয়ভাবে প্রকাশিত হবে। আপনি অফলাইনে থাকাকালীনও ইউজারদের ঠিক সময়ে দেখাতে চাইলে পরীক্ষা শেষে <strong>&ldquo;ফলাফল প্রস্তুত (নির্ধারিত সময়ে প্রকাশ)&rdquo;</strong> বাটনে ক্লিক করে রাখুন। আর প্রশ্নপত্র ও উত্তর শুধুমাত্র আপনি <strong>&ldquo;প্রশ্নপত্র সবার জন্য উন্মুক্ত করুন&rdquo;</strong> ক্লিক করলেই সবাই দেখতে ও ডাউনলোড করতে পারবে।
                </p>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--color-ink-muted)]" />
                <input
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  placeholder="নাম বা রোল নম্বর দিয়ে খুঁজুন..."
                  className="w-full rounded-xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] py-2 pl-8 pr-3 text-xs text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)]"
                />
              </div>

              {filteredCertResults.map((r) => (
                <div
                  key={r.uid}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-[var(--color-ink)]">
                      {formatPositionBn(r.rank)} — {r.fullName} (রোল {toBanglaDigits(r.roll)})
                    </div>
                    <div className="text-[var(--color-ink-muted)]">
                      নম্বর: {formatScoreBn(r.score)}/{formatScoreBn(r.fullMarks)} • সঠিক: {toBanglaDigits(r.correct)} • ভুল: {toBanglaDigits(r.wrong)} • সিরিয়াল: {r.certSerial}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCertModalEntry(r)}
                    className="btn-secondary"
                  >
                    <Award className="h-3.5 w-3.5" /> সনদ দেখুন
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {selected && (
        <QuestionPaperModal
          open={paperModalOpen}
          onClose={() => setPaperModalOpen(false)}
          contest={selected}
          questions={paperModalItems}
        />
      )}
      {selected && omrModalAttempt && (
        <OmrSheetModal
          open={Boolean(omrModalAttempt)}
          onClose={() => setOmrModalAttempt(null)}
          contest={selected}
          attempt={omrModalAttempt}
          revealResults={selected.resultsPublished || Date.now() >= selected.resultAtMs}
          answerKey={omrModalAnsKey}
          result={results.find((r) => r.uid === omrModalAttempt.uid)}
          optionLists={omrModalOptLists}
          loading={omrModalLoading}
        />
      )}
      {selected && certModalEntry && (
        <CertificateModal
          open={Boolean(certModalEntry)}
          onClose={() => setCertModalEntry(null)}
          contest={selected}
          entry={certModalEntry}
        />
      )}
      {posterState && (
        <ContestPosterModal
          open={Boolean(posterState)}
          mode={posterState.mode}
          contest={posterState.contest}
          meritEntries={posterState.meritEntries}
          attendanceEntries={posterState.attendanceEntries}
          onClose={() => setPosterState(null)}
          onToast={onToast}
        />
      )}
      {regFormState && (
        <RegistrationFormModal
          open={Boolean(regFormState)}
          onClose={() => setRegFormState(null)}
          contest={regFormState.contest}
          registration={regFormState.registration}
          onToast={onToast}
        />
      )}

      {/* Safe Trash / Permanent Delete Confirmation Dialog */}
      {pendingContestAction && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="surface-card w-full max-w-md rounded-2xl border border-[var(--color-line)] p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  pendingContestAction.mode === 'permanent_delete'
                    ? 'bg-[var(--color-bad-bg)] text-[var(--color-bad)]'
                    : 'bg-[var(--color-warn-bg)] text-[var(--color-warn)]'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-base font-bold text-[var(--color-ink)]">
                  {pendingContestAction.mode === 'trash'
                    ? 'প্রতিযোগিতাটি কি ট্র্যাশে সরাবেন?'
                    : 'স্থায়ীভাবে মুছে ফেলবেন কি?'}
                </h4>
                <p className="mt-1 text-xs font-semibold text-[var(--color-emerald-deep)]">
                  “{pendingContestAction.contest.title}”
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[var(--color-ink-muted)]">
                  {pendingContestAction.mode === 'trash'
                    ? 'ট্র্যাশে সরালে পরীক্ষার্থীদের তালিকা থেকে এটি লুকিয়ে যাবে, তবে প্রশ্নপত্র, নিবন্ধন ও ফলাফল অক্ষত থাকবে এবং ট্র্যাশ ট্যাব থেকে যেকোনো সময় পুনরুদ্ধার করা যাবে।'
                    : 'সতর্কতা: স্থায়ীভাবে মুছে ফেললে এই প্রতিযোগিতাটি আর কখনোই পুনরুদ্ধার করা যাবে না।'}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingContestAction(null)}
                className="btn-secondary disabled:opacity-60"
              >
                বাতিল করুন
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleConfirmContestAction()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm disabled:opacity-60 ${
                  pendingContestAction.mode === 'permanent_delete'
                    ? 'bg-[var(--color-bad)] hover:brightness-95'
                    : 'bg-[var(--color-emerald-brand)] hover:brightness-95'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {actionBusy
                  ? 'অপেক্ষা করুন...'
                  : pendingContestAction.mode === 'trash'
                    ? 'ট্র্যাশে সরান'
                    : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};
