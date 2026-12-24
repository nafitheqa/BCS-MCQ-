import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  Hash,
  Inbox,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { GoogleIcon } from './GoogleIcon';
import {
  SAMPLE_CSV,
  SAMPLE_JSON,
  SAMPLE_TXT,
} from '../lib/constants';
import {
  countCategories,
  downloadFile,
  formatRelativeTime,
  hasCategoryField,
  normText,
  normalizeQuestionRow,
  parseAny,
  splitOpts,
} from '../lib/parser';
import { autoCategorize } from '../lib/categorizer';
import { parseSyncMessage } from '../lib/sync';
import {
  extractSpreadsheetId,
  normalizeForDupCheck,
  type SheetMetadata,
} from '../lib/sheetsApi';
import { normalizeTicketCode } from '../lib/firebase';
import { isActionableAdminTicket } from './AdminNotificationsModal';
import { AdminMistakeReportsSection } from './AdminMistakeReportsSection';
import { AdminSubmittedQuestionsSection } from './AdminSubmittedQuestionsSection';
import { AdminMemberCertSection } from './AdminMemberCertSection';
import type {
  ConfirmModalState,
  FeedbackCategory,
  FeedbackMessage,
  FeedbackStatus,
  MistakeReport,
  MistakeReportStatus,
  Question,
  SyncState,
  TicketReply,
} from '../types';

const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  suggestion: 'পরামর্শ ও মতামত',
  correction: 'প্রশ্ন সংশোধন',
  bug: 'টেকনিক্যাল সমস্যা',
  contact: 'সরাসরি যোগাযোগ',
};

const FEEDBACK_STATUS_LABELS: Record<
  FeedbackStatus,
  { label: string; cls: string }
> = {
  new: { label: 'নতুন', cls: 'border-warn-line bg-warn-bg text-warn' },
  reviewed: {
    label: 'দেখা হয়েছে',
    cls: 'border-brass-line bg-brass-tint text-[#6b4d12]',
  },
  resolved: { label: 'সমাধান হয়েছে', cls: 'border-ok-line bg-ok-bg text-ok' },
  closed: {
    label: 'বন্ধ (Closed)',
    cls: 'border-line-strong bg-canvas text-ink-muted',
  },
};

interface AdminViewProps {
  isAdmin: boolean;
  adminEmail?: string | null;
  questions: Question[];
  sync: SyncState;
  syncing: boolean;
  onLockPanel: () => void;
  onAdminLogout: () => void;
  onSyncNow: () => void;
  onResetAndResync: () => void;
  onClearAllQuestions: () => void;
  onBackup: () => void;
  onAddQuestions: (newQuestions: Question[]) => boolean;
  onSaveSyncConfig: (url: string, mirror: boolean) => void;
  onUnlinkSync: () => void;
  editSheetUrl: string;
  onEditSheetUrlChange: (url: string) => void;
  sheetsMeta: SheetMetadata | null;
  sheetsConnected: boolean;
  sheetsConnecting: boolean;
  sheetsError: string;
  sheetsPushing: boolean;
  sheetAddFeedback?: { type: 'ok' | 'er' | 'wr'; text: string } | null;
  staleCloudCount: number;
  cleaningCloud: boolean;
  onConnectSheets: (url: string) => void;
  onDisconnectSheets: () => void;
  onClearCloudQuestions: () => void;
  feedbackItems: FeedbackMessage[];
  feedbackLoading: boolean;
  focusTicketRequest?: { id: string; seq: number } | null;
  ticketReplies: Record<string, TicketReply[]>;
  loadingRepliesMap: Record<string, boolean>;
  onRefreshFeedback: () => void;
  onLoadReplies: (feedbackId: string) => Promise<void>;
  onSendTicketReply: (ticket: FeedbackMessage, reply: string) => Promise<void>;
  onUpdateTicketStatus: (
    ticket: FeedbackMessage,
    status: FeedbackStatus,
  ) => Promise<void>;
  onReopenTicket: (ticket: FeedbackMessage, note?: string) => Promise<void>;
  onSearchTicketById: (code: string) => Promise<FeedbackMessage[]>;
  onRequestDeletion: (ticket: FeedbackMessage, reason: string) => Promise<void>;
  onCancelDeletionRequest: (ticket: FeedbackMessage) => Promise<void>;
  mistakeReports: MistakeReport[];
  mistakeReportsLoading: boolean;
  onRefreshMistakeReports: () => void;
  onJumpToReportedQuestion: (report: MistakeReport) => void;
  onUpdateMistakeReportStatus: (
    report: MistakeReport,
    status: MistakeReportStatus,
    adminNote?: string,
  ) => Promise<void>;
  onConfirm: (state: ConfirmModalState) => void;
  onToast: (msg: string) => void;
  onApprovedSubmissionsChanged?: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  isAdmin,
  adminEmail,
  questions,
  sync,
  syncing,
  onLockPanel,
  onAdminLogout,
  onSyncNow,
  onResetAndResync,
  onClearAllQuestions,
  onBackup,
  onAddQuestions,
  onSaveSyncConfig,
  onUnlinkSync,
  editSheetUrl,
  onEditSheetUrlChange,
  sheetsMeta,
  sheetsConnected,
  sheetsConnecting,
  sheetsError,
  sheetsPushing,
  sheetAddFeedback,
  staleCloudCount,
  cleaningCloud,
  onConnectSheets,
  onDisconnectSheets,
  onClearCloudQuestions,
  feedbackItems,
  feedbackLoading,
  focusTicketRequest,
  ticketReplies,
  loadingRepliesMap,
  onRefreshFeedback,
  onLoadReplies,
  onSendTicketReply,
  onUpdateTicketStatus,
  onReopenTicket,
  onSearchTicketById,
  onRequestDeletion,
  onCancelDeletionRequest,
  mistakeReports,
  mistakeReportsLoading,
  onRefreshMistakeReports,
  onJumpToReportedQuestion,
  onUpdateMistakeReportStatus,
  onConfirm,
  onToast,
  onApprovedSubmissionsChanged,
}) => {
  const [deleteReqTicket, setDeleteReqTicket] = useState<FeedbackMessage | null>(null);
  const [deleteReqReason, setDeleteReqReason] = useState('');
  const [deleteReqBusy, setDeleteReqBusy] = useState(false);

  // Add single question state
  const [cat, setCat] = useState('');
  const [catManual, setCatManual] = useState(false);
  const [catHint, setCatHint] = useState('(ফাঁকা রাখলে প্রশ্ন দেখে নিজে থেকে ঠিক হবে)');
  const [que, setQue] = useState('');
  const [opts, setOpts] = useState('');
  const [ans, setAns] = useState('');
  const [exp, setExp] = useState('');
  const [addMsg, setAddMsg] = useState<{ type: 'ok' | 'er' | 'wr'; text: string } | null>(null);

  // Bulk import state
  const [importFiles, setImportFiles] = useState<File[]>([]);
  const [importText, setImportText] = useState('');
  const [importCat, setImportCat] = useState('');
  const [importResult, setImportResult] = useState<{
    ok?: string;
    wr?: string;
    er?: string;
  } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // CSV Sync local inputs
  const [sheetUrl, setSheetUrl] = useState(sync.url);
  const [mirror, setMirror] = useState(sync.mirror);

  React.useEffect(() => {
    setSheetUrl(sync.url);
    setMirror(sync.mirror);
  }, [sync.url, sync.mirror]);

  // Collapsible sections & feedback ticket inbox state
  const [openSyncBox, setOpenSyncBox] = useState(!sync.url);
  const [openImportBox, setOpenImportBox] = useState(false);
  const [openFeedbackBox, setOpenFeedbackBox] = useState(
    () => feedbackItems.some(isActionableAdminTicket) || Boolean(focusTicketRequest),
  );
  const [feedbackFilter, setFeedbackFilter] = useState<
    'all' | 'new' | 'reviewed' | 'resolved' | 'closed'
  >('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [searchingTicketId, setSearchingTicketId] = useState(false);
  const [expandedTicketIds, setExpandedTicketIds] = useState<Record<string, boolean>>({});
  const [highlightedTicketId, setHighlightedTicketId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [reopenTargetId, setReopenTargetId] = useState<string | null>(null);
  const [reopenNote, setReopenNote] = useState('');
  const [reopenError, setReopenError] = useState('');
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null);
  const [copiedTicketId, setCopiedTicketId] = useState<string | null>(null);
  const userToggledFeedbackRef = React.useRef(false);
  const lastHandledFocusSeqRef = React.useRef<number>(0);

  const activeFeedbackItems = useMemo(
    () => feedbackItems.filter((item) => item.status !== 'closed'),
    [feedbackItems],
  );
  const closedFeedbackCount = useMemo(
    () => feedbackItems.filter((item) => item.status === 'closed').length,
    [feedbackItems],
  );
  const newFeedbackCount = useMemo(
    () => activeFeedbackItems.filter((item) => item.status === 'new').length,
    [activeFeedbackItems],
  );
  const waitingReplyCount = useMemo(
    () =>
      activeFeedbackItems.filter(
        (item) => item.status !== 'new' && item.lastReplyBy === 'user',
      ).length,
    [activeFeedbackItems],
  );

  // Auto-open Support Inbox when incoming user tickets/replies exist (unless admin collapsed it)
  React.useEffect(() => {
    if (
      !userToggledFeedbackRef.current &&
      !openFeedbackBox &&
      (newFeedbackCount > 0 || waitingReplyCount > 0)
    ) {
      setOpenFeedbackBox(true);
    }
  }, [newFeedbackCount, waitingReplyCount, openFeedbackBox]);

  // Jump directly to a specific ticket when clicked from the Notification Center
  React.useEffect(() => {
    if (!focusTicketRequest || focusTicketRequest.seq === lastHandledFocusSeqRef.current) {
      return;
    }
    lastHandledFocusSeqRef.current = focusTicketRequest.seq;
    const targetId = focusTicketRequest.id;
    const targetTicket = feedbackItems.find((item) => item.id === targetId);
    setOpenFeedbackBox(true);
    if (targetTicket?.status === 'closed') {
      setTicketSearch('');
      setFeedbackFilter('closed');
    } else {
      setTicketSearch('');
      setFeedbackFilter('all');
    }
    setExpandedTicketIds((prev) => ({ ...prev, [targetId]: true }));
    setHighlightedTicketId(targetId);
    void onLoadReplies(targetId);

    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector(`[data-ticket-doc-id="${targetId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 90);
    const clearTimer = window.setTimeout(() => {
      setHighlightedTicketId((prev) => (prev === targetId ? null : prev));
    }, 2800);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusTicketRequest, feedbackItems, onLoadReplies]);
  const trimmedSearch = ticketSearch.trim();
  const isSearchingTickets = Boolean(trimmedSearch);

  const filteredFeedback = useMemo(() => {
    if (isSearchingTickets) {
      const q = trimmedSearch.toLowerCase();
      const qCode = normalizeTicketCode(trimmedSearch).toLowerCase();
      return feedbackItems.filter((item) => {
        const hay = [
          item.ticketId,
          item.refTicketId || '',
          item.subject,
          item.message,
          item.senderName,
          item.senderUsername || '',
          item.senderEmail,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q) || (qCode.length >= 4 && item.ticketId.toLowerCase().includes(qCode));
      });
    }
    if (feedbackFilter === 'closed') {
      return feedbackItems.filter((item) => item.status === 'closed');
    }
    return feedbackFilter === 'all'
      ? activeFeedbackItems
      : activeFeedbackItems.filter((item) => item.status === feedbackFilter);
  }, [activeFeedbackItems, feedbackItems, feedbackFilter, isSearchingTickets, trimmedSearch]);

  const handleCopyTicket = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedTicketId(code);
      onToast(`Ticket ID ${code} কপি হয়েছে`);
      window.setTimeout(() => {
        setCopiedTicketId((prev) => (prev === code ? null : prev));
      }, 1800);
    } catch {
      onToast(`Ticket ID: ${code}`);
    }
  };

  const handleToggleAdminThread = (ticketId: string) => {
    const nextOpen = !expandedTicketIds[ticketId];
    setExpandedTicketIds((prev) => ({ ...prev, [ticketId]: nextOpen }));
    if (nextOpen) {
      void onLoadReplies(ticketId);
    }
  };

  const handleSearchTickets = async (rawQuery?: string) => {
    const value = (rawQuery ?? ticketSearch).trim();
    if (!value) return;
    const normalized = normalizeTicketCode(value);
    if (/^[A-Z0-9-]{5,24}$/.test(normalized)) {
      setSearchingTicketId(true);
      try {
        await onSearchTicketById(normalized);
      } finally {
        setSearchingTicketId(false);
      }
    }
  };

  const catCounts = useMemo(() => countCategories(questions), [questions]);
  const catNames = useMemo(
    () => Object.keys(catCounts).sort((a, b) => a.localeCompare(b, 'bn')),
    [catCounts],
  );
  const [syncStatus, syncMessage] = parseSyncMessage(sync.msg);
  const trimmedEditUrl = editSheetUrl.trim();
  const isPublishedLink = trimmedEditUrl.includes('/d/e/');
  const hasValidSheetId = Boolean(extractSpreadsheetId(trimmedEditUrl));

  // Strictly render nothing for non-admins (server-verified owner email only)
  if (!isAdmin) {
    return null;
  }

  // ---------- 2. ADMIN HANDLERS ----------
  const runAutoPreview = (nextQue: string, nextOpts: string) => {
    if (catManual) return;
    if (nextQue.trim().length < 5) return;
    const guessed = autoCategorize(
      { q: nextQue.trim(), opts: splitOpts(nextOpts) },
      questions,
    );
    if (guessed === 'Uncategorized') {
      setCat('');
      setCatHint('(বোঝা যায়নি, নিজে লিখুন)');
    } else {
      setCat(guessed);
      setCatHint('(auto, চাইলে বদলাতে পারেন)');
    }
  };

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    let finalCat = cat.trim();
    let isAuto = false;

    const splitOptions = splitOpts(opts)
      .map((o) => o.trim())
      .filter(Boolean);

    if (!que.trim()) {
      setAddMsg({ type: 'er', text: 'প্রশ্ন (Que) ঘরটি ফাঁকা রাখা যাবে না।' });
      return;
    }

    if (splitOptions.length < 2) {
      setAddMsg({ type: 'er', text: 'কমপক্ষে ২টি বৈধ অপশন লিখুন (প্রতি লাইনে একটি)।' });
      return;
    }

    const optNormSet = new Set(splitOptions.map((o) => normalizeForDupCheck(o)));
    if (optNormSet.size < splitOptions.length) {
      setAddMsg({ type: 'er', text: 'একই অপশন একাধিকবার লেখা হয়েছে। আলাদা অপশন দিন।' });
      return;
    }

    if (!ans.trim()) {
      setAddMsg({ type: 'er', text: 'সঠিক উত্তর (Ans: A/B/C/D বা অপশনের লেখা) দিন।' });
      return;
    }

    const base = {
      question: que.trim(),
      options: splitOptions,
      answer: ans.trim(),
      explanation: exp.trim(),
    };

    if (!finalCat) {
      const test = normalizeQuestionRow({ ...base, category: 'x' }, '');
      if (typeof test === 'string') {
        setAddMsg({ type: 'er', text: test });
        return;
      }
      finalCat = autoCategorize(test, questions);
      isAuto = true;
      if (finalCat === 'Uncategorized') {
        setAddMsg({
          type: 'er',
          text: 'Category নিজে থেকে বোঝা যায়নি। একটি category লিখুন।',
        });
        return;
      }
    }

    const qObj = normalizeQuestionRow({ ...base, category: finalCat }, '');
    if (typeof qObj === 'string') {
      setAddMsg({ type: 'er', text: qObj });
      return;
    }
    if (isAuto) qObj.auto = true;

    const candQNorm = normalizeForDupCheck(qObj.q);
    const candPairNorm = `${normalizeForDupCheck(qObj.cat)}|${candQNorm}`;
    const duplicate = questions.some((x) => {
      const xQNorm = normalizeForDupCheck(x.q);
      return (
        xQNorm === candQNorm ||
        `${normalizeForDupCheck(x.cat)}|${xQNorm}` === candPairNorm ||
        normText(x.cat + '|' + x.q) === normText(qObj.cat + '|' + qObj.q)
      );
    });
    if (duplicate) {
      setAddMsg({
        type: 'er',
        text: 'বাতিল (Duplicate): এই প্রশ্নটি আগে থেকেই আপনার Google Sheet-এ আছে! পুনরায় যোগ করা হবে না।',
      });
      return;
    }

    const submitted = onAddQuestions([qObj]);
    if (!submitted) {
      setAddMsg({
        type: 'wr',
        text: 'আগে উপরে সঠিক Google Sheet Edit লিংক দিয়ে সংযুক্ত করুন।',
      });
      return;
    }
    setCat('');
    setCatManual(false);
    setCatHint('(ফাঁকা রাখলে প্রশ্ন দেখে নিজে থেকে ঠিক হবে)');
    setQue('');
    setOpts('');
    setAns('');
    setExp('');
    setAddMsg({
      type: 'ok',
      text: sheetsConnected
        ? `"${qObj.cat}"${isAuto ? ' (auto)' : ''} প্রশ্নটি লাইভ Google Sheet-এ duplicate যাচাই করে যোগ করার জন্য প্রস্তুত হয়েছে — নিশ্চিতকরণ পপ-আপ দেখুন।`
        : `"${qObj.cat}"${isAuto ? ' (auto)' : ''} প্রশ্নটি Google Sheet-এর সাথে সংযুক্ত হয়ে যাচাইয়ের পর যোগ হবে।`,
    });
  };

  const handleBulkImport = async () => {
    const sources: { name: string; text: string }[] = [];
    for (const file of importFiles) {
      sources.push({ name: file.name, text: await file.text() });
    }
    if (importText.trim()) {
      sources.push({ name: 'paste', text: importText.trim() });
    }
    if (!sources.length) {
      setImportResult({ er: 'ফাইল বাছাই করুন অথবা নিচে paste করুন।' });
      return;
    }

    const seenPairs = new Set(
      questions.map((q) => `${normalizeForDupCheck(q.cat)}|${normalizeForDupCheck(q.q)}`),
    );
    const seenQs = new Set(questions.map((q) => normalizeForDupCheck(q.q)));
    const added: Question[] = [];
    let dup = 0;
    let autoN = 0;
    const errs: string[] = [];

    for (const src of sources) {
      let rows: Record<string, unknown>[];
      try {
        rows = parseAny(src.text, src.name);
      } catch (err) {
        errs.push(
          `${src.name}: ${err instanceof Error ? err.message : 'পড়া যায়নি'}`,
        );
        continue;
      }

      rows.forEach((row, idx) => {
        const parsed = normalizeQuestionRow(row, importCat.trim());
        if (typeof parsed === 'string') {
          errs.push(`${src.name} #${idx + 1}: ${parsed}`);
          return;
        }
        if (!importCat.trim() && !hasCategoryField(row)) {
          parsed.cat = autoCategorize(parsed, [...questions, ...added]);
          parsed.auto = true;
          autoN++;
        }
        const qNorm = normalizeForDupCheck(parsed.q);
        const pairKey = `${normalizeForDupCheck(parsed.cat)}|${qNorm}`;
        if (seenPairs.has(pairKey) || seenQs.has(qNorm)) {
          dup++;
          return;
        }
        seenPairs.add(pairKey);
        seenQs.add(qNorm);
        added.push(parsed);
      });
    }

    let submitted = false;
    if (added.length) {
      submitted = onAddQuestions(added);
      if (submitted) {
        setImportText('');
        setImportFiles([]);
      }
    }

    setImportResult({
      ok:
        added.length && submitted
          ? `${added.length}টি প্রশ্ন Google Sheet-এ যোগ করার জন্য প্রস্তুত হয়েছে — নিশ্চিতকরণ পপ-আপ দেখুন।${dup ? ` ${dup}টি আগেই ছিল, বাদ দেওয়া হয়েছে।` : ''}${autoN ? ` ${autoN}টির category auto ঠিক হয়েছে।` : ''}`
          : undefined,
      wr:
        added.length && !submitted
          ? 'আগে উপরে “Google Sheet সংযুক্ত করুন” ক্লিক করে আপনার Google Sheet সংযুক্ত করুন।'
          : !added.length && dup
            ? `${dup}টি প্রশ্নই আগে থেকে আছে, নতুন কিছু যোগ হয়নি।`
            : undefined,
      er: errs.length
        ? `${errs.length}টি সমস্যা: ${errs.slice(0, 6).join(' · ')}${errs.length > 6 ? ' …' : ''}`
        : !added.length && !dup
          ? 'কোনো বৈধ প্রশ্ন পাওয়া যায়নি।'
          : undefined,
    });
  };

  return (
    <div className="animate-soft-enter space-y-5 max-w-4xl">
      {/* Admin Header & Quick Actions */}
      <section className="surface-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-ink">Admin প্যানেল</h2>
            <p className="text-xs text-ink-muted tabular-nums mt-0.5">
              {questions.length}টি প্রশ্ন · {catNames.length}টি বিষয়
              {adminEmail ? ` · ${adminEmail}` : ''}
              {sync.last ? ` · শেষ sync: ${formatRelativeTime(sync.last)}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onLockPanel}
              className="btn-secondary h-9 px-3.5 text-xs"
            >
              <Lock className="h-3.5 w-3.5" />
              প্যানেল লক করুন
            </button>
            <button
              type="button"
              onClick={onAdminLogout}
              className="btn-danger h-9 px-3.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            disabled={syncing}
            onClick={onSyncNow}
            className="btn-primary h-10 px-3 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sheet থেকে sync
          </button>
          <button
            type="button"
            onClick={onResetAndResync}
            className="btn-secondary h-10 px-3 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            মুছে নতুন sync
          </button>
          <button
            type="button"
            onClick={onBackup}
            className="btn-secondary h-10 px-3 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Backup নামান
          </button>
          <button
            type="button"
            onClick={onClearAllQuestions}
            className="btn-danger h-10 px-3 text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            সব প্রশ্ন মুছুন
          </button>
        </div>

        {syncMessage && (
          <p
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              syncStatus === 'er'
                ? 'border-bad-line bg-bad-bg text-bad'
                : 'border-ok-line bg-ok-bg text-ok'
            }`}
          >
            {syncMessage}
          </p>
        )}
      </section>

      {/* Admin Member Certificate Download */}
      <AdminMemberCertSection onToast={onToast} />

      {/* Question Mistake Reports Inbox */}
      <AdminMistakeReportsSection
        reports={mistakeReports}
        loading={mistakeReportsLoading}
        onRefresh={onRefreshMistakeReports}
        onJumpToQuestion={onJumpToReportedQuestion}
        onUpdateStatus={onUpdateMistakeReportStatus}
      />

      {/* Feature 2: User Submitted Questions Moderation */}
      <AdminSubmittedQuestionsSection
        bankQuestions={questions}
        onApprovedChanged={() => onApprovedSubmissionsChanged?.()}
        onToast={onToast}
      />

      {/* User Support Ticket & Feedback Inbox (Closed tickets hidden by default; revealed on search) */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              userToggledFeedbackRef.current = true;
              setOpenFeedbackBox((v) => !v);
            }}
            className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep">
              <Inbox className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h3 className="text-[15px] font-bold text-ink leading-snug">
                  সাপোর্ট টিকেট ও বার্তা
                </h3>
                <span className="text-xs font-medium text-ink-soft tabular-nums">
                  {activeFeedbackItems.length}টি চলমান
                  {newFeedbackCount > 0 && (
                    <span className="ml-1 font-bold text-warn">
                      · {newFeedbackCount}টি নতুন
                    </span>
                  )}
                  {waitingReplyCount > 0 && (
                    <span className="ml-1 font-bold text-[#9a6b13]">
                      · {waitingReplyCount}টি রিপ্লাই অপেক্ষমান
                    </span>
                  )}
                  {closedFeedbackCount > 0 && (
                    <span className="ml-1 text-ink-soft">
                      · {closedFeedbackCount}টি বন্ধ
                    </span>
                  )}
                </span>
              </div>
              <p className="text-[11.5px] text-ink-muted truncate">
                Ticket ID ভিত্তিক উত্তর, সমাধান ও বন্ধ হওয়া টিকেট সার্চ
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={feedbackLoading}
              onClick={onRefreshFeedback}
              aria-label="টিকেট রিফ্রেশ করুন"
              title="রিফ্রেশ"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${feedbackLoading ? 'animate-spin' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                userToggledFeedbackRef.current = true;
                setOpenFeedbackBox((v) => !v);
              }}
              className="btn-secondary h-8 px-2.5 text-xs"
            >
              {openFeedbackBox ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  হাইড
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  দেখুন
                </>
              )}
            </button>
          </div>
        </div>

        {openFeedbackBox && (
          <div className="border-t border-line px-5 py-4 space-y-3.5">
            {/* Search & Status Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-soft" />
                <input
                  type="text"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSearchTickets();
                    }
                  }}
                  placeholder="Ticket ID (#PRG-...), @username, বিষয় বা বন্ধ টিকেট খুঁজুন…"
                  className="w-full rounded-xl border border-line bg-canvas/70 pl-8 pr-20 py-2 text-xs text-ink focus:border-emerald-brand focus:bg-surface focus:outline-none"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {ticketSearch && (
                    <button
                      type="button"
                      onClick={() => setTicketSearch('')}
                      aria-label="সার্চ মুছুন"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-soft hover:text-ink cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={searchingTicketId || !trimmedSearch}
                    onClick={() => void handleSearchTickets()}
                    className="rounded-lg bg-emerald-tint px-2 py-1 text-[10.5px] font-bold text-emerald-deep hover:bg-emerald-brand hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {searchingTicketId ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      'খুঁজুন'
                    )}
                  </button>
                </div>
              </div>

              {!isSearchingTickets && (
                <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-line bg-canvas p-1 shrink-0">
                  {(
                    [
                      { id: 'all', label: `চলমান`, count: activeFeedbackItems.length },
                      { id: 'new', label: `নতুন`, count: newFeedbackCount },
                      {
                        id: 'reviewed',
                        label: `দেখা`,
                        count: activeFeedbackItems.filter((f) => f.status === 'reviewed').length,
                      },
                      {
                        id: 'resolved',
                        label: `সমাধান`,
                        count: activeFeedbackItems.filter((f) => f.status === 'resolved').length,
                      },
                      { id: 'closed', label: `বন্ধ`, count: closedFeedbackCount },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFeedbackFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                        feedbackFilter === tab.id
                          ? 'bg-emerald-deep text-white shadow-xs'
                          : 'text-ink-muted hover:text-ink hover:bg-surface/70'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          feedbackFilter === tab.id ? 'text-white/80' : 'text-ink-soft'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isSearchingTickets ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brass-line bg-brass-tint/55 px-3.5 py-2 text-[11.5px] text-[#6b4d12]">
                <span>
                  <strong>“{trimmedSearch}”</strong> এর জন্য{' '}
                  <strong className="tabular-nums">{filteredFeedback.length}টি</strong> ফলাফল (বন্ধ টিকেটসহ)
                </span>
                <button
                  type="button"
                  onClick={() => setTicketSearch('')}
                  className="font-bold underline hover:text-ink cursor-pointer"
                >
                  সার্চ বন্ধ করুন
                </button>
              </div>
            ) : feedbackFilter === 'closed' ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas/70 px-3.5 py-2 text-[11.5px] text-ink-muted">
                <span>
                  আর্কাইভ করা বন্ধ টিকেটসমূহ — যেকোনো টিকেট থেকে <strong className="text-ink">“পুনরায় খুলুন”</strong> চেপে পুনরায় সক্রিয় করতে পারবেন।
                </span>
              </div>
            ) : closedFeedbackCount > 0 ? (
              <p className="text-[11.5px] text-ink-soft">
                বন্ধ হওয়া <span className="font-semibold tabular-nums text-ink-muted">{closedFeedbackCount}টি</span> টিকেট আর্কাইভে আছে — উপরের <button type="button" onClick={() => setFeedbackFilter('closed')} className="font-semibold text-emerald-deep underline underline-offset-2 hover:text-emerald-brand cursor-pointer">বন্ধ ({closedFeedbackCount})</button> ট্যাব অথবা সার্চ থেকে খুলতে ও পুনরায় সক্রিয় করতে পারবেন।
              </p>
            ) : null}

            {feedbackLoading && feedbackItems.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-5 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-brand" />
                টিকেট লোড হচ্ছে…
              </div>
            ) : filteredFeedback.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-canvas/50 px-4 py-5 text-center text-xs text-ink-soft">
                <MessageSquare className="mx-auto h-4 w-4 text-ink-soft mb-1" />
                {isSearchingTickets
                  ? 'এই সার্চে কোনো টিকেট পাওয়া যায়নি। সঠিক Ticket ID হলে “খুঁজুন” চাপুন।'
                  : 'এই তালিকায় এখন কোনো চলমান টিকেট নেই।'}
              </div>
            ) : (
              <div className="max-h-[480px] overflow-y-auto space-y-2.5 pr-1">
                {filteredFeedback.map((item) => {
                  const statusMeta = FEEDBACK_STATUS_LABELS[item.status];
                  const isClosed = item.status === 'closed';
                  const isExpanded = Boolean(expandedTicketIds[item.id]);
                  const loadedReplies = ticketReplies[item.id] || [];
                  const isLoadingReplies = Boolean(loadingRepliesMap[item.id]);
                  const totalRepliesCount = Math.max(
                    item.replyCount || 0,
                    loadedReplies.length + (item.adminReply ? 1 : 0),
                  );
                  const isWaitingReply =
                    !isClosed && item.status !== 'new' && item.lastReplyBy === 'user';
                  const isHighlighted = highlightedTicketId === item.id;
                  const draftValue = replyDrafts[item.id] ?? '';
                  const isBusy = busyFeedbackId === item.id;

                  return (
                    <div
                      key={item.id}
                      data-ticket-doc-id={item.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition-all ${
                        isHighlighted
                          ? 'border-emerald-brand ring-2 ring-emerald-brand/30 bg-emerald-tint/35'
                          : isClosed
                            ? 'border-line-strong bg-canvas/85'
                            : item.status === 'new' || isWaitingReply
                              ? 'border-brass-line bg-brass-tint/25'
                              : 'border-line bg-canvas/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-ink-muted">
                            <button
                              type="button"
                              onClick={() => void handleCopyTicket(item.ticketId)}
                              title="Ticket ID কপি করুন"
                              className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-ink hover:text-emerald-brand transition-colors cursor-pointer"
                            >
                              <span>#{item.ticketId}</span>
                              {copiedTicketId === item.ticketId ? (
                                <Check className="h-3 w-3 text-ok" />
                              ) : (
                                <Copy className="h-3 w-3 text-ink-soft" />
                              )}
                            </button>
                            <span aria-hidden="true" className="text-line-strong">·</span>
                            <span>{FEEDBACK_CATEGORY_LABELS[item.category]}</span>
                            <span aria-hidden="true" className="text-line-strong">·</span>
                            <span
                              className={`font-bold ${
                                item.status === 'new'
                                  ? 'text-warn'
                                  : item.status === 'reviewed'
                                    ? 'text-[#7c5915]'
                                    : item.status === 'resolved'
                                      ? 'text-ok'
                                      : 'text-ink-muted'
                              }`}
                            >
                              {statusMeta.label}
                            </span>
                            {isWaitingReply && (
                              <>
                                <span aria-hidden="true" className="text-line-strong">·</span>
                                <span className="font-bold text-warn">
                                  নতুন রিপ্লাই
                                </span>
                              </>
                            )}
                            {(item.reopenCount || 0) > 0 && (
                              <>
                                <span aria-hidden="true" className="text-line-strong">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-deep">
                                  <RotateCcw className="h-2.5 w-2.5" />
                                  পুনরায় খোলা ({item.reopenCount})
                                </span>
                              </>
                            )}
                            {item.refTicketId && (
                              <>
                                <span aria-hidden="true" className="text-line-strong">·</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTicketSearch(item.refTicketId || '');
                                    void handleSearchTickets(item.refTicketId || '');
                                  }}
                                  title="রেফারেন্স করা টিকেট দেখুন"
                                  className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold text-[#7c5915] hover:underline cursor-pointer"
                                >
                                  <Hash className="h-2.5 w-2.5" />
                                  রেফ {item.refTicketId}
                                </button>
                              </>
                            )}
                            {item.createdAtMs && (
                              <>
                                <span aria-hidden="true" className="text-line-strong">·</span>
                                <span className="text-ink-soft">
                                  {formatRelativeTime(item.createdAtMs)}
                                </span>
                              </>
                            )}
                          </div>
                          <h4 className="text-[14px] font-bold text-ink leading-snug">
                            {item.subject}
                          </h4>
                          <p className="text-[11.5px] text-ink-muted">
                            <strong className="text-ink">{item.senderName}</strong>
                            {item.senderUsername ? (
                              <span className="ml-1 font-semibold text-emerald-brand">
                                @{item.senderUsername}
                              </span>
                            ) : null}
                            <span className="ml-1.5 text-ink-soft">
                              · {item.senderEmail}
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.status === 'new' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyFeedbackId(item.id);
                                try {
                                  await onUpdateTicketStatus(item, 'reviewed');
                                } finally {
                                  setBusyFeedbackId(null);
                                }
                              }}
                              className="btn-secondary h-7 px-2 text-[11px]"
                            >
                              দেখা হয়েছে
                            </button>
                          )}
                          {(item.status === 'new' || item.status === 'reviewed') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyFeedbackId(item.id);
                                try {
                                  await onUpdateTicketStatus(item, 'resolved');
                                } finally {
                                  setBusyFeedbackId(null);
                                }
                              }}
                              className="btn-secondary h-7 px-2 text-[11px]"
                            >
                              <Check className="h-3 w-3 text-emerald-brand" />
                              সমাধান হয়েছে
                            </button>
                          )}
                          {item.status === 'resolved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                onConfirm({
                                  message: `Ticket #${item.ticketId} সম্পূর্ণ বন্ধ (Closed) করবেন? বন্ধ করলে এটি আর্কাইভে চলে যাবে এবং কেউ রিপ্লাই দিতে পারবে না। প্রয়োজনে পরে “বন্ধ” ট্যাব থেকে পুনরায় খোলা যাবে।`,
                                  confirmLabel: 'সম্পূর্ণ বন্ধ করুন',
                                  onConfirm: () => {
                                    setBusyFeedbackId(item.id);
                                    void onUpdateTicketStatus(item, 'closed').finally(
                                      () => setBusyFeedbackId(null),
                                    );
                                  },
                                })
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-ink/20 bg-ink px-2.5 text-[11px] font-bold text-white hover:bg-ink/90 transition-colors cursor-pointer"
                            >
                              <Lock className="h-3 w-3" />
                              সম্পূর্ণ বন্ধ করুন
                            </button>
                          )}
                          {isClosed && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setReopenError('');
                                if (reopenTargetId === item.id) {
                                  setReopenTargetId(null);
                                  setReopenNote('');
                                } else {
                                  setReopenTargetId(item.id);
                                  setReopenNote('');
                                }
                              }}
                              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-emerald-brand/35 bg-emerald-tint px-2.5 text-[11px] font-bold text-emerald-deep hover:bg-emerald-brand hover:text-white transition-colors cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              পুনরায় খুলুন
                            </button>
                          )}
                          {item.deletionRequested ? (
                            <div className="inline-flex items-center gap-1.5 rounded-lg border border-brass-line bg-brass-tint px-2 py-0.5 text-[11px] font-semibold text-[#6b4d12]">
                              <span>ইউজার সম্মতির অপেক্ষায়</span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void onCancelDeletionRequest(item)}
                                className="underline hover:text-bad font-bold cursor-pointer ml-1"
                                title="অনুরোধ বাতিল করুন"
                              >
                                প্রত্যাহার
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setDeleteReqTicket(item);
                                setDeleteReqReason('সমস্যা সমাধান হওয়ায় টিকেটটি মুছে ফেলার অনুরোধ করা হলো।');
                              }}
                              aria-label="মুছে ফেলার অনুরোধ পাঠান"
                              title="ইউজারকে মুছে ফেলার অনুরোধ পাঠান"
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11px] font-medium text-ink-muted hover:border-bad-line hover:bg-bad-bg hover:text-bad transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>মুছে ফেলার অনুরোধ</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {item.deletionRequested && (
                        <div className="rounded-lg border border-brass-line/80 bg-brass-tint/60 px-3 py-1.5 text-[11.5px] text-[#6b4d12] flex items-center gap-1.5">
                          <span className="font-bold">⚠️ পেন্ডিং অনুরোধ:</span>
                          <span>{item.deletionRequestReason || 'টিকেট মুছে ফেলার অনুরোধ পাঠানো হয়েছে।'} ইউজার গ্রহণ করলেই কেবল মুছে যাবে।</span>
                        </div>
                      )}

                      <p className="rounded-lg border border-line/70 bg-surface px-3 py-2 text-xs text-ink whitespace-pre-wrap leading-relaxed">
                        {item.message}
                      </p>

                      {/* Conversation Toggle & Multi-Reply Thread */}
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => handleToggleAdminThread(item.id)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-deep hover:underline cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isExpanded
                              ? 'কথোপকথন লুকান'
                              : totalRepliesCount > 0
                                ? `কথোপকথন দেখুন (${totalRepliesCount}টি উত্তর)`
                                : 'রিপ্লাই ইতিহাস দেখুন'}
                          </span>
                        </button>
                        {item.lastReplyBy && (
                          <span className="text-[10.5px] text-ink-soft">
                            শেষ উত্তর: {item.lastReplyBy === 'admin' ? 'অ্যাডমিন' : 'ইউজার'}
                          </span>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="border-t border-line/70 pt-2 space-y-1.5">
                          {isLoadingReplies ? (
                            <div className="flex items-center gap-2 py-2 text-[11px] text-ink-muted">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-brand" />
                              রিপ্লাই লোড হচ্ছে…
                            </div>
                          ) : (
                            <>
                              {item.adminReply && (
                                <div className="rounded-lg border border-ok-line bg-emerald-tint/55 px-3 py-2 text-xs text-emerald-deep">
                                  <div className="flex items-center gap-1 text-[10.5px] font-bold mb-0.5">
                                    <Lock className="h-2.5 w-2.5" />
                                    <span>অ্যাডমিনের পূর্বের উত্তর (অপরিবর্তনযোগ্য)</span>
                                  </div>
                                  <p className="whitespace-pre-wrap leading-relaxed">
                                    {item.adminReply}
                                  </p>
                                </div>
                              )}
                              {loadedReplies.map((rep) => {
                                const isAdminRep = rep.senderRole === 'admin';
                                return (
                                  <div
                                    key={rep.id}
                                    className={`rounded-lg border px-3 py-2 text-xs ${
                                      isAdminRep
                                        ? 'border-ok-line bg-emerald-tint/55 text-emerald-deep'
                                        : 'border-line bg-surface text-ink'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 text-[10.5px] mb-0.5">
                                      <span className="font-bold">
                                        {isAdminRep
                                          ? 'আপনি (অ্যাডমিন)'
                                          : `${rep.senderName}${rep.senderUsername ? ` @${rep.senderUsername}` : ''}`}
                                      </span>
                                      <span className="text-ink-soft">
                                        {rep.createdAtMs
                                          ? formatRelativeTime(rep.createdAtMs)
                                          : 'এইমাত্র'}
                                      </span>
                                    </div>
                                    <p className="whitespace-pre-wrap leading-relaxed">
                                      {rep.message}
                                    </p>
                                  </div>
                                );
                              })}
                              {!item.adminReply && loadedReplies.length === 0 && (
                                <p className="text-[11px] text-ink-soft italic">
                                  এখনো কোনো রিপ্লাই পাঠানো হয়নি।
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {isClosed ? (
                        reopenTargetId === item.id ? (
                          <div className="rounded-xl border border-emerald-brand/30 bg-emerald-tint/35 p-3.5 space-y-2.5 animate-soft-enter">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-bold text-emerald-deep">
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>টিকেট #{item.ticketId} পুনরায় খুলুন</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setReopenTargetId(null);
                                  setReopenNote('');
                                  setReopenError('');
                                }}
                                aria-label="বাতিল করুন"
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-soft hover:bg-surface hover:text-ink cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <p className="text-[11px] text-ink-muted leading-relaxed">
                              পুনরায় খুললে টিকেটটি <strong>“দেখা হয়েছে”</strong> অবস্থায় ফিরে যাবে এবং ইউজার আবার রিপ্লাই দিতে পারবেন। নিচে ঐচ্ছিক একটি কারণ/নোট লিখলে তা কথোপকথনে যুক্ত হবে।
                            </p>
                            <textarea
                              rows={2}
                              maxLength={2000}
                              value={reopenNote}
                              onChange={(e) => setReopenNote(e.target.value)}
                              placeholder="যেমন: আপনার বিষয়টি পুনরায় যাচাই করা হচ্ছে… (ঐচ্ছিক)"
                              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-emerald-brand focus:outline-none resize-none"
                            />
                            {reopenError && (
                              <p className="text-[11px] font-medium text-bad">
                                {reopenError}
                              </p>
                            )}
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setReopenTargetId(null);
                                  setReopenNote('');
                                  setReopenError('');
                                }}
                                className="btn-secondary h-8 px-3 text-xs"
                              >
                                বাতিল
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setReopenError('');
                                  setBusyFeedbackId(item.id);
                                  try {
                                    await onReopenTicket(item, reopenNote.trim() || undefined);
                                    setReopenTargetId(null);
                                    setReopenNote('');
                                    setFeedbackFilter('reviewed');
                                    setExpandedTicketIds((prev) => ({
                                      ...prev,
                                      [item.id]: true,
                                    }));
                                    void onLoadReplies(item.id);
                                  } catch (err) {
                                    setReopenError(
                                      err instanceof Error && err.message
                                        ? err.message
                                        : 'টিকেট পুনরায় খোলা যায়নি।',
                                    );
                                  } finally {
                                    setBusyFeedbackId(null);
                                  }
                                }}
                                className="btn-primary h-8 px-3.5 text-xs"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" />
                                )}
                                পুনরায় সক্রিয় করুন
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[11px] text-ink-muted">
                            <span className="inline-flex items-center gap-2">
                              <Lock className="h-3.5 w-3.5 shrink-0 text-ink-soft" />
                              <span>
                                আর্কাইভ করা টিকেট
                                {item.closedAtMs
                                  ? ` · বন্ধ হয়েছে ${formatRelativeTime(item.closedAtMs)}`
                                  : ''}
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setReopenError('');
                                setReopenTargetId(item.id);
                                setReopenNote('');
                              }}
                              className="inline-flex items-center gap-1 font-bold text-emerald-deep hover:underline cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              টিকেট পুনরায় খুলুন
                            </button>
                          </div>
                        )
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <input
                            type="text"
                            maxLength={2000}
                            value={draftValue}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey && draftValue.trim()) {
                                e.preventDefault();
                                void (async () => {
                                  const cleanReply = draftValue.trim();
                                  setBusyFeedbackId(item.id);
                                  try {
                                    await onSendTicketReply(item, cleanReply);
                                    setExpandedTicketIds((prev) => ({
                                      ...prev,
                                      [item.id]: true,
                                    }));
                                    setReplyDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[item.id];
                                      return next;
                                    });
                                  } finally {
                                    setBusyFeedbackId(null);
                                  }
                                })();
                              }
                            }}
                            placeholder="রিপ্লাই লিখুন (একাধিক উত্তর পাঠানো যাবে, তবে এডিট করা যাবে না)…"
                            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-emerald-brand focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy || !draftValue.trim()}
                            onClick={async () => {
                              const cleanReply = draftValue.trim();
                              if (!cleanReply) return;
                              setBusyFeedbackId(item.id);
                              try {
                                await onSendTicketReply(item, cleanReply);
                                setExpandedTicketIds((prev) => ({
                                  ...prev,
                                  [item.id]: true,
                                }));
                                setReplyDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                });
                              } finally {
                                setBusyFeedbackId(null);
                              }
                            }}
                            className="btn-primary h-8 px-3 text-xs self-end sm:self-auto shrink-0 disabled:opacity-55"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            উত্তর পাঠান
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Direct Google Sheet Connection (No Apps Script Needed) */}
      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-ink leading-snug">
                সরাসরি Google Sheet-এ সেভ
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted leading-relaxed">
                কোনো Apps Script বা Secret Token লাগবে না। আপনার editable Google Sheet লিংকটি একবার দিয়ে সংযুক্ত করলে নতুন প্রশ্ন যোগ করার পর সরাসরি Sheet-এও আপডেট হবে।
              </p>
            </div>
          </div>
          {sheetsConnected && sheetsMeta ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-ok-line bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">
              <CheckCircle2 className="h-3.5 w-3.5" />
              সক্রিয় সংযুক্ত
            </span>
          ) : hasValidSheetId && !isPublishedLink ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-brass-line bg-brass-tint px-2.5 py-1 text-xs font-semibold text-[#6b4d12]">
              লিংক সেভ করা আছে
            </span>
          ) : null}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="admin-edit-sheet-url"
            className="block text-xs font-semibold text-ink-muted"
          >
            Google Sheet-এর সাধারণ (Edit) লিংক বা Spreadsheet ID
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="admin-edit-sheet-url"
              type="text"
              value={editSheetUrl}
              onChange={(e) => onEditSheetUrlChange(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/.../edit"
              className="flex-1 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
            />
            <button
              type="button"
              disabled={sheetsConnecting || !trimmedEditUrl || isPublishedLink || !hasValidSheetId}
              onClick={() => onConnectSheets(trimmedEditUrl)}
              className="btn-google h-11 px-4 text-xs sm:text-[13px] shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {sheetsConnecting ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-brand" />
              ) : (
                <GoogleIcon className="h-4 w-4" />
              )}
              {sheetsConnected
                ? 'পুনরায় সংযুক্ত করুন'
                : hasValidSheetId && !isPublishedLink
                  ? 'Google অনুমতি চালু করুন'
                  : 'Google Sheet সংযুক্ত করুন'}
            </button>
          </div>
          {!sheetsConnected && hasValidSheetId && !isPublishedLink && (
            <p className="text-[11.5px] text-ink-muted leading-relaxed">
              আপনার Sheet লিংক আগে থেকেই সেভ করা আছে। নিরাপত্তার জন্য পেজ রিলোড করলে বা ১ ঘণ্টা পর টোকেনের মেয়াদ শেষ হলে শুধু একবার Google অনুমতি নবায়ন করতে হয়—প্রশ্ন যোগে ক্লিক করলেও এটি অটো-পপআপ হবে।
            </p>
          )}

          {isPublishedLink && (
            <p className="rounded-xl border border-warn-line bg-warn-bg px-3.5 py-2 text-xs text-warn leading-relaxed">
              এটি শুধু পড়ার (published /d/e/) লিংক — এতে লেখা যায় না। Google Sheet-টি সরাসরি খুলে ব্রাউজারের address bar থেকে <span className="font-mono">/spreadsheets/d/.../edit</span> লিংকটি কপি করে দিন।
            </p>
          )}
          {!isPublishedLink && trimmedEditUrl && !hasValidSheetId && (
            <p className="text-xs text-bad">
              সঠিক Google Sheet URL বা Spreadsheet ID দিন।
            </p>
          )}
          {sheetsError && (
            <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2.5 text-xs text-bad leading-relaxed">
              {sheetsError}
            </p>
          )}
        </div>

        {sheetsConnected && sheetsMeta && (
          <div className="rounded-xl border border-ok-line bg-ok-bg/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-ink space-y-0.5 min-w-0">
                <p className="font-bold text-emerald-deep truncate">
                  {sheetsMeta.title}
                </p>
                <p className="text-ink-muted">
                  ট্যাব: <span className="font-semibold text-ink">{sheetsMeta.sheetTitle}</span>
                  {sheetsMeta.headers.length > 0 && (
                    <> · কলাম: {sheetsMeta.headers.filter(Boolean).slice(0, 6).join(', ')}</>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onDisconnectSheets}
                className="btn-secondary h-8 px-3 text-xs shrink-0"
              >
                <Unlink className="h-3.5 w-3.5" />
                বিচ্ছিন্ন করুন
              </button>
            </div>
            {sheetsPushing && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-deep">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Google Sheet-এ পাঠানো হচ্ছে...
              </p>
            )}
          </div>
        )}

        {staleCloudCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bad-line bg-bad-bg px-4 py-3">
            <p className="text-xs text-bad leading-relaxed">
              ক্লাউডে আগে সেভ করা <span className="font-bold tabular-nums">{staleCloudCount}</span>টি পুরনো প্রশ্ন পাওয়া গেছে। অ্যাপে এখন শুধু Google Sheet-এর প্রশ্ন দেখানো হচ্ছে।
            </p>
            <button
              type="button"
              disabled={cleaningCloud}
              onClick={onClearCloudQuestions}
              className="btn-danger h-9 px-3.5 text-xs shrink-0 disabled:opacity-60"
            >
              {cleaningCloud ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              ক্লাউড থেকে সব মুছুন
            </button>
          </div>
        )}
      </section>

      {/* Add Single Question */}
      <form
        onSubmit={handleAddSingle}
        className="surface-card rounded-2xl p-6 space-y-4"
      >
        <div>
          <h3 className="text-lg font-bold text-ink">একটি প্রশ্ন যোগ করুন</h3>
          <p className="mt-0.5 text-xs text-ink-muted leading-relaxed">
            {sheetsConnected && sheetsMeta
              ? `নতুন প্রশ্ন ক্লাউডে সেভ না হয়ে সরাসরি "${sheetsMeta.title}" Google Sheet-এ যোগ হবে (নিশ্চিতকরণের পর)।`
              : hasValidSheetId && !isPublishedLink
                ? 'নতুন প্রশ্ন সরাসরি আপনার সেভ করা Google Sheet-এ যোগ হবে (নতুন সেশনে প্রথমবার শুধু Google অনুমোদন চাইবে)।'
                : 'অ্যাপে শুধুমাত্র আপনার Google Sheet-এর প্রশ্নই থাকবে। প্রশ্ন যোগ করতে আগে উপরে Google Sheet সংযুক্ত করুন।'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="add-cat"
              className="block text-xs font-semibold text-ink-muted mb-1.5"
            >
              Category <span className="font-normal text-ink-soft">{catHint}</span>
            </label>
            <input
              id="add-cat"
              type="text"
              list="admin-cat-list"
              value={cat}
              placeholder="ফাঁকা রাখুন, auto বসবে"
              onChange={(e) => {
                setCat(e.target.value);
                setCatManual(Boolean(e.target.value.trim()));
              }}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
            />
            <datalist id="admin-cat-list">
              {catNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>

          <div>
            <label
              htmlFor="add-ans"
              className="block text-xs font-semibold text-ink-muted mb-1.5"
            >
              Ans (যেমন: A অথবা সঠিক অপশনের লেখা)
            </label>
            <input
              id="add-ans"
              type="text"
              value={ans}
              onChange={(e) => setAns(e.target.value)}
              placeholder="A / B / C / D"
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="add-q"
            className="block text-xs font-semibold text-ink-muted mb-1.5"
          >
            প্রশ্ন (Que)
          </label>
          <textarea
            id="add-q"
            rows={2}
            value={que}
            placeholder="প্রশ্ন লিখুন"
            onChange={(e) => {
              setQue(e.target.value);
              runAutoPreview(e.target.value, opts);
            }}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="add-opts"
            className="block text-xs font-semibold text-ink-muted mb-1.5"
          >
            অপশনসমূহ (প্রতি লাইনে একটি। A) B) লেখা লাগবে না)
          </label>
          <textarea
            id="add-opts"
            rows={4}
            value={opts}
            placeholder={'বনলতা সেন\nধূসর পাণ্ডুলিপি\nঝরা পালক\nমহাপৃথিবী'}
            onChange={(e) => {
              setOpts(e.target.value);
              runAutoPreview(que, e.target.value);
            }}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="add-exp"
            className="block text-xs font-semibold text-ink-muted mb-1.5"
          >
            ব্যাখ্যা / সমাধান (ঐচ্ছিক)
          </label>
          <textarea
            id="add-exp"
            rows={2}
            value={exp}
            placeholder="কেন এটি সঠিক উত্তর"
            onChange={(e) => setExp(e.target.value)}
            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={sheetsConnecting || sheetsPushing}
          className="btn-primary h-11 px-5 text-sm"
        >
          {sheetsConnecting || sheetsPushing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          একটি প্রশ্ন যোগ করুন
        </button>

        {addMsg && (
          <p
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium leading-relaxed ${
              addMsg.type === 'ok'
                ? 'border-ok-line bg-ok-bg text-ok'
                : addMsg.type === 'wr'
                  ? 'border-warn-line bg-warn-bg text-warn'
                  : 'border-bad-line bg-bad-bg text-bad'
            }`}
          >
            {addMsg.text}
          </p>
        )}

        {sheetAddFeedback && (
          <p
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-relaxed ${
              sheetAddFeedback.type === 'ok'
                ? 'border-ok-line bg-ok-bg text-ok'
                : sheetAddFeedback.type === 'wr'
                  ? 'border-warn-line bg-warn-bg text-warn'
                  : 'border-bad-line bg-bad-bg text-bad'
            }`}
          >
            {sheetAddFeedback.text}
          </p>
        )}
      </form>

      {/* Collapsible: CSV Read Sync */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenSyncBox((v) => !v)}
          className="flex w-full items-center justify-between px-6 py-4 text-left font-bold text-ink hover:bg-canvas/50 transition-colors cursor-pointer"
        >
          <span className="text-[15px]">
            Google Sheet CSV Sync সেটিংস (ঐচ্ছিক)
          </span>
          {openSyncBox ? (
            <ChevronUp className="h-4 w-4 text-ink-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 text-ink-muted" />
          )}
        </button>

        {openSyncBox && (
          <div className="border-t border-line p-6 space-y-8">
            {/* Sheet CSV Config */}
            <div className="space-y-3.5">
              <h4 className="text-base font-bold text-ink">
                Google Sheet থেকে auto sync
              </h4>
              <p className="text-xs text-ink-muted leading-relaxed">
                Sheet-এ প্রশ্ন লিখুন, অ্যাপ খুললেই নতুন ও পরিবর্তিত প্রশ্ন স্বয়ংক্রিয়ভাবে লোড হবে।
              </p>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                  Sheet-এর CSV link
                </label>
                <input
                  type="text"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/e/…/pub?output=csv"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
                />
              </div>
              <label className="inline-flex items-center gap-2.5 text-xs font-medium text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={mirror}
                  onChange={(e) => setMirror(e.target.checked)}
                  className="h-4 w-4 accent-emerald-brand"
                />
                Sheet-এ প্রশ্ন বদলালে বা মুছলে অ্যাপেও আপডেট হোক
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!sheetUrl.trim()) {
                      onToast('Link দিন');
                      return;
                    }
                    onSaveSyncConfig(sheetUrl.trim(), mirror);
                  }}
                  className="rounded-xl bg-emerald-deep px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-hover transition-colors"
                >
                  Save করে sync
                </button>
                {sync.url && (
                  <button
                    type="button"
                    onClick={onUnlinkSync}
                    className="rounded-xl border border-bad-line px-4 py-2 text-xs font-semibold text-bad hover:bg-bad-bg transition-colors"
                  >
                    সংযোগ বিচ্ছিন্ন
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Collapsible: Bulk Import */}
      <section className="rounded-2xl border border-line bg-surface shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenImportBox((v) => !v)}
          className="flex w-full items-center justify-between px-6 py-4 text-left font-bold text-ink hover:bg-canvas/50 transition-colors"
        >
          <span className="text-[15.5px]">
            ফাইল থেকে একসাথে অনেক প্রশ্ন আপলোড (CSV / JSON / TXT)
          </span>
          {openImportBox ? (
            <ChevronUp className="h-4 w-4 text-ink-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 text-ink-muted" />
          )}
        </button>

        {openImportBox && (
          <div className="border-t border-line p-6 space-y-5">
            {/* Drag and Drop File Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const dropped = [...e.dataTransfer.files];
                if (dropped.length) setImportFiles(dropped);
              }}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                dragOver
                  ? 'border-emerald-brand bg-emerald-tint/40'
                  : 'border-line-strong bg-canvas/50'
              }`}
            >
              <Upload className="mx-auto h-6 w-6 text-ink-soft mb-2" />
              <p className="text-sm font-medium text-ink">
                ফাইল এখানে টেনে আনুন অথবা বাছাই করুন
              </p>
              <p className="text-xs text-ink-muted mt-0.5">.csv, .json, .txt সমর্থিত</p>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle">
                ফাইল বাছুন
                <input
                  type="file"
                  accept=".csv,.json,.txt,text/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files) {
                      setImportFiles([...e.target.files]);
                    }
                  }}
                />
              </label>
              {importFiles.length > 0 && (
                <p className="mt-2 text-xs font-semibold text-emerald-brand">
                  নির্বাচিত: {importFiles.map((f) => f.name).join(', ')}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                অথবা এখানে paste করুন
              </label>
              <textarea
                rows={6}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="CSV / JSON / TXT format যেকোনোটি paste করতে পারেন"
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                Category (ঐচ্ছিক — দিলে সব প্রশ্ন এই বিষয়ে যাবে)
              </label>
              <input
                type="text"
                list="admin-cat-list"
                value={importCat}
                onChange={(e) => setImportCat(e.target.value)}
                placeholder="যেমন: বাংলা, English, Math, GK"
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-emerald-brand focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleBulkImport}
                className="rounded-xl bg-emerald-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-hover transition-colors"
              >
                Import করুন
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile('sample.csv', '\uFEFF' + SAMPLE_CSV, 'text/csv')
                }
                className="rounded-xl border border-line px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                নমুনা CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile('sample.json', SAMPLE_JSON, 'application/json')
                }
                className="rounded-xl border border-line px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                নমুনা JSON
              </button>
              <button
                type="button"
                onClick={() => downloadFile('sample.txt', SAMPLE_TXT)}
                className="rounded-xl border border-line px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle"
              >
                নমুনা TXT
              </button>
            </div>

            {importResult && (
              <div className="space-y-2">
                {importResult.ok && (
                  <p className="rounded-xl border border-ok-line bg-ok-bg px-3.5 py-2 text-xs font-medium text-ok">
                    {importResult.ok}
                  </p>
                )}
                {importResult.wr && (
                  <p className="rounded-xl border border-warn-line bg-warn-bg px-3.5 py-2 text-xs font-medium text-warn">
                    {importResult.wr}
                  </p>
                )}
                {importResult.er && (
                  <p className="rounded-xl border border-bad-line bg-bad-bg px-3.5 py-2 text-xs font-medium text-bad">
                    {importResult.er}
                  </p>
                )}
              </div>
            )}

            <div className="rounded-xl border border-line bg-canvas/70 p-4 text-xs leading-relaxed text-ink-muted">
              <p className="font-semibold text-ink mb-1.5">
                Header format: Category | Que | Options | Ans | Definition
              </p>
              <p>
                Options এক ঘরে | দিয়ে আলাদা করুন (অথবা প্রতি লাইনে একটি)। Ans-এ A/B/C/D বা 1/2/3/4 দিন।
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Admin Two-Party Deletion Request Modal */}
      {deleteReqTicket && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#071610]/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-enter w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">
                টিকেট মুছে ফেলার অনুরোধ পাঠান (#{deleteReqTicket.ticketId})
              </h3>
              <button
                type="button"
                onClick={() => setDeleteReqTicket(null)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-ink-muted leading-relaxed">
              অডিট ও রেকর্ডের স্বচ্ছতার জন্য অ্যাডমিন একতরফা টিকেট মুছতে পারেন না। ইউজারকে একটি অনুরোধ পাঠানো হবে, ইউজার সম্মতি জানিয়ে অনুমোদন করলেই কেবল টিকেটটি মুছে যাবে।
            </p>

            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                অনুরোধের কারণ (ইউজার দেখতে পাবেন)
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={deleteReqReason}
                onChange={(e) => setDeleteReqReason(e.target.value)}
                placeholder="যেমন: সমস্যার সঠিক সমাধান হয়েছে এবং উভয় পক্ষের সম্মতি আছে…"
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-emerald-brand focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteReqTicket(null)}
                className="rounded-xl border border-line px-3.5 py-1.5 text-xs font-semibold text-ink-muted hover:bg-surface-subtle cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={deleteReqBusy || !deleteReqReason.trim()}
                onClick={async () => {
                  setDeleteReqBusy(true);
                  try {
                    await onRequestDeletion(deleteReqTicket, deleteReqReason.trim());
                    setDeleteReqTicket(null);
                  } finally {
                    setDeleteReqBusy(false);
                  }
                }}
                className="btn-primary h-8 px-4 text-xs font-semibold"
              >
                {deleteReqBusy ? 'পাঠানো হচ্ছে…' : 'অনুরোধ পাঠান'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
