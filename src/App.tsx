/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  ClipboardCheck,
  History,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Shield,
  ShieldCheck,
  Sun,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { DEFAULT_ZOOM, ZOOM_KEY } from './lib/constants';
import {
  countCategories,
  downloadFile,
  normText,
  questionsToCsv,
  shuffleArray,
  shuffleQuestionOptions,
  stableQuestionId,
  uid,
} from './lib/parser';
import { autoCategorize } from './lib/categorizer';
import {
  computeUserStats,
  mergeHistoryIntoArchived,
  sanitizePublicDisplayName,
} from './lib/gamification';
import {
  callAppsScript,
  fetchQuestionsFromSheet,
  loadDB,
  rowOf,
  saveDB,
} from './lib/sync';
import {
  applyPasswordResetFromInput,
  auth,
  changePasswordWithCurrent,
  changePasswordWithGoogleReauth,
  claimUsername,
  clearCloudSessions,
  clearSheetsAccessToken,
  connectGoogleSheetsAdmin,
  consumePendingUsername,
  deleteCloudQuestionsBatch,
  deleteFeedbackMessage,
  fetchAdminConfig,
  fetchAllFeedbackAdmin,
  fetchCloudQuestions,
  fetchCloudSessions,
  fetchLeaderboard,
  fetchMyFeedback,
  fetchTicketReplies,
  fetchUserPrivateData,
  formatAuthError,
  getSheetsAccessToken,
  hasGoogleProvider,
  hasPasswordProvider,
  isOwnerAdmin,
  isUsernameAvailable,
  refreshCurrentUser,
  reopenFeedbackTicketAdmin,
  resendVerificationEmail,
  saveAdminConfig,
  saveArchivedStats,
  saveCloudSession,
  searchFeedbackByTicketIdAdmin,
  sendPasswordReset,
  sendTicketReply,
  setAdminPasswordForGoogleUser,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  submitUserFeedback,
  subscribeAdminFeedback,
  testConnection,
  updateFeedbackStatusAdmin,
  updateUserDisplayName,
  upsertLeaderboardEntry,
  upsertUserProfile,
  verifyAdminPassword,
  requestFeedbackDeletionAdmin,
  cancelFeedbackDeletionAdmin,
  respondToDeletionRequestUser,
  submitMistakeReport,
  fetchAdminMistakeReports,
  subscribeAdminMistakeReports,
  updateMistakeReportStatusAdmin,
} from './lib/firebase';
import {
  appendQuestionsToGoogleSheet,
  updateQuestionInGoogleSheet,
  deleteQuestionFromGoogleSheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  type SheetMetadata,
} from './lib/sheetsApi';
import { LibraryView } from './components/LibraryView';
import { ExamView } from './components/ExamView';
import { HistoryView } from './components/HistoryView';
import { LeaderboardView } from './components/LeaderboardView';
import { ProfileView } from './components/ProfileView';
import { AdminLockScreen } from './components/AdminLockScreen';
import { AdminView } from './components/AdminView';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  AdminNotificationsModal,
  getAdminNotificationKey,
  isActionableAdminTicket,
} from './components/AdminNotificationsModal';
import { GuideBookModal } from './components/GuideBookModal';
import { FeedbackModal } from './components/FeedbackModal';
import { ReportMistakeModal } from './components/ReportMistakeModal';
import { ContestView } from './components/ContestView';
import { BlogModal } from './components/BlogModal';
import { AnimationGalleryModal } from './components/AnimationGalleryModal';
import { GameRoomModal } from './components/GameRoomModal';
import { syncPostUrlParam } from './lib/blogApi';
import { SubmitQuestionModal } from './components/SubmitQuestionModal';
import { CertificateVerifyView } from './components/CertificateVerifyView';
import {
  autoPublishDueContestsIfAdmin,
  fetchApprovedSubmissions,
} from './lib/contestsApi';
import { ConfirmModal } from './components/ConfirmModal';
import { BrandMark } from './components/BrandMark';
import { LoginModal, type LoginMode } from './components/LoginModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { MistakeNotebookModal } from './components/MistakeNotebookModal';
import { ChallengeModal } from './components/ChallengeModal';
import { LiveScorecardModal } from './components/LiveScorecardModal';
import {
  fetchChallengeRoom,
  joinChallengeRoom,
  startChallengePlayerAttempt,
  submitChallengePlayerResult,
  updateChallengePlayerProgress,
  type LiveChallenge,
} from './lib/challengesApi';
import {
  addTodayQuestionCount,
  advanceSingleMistakeSrs,
  applyMistakeSrsSession,
  decodeChallengePayload,
  getDueMistakeIds,
  loadBookmarks,
  loadDailyQuestionGoal,
  loadMistakeIds,
  loadMistakeSrsMap,
  loadTodayQuestionCount,
  saveDailyQuestionGoal,
  saveMistakeIds,
  saveMistakeSrsMap,
  syncMistakeSrsMap,
  toggleBookmarkId,
  triggerHaptic,
  type ChallengePayload,
  type MistakeSrsMap,
} from './lib/studyTools';
import { SyllabusTrackerModal } from './components/SyllabusTrackerModal';
import {
  buildBcs200MockExam,
  enqueueOfflineSession,
  getSyllabusCoveragePct,
  loadOfflineQuestionPack,
  loadOfflineSessionQueue,
  loadReadyTestCompletions,
  loadSyllabusDoneMap,
  saveOfflineQuestionPack,
  saveOfflineSessionQueue,
  saveReadyTestCompletion,
  type ReadyModelTestSet,
  type ReadyTestCompletion,
} from './lib/bcsFeatures';
import {
  AI_GK_UPDATED_EVENT,
  loadAiGkQueueState,
  runAutonomousAiGkSweep,
} from './lib/aiGkAutoPilot';
import { formatScoreBn, toBanglaDigits } from './lib/bangladesh';
import { Toast } from './components/Toast';
import type {
  ActiveSession,
  AppDB,
  ArchivedStats,
  ConfirmModalState,
  ExamSetup,
  FeedbackCategory,
  FeedbackMessage,
  FeedbackStatus,
  HistoryEntry,
  LeaderboardEntry,
  MistakeReport,
  MistakeReportStatus,
  MistakeReportType,
  Question,
  ReportMistakeTarget,
  SyncOp,
  TabId,
  TicketReply,
} from './types';

const EDIT_SHEET_URL_KEY = 'qa_sheet_edit_url';
const ADMIN_SEEN_NOTIFS_KEY = 'prg_admin_seen_notifs';
const THEME_KEY = 'prg_theme';
type ThemeMode = 'light' | 'dark';

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function readInitialSeenNotifKeys(): string[] {
  try {
    const raw = localStorage.getItem(ADMIN_SEEN_NOTIFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(-200)
      : [];
  } catch {
    return [];
  }
}

function readInitialEditSheetUrl(): string {
  try {
    return localStorage.getItem(EDIT_SHEET_URL_KEY) || '';
  } catch {
    return '';
  }
}

function readInitialZoom(): number {
  try {
    const raw = localStorage.getItem(ZOOM_KEY);
    if (!raw) return DEFAULT_ZOOM;
    const val = parseFloat(raw);
    if (!Number.isFinite(val)) return DEFAULT_ZOOM;
    return Math.min(1.4, Math.max(0.7, val));
  } catch {
    return DEFAULT_ZOOM;
  }
}

export default function App() {
  const [db, setDb] = useState<AppDB>(() => {
    const loaded = loadDB();
    if (!loaded.questions.length) {
      const pack = loadOfflineQuestionPack();
      if (pack?.questions.length) {
        return { ...loaded, questions: pack.questions };
      }
    }
    return loaded;
  });
  const dbRef = useRef(db);
  dbRef.current = db;

  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [syllabusCoverage, setSyllabusCoverage] = useState(() =>
    getSyllabusCoveragePct(loadSyllabusDoneMap()),
  );
  const [offlinePackCount, setOfflinePackCount] = useState<number>(
    () => loadOfflineQuestionPack()?.count || loadDB().questions.length,
  );
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(
    () => loadOfflineSessionQueue().length,
  );

  const [initialContestId, setInitialContestId] = useState<string | null>(() => {
    try {
      const url = new URL(window.location.href);
      const cVal = url.searchParams.get('contest');
      if (cVal) return cVal.trim();
      const hashMatch = window.location.hash.match(/contest=([^&]+)/);
      return hashMatch ? decodeURIComponent(hashMatch[1]).trim() : null;
    } catch {
      return null;
    }
  });
  const [initialBlogSlug, setInitialBlogSlug] = useState<string | null>(() => {
    try {
      const val = new URL(window.location.href).searchParams.get('post');
      return val && val.trim() ? val.trim() : null;
    } catch {
      return null;
    }
  });
  const [tab, setTab] = useState<TabId>(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('post')?.trim()) {
        return 'blog';
      }
      if (
        url.searchParams.get('contest') ||
        /contest=/.test(window.location.hash)
      ) {
        return 'contest';
      }
    } catch {
      // ignore
    }
    return 'lib';
  });
  const [user, setUser] = useState<User | null>(null);
  const [userUsername, setUserUsername] = useState<string>('');
  const userUsernameRef = useRef(userUsername);
  userUsernameRef.current = userUsername;
  const [appPasswordDismissed, setAppPasswordDismissed] = useState(false);
  const [autoOpenPasswordForm, setAutoOpenPasswordForm] = useState(false);
  const [, setAuthVersion] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [cloudHistory, setCloudHistory] = useState<HistoryEntry[]>([]);
  const [cloudArchivedStats, setCloudArchivedStats] = useState<ArchivedStats | undefined>(
    undefined,
  );
  const cloudArchivedStatsRef = useRef<ArchivedStats | undefined>(undefined);
  cloudArchivedStatsRef.current = cloudArchivedStats;
  const [cloudLoading, setCloudLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  // Secondary admin panel password lock (strictly in memory — never persisted)
  const [adminPanelUnlocked, setAdminPanelUnlocked] = useState(false);
  const [staleCloudIds, setStaleCloudIds] = useState<string[]>([]);
  const [cleaningCloud, setCleaningCloud] = useState(false);
  const [approvedSubmitted, setApprovedSubmitted] = useState<Question[]>([]);
  const [submitQuestionOpen, setSubmitQuestionOpen] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() => loadBookmarks());
  const [mistakeIds, setMistakeIds] = useState<string[]>(() => loadMistakeIds());
  const [mistakeSrs, setMistakeSrs] = useState<MistakeSrsMap>(() =>
    loadMistakeSrsMap(loadMistakeIds()),
  );
  const mistakeIdsRef = useRef<string[]>(mistakeIds);
  const mistakeSrsRef = useRef<MistakeSrsMap>(mistakeSrs);
  mistakeIdsRef.current = mistakeIds;
  mistakeSrsRef.current = mistakeSrs;
  const [dailyQuestionGoal, setDailyQuestionGoal] = useState<number>(() => loadDailyQuestionGoal());
  const [todayQuestionCount, setTodayQuestionCount] = useState<number>(() => loadTodayQuestionCount());
  const [mistakeModalOpen, setMistakeModalOpen] = useState(false);
  const [challengeModalOpen, setChallengeModalOpen] = useState(false);
  const [challengeTargetOpponent, setChallengeTargetOpponent] = useState<{
    uid: string;
    displayName: string;
    username?: string;
  } | null>(null);
  const [activeChallenge, setActiveChallenge] = useState<ChallengePayload | null>(() => {
    try {
      const url = new URL(window.location.href);
      const raw = url.searchParams.get('challenge');
      return raw ? decodeChallengePayload(raw) : null;
    } catch {
      return null;
    }
  });
  const [activeRoomId, setActiveRoomId] = useState<string | null>(() => {
    try {
      const url = new URL(window.location.href);
      const r = url.searchParams.get('room');
      return r && /^[a-zA-Z0-9_-]{4,128}$/.test(r) ? r : null;
    } catch {
      return null;
    }
  });
  const [activeRoom, setActiveRoom] = useState<LiveChallenge | null>(null);
  const activeRoomRef = useRef<LiveChallenge | null>(null);
  activeRoomRef.current = activeRoom;
  const activeExamRoomIdRef = useRef<string | null>(null);
  const [readyCompletions, setReadyCompletions] = useState<
    Record<string, ReadyTestCompletion>
  >(() => loadReadyTestCompletions());
  const activeReadyTestIdRef = useRef<string | null>(null);
  const [aiPendingCount, setAiPendingCount] = useState<number>(() => {
    const q = loadAiGkQueueState();
    return q.updates.length + q.newQuestions.length;
  });
  const [scorecardModal, setScorecardModal] = useState<{
    open: boolean;
    roomId: string | null;
    room: LiveChallenge | null;
    fromList?: boolean;
  }>({ open: false, roomId: null, room: null, fromList: false });
  const [verifyCertId, setVerifyCertId] = useState<string | null>(() => {
    try {
      const url = new URL(window.location.href);
      const qVal = url.searchParams.get('verify');
      if (qVal) return qVal.trim();
      const hashMatch = window.location.hash.match(/verify=([^&]+)/);
      return hashMatch ? decodeURIComponent(hashMatch[1]).trim() : null;
    } catch {
      return null;
    }
  });
  const isAdmin = isOwnerAdmin(user);
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  // Direct Google Sheets API state (owner-admin only; OAuth token strictly in memory)
  const [editSheetUrl, setEditSheetUrl] = useState<string>(() => readInitialEditSheetUrl());
  const [sheetsMeta, setSheetsMeta] = useState<SheetMetadata | null>(null);
  const [sheetsConnecting, setSheetsConnecting] = useState(false);
  const [sheetsError, setSheetsError] = useState('');
  const [sheetsPushing, setSheetsPushing] = useState(false);
  const [sheetAddFeedback, setSheetAddFeedback] = useState<{
    type: 'ok' | 'er' | 'wr';
    text: string;
  } | null>(null);

  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const flushingRef = useRef<Promise<boolean> | null>(null);

  const [libCat, setLibCat] = useState('');
  const [libQ, setLibQ] = useState('');

  const [setup, setSetup] = useState<ExamSetup>({
    cats: [],
    mode: 'practice',
    n: '',
    min: '',
    neg: '0.25',
    shuf: true,
    sopt: true,
  });
  const setupInitializedRef = useRef(false);

  const [session, setSession] = useState<ActiveSession | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [timeLeft, setTimeLeft] = useState(0);

  const [guideOpen, setGuideOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [myFeedback, setMyFeedback] = useState<FeedbackMessage[]>([]);
  const [myFeedbackLoading, setMyFeedbackLoading] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<FeedbackMessage[]>([]);
  const [adminFeedbackLoading, setAdminFeedbackLoading] = useState(false);
  const [repliesByTicket, setRepliesByTicket] = useState<Record<string, TicketReply[]>>({});
  const repliesByTicketRef = useRef(repliesByTicket);
  repliesByTicketRef.current = repliesByTicket;
  const [loadingRepliesMap, setLoadingRepliesMap] = useState<Record<string, boolean>>({});
  const [adminNotifOpen, setAdminNotifOpen] = useState(false);
  const [seenNotifKeys, setSeenNotifKeys] = useState<string[]>(() =>
    readInitialSeenNotifKeys(),
  );
  const [focusTicketRequest, setFocusTicketRequest] = useState<{
    id: string;
    seq: number;
  } | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportMistakeTarget | null>(null);
  const [adminMistakeReports, setAdminMistakeReports] = useState<MistakeReport[]>([]);
  const [adminMistakeReportsLoading, setAdminMistakeReportsLoading] = useState(false);
  const [highlightQuestionRequest, setHighlightQuestionRequest] = useState<{
    questionId: string;
    nonce: number;
  } | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginMode, setLoginMode] = useState<LoginMode>('login');
  const [resetOobCode, setResetOobCode] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('mode') === 'resetPassword' ? params.get('oobCode') : null;
    } catch {
      return null;
    }
  });
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmModalState | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [zoom, setZoom] = useState<number>(() => readInitialZoom());
  const [theme, setTheme] = useState<ThemeMode>(() => readInitialTheme());

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const persistDB = useCallback(
    (updater: (prev: AppDB) => AppDB) => {
      setDb((prev) => {
        const next = updater(prev);
        dbRef.current = next;
        const ok = saveDB(next);
        if (!ok) {
          showToast('Save করা যায়নি (storage ভর্তি বা বন্ধ)।');
        }
        return next;
      });
    },
    [showToast],
  );

  // Sync root font size natively so Tailwind rem sizes scale cleanly on Android, iOS, Chrome, Safari & Firefox
  useEffect(() => {
    const pct = Math.round(zoom * 100);
    document.documentElement.style.fontSize = `${pct}%`;
    document.documentElement.style.setProperty('--app-zoom', String(zoom));
    try {
      localStorage.setItem(ZOOM_KEY, String(zoom));
    } catch {
      // ignore
    }
  }, [zoom]);

  // Sync Dark / Light reading mode
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const adjustZoom = (delta: number, reset = false) => {
    setZoom((prev) =>
      reset
        ? DEFAULT_ZOOM
        : Math.min(1.3, Math.max(0.85, Math.round((prev + delta) * 100) / 100)),
    );
  };

  const setExactZoom = useCallback((nextZoom: number) => {
    setZoom(Math.min(1.3, Math.max(0.85, Math.round(nextZoom * 100) / 100)));
  }, []);

  useEffect(() => {
    setSyllabusCoverage(getSyllabusCoveragePct(loadSyllabusDoneMap()));
  }, [syllabusOpen]);

  const flushOfflineSessions = useCallback(
    async (activeUser: User) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const queued = loadOfflineSessionQueue();
      if (!queued.length) return;
      const remaining: HistoryEntry[] = [];
      const synced: HistoryEntry[] = [];
      for (const item of queued) {
        try {
          const savedId = await saveCloudSession(activeUser.uid, item);
          synced.push({ ...item, id: savedId });
        } catch {
          remaining.push(item);
        }
      }
      saveOfflineSessionQueue(remaining);
      setOfflineQueueCount(remaining.length);
      if (synced.length > 0) {
        setCloudHistory((prev) => {
          const seen = new Set(prev.map((x) => x.d));
          const merged = [...synced.filter((x) => !seen.has(x.d)), ...prev]
            .sort((a, b) => b.d - a.d)
            .slice(0, 100);
          return merged;
        });
        showToast(`অফলাইনের ${synced.length}টি পরীক্ষা ক্লাউডে সিঙ্ক হয়েছে!`);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (user) {
      void flushOfflineSessions(user);
    }
    const onOnline = () => {
      if (userRef.current) {
        void flushOfflineSessions(userRef.current);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [user, flushOfflineSessions]);

  // Pre-select all categories once questions first load
  useEffect(() => {
    if (db.questions.length && !setupInitializedRef.current) {
      setupInitializedRef.current = true;
      const names = Object.keys(countCategories(db.questions));
      setSetup((prev) => ({ ...prev, cats: names }));
    }
  }, [db.questions]);

  const refreshLeaderboard = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLeaderboardLoading(false);
      return;
    }
    setLeaderboardLoading(true);
    try {
      const items = await fetchLeaderboard(50);
      setLeaderboard(items);
    } catch {
      // Non-fatal; keep existing cached list
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  const syncUserLeaderboard = useCallback(
    async (
      historyList: HistoryEntry[],
      targetUser?: User | null,
      overrideName?: string,
      overrideUsername?: string,
      overrideArchived?: ArchivedStats | null,
    ) => {
      const active = targetUser ?? userRef.current;
      if (!active) return;
      const archived =
        overrideArchived !== undefined ? overrideArchived : cloudArchivedStatsRef.current;
      const computed = computeUserStats(historyList, archived);
      try {
        await upsertLeaderboardEntry(
          active,
          {
            xp: computed.xp,
            streak: computed.streak,
            accuracy: computed.accuracy,
            sessionsCount: computed.sessionsCount,
            correctTotal: computed.correctTotal,
            weeklyXp: computed.weeklyXp,
            weeklyKey: computed.weeklyKey,
          },
          overrideName,
          overrideUsername ?? (userUsernameRef.current || undefined),
        );
        await refreshLeaderboard();
      } catch {
        // Non-fatal; leaderboard sync will retry on next session
      }
    },
    [refreshLeaderboard],
  );

  // Initial leaderboard fetch
  useEffect(() => {
    void refreshLeaderboard();
  }, [refreshLeaderboard]);

  const loadMyFeedback = useCallback(async (uidValue: string) => {
    setMyFeedbackLoading(true);
    try {
      const items = await fetchMyFeedback(uidValue);
      if (userRef.current?.uid === uidValue) {
        setMyFeedback(items);
      }
    } catch {
      // Non-fatal
    } finally {
      setMyFeedbackLoading(false);
    }
  }, []);

  const loadAdminFeedback = useCallback(async () => {
    if (!isOwnerAdmin(userRef.current)) return;
    setAdminFeedbackLoading(true);
    try {
      const items = await fetchAllFeedbackAdmin();
      if (isOwnerAdmin(userRef.current)) {
        setAdminFeedback(items);
      }
    } catch {
      // Non-fatal
    } finally {
      setAdminFeedbackLoading(false);
    }
  }, []);

  const openFeedbackModal = useCallback(() => {
    setFeedbackOpen(true);
    if (userRef.current) {
      void loadMyFeedback(userRef.current.uid);
    }
  }, [loadMyFeedback]);

  const loadTicketReplies = useCallback(async (feedbackId: string) => {
    setLoadingRepliesMap((prev) => ({ ...prev, [feedbackId]: true }));
    try {
      const items = await fetchTicketReplies(feedbackId);
      setRepliesByTicket((prev) => ({ ...prev, [feedbackId]: items }));
    } catch {
      // Non-fatal
    } finally {
      setLoadingRepliesMap((prev) => ({ ...prev, [feedbackId]: false }));
    }
  }, []);

  const handleSubmitFeedback = async (input: {
    category: FeedbackCategory;
    subject: string;
    message: string;
    refTicketId?: string;
  }): Promise<FeedbackMessage> => {
    const active = userRef.current;
    if (!active) throw new Error('বার্তা পাঠাতে আগে লগইন করুন।');
    const created = await submitUserFeedback(active, {
      ...input,
      senderUsername: userUsernameRef.current || undefined,
    });
    setMyFeedback((prev) => [created, ...prev]);
    if (isOwnerAdmin(active)) {
      setAdminFeedback((prev) => [created, ...prev]);
    }
    showToast(`টিকেট #${created.ticketId} তৈরি হয়েছে!`);
    return created;
  };

  const handleDeleteMyFeedback = async (id: string) => {
    await deleteFeedbackMessage(id);
    setMyFeedback((prev) => prev.filter((m) => m.id !== id));
    setAdminFeedback((prev) => prev.filter((m) => m.id !== id));
    setRepliesByTicket((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    showToast('বার্তা মুছে ফেলা হয়েছে');
  };

  const handleSendTicketReply = async (
    ticket: FeedbackMessage,
    message: string,
    role: 'user' | 'admin',
  ) => {
    const active = userRef.current;
    if (!active) throw new Error('আগে একাউন্টে লগইন করুন।');
    const { reply, nextStatus } = await sendTicketReply(
      active,
      ticket,
      message,
      role,
      userUsernameRef.current || undefined,
    );
    const existingLoaded = repliesByTicket[ticket.id];
    if (existingLoaded) {
      setRepliesByTicket((prev) => ({
        ...prev,
        [ticket.id]: [...(prev[ticket.id] || []), reply],
      }));
    } else {
      void loadTicketReplies(ticket.id);
    }
    const applyPatch = (list: FeedbackMessage[]) =>
      list
        .map((m) =>
          m.id === ticket.id
            ? {
                ...m,
                status: nextStatus,
                replyCount: (m.replyCount || 0) + 1,
                lastReplyBy: role,
                updatedAtMs: Date.now(),
              }
            : m,
        )
        .sort(
          (a, b) =>
            (b.updatedAtMs || b.createdAtMs || 0) -
            (a.updatedAtMs || a.createdAtMs || 0),
        );
    setAdminFeedback(applyPatch);
    setMyFeedback(applyPatch);
    showToast('উত্তর পাঠানো হয়েছে');
  };

  const handleAdminUpdateTicketStatus = async (
    ticket: FeedbackMessage,
    nextStatus: FeedbackStatus,
  ) => {
    await updateFeedbackStatusAdmin(ticket, nextStatus);
    const closedAtMs = nextStatus === 'closed' ? Date.now() : ticket.closedAtMs;
    const applyPatch = (list: FeedbackMessage[]) =>
      list.map((m) =>
        m.id === ticket.id
          ? {
              ...m,
              status: nextStatus,
              closedAtMs,
              updatedAtMs: Date.now(),
            }
          : m,
      );
    setAdminFeedback(applyPatch);
    setMyFeedback(applyPatch);
    showToast(
      nextStatus === 'closed'
        ? 'টিকেট সম্পূর্ণ বন্ধ (Closed) করা হয়েছে'
        : nextStatus === 'resolved'
          ? 'টিকেট সমাধান হয়েছে হিসেবে চিহ্নিত'
          : 'স্ট্যাটাস আপডেট হয়েছে',
    );
  };

  const handleAdminReopenTicket = async (
    ticket: FeedbackMessage,
    note?: string,
  ) => {
    const active = userRef.current;
    if (!active) throw new Error('আগে Admin একাউন্টে লগইন করুন।');
    const { reply, nextReopenCount } = await reopenFeedbackTicketAdmin(
      active,
      ticket,
      note,
      userUsernameRef.current || undefined,
    );
    if (reply) {
      const existingLoaded = repliesByTicketRef.current[ticket.id];
      if (existingLoaded) {
        setRepliesByTicket((prev) => ({
          ...prev,
          [ticket.id]: [...(prev[ticket.id] || []), reply],
        }));
      } else {
        void loadTicketReplies(ticket.id);
      }
    }
    const nowMs = Date.now();
    const applyPatch = (list: FeedbackMessage[]) =>
      list
        .map((m) =>
          m.id === ticket.id
            ? {
                ...m,
                status: 'reviewed' as FeedbackStatus,
                closedAtMs: undefined,
                reopenedAtMs: nowMs,
                reopenCount: nextReopenCount,
                replyCount: reply ? (m.replyCount || 0) + 1 : m.replyCount,
                lastReplyBy: reply ? ('admin' as const) : m.lastReplyBy,
                updatedAtMs: nowMs,
              }
            : m,
        )
        .sort(
          (a, b) =>
            (b.updatedAtMs || b.createdAtMs || 0) -
            (a.updatedAtMs || a.createdAtMs || 0),
        );
    setAdminFeedback(applyPatch);
    setMyFeedback(applyPatch);
    showToast(`Ticket #${ticket.ticketId} পুনরায় খোলা হয়েছে`);
  };

  const handleAdminSearchTicketById = async (
    code: string,
  ): Promise<FeedbackMessage[]> => {
    if (!isOwnerAdmin(userRef.current)) return [];
    const found = await searchFeedbackByTicketIdAdmin(code);
    if (found.length > 0) {
      setAdminFeedback((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        found.forEach((item) => byId.set(item.id, item));
        return Array.from(byId.values()).sort(
          (a, b) =>
            (b.updatedAtMs || b.createdAtMs || 0) -
            (a.updatedAtMs || a.createdAtMs || 0),
        );
      });
    }
    return found;
  };

  const handleAdminRequestDeletion = async (
    ticket: FeedbackMessage,
    reason: string,
  ) => {
    if (!user) return;
    await requestFeedbackDeletionAdmin(user, ticket, reason);
    setAdminFeedback((prev) =>
      prev.map((t) =>
        t.id === ticket.id
          ? {
              ...t,
              deletionRequested: true,
              deletionRequestReason: reason,
              deletionRequestedAtMs: Date.now(),
            }
          : t,
      ),
    );
    showToast('ইউজারকে মুছে ফেলার অনুরোধ পাঠানো হয়েছে');
  };

  const handleAdminCancelDeletionRequest = async (ticket: FeedbackMessage) => {
    if (!user) return;
    await cancelFeedbackDeletionAdmin(user, ticket);
    setAdminFeedback((prev) =>
      prev.map((t) =>
        t.id === ticket.id
          ? {
              ...t,
              deletionRequested: false,
              deletionRequestReason: undefined,
              deletionRequestedAtMs: undefined,
            }
          : t,
      ),
    );
    showToast('মুছে ফেলার অনুরোধ প্রত্যাহার করা হয়েছে');
  };

  const handleUserRespondDeletionRequest = async (
    ticket: FeedbackMessage,
    accept: boolean,
  ) => {
    if (!user) return;
    await respondToDeletionRequestUser(user, ticket, accept);
    if (accept) {
      setMyFeedback((prev) => prev.filter((m) => m.id !== ticket.id));
      setAdminFeedback((prev) => prev.filter((m) => m.id !== ticket.id));
      setRepliesByTicket((prev) => {
        const next = { ...prev };
        delete next[ticket.id];
        return next;
      });
      showToast('টিকেটটি মুছে ফেলা হয়েছে');
    } else {
      setMyFeedback((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                deletionRequested: false,
                deletionRequestReason: undefined,
                deletionRequestedAtMs: undefined,
              }
            : t,
        ),
      );
      setAdminFeedback((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                deletionRequested: false,
                deletionRequestReason: undefined,
                deletionRequestedAtMs: undefined,
              }
            : t,
        ),
      );
      showToast('অনুরোধ বাতিল করা হয়েছে — টিকেটটি বহাল রাখা হয়েছে');
    }
  };

  // Startup Firestore connectivity check + Firebase Auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAvatarFailed(false);
      setAuthReady(true);
      setAdminPanelUnlocked(false);
      setSheetAddFeedback(null);

      if (!nextUser) {
        clearSheetsAccessToken();
        setUserUsername('');
        setAppPasswordDismissed(false);
        setAutoOpenPasswordForm(false);
        setSheetsMeta(null);
        setSheetsError('');
        setStaleCloudIds([]);
        setCloudHistory([]);
        setCloudArchivedStats(undefined);
        cloudArchivedStatsRef.current = undefined;
        setMyFeedback([]);
        setAdminFeedback([]);
        setRepliesByTicket({});
        setLoadingRepliesMap({});
        setAdminNotifOpen(false);
        setFocusTicketRequest(null);
        setTab((prev) => (prev === 'up' ? 'lib' : prev));
        return;
      }

      setCloudLoading(true);
      try {
        await upsertUserProfile(nextUser);
        const [privateData, sessions, userMessages] = await Promise.all([
          fetchUserPrivateData(nextUser.uid).catch(() => null),
          fetchCloudSessions(nextUser.uid),
          fetchMyFeedback(nextUser.uid).catch(() => [] as FeedbackMessage[]),
        ]);
        let resolvedUsername = privateData?.username || '';
        const loadedArchived = privateData?.archivedStats;
        const pendingHandle = consumePendingUsername(nextUser.uid);
        if (pendingHandle && !resolvedUsername) {
          try {
            resolvedUsername = await claimUsername(
              nextUser,
              pendingHandle,
              undefined,
              sessions.length > 0 || loadedArchived
                ? computeUserStats(sessions, loadedArchived)
                : undefined,
            );
            showToast(`ইউজারনেম @${resolvedUsername} সেট হয়েছে!`);
          } catch {
            showToast(
              `আগে চাওয়া @${pendingHandle} নেওয়া হয়ে গেছে — প্রোফাইল থেকে নতুন ইউজারনেম সেট করুন।`,
            );
          }
        }
        if (userRef.current?.uid === nextUser.uid) {
          setUserUsername(resolvedUsername);
          userUsernameRef.current = resolvedUsername;
          setCloudArchivedStats(loadedArchived);
          cloudArchivedStatsRef.current = loadedArchived;
          setCloudHistory(sessions);
          setMyFeedback(userMessages);
          if (sessions.length > 0 || loadedArchived) {
            void syncUserLeaderboard(
              sessions,
              nextUser,
              undefined,
              resolvedUsername || undefined,
              loadedArchived,
            );
          }
        }
        if (isOwnerAdmin(nextUser)) {
          const [cfg, existingCloud] = await Promise.all([
            fetchAdminConfig(),
            fetchCloudQuestions().catch(() => [] as Question[]),
          ]);
          if (userRef.current?.uid === nextUser.uid) {
            setStaleCloudIds(existingCloud.map((q) => q.id));
          }
          if (cfg && cfg.sheetUrl) {
            persistDB((prev) => ({
              ...prev,
              sync: {
                ...prev.sync,
                url: cfg.sheetUrl,
                mirror: cfg.mirror,
              },
            }));
          }
          if (cfg && cfg.editSheetUrl) {
            setEditSheetUrl(cfg.editSheetUrl);
            try {
              localStorage.setItem(EDIT_SHEET_URL_KEY, cfg.editSheetUrl);
            } catch {
              // ignore
            }
          }
        }
      } catch (err) {
        console.error('Auth sync error:', err);
      } finally {
        setCloudLoading(false);
      }
    });
    return unsub;
  }, [persistDB, showToast, syncUserLeaderboard]);

  // Real-time Admin listener for incoming user tickets & follow-up replies
  useEffect(() => {
    if (!authReady || !isAdmin) return;
    setAdminFeedbackLoading(true);
    let initialized = false;
    const prevSigMap = new Map<
      string,
      { status: string; replyCount: number; lastReplyBy?: string }
    >();

    const fireAdminAlert = (title: string, body: string, tag: string) => {
      showToast(title);
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(title, { body, tag });
        } catch {
          // ignore browser notification errors inside restricted iframes
        }
      }
    };

    const unsub = subscribeAdminFeedback(
      (items) => {
        if (initialized) {
          items.forEach((item) => {
            const prev = prevSigMap.get(item.id);
            if (!prev && item.status === 'new') {
              fireAdminAlert(
                `নতুন টিকেট #${item.ticketId}: ${item.subject}`,
                `${item.senderName}: ${item.message.slice(0, 90)}`,
                `ticket_${item.id}`,
              );
            } else if (
              prev &&
              item.replyCount > prev.replyCount &&
              item.lastReplyBy === 'user'
            ) {
              fireAdminAlert(
                `টিকেট #${item.ticketId}-এ নতুন ইউজার রিপ্লাই!`,
                `${item.senderName} (${item.subject})`,
                `reply_${item.id}_${item.replyCount}`,
              );
              if (repliesByTicketRef.current[item.id]) {
                void loadTicketReplies(item.id);
              }
            }
          });
        }
        prevSigMap.clear();
        items.forEach((item) => {
          prevSigMap.set(item.id, {
            status: item.status,
            replyCount: item.replyCount,
            lastReplyBy: item.lastReplyBy,
          });
        });
        initialized = true;
        setAdminFeedback(items);
        setAdminFeedbackLoading(false);
      },
      () => {
        setAdminFeedbackLoading(false);
      },
    );

    const unsubReports = subscribeAdminMistakeReports(
      (reports) => {
        setAdminMistakeReports(reports);
        setAdminMistakeReportsLoading(false);
      },
      () => {
        setAdminMistakeReportsLoading(false);
      },
    );

    return () => {
      unsub();
      unsubReports();
    };
  }, [authReady, isAdmin, loadTicketReplies, showToast]);

  // Auto-publish due contest results, merit lists & certificate verification docs while admin is online
  useEffect(() => {
    if (!authReady || !isAdmin || !user) return;
    let active = true;
    const checkDue = async () => {
      try {
        const titles = await autoPublishDueContestsIfAdmin();
        if (active && titles.length > 0) {
          showToast(
            `“${titles[0]}”${titles.length > 1 ? ` ও আরও ${titles.length - 1}টি` : ''} — ফলাফল, মেধাতালিকা ও সনদপত্র স্বয়ংক্রিয়ভাবে প্রকাশিত হয়েছে!`,
          );
        }
      } catch {
        // Non-fatal background check
      }
    };
    const initial = window.setTimeout(() => void checkDue(), 2500);
    const timer = window.setInterval(() => void checkDue(), 45_000);
    return () => {
      active = false;
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [authReady, isAdmin, user, showToast]);

  const loadAdminMistakeReports = useCallback(async () => {
    if (!isAdmin) return;
    setAdminMistakeReportsLoading(true);
    try {
      const items = await fetchAdminMistakeReports();
      setAdminMistakeReports(items);
    } catch {
      showToast('রিপোর্ট লোড করা যায়নি');
    } finally {
      setAdminMistakeReportsLoading(false);
    }
  }, [isAdmin, showToast]);

  const handleSubmitMistakeReport = useCallback(
    async (input: {
      target: ReportMistakeTarget;
      mistakeType: MistakeReportType;
      comment: string;
    }) => {
      if (!user) throw new Error('রিপোর্ট জমা দিতে লগইন করুন।');
      const created = await submitMistakeReport(
        user,
        {
          questionId: input.target.questionId,
          questionCat: input.target.questionCat,
          questionText: input.target.questionText,
          questionRef: input.target.questionRef,
          mistakeType: input.mistakeType,
          comment: input.comment,
          source: input.target.source,
        },
        userUsername || undefined,
      );
      if (isAdmin) {
        setAdminMistakeReports((prev) => [
          created,
          ...prev.filter((r) => r.id !== created.id),
        ]);
      }
      showToast('ভুলের রিপোর্ট জমা হয়েছে');
    },
    [user, userUsername, isAdmin, showToast],
  );

  const handleUpdateMistakeReportStatus = useCallback(
    async (
      report: MistakeReport,
      status: MistakeReportStatus,
      adminNote?: string,
    ) => {
      if (!user) return;
      await updateMistakeReportStatusAdmin(user, report, status, adminNote);
      setAdminMistakeReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? {
                ...r,
                status,
                adminNote: typeof adminNote === 'string' ? adminNote.trim() : r.adminNote,
                resolvedAtMs: status === 'resolved' ? Date.now() : undefined,
              }
            : r,
        ),
      );
      showToast(
        status === 'resolved'
          ? 'রিপোর্ট সমাধান হিসেবে চিহ্নিত হয়েছে'
          : 'রিপোর্ট পুনরায় খোলা হয়েছে',
      );
    },
    [user, showToast],
  );

  const handleJumpToReportedQuestion = useCallback(
    (report: MistakeReport) => {
      const targetQ =
        dbRef.current.questions.find((q) => q.id === report.questionId) ||
        dbRef.current.questions.find(
          (q) =>
            normText(q.q) === normText(report.questionText) &&
            (!report.questionCat || normText(q.cat) === normText(report.questionCat)),
        ) ||
        dbRef.current.questions.find(
          (q) => normText(q.q) === normText(report.questionText),
        );

      if (!targetQ) {
        showToast('এই প্রশ্নটি বর্তমান প্রশ্নব্যাংকে খুঁজে পাওয়া যায়নি (হয়তো মুছে ফেলা হয়েছে)');
        return;
      }

      setLibCat(targetQ.cat);
      setLibQ('');
      setTab('lib');
      setHighlightQuestionRequest({ questionId: targetQ.id, nonce: Date.now() });
      showToast('প্রশ্নব্যাংকে প্রশ্নটি হাইলাইট করা হয়েছে');
    },
    [showToast],
  );

  const markNotifKeysSeen = useCallback((keysToAdd: string[]) => {
    if (!keysToAdd.length) return;
    setSeenNotifKeys((prev) => {
      const merged = Array.from(new Set([...prev, ...keysToAdd])).slice(-200);
      try {
        localStorage.setItem(ADMIN_SEEN_NOTIFS_KEY, JSON.stringify(merged));
      } catch {
        // ignore
      }
      return merged;
    });
  }, []);

  // Clear #admin URL hash if accessed by anyone who is not the verified owner
  useEffect(() => {
    if (authReady && !isAdmin && window.location.hash === '#admin') {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search,
      );
      setTab((prev) => (prev === 'up' ? 'lib' : prev));
    }
  }, [authReady, isAdmin]);

  const openLoginModal = (mode: LoginMode = 'login') => {
    setLoginMode(mode);
    setAuthError('');
    setAuthNotice('');
    setLoginModalOpen(true);
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const signed = await signInWithGoogle();
      setLoginModalOpen(false);
      showToast(
        `স্বাগতম, ${signed.displayName || signed.email || 'User'}!`,
      );
    } catch (err) {
      const msg = formatAuthError(err);
      if (!msg) return;
      setAuthError(msg);
      showToast(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const signed = await signInWithEmail(email, password);
      setLoginModalOpen(false);
      showToast(
        `স্বাগতম, ${sanitizePublicDisplayName(signed.displayName || signed.email, 'User')}!`,
      );
    } catch (err) {
      const msg = formatAuthError(err);
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailSignUp = async (
    email: string,
    password: string,
    displayName: string,
    username?: string,
  ) => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const { claimedUsername } = await signUpWithEmail(email, password, displayName, username);
      if (claimedUsername) {
        setUserUsername(claimedUsername);
        userUsernameRef.current = claimedUsername;
      }
      setLoginModalOpen(false);
      setTab('profile');
      showToast(
        claimedUsername
          ? `স্বাগতম! আপনার @${claimedUsername} একাউন্ট তৈরি ও সিঙ্ক সম্পন্ন হয়েছে।`
          : 'স্বাগতম! আপনার নতুন একাউন্ট তৈরি ও সিঙ্ক সম্পন্ন হয়েছে।',
      );
    } catch (err) {
      const msg = formatAuthError(err);
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePasswordReset = async (email: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      await sendPasswordReset(email);
      setAuthNotice(
        `${email}-এ রিসেট লিংক পাঠানো হয়েছে। নিজের ফোনে মেইলটি খুলে সর্বশেষ লিংকটিতে ক্লিক করুন—অথবা লিংকটি কপি করে নিচের "এখানে পেস্ট করে পাসওয়ার্ড সেট করুন" অপশন দিয়ে সরাসরি পাসওয়ার্ড বদলান।`,
      );
      return true;
    } catch (err) {
      const msg = formatAuthError(err);
      setAuthError(msg);
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const handleApplyResetCode = async (
    linkOrCode: string,
    newPassword: string,
  ): Promise<void> => {
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const resolvedEmail = await applyPasswordResetFromInput(linkOrCode, newPassword);
      setAuthNotice(
        `${resolvedEmail}-এর পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন।`,
      );
      showToast('পাসওয়ার্ড পরিবর্তন হয়েছে! এখন লগইন করুন।');
    } catch (err) {
      const msg = formatAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSendResetDirect = async (email: string) => {
    try {
      await sendPasswordReset(email);
      showToast('পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে');
    } catch (err) {
      const msg = formatAuthError(err);
      showToast(msg);
      throw new Error(msg);
    }
  };

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail();
      showToast('ভেরিফিকেশন লিংক আবার পাঠানো হয়েছে।');
    } catch (err) {
      showToast(formatAuthError(err));
    }
  };

  const handleRefreshVerification = async () => {
    try {
      const refreshed = await refreshCurrentUser();
      if (refreshed) {
        setUser(refreshed);
        setAuthVersion((v) => v + 1);
        if (refreshed.emailVerified) {
          await upsertUserProfile(refreshed);
          const [privateData, sessions] = await Promise.all([
            fetchUserPrivateData(refreshed.uid).catch(() => null),
            fetchCloudSessions(refreshed.uid),
          ]);
          let resolvedUsername = privateData?.username || '';
          const loadedArchived = privateData?.archivedStats;
          const pendingHandle = consumePendingUsername(refreshed.uid);
          if (pendingHandle && !resolvedUsername) {
            try {
              resolvedUsername = await claimUsername(
                refreshed,
                pendingHandle,
                undefined,
                sessions.length > 0 || loadedArchived
                  ? computeUserStats(sessions, loadedArchived)
                  : undefined,
              );
            } catch {
              showToast(
                `আগে চাওয়া @${pendingHandle} নেওয়া হয়ে গেছে — প্রোফাইল থেকে নতুন ইউজারনেম সেট করুন।`,
              );
            }
          }
          setUserUsername(resolvedUsername);
          userUsernameRef.current = resolvedUsername;
          setCloudArchivedStats(loadedArchived);
          cloudArchivedStatsRef.current = loadedArchived;
          setCloudHistory(sessions);
          if (sessions.length > 0 || loadedArchived) {
            void syncUserLeaderboard(
              sessions,
              refreshed,
              undefined,
              resolvedUsername || undefined,
              loadedArchived,
            );
          }
          showToast('ইমেইল ভেরিফাই সম্পন্ন হয়েছে!');
        } else {
          showToast('এখনও ভেরিফাই হয়নি। ইমেইলের লিংকে ক্লিক করে আবার চেষ্টা করুন।');
        }
      }
    } catch (err) {
      showToast(formatAuthError(err));
    }
  };

  const handleUpdateDisplayName = async (newName: string) => {
    const active = userRef.current;
    if (!active) return;
    try {
      const safeName = await updateUserDisplayName(active, newName);
      const refreshed = await refreshCurrentUser();
      if (refreshed) setUser(refreshed);
      setAuthVersion((v) => v + 1);
      await syncUserLeaderboard(cloudHistory, refreshed || active, safeName);
      showToast('নাম আপডেট হয়েছে');
    } catch (err) {
      showToast(formatAuthError(err));
    }
  };

  const handleClaimUsername = async (rawUsername: string) => {
    const active = userRef.current;
    if (!active) return;
    const computed = computeUserStats(cloudHistory, cloudArchivedStatsRef.current);
    const claimed = await claimUsername(
      active,
      rawUsername,
      userUsernameRef.current || undefined,
      {
        xp: computed.xp,
        streak: computed.streak,
        accuracy: computed.accuracy,
        sessionsCount: computed.sessionsCount,
        correctTotal: computed.correctTotal,
        weeklyXp: computed.weeklyXp,
        weeklyKey: computed.weeklyKey,
      },
    );
    setUserUsername(claimed);
    userUsernameRef.current = claimed;
    void refreshLeaderboard();
    showToast(`ইউজারনেম @${claimed} সেট হয়েছে!`);
  };

  const handleUnlockAdminPanel = async (password: string) => {
    try {
      await verifyAdminPassword(password);
      setAdminPanelUnlocked(true);
      showToast('Admin প্যানেল আনলক হয়েছে');
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  const handleSetupAdminPassword = async (newPassword: string) => {
    try {
      await setAdminPasswordForGoogleUser(newPassword);
      setAdminPanelUnlocked(true);
      setAuthVersion((v) => v + 1);
      showToast('Admin পাসওয়ার্ড সেট ও প্যানেল আনলক হয়েছে');
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  const handleResetAdminWithGoogle = async (newPassword: string) => {
    try {
      await changePasswordWithGoogleReauth(newPassword);
      setAdminPanelUnlocked(true);
      setAuthVersion((v) => v + 1);
      showToast('নতুন Admin পাসওয়ার্ড সেট ও প্যানেল আনলক হয়েছে!');
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) throw new Error(msg);
      throw new Error('');
    }
  };

  const handleProfilePasswordWithGoogle = async (newPassword: string) => {
    try {
      await changePasswordWithGoogleReauth(newPassword);
      setAuthVersion((v) => v + 1);
      showToast('পাসওয়ার্ড সফলভাবে আপডেট হয়েছে!');
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) throw new Error(msg);
      throw new Error('');
    }
  };

  const handleProfilePasswordWithCurrent = async (
    currentPassword: string,
    newPassword: string,
  ) => {
    try {
      await changePasswordWithCurrent(currentPassword, newPassword);
      showToast('পাসওয়ার্ড সফলভাবে আপডেট হয়েছে!');
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      clearSheetsAccessToken();
      setUserUsername('');
      setAppPasswordDismissed(false);
      setAutoOpenPasswordForm(false);
      setAdminPanelUnlocked(false);
      setSheetsMeta(null);
      setSheetsError('');
      setSheetAddFeedback(null);
      setCloudHistory([]);
      setCloudArchivedStats(undefined);
      cloudArchivedStatsRef.current = undefined;
      setMyFeedback([]);
      setAdminFeedback([]);
      setTab('lib');
      if (window.location.hash === '#admin') {
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search,
        );
      }
      showToast('লগআউট হয়েছে');
    } catch {
      showToast('লগআউট করা যায়নি');
    }
  };

  // Warn before tab close during live session
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (sessionRef.current?.live) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // ---------- Google Sheet Sync (Single Source of Truth) ----------
  const runSync = useCallback(
    async (silent = false, forceBypassHold = false) => {
      const current = dbRef.current;
      const url = current.sync.url;
      if (!url || syncingRef.current) return;

      if (
        !forceBypassHold &&
        current.questions.length > 0 &&
        current.sync.holdUntil > Date.now()
      ) {
        if (!silent) {
          setConfirmState({
            message:
              'এইমাত্র web থেকে sheet-এ পাঠানো হয়েছে। Google-এর published CSV হালনাগাদ হতে কয়েক মিনিট লাগে। এখন sync করলে আপনার বদল ফিরে যেতে পারে। তবুও sync করবেন?',
            confirmLabel: 'তবুও sync করুন',
            onConfirm: () => {
              void runSync(false, true);
            },
          });
        }
        return;
      }

      syncingRef.current = true;
      setSyncing(true);
      try {
        const result = await fetchQuestionsFromSheet(url, current.questions);
        persistDB((prev) => ({
          ...prev,
          questions: result.questions,
          sync: {
            ...prev.sync,
            last: Date.now(),
            msg: result.msg,
          },
        }));
        const pack = saveOfflineQuestionPack(result.questions);
        if (pack) setOfflinePackCount(pack.count);
        if (!silent) {
          showToast(`সিঙ্ক সম্পন্ন: মোট ${result.questions.length}টি প্রশ্ন`);
        }
      } catch (err) {
        const reason =
          err instanceof Error ? err.message : 'network সমস্যা';
        persistDB((prev) => ({
          ...prev,
          sync: {
            ...prev.sync,
            msg: `er|Sync হয়নি: ${reason}। Google Sheet থেকে data না আসা পর্যন্ত প্রশ্ন দেখানো সম্ভব হচ্ছে না।`,
          },
        }));
        if (!silent) {
          showToast('Sync হয়নি');
        }
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [persistDB, showToast],
  );

  // Initial Google Sheet sync + periodic refresh
  useEffect(() => {
    if (dbRef.current.sync.url) {
      void runSync(true);
    }

    const maybeRefresh = () => {
      if (
        !document.hidden &&
        dbRef.current.sync.url &&
        Date.now() - dbRef.current.sync.last > 300000
      ) {
        void runSync(true);
      }
    };

    document.addEventListener('visibilitychange', maybeRefresh);
    const intervalId = window.setInterval(maybeRefresh, 60000);
    return () => {
      document.removeEventListener('visibilitychange', maybeRefresh);
      window.clearInterval(intervalId);
    };
  }, [runSync]);

  // ---------- Apps Script Queue Flush ----------
  const flushQueue = useCallback(async (): Promise<boolean> => {
    if (flushingRef.current) return flushingRef.current;

    const promise = (async () => {
      const { script, token } = dbRef.current.sync;
      if (!script || !token) return true;
      try {
        while (dbRef.current.sync.queue.length > 0) {
          const ops = dbRef.current.sync.queue.slice(0, 40);
          await callAppsScript(script, token, ops);
          persistDB((prev) => ({
            ...prev,
            sync: {
              ...prev.sync,
              queue: prev.sync.queue.slice(ops.length),
              holdUntil: Date.now() + 6 * 60000,
              pushErr: '',
            },
          }));
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'network সমস্যা';
        persistDB((prev) => ({
          ...prev,
          sync: {
            ...prev.sync,
            pushErr: msg,
          },
        }));
        return false;
      } finally {
        flushingRef.current = null;
      }
    })();

    flushingRef.current = promise;
    return promise;
  }, [persistDB]);

  const enqueueOp = useCallback(
    (op: SyncOp) => {
      if (op.t === 'del') return;
      const { script, token } = dbRef.current.sync;
      if (!script || !token) {
        showToast(
          'Apps Script সংযোগ নেই: পরিবর্তনটি শুধু এই browser-এ থাকবে।',
        );
        return;
      }
      persistDB((prev) => ({
        ...prev,
        sync: {
          ...prev.sync,
          queue: [...prev.sync.queue, op],
        },
      }));
    },
    [persistDB, showToast],
  );

  const pushNow = useCallback(async () => {
    const { script, queue } = dbRef.current.sync;
    if (!script || !queue.length) return;
    const ok = await flushQueue();
    showToast(ok ? 'Sheet-এও update হয়েছে' : 'Sheet-এ যায়নি, পরে আবার চেষ্টা হবে');
  }, [flushQueue, showToast]);

  // ---------- Exam Engine ----------
  const finishSession = useCallback(
    (auto = false) => {
      const cur = sessionRef.current;
      if (!cur || cur.done) return;

      const unanswered = cur.pick.filter((x) => x < 0).length;
      if (!auto && unanswered > 0) {
        setConfirmState({
          message: `${unanswered}টি প্রশ্নের উত্তর দেওয়া হয়নি। তবুও শেষ করবেন?`,
          confirmLabel: 'শেষ করুন · Finish',
          onConfirm: () => finishSession(true),
        });
        return;
      }

      const secs = Math.floor((Date.now() - cur.start) / 1000);
      let c = 0;
      let w = 0;
      let s = 0;
      const cm: Record<string, [number, number]> = {};

      cur.qs.forEach((q, idx) => {
        const p = cur.pick[idx];
        cm[q.cat] = cm[q.cat] || [0, 0];
        cm[q.cat][1]++;
        if (p < 0) s++;
        else if (p === q.ans) {
          c++;
          cm[q.cat][0]++;
        } else w++;
      });

      const score = c - w * cur.neg;
      const finished: ActiveSession = {
        ...cur,
        live: false,
        done: true,
        secs,
        c,
        w,
        s,
        cm,
        score,
        max: cur.qs.length,
      };
      setSession(finished);

      const finishedReadyId = activeReadyTestIdRef.current;
      if (finishedReadyId) {
        activeReadyTestIdRef.current = null;
        setReadyCompletions(
          saveReadyTestCompletion(finishedReadyId, {
            score,
            max: cur.qs.length,
            correct: c,
            completedAt: Date.now(),
          }),
        );
        showToast(
          `রেডি মডেল টেস্ট সম্পন্ন! স্কোর: ${formatScoreBn(score)} / ${toBanglaDigits(cur.qs.length)}`,
        );
      }

      // Update Smart Mistake Notebook (Spaced Repetition 3/7/14d) & Daily Question Goal automatically
      const wrongIds: string[] = [];
      const correctIds: string[] = [];
      cur.qs.forEach((q, idx) => {
        const p = cur.pick[idx];
        if (p < 0) return;
        if (p !== q.ans) wrongIds.push(q.id);
        else correctIds.push(q.id);
      });
      const prevMistakeSet = new Set(mistakeIdsRef.current);
      if (wrongIds.length > 0 || correctIds.some((id) => prevMistakeSet.has(id))) {
        const srsRes = applyMistakeSrsSession(
          mistakeIdsRef.current,
          mistakeSrsRef.current,
          wrongIds,
          correctIds,
        );
        mistakeIdsRef.current = srsRes.nextIds;
        mistakeSrsRef.current = srsRes.nextSrs;
        setMistakeIds(srsRes.nextIds);
        setMistakeSrs(srsRes.nextSrs);
        if (srsRes.masteredCount > 0 || srsRes.scheduledCount > 0) {
          const parts: string[] = [];
          if (srsRes.scheduledCount > 0) {
            parts.push(`${srsRes.scheduledCount}টি পরবর্তী সূচিতে (৩/৭/১৪ দিন)`);
          }
          if (srsRes.masteredCount > 0) {
            parts.push(`${srsRes.masteredCount}টি আয়ত্ত হয়েছে`);
          }
          showToast(`স্মার্ট রিভিশন আপডেট: ${parts.join(', ')}`);
        }
      }
      const answeredTotal = c + w;
      if (answeredTotal > 0) {
        setTodayQuestionCount(addTodayQuestionCount(answeredTotal));
      }
      const pct = cur.qs.length ? Math.round((c / cur.qs.length) * 100) : 0;
      triggerHaptic(pct >= 80 ? 'ok' : 'tap');

      const entry: HistoryEntry = {
        d: Date.now(),
        mode: cur.exam ? 'exam' : 'practice',
        total: cur.qs.length,
        c,
        w,
        s,
        score,
        neg: cur.neg,
        secs,
        cm,
      };
      const activeUser = userRef.current;
      const liveRoom = activeRoomRef.current;
      if (
        activeUser &&
        liveRoom &&
        activeExamRoomIdRef.current === liveRoom.id &&
        cur.exam &&
        cur.qs.length === liveRoom.questionCount
      ) {
        activeExamRoomIdRef.current = null;
        void submitChallengePlayerResult({
          room: liveRoom,
          user: activeUser,
          username: userUsernameRef.current || undefined,
          score,
          correct: c,
          wrong: w,
          skipped: s,
          secsTaken: secs,
        }).catch(() => {
          showToast('লাইভ স্কোরকার্ডে ফলাফল সেভ করা যায়নি।');
        });
      }
      if (activeUser) {
        setCloudHistory((prev) => {
          const nextList = [entry, ...prev].slice(0, 100);
          void syncUserLeaderboard(nextList, activeUser);
          return nextList;
        });
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const q = enqueueOfflineSession(entry);
          setOfflineQueueCount(q.length);
          showToast('অফলাইনে সংরক্ষিত হয়েছে — অনলাইন হলে সিঙ্ক হবে।');
        } else {
          void saveCloudSession(activeUser.uid, entry)
            .then((savedId) => {
              setCloudHistory((prev) =>
                prev.map((item) =>
                  item.d === entry.d && !item.id ? { ...item, id: savedId } : item,
                ),
              );
            })
            .catch(() => {
              const q = enqueueOfflineSession(entry);
              setOfflineQueueCount(q.length);
              showToast('অফলাইন কিউতে রাখা হয়েছে — ইন্টারনেট এলে ক্লাউডে সেভ হবে।');
            });
        }
      } else {
        persistDB((prev) => ({
          ...prev,
          history: [entry, ...prev.history].slice(0, 100),
        }));
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [persistDB, showToast, syncUserLeaderboard],
  );

  // Live exam countdown timer
  useEffect(() => {
    if (!session || !session.live || !session.exam) return;
    const updateTick = () => {
      const rem = Math.max(
        0,
        session.total - Math.floor((Date.now() - session.start) / 1000),
      );
      setTimeLeft(rem);
      if (rem <= 0) {
        showToast('সময় শেষ! ফলাফল তৈরি হচ্ছে।');
        finishSession(true);
      }
    };
    updateTick();
    const id = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(id);
  }, [session?.live, session?.exam, session?.start, session?.total, finishSession, showToast]);

  const startSession = useCallback(
    (customPool?: Question[], overrideSetup?: ExamSetup) => {
      activeReadyTestIdRef.current = null;
      const cfg = overrideSetup || setup;
      const selectedSet = new Set(cfg.cats);
      let pool = customPool
        ? customPool.slice()
        : dbRef.current.questions.filter((q) => selectedSet.has(q.cat));
      if (!pool.length) return;

      // Always shuffle both question order and option + answer sequences in every session
      pool = shuffleArray(pool);
      const n = parseInt(cfg.n, 10);
      if (n > 0 && !customPool) {
        pool = pool.slice(0, n);
      }

      const qs = pool.map((q) => shuffleQuestionOptions(q));

      const isExam = cfg.mode === 'exam';
      const parsedMin = parseInt(cfg.min, 10);
      const totalSecs = isExam ? (parsedMin > 0 ? parsedMin : qs.length) * 60 : 0;
      const parsedNeg = parseFloat(cfg.neg);

      setSession({
        live: true,
        done: false,
        exam: isExam,
        qs,
        pick: qs.map(() => -1),
        flagged: qs.map(() => false),
        i: 0,
        showExp: false,
        neg: isExam && Number.isFinite(parsedNeg) && parsedNeg >= 0 ? parsedNeg : 0,
        total: totalSecs,
        start: Date.now(),
        secs: 0,
        c: 0,
        w: 0,
        s: 0,
        score: 0,
        max: qs.length,
        cm: {},
      });
      setTimeLeft(totalSecs);
      setTab('exam');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setup],
  );

  const handleQuickStart = (mode: 'practice' | 'exam') => {
    const allCats = Object.keys(countCategories(db.questions));
    const quickCfg: ExamSetup = {
      cats: allCats,
      mode,
      n: mode === 'exam' ? '25' : '',
      min: mode === 'exam' ? '25' : '',
      neg: '0.5',
      shuf: true,
      sopt: true,
    };
    setSetup(quickCfg);
    startSession(undefined, quickCfg);
  };

  const handlePickOption = useCallback((optionIdx: number) => {
    setSession((prev) => {
      if (!prev || prev.done) return prev;
      const nextPick = prev.pick.slice();
      nextPick[prev.i] = optionIdx;
      const q = prev.qs[prev.i];
      if (!prev.exam && optionIdx >= 0 && q) {
        triggerHaptic(optionIdx === q.ans ? 'ok' : 'bad');
      } else {
        triggerHaptic('tap');
      }
      const liveRoom = activeRoomRef.current;
      const activeUser = userRef.current;
      if (
        liveRoom &&
        activeUser &&
        activeExamRoomIdRef.current === liveRoom.id &&
        prev.exam &&
        prev.qs.length === liveRoom.questionCount
      ) {
        const answeredCount = nextPick.filter((x) => x >= 0).length;
        const secsTaken = Math.floor((Date.now() - prev.start) / 1000);
        const role: 'creator' | 'opponent' =
          liveRoom.creatorUid === activeUser.uid ? 'creator' : 'opponent';
        void updateChallengePlayerProgress(
          liveRoom.id,
          activeUser,
          userUsernameRef.current || undefined,
          answeredCount,
          secsTaken,
          role,
        );
      }
      return { ...prev, pick: nextPick, showExp: false };
    });
  }, []);

  const handleToggleFlag = useCallback(() => {
    setSession((prev) => {
      if (!prev || prev.done) return prev;
      const nextFlagged = prev.flagged.slice();
      nextFlagged[prev.i] = !nextFlagged[prev.i];
      return { ...prev, flagged: nextFlagged };
    });
  }, []);

  const handleNavigateQuestion = useCallback((index: number) => {
    setSession((prev) => {
      if (!prev || prev.done) return prev;
      const clamped = Math.min(prev.qs.length - 1, Math.max(0, index));
      return { ...prev, i: clamped, showExp: false };
    });
  }, []);

  // Keyboard shortcuts during live exam/practice
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const cur = sessionRef.current;
      if (!cur || !cur.live || tab !== 'exam') return;
      if (e.ctrlKey || e.metaKey || e.altKey || confirmState) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const q = cur.qs[cur.i];
      if (!q) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNavigateQuestion(cur.i + 1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleNavigateQuestion(cur.i - 1);
        return;
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleToggleFlag();
        return;
      }

      let optIdx = -1;
      if (/^[a-fA-F]$/.test(e.key)) {
        optIdx = e.key.toUpperCase().charCodeAt(0) - 65;
      } else if (/^[1-6]$/.test(e.key)) {
        optIdx = Number(e.key) - 1;
      }

      if (optIdx >= 0 && optIdx < q.opts.length) {
        if (!cur.exam && cur.pick[cur.i] >= 0) return;
        e.preventDefault();
        handlePickOption(optIdx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, confirmState, handleNavigateQuestion, handlePickOption, handleToggleFlag]);

  // ---------- Tab Switch with Unsaved Guard ----------
  const goTab = (next: TabId) => {
    const safeNext: TabId = next === 'up' && !isAdmin ? 'lib' : next;

    if (session?.live && safeNext !== 'exam') {
      setConfirmState({
        message: 'চলমান পরীক্ষা থেকে বের হলে অগ্রগতি হারাবে। বের হবেন?',
        confirmLabel: 'বের হবো',
        destructive: true,
        onConfirm: () => {
          setSession(null);
          setTab(safeNext);
          if (safeNext === 'rank' || safeNext === 'profile') {
            void refreshLeaderboard();
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      });
      return;
    }
    if (safeNext !== 'blog') {
      syncPostUrlParam(null);
    }
    setMistakeModalOpen(false);
    setTab(safeNext);
    if (safeNext === 'rank' || safeNext === 'profile') {
      void refreshLeaderboard();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ---------- Admin / Library Mutations ----------
  const downloadCsvBackup = () => {
    if (dbRef.current.questions.length) {
      downloadFile(
        `questions-${new Date().toISOString().slice(0, 10)}.csv`,
        questionsToCsv(dbRef.current.questions),
        'text/csv',
      );
    }
  };

  const handleBackup = () => {
    downloadFile(
      `mcq-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ questions: dbRef.current.questions, history: dbRef.current.history }),
      'application/json',
    );
    showToast('Backup ফাইল ডাউনলোড হয়েছে');
  };

  const handleRestore = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.questions)) throw new Error('Invalid');
      setConfirmState({
        message: `Backup-এ ${parsed.questions.length}টি প্রশ্ন আছে। বর্তমান তথ্যের সাথে merge করবেন? (duplicate বাদ দেওয়া হবে)`,
        confirmLabel: 'Merge করুন',
        onConfirm: () => {
          const seen = new Set(
            dbRef.current.questions.map((q) => normText(q.cat + '|' + q.q)),
          );
          const added: Question[] = [];
          parsed.questions.forEach((q: Question) => {
            if (q && q.q && Array.isArray(q.opts)) {
              const key = normText(q.cat + '|' + q.q);
              if (!seen.has(key)) {
                seen.add(key);
                added.push({ ...q, id: uid() });
              }
            }
          });
          persistDB((prev) => ({
            ...prev,
            questions: [...prev.questions, ...added],
            history: [
              ...prev.history,
              ...(Array.isArray(parsed.history) ? parsed.history : []),
            ].slice(0, 100),
          }));
          showToast(`${added.length}টি প্রশ্ন যোগ হয়েছে`);
        },
      });
    } catch {
      showToast('Backup ফাইলটি সঠিক নয়।');
    }
  };

  const handleSaveEdit = async (id: string, updated: Question) => {
    const old = dbRef.current.questions.find((x) => x.id === id);
    if (!old) return;
    persistDB((prev) => ({
      ...prev,
      questions: prev.questions.map((x) => (x.id === id ? updated : x)),
    }));

    // Direct Google Sheets update via REST API v4 (no Apps Script required)
    const spreadsheetId = extractSpreadsheetId(editSheetUrl);
    const token = getSheetsAccessToken();
    if (spreadsheetId && token) {
      try {
        const res = await updateQuestionInGoogleSheet(
          spreadsheetId,
          token,
          old,
          updated,
          sheetsMeta,
        );
        if (res.success) {
          showToast('প্রশ্ন অ্যাপ ও Google Sheet-এ সফলভাবে আপডেট হয়েছে');
          return;
        }
      } catch (err) {
        console.warn('Direct Google Sheet update failed:', err);
        showToast('প্রশ্ন অ্যাপে আপডেট হয়েছে, কিন্তু Sheet-এ সিঙ্ক করা যায়নি');
      }
    } else if (spreadsheetId && !token && isAdmin) {
      showToast('প্রশ্ন অ্যাপে সেভ হয়েছে। Sheet-এ সরাসরি পাঠাতে কানেক্ট করুন।');
    }

    if (dbRef.current.sync.script) {
      enqueueOp({ t: 'update', key: { cat: old.cat, q: old.q }, row: rowOf(updated) });
      void pushNow();
    }
    showToast('প্রশ্ন আপডেট হয়েছে');
  };

  const handleDeleteQuestion = (id: string) => {
    const q = dbRef.current.questions.find((x) => x.id === id);
    if (!q) return;
    setConfirmState({
      message: 'এই প্রশ্নটি মুছে ফেলবেন?',
      confirmLabel: 'মুছুন',
      destructive: true,
      onConfirm: async () => {
        persistDB((prev) => ({
          ...prev,
          questions: prev.questions.filter((x) => x.id !== id),
        }));

        const spreadsheetId = extractSpreadsheetId(editSheetUrl);
        const token = getSheetsAccessToken();
        if (spreadsheetId && token) {
          try {
            await deleteQuestionFromGoogleSheet(spreadsheetId, token, q, sheetsMeta);
          } catch (err) {
            console.warn('Failed to clear row from Google Sheet:', err);
          }
        }
        showToast('প্রশ্ন মুছে ফেলা হয়েছে');
      },
    });
  };

  const handleDeleteCategory = (catName: string) => {
    const matching = dbRef.current.questions.filter((q) => q.cat === catName);
    setConfirmState({
      message: `"${catName}" বিষয়ের ${matching.length}টি প্রশ্ন মুছে ফেলবেন?`,
      confirmLabel: 'মুছুন',
      destructive: true,
      onConfirm: () => {
        persistDB((prev) => ({
          ...prev,
          questions: prev.questions.filter((q) => q.cat !== catName),
        }));
        setLibCat('');
        showToast(`"${catName}" মুছে ফেলা হয়েছে`);
      },
    });
  };

  const handleAutoFixAll = () => {
    let fixed = 0;
    const ops: SyncOp[] = [];
    const snapshot = dbRef.current.questions;
    const next = snapshot.map((q) => {
      if (q.cat !== 'Uncategorized') return q;
      const guessed = autoCategorize(q, snapshot);
      if (guessed === 'Uncategorized') return q;
      fixed++;
      const updated: Question = { ...q, cat: guessed, auto: true };
      ops.push({ t: 'update', key: { cat: 'Uncategorized', q: q.q }, row: rowOf(updated) });
      return updated;
    });
    if (fixed) {
      persistDB((prev) => ({ ...prev, questions: next }));
      if (ops.length && dbRef.current.sync.script) {
        ops.forEach(enqueueOp);
        void pushNow();
      }
      showToast(`${fixed}টি প্রশ্নের category ঠিক হয়েছে`);
    } else {
      showToast('বোঝা যায়নি, অনুগ্রহ করে নিজে দিন');
    }
  };

  const handleEditSheetUrlChange = (nextUrl: string) => {
    setEditSheetUrl(nextUrl);
    setSheetsError('');
    try {
      localStorage.setItem(EDIT_SHEET_URL_KEY, nextUrl);
    } catch {
      // ignore
    }
  };

  const handleConnectSheets = async (rawInput: string) => {
    if (!isAdmin) return;
    const spreadsheetId = extractSpreadsheetId(rawInput);
    if (!spreadsheetId) {
      setSheetsError(
        rawInput.includes('/d/e/')
          ? 'এটি শুধু পড়ার (published) লিংক। Google Sheet-এর সাধারণ /edit লিংক দিন।'
          : 'সঠিক Google Sheet URL বা Spreadsheet ID দিন।',
      );
      return;
    }

    const normalizedUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    setSheetsConnecting(true);
    setSheetsError('');
    try {
      const accessToken = await connectGoogleSheetsAdmin();
      const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
      setSheetsMeta(meta);
      setEditSheetUrl(normalizedUrl);
      try {
        localStorage.setItem(EDIT_SHEET_URL_KEY, normalizedUrl);
      } catch {
        // ignore
      }
      if (userRef.current) {
        void saveAdminConfig(
          userRef.current.uid,
          dbRef.current.sync.url,
          dbRef.current.sync.mirror,
          normalizedUrl,
        ).catch(() => {
          // Non-fatal: still connected for this session
        });
      }
      showToast(`Google Sheet সংযুক্ত হয়েছে: ${meta.title} (${meta.sheetTitle})`);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') return;
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'AUTH_EXPIRED') {
        clearSheetsAccessToken();
        setSheetsMeta(null);
        setSheetsError('সেশনের মেয়াদ শেষ হয়েছে। আবার সংযুক্ত করুন।');
      } else if (msg === 'PERMISSION_DENIED') {
        setSheetsError(
          'এই Google একাউন্টে এই Sheet-টি edit করার অনুমতি নেই। সঠিক মালিক একাউন্ট দিয়ে চেষ্টা করুন অথবা Sheet-টি edit access দিয়ে শেয়ার করুন।',
        );
      } else {
        setSheetsError(msg || 'Google Sheet সংযুক্ত করা যায়নি। আবার চেষ্টা করুন।');
      }
    } finally {
      setSheetsConnecting(false);
    }
  };

  const handleDisconnectSheets = () => {
    clearSheetsAccessToken();
    setSheetsMeta(null);
    setSheetsError('');
    showToast('Google Sheet সংযোগ বিচ্ছিন্ন হয়েছে');
  };

  const handleClearCloudQuestions = () => {
    if (!isAdmin || !staleCloudIds.length) return;
    const idsToDelete = staleCloudIds.slice();
    setConfirmState({
      message: `ক্লাউডে থাকা সব ${idsToDelete.length}টি প্রশ্ন স্থায়ীভাবে মুছে ফেলবেন? Google Sheet-এর কোনো প্রশ্ন মুছবে না।`,
      confirmLabel: 'হ্যাঁ, ক্লাউড থেকে মুছুন',
      destructive: true,
      onConfirm: () => {
        setCleaningCloud(true);
        void deleteCloudQuestionsBatch(idsToDelete)
          .then(() => {
            setStaleCloudIds([]);
            persistDB((prev) => ({
              ...prev,
              questions: prev.questions.filter((q) => q.src !== 'cloud'),
            }));
            showToast('ক্লাউড থেকে সব প্রশ্ন মুছে ফেলা হয়েছে ✓');
          })
          .catch(() => {
            showToast('ক্লাউড থেকে প্রশ্ন মুছতে সমস্যা হয়েছে।');
          })
          .finally(() => {
            setCleaningCloud(false);
          });
      },
    });
  };

  const promptAppendToGoogleSheet = (
    questionsToAppend: Question[],
    overrideMeta?: SheetMetadata,
    overrideToken?: string,
  ) => {
    const token = overrideToken || getSheetsAccessToken();
    const targetMeta = overrideMeta || sheetsMeta;
    if (!targetMeta || !token || !questionsToAppend.length) return;
    setConfirmState({
      message: `"${targetMeta.title}" (${targetMeta.sheetTitle} ট্যাব)-এ লাইভ duplicate যাচাই করে ${questionsToAppend.length}টি প্রশ্ন যোগ করবেন?`,
      confirmLabel: 'হ্যাঁ, যাচাই করে যোগ করুন',
      onConfirm: () => {
        setSheetsPushing(true);
        setSheetsError('');
        setSheetAddFeedback(null);
        void appendQuestionsToGoogleSheet(
          targetMeta.spreadsheetId,
          token,
          questionsToAppend,
          targetMeta,
        )
          .then((res) => {
            if (res.updatedRows === 0 && res.skippedDuplicates > 0) {
              const dupMsg = `বাতিল (Duplicate): ${
                res.skippedDuplicates === 1
                  ? 'এই প্রশ্নটি আগে থেকেই আপনার Google Sheet-এ আছে! পুনরায় যোগ করা হয়নি।'
                  : `সব ${res.skippedDuplicates}টি প্রশ্নই আগে থেকেই Google Sheet-এ আছে! কিছুই যোগ হয়নি।`
              }`;
              setSheetAddFeedback({ type: 'er', text: dupMsg });
              showToast('বাতিল: প্রশ্নটি আগে থেকেই Google Sheet-এ আছে!');
              return;
            }
            const hadExisting = dbRef.current.questions.length > 0;
            persistDB((prev) => {
              const nextQuestions = [...res.addedQuestions, ...prev.questions];
              return {
                ...prev,
                questions: nextQuestions,
                sync: {
                  ...prev.sync,
                  last: Date.now(),
                  msg: `ok|Sheet থেকে ${nextQuestions.length}টি প্রশ্ন লোড হয়েছে`,
                  holdUntil: prev.questions.length > 0 ? Date.now() + 3 * 60000 : 0,
                },
              };
            });
            if (!hadExisting && dbRef.current.sync.url) {
              void runSync(true, true);
            }
            const okText = `সফল: Google Sheet (${res.sheetTitle})-এ ${res.updatedRows}টি প্রশ্ন যোগ হয়েছে।${
              res.skippedDuplicates > 0
                ? ` (${res.skippedDuplicates}টি duplicate বাতিল করা হয়েছে।)`
                : ''
            }`;
            setSheetAddFeedback({ type: 'ok', text: okText });
            showToast(
              `Google Sheet-এ ${res.updatedRows}টি প্রশ্ন যোগ হয়েছে${
                res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates}টি duplicate বাদ)` : ''
              }`,
            );
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : '';
            if (msg === 'AUTH_EXPIRED') {
              clearSheetsAccessToken();
              setSheetsMeta(null);
              const text =
                'Google Sheet অনুমতির মেয়াদ শেষ হয়েছে — আবার "Google Sheet সংযুক্ত করুন" এ ক্লিক করুন।';
              setSheetsError(text);
              setSheetAddFeedback({ type: 'er', text });
              showToast('আবার Google Sheet সংযুক্ত করুন');
            } else if (msg === 'PERMISSION_DENIED') {
              const text =
                'এই Google Sheet-এ লেখার অনুমতি নেই। Sheet মালিক একাউন্ট দিয়ে আবার সংযুক্ত করুন।';
              setSheetsError(text);
              setSheetAddFeedback({ type: 'er', text });
              showToast(text);
            } else {
              const text = msg || 'Google Sheet-এ প্রশ্ন যোগ করা যায়নি।';
              setSheetsError(text);
              setSheetAddFeedback({ type: 'er', text });
              showToast(text);
            }
          })
          .finally(() => {
            setSheetsPushing(false);
          });
      },
    });
  };

  const connectAndPromptAppend = async (
    prepared: Question[],
    rawUrl: string,
  ) => {
    const spreadsheetId = extractSpreadsheetId(rawUrl);
    if (!spreadsheetId) return;
    const normalizedUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    setSheetsConnecting(true);
    setSheetsError('');
    setSheetAddFeedback(null);
    try {
      const accessToken = await connectGoogleSheetsAdmin();
      const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
      setSheetsMeta(meta);
      setEditSheetUrl(normalizedUrl);
      try {
        localStorage.setItem(EDIT_SHEET_URL_KEY, normalizedUrl);
      } catch {
        // ignore
      }
      if (userRef.current) {
        void saveAdminConfig(
          userRef.current.uid,
          dbRef.current.sync.url,
          dbRef.current.sync.mirror,
          normalizedUrl,
        ).catch(() => {
          // Non-fatal
        });
      }
      promptAppendToGoogleSheet(prepared, meta, accessToken);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') return;
      const msg = err instanceof Error ? err.message : 'Google Sheet সংযুক্ত করা যায়নি।';
      setSheetsError(msg);
      setSheetAddFeedback({ type: 'er', text: msg });
      showToast(msg);
    } finally {
      setSheetsConnecting(false);
    }
  };

  const handleAddQuestions = (newQuestions: Question[]): boolean => {
    if (!isAdmin || !newQuestions.length) return false;
    setSheetAddFeedback(null);
    const prepared: Question[] = newQuestions.map((q) => ({
      ...q,
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      src: 'sheet',
    }));
    // Direct Google Sheet append (always checks live duplicates & asks confirmation via ConfirmModal)
    if (sheetsMeta && getSheetsAccessToken()) {
      promptAppendToGoogleSheet(prepared);
      return true;
    }
    // Auto-connect using saved editable Google Sheet URL directly inside the submit click gesture
    if (extractSpreadsheetId(editSheetUrl)) {
      void connectAndPromptAppend(prepared, editSheetUrl);
      return true;
    }
    // Optional: Apps Script only if admin configured one
    if (dbRef.current.sync.script) {
      persistDB((prev) => ({
        ...prev,
        questions: [...prepared, ...prev.questions],
      }));
      prepared.forEach((q) => enqueueOp({ t: 'add', row: rowOf(q) }));
      void pushNow();
      return true;
    }
    showToast('আগে উপরে Google Sheet সংযুক্ত করুন।');
    return false;
  };

  const handleApproveAiQuestions = useCallback(
    async (items: Question[]) => {
      if (!isAdmin || !items.length) return;
      const existingKeys = new Set(
        dbRef.current.questions.map((q) => normText(`${q.cat}|${q.q}`)),
      );
      const fresh = items.filter((item) => {
        const key = normText(`${item.cat}|${item.q}`);
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      if (!fresh.length) {
        showToast('এই প্রশ্নগুলো আগে থেকেই প্রশ্নব্যাংকে রয়েছে।');
        return;
      }
      const prepared: Question[] = fresh.map((q, idx) => ({
        ...q,
        id: `ai_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 8)}`,
        src: 'sheet',
      }));
      persistDB((prev) => ({
        ...prev,
        questions: [...prepared, ...prev.questions],
      }));

      const spreadsheetId = extractSpreadsheetId(editSheetUrl);
      const token = getSheetsAccessToken();
      if (sheetsMeta && spreadsheetId && token) {
        try {
          const res = await appendQuestionsToGoogleSheet(
            spreadsheetId,
            token,
            prepared,
            sheetsMeta,
          );
          showToast(
            `কনফার্মড: ${toBanglaDigits(prepared.length)}টি নতুন প্রশ্ন প্রশ্নব্যাংকে ও Google Sheet (${res.sheetTitle})-এ যোগ হয়েছে`,
          );
          return;
        } catch {
          showToast(
            `কনফার্মড: ${toBanglaDigits(prepared.length)}টি প্রশ্ন অ্যাপে সেভ হয়েছে (Google Sheet সিঙ্ক পরে করুন)`,
          );
          return;
        }
      }

      if (dbRef.current.sync.script) {
        prepared.forEach((q) => enqueueOp({ t: 'add', row: rowOf(q) }));
        void pushNow();
      }
      showToast(
        `কনফার্মড: ${toBanglaDigits(prepared.length)}টি নতুন প্রশ্ন প্রশ্নব্যাংকে যোগ হয়েছে!`,
      );
    },
    [editSheetUrl, enqueueOp, isAdmin, persistDB, pushNow, sheetsMeta, showToast],
  );

  const handleWipeAll = () => {
    setConfirmState({
      message: 'সব প্রশ্ন ও ইতিহাস মুছে যাবে। আগে CSV ফাইল নামবে। Sheet-এ কিছু হবে না। নিশ্চিত?',
      confirmLabel: 'সব মুছুন',
      destructive: true,
      onConfirm: () => {
        downloadCsvBackup();
        persistDB((prev) => ({
          questions: [],
          history: [],
          sync: prev.sync,
        }));
        showToast('সব প্রশ্ন ও ইতিহাস মুছে গেছে');
      },
    });
  };

  const categoryCount = useMemo(
    () => Object.keys(countCategories(db.questions)).length,
    [db.questions],
  );

  const displayedHistory = user ? cloudHistory : db.history;
  const displayedArchived = user ? cloudArchivedStats : db.archivedStats;
  const userStats = useMemo(
    () => computeUserStats(displayedHistory, displayedArchived),
    [displayedHistory, displayedArchived],
  );
  const userRank = useMemo(() => {
    if (!user) return null;
    const idx = leaderboard.findIndex((e) => e.uid === user.uid);
    return idx >= 0 ? idx + 1 : null;
  }, [leaderboard, user]);

  const loadApprovedSubmitted = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const subs = await fetchApprovedSubmissions();
      setApprovedSubmitted(
        subs.map((s) => ({
          id: `sub_${s.id}`,
          cat: s.cat,
          q: s.q,
          opts: s.opts,
          ans: s.ans,
          exp: s.exp,
          src: 'submitted' as const,
          submittedBy: s.submitterUsername,
          submissionSource: s.source,
          excludeFromContests: true,
        })),
      );
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void loadApprovedSubmitted();
    const handleReconnect = () => {
      void testConnection();
      void refreshLeaderboard();
      void loadApprovedSubmitted();
    };
    window.addEventListener('online', handleReconnect);
    return () => window.removeEventListener('online', handleReconnect);
  }, [loadApprovedSubmitted, refreshLeaderboard]);

  const allQuestions = useMemo(
    () => [...db.questions, ...approvedSubmitted],
    [db.questions, approvedSubmitted],
  );

  useEffect(() => {
    const syncPending = () => {
      const q = loadAiGkQueueState();
      setAiPendingCount(q.updates.length + q.newQuestions.length);
    };
    window.addEventListener(AI_GK_UPDATED_EVENT, syncPending);
    return () => window.removeEventListener(AI_GK_UPDATED_EVENT, syncPending);
  }, []);

  useEffect(() => {
    if (!isAdmin || !user || !allQuestions.length) return;
    const timer = window.setTimeout(() => {
      void runAutonomousAiGkSweep(allQuestions, { mode: 'auto' }).then((res) => {
        if (res && (res.newUpdates > 0 || res.newQuestions > 0)) {
          showToast(
            `AI অটো-মনিটর: ${toBanglaDigits(res.newUpdates)}টি আপডেট ও ${toBanglaDigits(
              res.newQuestions,
            )}টি নতুন সাম্প্রতিক প্রশ্ন কনফার্মেশনের জন্য রেডি!`,
          );
        }
      });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [isAdmin, user, allQuestions, showToast]);

  const dueMistakeQuestions = useMemo(() => {
    if (!mistakeIds.length || !allQuestions.length) return [];
    const byId = new Map(allQuestions.map((q) => [q.id, q]));
    const dueIds = getDueMistakeIds(mistakeIds, mistakeSrs);
    return dueIds
      .map((id) => byId.get(id))
      .filter((q): q is Question => Boolean(q));
  }, [allQuestions, mistakeIds, mistakeSrs]);

  const handleSaveOfflinePack = useCallback(() => {
    if (!allQuestions.length) {
      showToast('অফলাইন প্যাক সেভ করার জন্য কোনো প্রশ্ন পাওয়া যায়নি।');
      return;
    }
    const pack = saveOfflineQuestionPack(allQuestions);
    if (pack) {
      setOfflinePackCount(pack.count);
      showToast(`অফলাইন প্যাক প্রস্তুত: ${pack.count}টি প্রশ্ন অফলাইনেও চলবে!`);
    } else {
      showToast('ব্রাউজার স্টোরেজ পূর্ণ — কিছু ডেটা খালি করে আবার চেষ্টা করুন।');
    }
  }, [allQuestions, showToast]);

  const handleStartBcs200Mock = useCallback(() => {
    if (!allQuestions.length) {
      showToast('মক টেস্ট শুরু করার জন্য প্রশ্নব্যাংক লোড হতে দিন।');
      return;
    }
    const built = buildBcs200MockExam(allQuestions);
    if (!built.questions.length) return;
    activeExamRoomIdRef.current = null;
    startSession(built.questions, {
      ...setup,
      cats: Array.from(new Set(built.questions.map((q) => q.cat))),
      mode: 'exam',
      n: String(built.questions.length),
      min: '120',
      neg: '0.5',
      shuf: false,
      sopt: true,
    });
    showToast(`২০০ নম্বরের বিসিএস প্রিলি মক শুরু হয়েছে (${built.questions.length}টি প্রশ্ন · ১২০ মিনিট)`);
  }, [allQuestions, setup, showToast, startSession]);

  const handleStartReadyModelTest = useCallback(
    (testSet: ReadyModelTestSet, mode: 'practice' | 'exam') => {
      if (!testSet.questions.length) return;
      activeExamRoomIdRef.current = null;
      startSession(testSet.questions, {
        ...setup,
        cats: Array.from(new Set(testSet.questions.map((q) => q.cat))),
        mode,
        n: String(testSet.questions.length),
        min: mode === 'exam' ? String(testSet.durationMin) : '',
        neg: mode === 'exam' ? String(testSet.neg) : '0',
        shuf: false,
        sopt: true,
      });
      activeReadyTestIdRef.current = testSet.id;
      showToast(
        `${testSet.title}: ${toBanglaDigits(testSet.questions.length)}টি প্রশ্ন নিয়ে ${
          mode === 'exam' ? 'পরীক্ষা' : 'অনুশীলন'
        } শুরু!`,
      );
    },
    [setup, showToast, startSession],
  );

  const handleStartTopicPractice = useCallback(
    (pickedQuestions: Question[], title: string) => {
      if (!pickedQuestions.length) {
        showToast('এই অধ্যায়ের জন্য প্রশ্নব্যাংকে কোনো প্রশ্ন পাওয়া যায়নি।');
        return;
      }
      const pool = shuffleArray(pickedQuestions).slice(0, 30);
      activeExamRoomIdRef.current = null;
      startSession(pool, {
        ...setup,
        cats: Array.from(new Set(pool.map((q) => q.cat))),
        mode: 'practice',
        n: String(pool.length),
        min: '',
        neg: '0',
        shuf: true,
        sopt: true,
      });
      showToast(`${title}: ${pool.length}টি প্রশ্ন নিয়ে অনুশীলন শুরু!`);
    },
    [setup, showToast, startSession],
  );

  const handleStartBookmarkExam = useCallback(
    (mode: 'practice' | 'exam', customQs?: Question[]) => {
      const bmSet = new Set(bookmarkedIds);
      const sourcePool = customQs?.length
        ? customQs.slice()
        : allQuestions.filter((q) => bmSet.has(q.id));
      if (!sourcePool.length) {
        showToast('এখনো কোনো প্রশ্ন বুকমার্ক করা হয়নি। যেকোনো প্রশ্নের পাশে বুকমার্ক আইকনে চাপুন।');
        return;
      }
      const ordered = setup.shuf ? shuffleArray(sourcePool) : sourcePool;
      const bmCats = Array.from(new Set(ordered.map((q) => q.cat)));
      const bmCfg: ExamSetup = {
        cats: bmCats.length ? bmCats : setup.cats,
        mode,
        n: String(ordered.length),
        min: mode === 'exam' ? String(Math.max(1, ordered.length)) : '',
        neg: mode === 'exam' ? (setup.neg || '0.5') : '0',
        shuf: setup.shuf,
        sopt: setup.sopt,
      };
      startSession(ordered, bmCfg);
      showToast(
        mode === 'exam'
          ? `বুকমার্ক করা ${ordered.length}টি প্রশ্ন নিয়ে পরীক্ষা শুরু হয়েছে`
          : `বুকমার্ক করা ${ordered.length}টি প্রশ্ন নিয়ে অনুশীলন শুরু হয়েছে`,
      );
    },
    [allQuestions, bookmarkedIds, setup.cats, setup.neg, setup.shuf, setup.sopt, showToast, startSession],
  );

  // Load incoming ?room=<challengeId> metadata once user signs in
  useEffect(() => {
    if (!activeRoomId || !user) return;
    let cancelled = false;
    void fetchChallengeRoom(activeRoomId)
      .then((rm) => {
        if (!cancelled && rm) setActiveRoom(rm);
      })
      .catch(() => {
        // leave null; user can retry via scorecard modal
      });
    return () => {
      cancelled = true;
    };
  }, [activeRoomId, user]);

  const clearActiveChallengeAll = useCallback(() => {
    activeExamRoomIdRef.current = null;
    setActiveChallenge(null);
    setActiveRoom(null);
    setActiveRoomId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('challenge');
      url.searchParams.delete('room');
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
  }, []);

  const openScorecard = useCallback(
    (roomId: string, room?: LiveChallenge | null, fromList = false) => {
      setScorecardModal({
        open: true,
        roomId,
        room: room || null,
        fromList,
      });
    },
    [],
  );

  const matchChallengeQuestions = useCallback(
    (ids: string[]): Question[] => {
      const byId = new Map(allQuestions.map((q) => [q.id, q]));
      const byStableCatQ = new Map(
        allQuestions.map((q) => [stableQuestionId(q.cat, q.q), q]),
      );
      const byStableQ = new Map(
        allQuestions.map((q) => [stableQuestionId('', q.q), q]),
      );
      const seen = new Set<string>();
      const matched: Question[] = [];
      for (const id of ids) {
        const found = byId.get(id) || byStableCatQ.get(id) || byStableQ.get(id);
        if (found && !seen.has(found.id)) {
          seen.add(found.id);
          matched.push(found);
        }
      }
      return matched;
    },
    [allQuestions],
  );

  const handleStartLiveRoom = useCallback(
    async (room: LiveChallenge) => {
      const matched = matchChallengeQuestions(room.questionIds);
      if (!matched.length) {
        showToast('এই রুমের প্রশ্নগুলো পাওয়া যায়নি।');
        return;
      }
      const activeUser = userRef.current;
      let readyRoom = room;
      if (activeUser) {
        try {
          if (!room.participantUids.includes(activeUser.uid)) {
            const joinRes = await joinChallengeRoom(room, activeUser);
            if (joinRes.status === 'full') {
              showToast('এই চ্যালেঞ্জ রুমটি পূর্ণ।');
              return;
            }
            readyRoom = joinRes.room;
          }
          await startChallengePlayerAttempt(
            readyRoom,
            activeUser,
            userUsernameRef.current || undefined,
          );
        } catch {
          showToast('লাইভ রুমে যোগ দিতে সমস্যা হয়েছে।');
        }
      }
      activeExamRoomIdRef.current = readyRoom.id;
      setActiveRoomId(readyRoom.id);
      setActiveRoom(readyRoom);
      setActiveChallenge({
        c: readyRoom.creatorName,
        ids: readyRoom.questionIds,
        t: readyRoom.questionCount,
        l: readyRoom.label,
      });
      startSession(matched, {
        ...setup,
        mode: 'exam',
        n: String(matched.length),
        min: String(readyRoom.timeLimitMin || Math.max(5, Math.ceil(matched.length * 0.75))),
        neg: String(readyRoom.neg ?? 0.25),
        shuf: false,
        sopt: true,
      });
    },
    [matchChallengeQuestions, setup, showToast, startSession],
  );

  const navItems: { id: TabId; label: string; bn: string; mobileBn?: string; icon: typeof BookOpen }[] = [
    { id: 'lib', label: 'Library', bn: 'প্রশ্নব্যাংক', icon: BookOpen },
    { id: 'exam', label: 'Exam', bn: 'পরীক্ষা', icon: ClipboardCheck },
    { id: 'contest', label: 'Contest', bn: 'প্রতিযোগিতা', mobileBn: 'কনটেস্ট', icon: Award },
    { id: 'hist', label: 'History', bn: 'ইতিহাস', icon: History },
    { id: 'rank', label: 'Leaderboard', bn: 'র‍্যাংকিং', icon: Trophy },
    { id: 'profile', label: 'Profile', bn: 'প্রোফাইল', icon: UserIcon },
    // Strictly visible only when verified owner email (nafitheqa@gmail.com) is signed in
    ...(isAdmin
      ? [
          {
            id: 'up' as TabId,
            label: 'Admin',
            bn: 'প্যানেল',
            icon: Shield,
          },
        ]
      : []),
  ];

  // Keep mobile bottom navigation clean & spacious with 5 core tabs (History lives in Profile & desktop nav)
  const mobileNavItems = navItems.filter((item) => item.id !== 'up' && item.id !== 'hist');

  const activeTab: TabId = tab === 'up' && !isAdmin ? 'lib' : tab;
  const adminActionableTickets = useMemo(
    () => adminFeedback.filter(isActionableAdminTicket),
    [adminFeedback],
  );
  const openMistakeReportCount = useMemo(
    () => adminMistakeReports.filter((r) => r.status === 'open').length,
    [adminMistakeReports],
  );
  const unreadFeedbackCount =
    adminActionableTickets.length + openMistakeReportCount + aiPendingCount;
  const unseenAdminNotifCount = useMemo(() => {
    const seenSet = new Set(seenNotifKeys);
    return adminActionableTickets.filter(
      (item) => !seenSet.has(getAdminNotificationKey(item)),
    ).length;
  }, [adminActionableTickets, seenNotifKeys]);

  if (verifyCertId) {
    return (
      <CertificateVerifyView
        certId={verifyCertId}
        onGoHome={() => {
          setVerifyCertId(null);
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete('verify');
            window.history.replaceState(null, '', url.pathname + url.search);
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink pb-24 lg:pb-10">
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 lg:py-8">
        <div className="lg:grid lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-8 lg:items-start">
          {/* Sidebar (Desktop) / Compact Top Header (Mobile & Tablet) */}
          <aside className="no-print lg:sticky lg:top-8 space-y-4 pt-3 lg:pt-0">
            {/* Brand Card */}
            <header className="hero-surface relative z-30 flex items-center justify-between gap-2 lg:block rounded-3xl px-4 py-2.5 sm:px-5 sm:py-3 lg:p-6 text-white">
              <div className="flex items-center justify-between gap-2 min-w-0 w-full">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <BrandMark className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.28)]" />
                  <div className="min-w-0">
                    <h1 className="text-[17px] sm:text-[18.5px] font-bold tracking-tight text-white leading-snug whitespace-nowrap">
                      প্রজ্ঞাচর্চা
                    </h1>
                    <p className="text-[10.5px] sm:text-[11.5px] text-white/78 leading-normal mt-0.5 truncate">
                      প্রিলিমিনারি অনুশীলন ও মডেল টেস্ট
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 pl-2 border-l border-white/15 shrink-0">
                  {/* Dark Mode Quick Toggle */}
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={theme === 'dark' ? 'দিনের মোড চালু করুন' : 'রাতের মোড চালু করুন'}
                    title={theme === 'dark' ? 'দিনের মোড' : 'রাতের মোড (Dark Mode)'}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/85 hover:bg-white/12 hover:text-white transition-colors cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <Sun className="h-4 w-4 text-[#f0d07a]" />
                    ) : (
                      <Moon className="h-4 w-4" />
                    )}
                  </button>

                  {/* Admin Quick Icon & Notification (owner admin only — clean icon-only controls) */}
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => goTab('up')}
                        aria-label="অ্যাডমিন"
                        title="অ্যাডমিন"
                        className={`md:hidden relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                          activeTab === 'up'
                            ? 'bg-white/16 text-[#f0d07a]'
                            : 'text-white/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Shield className="h-4 w-4" />
                        {unreadFeedbackCount > 0 && (
                          <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#f0d07a]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminNotifOpen(true)}
                        aria-label="অ্যাডমিন নোটিফিকেশন"
                        title="ইউজার টিকেট ও নোটিফিকেশন"
                        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                      >
                        <Bell className="h-4 w-4" />
                        {unseenAdminNotifCount > 0 && (
                          <span className="absolute top-1 right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-brass px-0.5 text-[9px] font-bold leading-none text-[#11221c] tabular-nums">
                            {unseenAdminNotifCount > 99 ? '99+' : unseenAdminNotifCount}
                          </span>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Compact Summary Stats */}
              <div className="hidden lg:grid grid-cols-3 gap-2 mt-6 pt-5 border-t border-white/15 text-center">
                <div>
                  <div className="text-lg font-bold text-[#f0d07a] tabular-nums leading-none">
                    {toBanglaDigits(db.questions.length)}
                  </div>
                  <div className="text-[11.5px] text-white/75 mt-1.5">প্রশ্ন</div>
                </div>
                <div className="border-x border-white/10">
                  <div className="text-lg font-bold text-[#f0d07a] tabular-nums leading-none">
                    {toBanglaDigits(categoryCount)}
                  </div>
                  <div className="text-[11.5px] text-white/75 mt-1.5">বিষয়</div>
                </div>
                <div>
                  <div className="text-lg font-bold text-[#f0d07a] tabular-nums leading-none">
                    {toBanglaDigits(displayedHistory.length)}
                  </div>
                  <div className="text-[11.5px] text-white/75 mt-1.5">সেশন</div>
                </div>
              </div>
            </header>

            {/* Tablet Horizontal & Desktop Vertical Navigation */}
            <nav
              className="surface-card hidden md:flex lg:flex-col gap-1.5 rounded-3xl p-2.5 md:overflow-x-auto lg:overflow-visible no-scrollbar"
              aria-label="Primary navigation"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goTab(item.id)}
                    className={`group flex flex-1 lg:flex-none items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-all duration-150 whitespace-nowrap cursor-pointer ${
                      active
                        ? 'hero-surface text-white shadow-[0_4px_12px_-3px_rgba(6,78,59,0.4)]'
                        : 'text-ink-muted hover:bg-emerald-tint/45 hover:text-ink dark:hover:bg-emerald-brand/12'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        active
                          ? 'bg-white/14 text-[#f0d07a]'
                          : 'bg-canvas text-ink-soft group-hover:bg-surface group-hover:text-emerald-brand'
                      }`}
                    >
                      <Icon className="h-[17px] w-[17px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[14px] font-semibold leading-tight">
                        <span>{item.label}</span>
                        {item.id === 'up' && unreadFeedbackCount > 0 && (
                          <span className="rounded-md bg-brass px-1.5 py-0.5 text-[10px] font-bold text-[#11221c] tabular-nums">
                            {unreadFeedbackCount}
                          </span>
                        )}
                      </span>
                      <span
                        className={`hidden lg:block text-[11.5px] leading-normal mt-0.5 ${
                          active ? 'text-white/75' : 'text-ink-soft'
                        }`}
                      >
                        {item.bn}
                      </span>
                    </span>
                  </button>
                );
              })}

              {/* Login / Logout aligned with primary navigation items */}
              {user ? (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      message: `${user.email || 'এই একাউন্ট'} থেকে লগআউট করবেন?`,
                      confirmLabel: 'লগআউট',
                      onConfirm: () => void handleSignOut(),
                    })
                  }
                  className="group flex flex-1 lg:flex-none items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-ink-muted transition-all duration-150 hover:bg-bad-bg hover:text-bad whitespace-nowrap cursor-pointer"
                >
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User avatar'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-8 w-8 shrink-0 rounded-lg border border-line object-cover"
                    />
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-canvas text-ink-soft group-hover:bg-surface group-hover:text-bad transition-colors">
                      <LogOut className="h-[17px] w-[17px]" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold leading-tight">
                      Logout
                    </span>
                    <span className="hidden lg:block truncate text-[11.5px] leading-normal mt-0.5 text-ink-soft group-hover:text-bad/80">
                      {user.displayName || 'লগআউট'}
                    </span>
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openLoginModal('login')}
                  className="group flex flex-1 lg:flex-none items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-ink-muted transition-all duration-150 hover:bg-surface-subtle hover:text-ink whitespace-nowrap cursor-pointer"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-canvas text-ink-soft group-hover:bg-surface group-hover:text-emerald-brand transition-colors">
                    <LogIn className="h-[17px] w-[17px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold leading-tight">
                      Login
                    </span>
                    <span className="hidden lg:block text-[11.5px] leading-normal mt-0.5 text-ink-soft">
                      লগইন
                    </span>
                  </span>
                </button>
              )}

              {/* PWA App Install Button */}
              <div className="pt-1 mt-1 border-t border-line">
                <PWAInstallButton />
              </div>
            </nav>

            {/* Text Size Control */}
            <div className="surface-card hidden lg:flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs text-ink-muted">
              <span className="font-semibold text-ink">লেখার মাপ</span>
              <div className="flex items-center gap-1 rounded-xl bg-canvas p-1 border border-line/80">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.1)}
                  aria-label="Decrease text size"
                  className="h-7 w-7 rounded-lg bg-surface font-semibold text-ink border border-line/70 shadow-[0_1px_1px_rgba(0,0,0,0.03)] hover:border-emerald-brand hover:text-emerald-brand transition-colors cursor-pointer"
                >
                  A−
                </button>
                <span className="w-10 text-center font-semibold text-ink tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.1)}
                  aria-label="Increase text size"
                  className="h-7 w-7 rounded-lg bg-surface font-semibold text-ink border border-line/70 shadow-[0_1px_1px_rgba(0,0,0,0.03)] hover:border-emerald-brand hover:text-emerald-brand transition-colors cursor-pointer"
                >
                  A+
                </button>
                {zoom !== DEFAULT_ZOOM && (
                  <button
                    type="button"
                    onClick={() => adjustZoom(0, true)}
                    className="px-1.5 text-[11px] font-semibold text-emerald-brand hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Desktop Contact & Feedback Card */}
            <button
              type="button"
              onClick={openFeedbackModal}
              className="surface-card hidden lg:flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-all hover:border-emerald-brand/50 hover:shadow-sm cursor-pointer"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-tint text-emerald-deep">
                <MessageSquare className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-ink">
                  যোগাযোগ ও মতামত
                </span>
                <span className="block text-[11px] text-ink-soft truncate mt-0.5">
                  পরামর্শ, ভুল সংশোধন বা বার্তা
                </span>
              </span>
              {isAdmin && unreadFeedbackCount > 0 && (
                <span className="rounded-md bg-warn-bg border border-warn-line px-1.5 py-0.5 text-[10.5px] font-bold text-warn tabular-nums">
                  {unreadFeedbackCount}
                </span>
              )}
            </button>
          </aside>

          {/* Main Workspace */}
          <main className="app-zoom-target mt-4 lg:mt-0 min-w-0">
            {user &&
              hasGoogleProvider(user) &&
              !hasPasswordProvider(user) &&
              !appPasswordDismissed &&
              activeTab !== 'profile' && (
                <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ok-line bg-emerald-tint/70 px-4 py-3 text-emerald-deep shadow-sm">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-deep text-[#f0d07a]">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                    <div className="text-xs leading-relaxed">
                      <p className="font-bold text-emerald-deep">
                        অন্য ডিভাইসে সহজে লগইনের জন্য App Password সেট করুন
                      </p>
                      <p className="text-ink-muted">
                        এতে অন্য ব্রাউজার বা ফোনে আপনার Gmail লগইন না করেই শুধু ইমেইল + আলাদা App Password দিয়ে ঢুকতে পারবেন।
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoOpenPasswordForm(true);
                        goTab('profile');
                      }}
                      className="btn-primary h-8 px-3 text-xs"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      এখনই সেট করুন
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppPasswordDismissed(true)}
                      aria-label="পরে করব"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-ok-line bg-surface/80 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

            {mistakeModalOpen ? (
              <MistakeNotebookModal
                open
                onClose={() => {
                  setMistakeModalOpen(false);
                  window.scrollTo({ top: 0 });
                }}
                mistakeIds={mistakeIds}
                mistakeSrs={mistakeSrs}
                questions={allQuestions}
                onStartRevision={(items) => {
                  const retryCfg: ExamSetup = {
                    ...setup,
                    mode: 'practice',
                    shuf: false,
                    sopt: true,
                  };
                  setMistakeModalOpen(false);
                  startSession(items, retryCfg);
                }}
                onAdvanceMistake={(id) => {
                  const res = advanceSingleMistakeSrs(
                    mistakeIdsRef.current,
                    mistakeSrsRef.current,
                    id,
                  );
                  mistakeIdsRef.current = res.nextIds;
                  mistakeSrsRef.current = res.nextSrs;
                  setMistakeIds(res.nextIds);
                  setMistakeSrs(res.nextSrs);
                  showToast(
                    res.nextIntervalDays
                      ? `পরবর্তী রিভিশন ${res.nextIntervalDays} দিন পর নির্ধারিত হয়েছে`
                      : 'প্রশ্নটি সম্পূর্ণ আয়ত্ত হয়েছে ও ভুল খাতা থেকে সরানো হয়েছে!',
                  );
                }}
                onRemoveMistake={(id) => {
                  const next = mistakeIdsRef.current.filter((x) => x !== id);
                  saveMistakeIds(next);
                  const synced = syncMistakeSrsMap(next, mistakeSrsRef.current);
                  mistakeIdsRef.current = next;
                  mistakeSrsRef.current = synced;
                  setMistakeIds(next);
                  setMistakeSrs(synced);
                  showToast('প্রশ্নটি ভুল খাতা থেকে সরানো হয়েছে');
                }}
                onClearAll={() => {
                  saveMistakeIds([]);
                  saveMistakeSrsMap({});
                  mistakeIdsRef.current = [];
                  mistakeSrsRef.current = {};
                  setMistakeIds([]);
                  setMistakeSrs({});
                  showToast('ভুল খাতা পরিষ্কার করা হয়েছে');
                }}
              />
            ) : (
            <>
            {activeTab === 'lib' && (
              <LibraryView
                questions={allQuestions}
                sync={db.sync}
                syncing={syncing}
                isAdmin={isAdmin}
                hasScript={Boolean(db.sync.script)}
                sheetsConnected={Boolean(sheetsMeta && getSheetsAccessToken())}
                hasEditSheet={Boolean(extractSpreadsheetId(editSheetUrl))}
                onConnectSheets={() => void handleConnectSheets(editSheetUrl)}
                sessionCount={userStats.sessionsCount}
                libCat={libCat}
                onLibCatChange={setLibCat}
                libQ={libQ}
                onLibQChange={setLibQ}
                onSyncNow={() => void runSync(false)}
                onQuickStart={handleQuickStart}
                onOpenGuide={() => setGuideOpen(true)}
                onSaveEdit={handleSaveEdit}
                onDeleteQuestion={handleDeleteQuestion}
                onDeleteCategory={handleDeleteCategory}
                onAutoFixAll={handleAutoFixAll}
                onBackup={handleBackup}
                onRestore={(f) => void handleRestore(f)}
                onWipe={handleWipeAll}
                onConfirm={setConfirmState}
                onToast={showToast}
                currentUserId={user?.uid}
                onGoAdmin={() => goTab('up')}
                onReportMistake={setReportTarget}
                onOpenSubmitQuestion={() => setSubmitQuestionOpen(true)}
                userStats={userStats}
                userRank={userRank}
                onGoContest={(contestId) => {
                  if (contestId) setInitialContestId(contestId);
                  goTab('contest');
                }}
                onOpenAnimations={() => goTab('anim')}
                onOpenGames={() => goTab('games')}
                onOpenBlog={() => goTab('blog')}
                highlightQuestionRequest={highlightQuestionRequest}
                bookmarkedIds={bookmarkedIds}
                onToggleBookmark={(id) => {
                  setBookmarkedIds((prev) => toggleBookmarkId(prev, id));
                }}
                onStartBookmarkExam={handleStartBookmarkExam}
                mistakeCount={mistakeIds.length}
                dueMistakeCount={dueMistakeQuestions.length}
                onOpenMistakeNotebook={() => setMistakeModalOpen(true)}
                onStartDueRevision={() => {
                  if (!dueMistakeQuestions.length) {
                    setMistakeModalOpen(true);
                    return;
                  }
                  const retryCfg: ExamSetup = {
                    ...setup,
                    mode: 'practice',
                    shuf: false,
                    sopt: true,
                  };
                  startSession(dueMistakeQuestions, retryCfg);
                }}
                onOpenChallengeModal={() => setChallengeModalOpen(true)}
                dailyQuestionGoal={dailyQuestionGoal}
                todayQuestionCount={todayQuestionCount}
                onChangeDailyGoal={(goal) => {
                  setDailyQuestionGoal(goal);
                  saveDailyQuestionGoal(goal);
                  showToast(`আজকের লক্ষ্য ${goal}টি প্রশ্ন সেট করা হয়েছে`);
                }}
                appZoom={zoom}
                onSetAppZoom={setExactZoom}
                onOpenSyllabus={() => setSyllabusOpen(true)}
                offlinePackCount={offlinePackCount}
                offlineQueueCount={offlineQueueCount}
                onSaveOfflinePack={handleSaveOfflinePack}
              />
            )}

            {activeTab === 'contest' && (
              <ContestView
                user={user}
                username={userUsername}
                isAdmin={isAdmin}
                bankQuestions={db.questions}
                initialContestId={initialContestId}
                onClearInitialContest={() => {
                  setInitialContestId(null);
                  try {
                    const url = new URL(window.location.href);
                    url.searchParams.delete('contest');
                    window.history.replaceState(null, '', url.pathname + url.search);
                  } catch {
                    // ignore
                  }
                }}
                onRequireLogin={() => openLoginModal('login')}
                onReportMistake={setReportTarget}
                onToast={showToast}
              />
            )}

            {activeTab === 'blog' && (
              <BlogModal
                open
                onClose={() => goTab('lib')}
                onToast={showToast}
                isAdmin={isAdmin}
                currentUserId={user?.uid}
                initialPostSlug={initialBlogSlug}
                onClearInitialPostSlug={() => setInitialBlogSlug(null)}
              />
            )}

            {activeTab === 'anim' && (
              <AnimationGalleryModal
                open
                onClose={() => goTab('lib')}
                onToast={showToast}
                isAdmin={isAdmin}
              />
            )}

            {activeTab === 'games' && (
              <GameRoomModal
                open
                onClose={() => goTab('lib')}
                onToast={showToast}
                isAdmin={isAdmin}
              />
            )}

            {activeTab === 'exam' && (
              <ExamView
                questions={allQuestions}
                setup={setup}
                onSetupChange={setSetup}
                session={session}
                timeLeft={timeLeft}
                onStartSession={(custom) => {
                  activeExamRoomIdRef.current = null;
                  startSession(custom);
                }}
                onPickOption={handlePickOption}
                onToggleFlag={handleToggleFlag}
                onNavigate={handleNavigateQuestion}
                onToggleExp={() =>
                  setSession((prev) =>
                    prev ? { ...prev, showExp: !prev.showExp } : prev,
                  )
                }
                onFinishSession={() => finishSession(false)}
                onQuitSession={() =>
                  setConfirmState({
                    message: 'এই সেশন বন্ধ করবেন?',
                    confirmLabel: 'বন্ধ করুন',
                    destructive: true,
                    onConfirm: () => {
                      activeExamRoomIdRef.current = null;
                      setSession(null);
                    },
                  })
                }
                onResetToSetup={() => {
                  activeExamRoomIdRef.current = null;
                  setSession(null);
                }}
                onRetryMissed={() => {
                  activeExamRoomIdRef.current = null;
                  if (!session) return;
                  const missed = session.qs.filter(
                    (q, idx) => session.pick[idx] !== q.ans,
                  );
                  if (!missed.length) return;
                  const retryCfg: ExamSetup = {
                    ...setup,
                    mode: 'practice',
                  };
                  startSession(missed, retryCfg);
                }}
                onGoLibrary={() => goTab('lib')}
                onReportMistake={setReportTarget}
                bookmarkedIds={bookmarkedIds}
                onToggleBookmark={(id) => {
                  setBookmarkedIds((prev) => toggleBookmarkId(prev, id));
                }}
                onStartBookmarkExam={handleStartBookmarkExam}
                mistakeCount={mistakeIds.length}
                dueMistakeCount={dueMistakeQuestions.length}
                onOpenMistakeNotebook={() => setMistakeModalOpen(true)}
                onOpenChallengeModal={() => setChallengeModalOpen(true)}
                activeChallenge={activeChallenge}
                activeRoom={activeRoom}
                onOpenScorecard={(roomId, rm) => openScorecard(roomId, rm || null, false)}
                onClearActiveChallenge={clearActiveChallengeAll}
                creatorName={sanitizePublicDisplayName(user?.displayName || userUsername || 'বন্ধু')}
                onToast={showToast}
                onStartBcs200Mock={handleStartBcs200Mock}
                onOpenSyllabus={() => setSyllabusOpen(true)}
                readyCompletions={readyCompletions}
                onStartReadyModelTest={handleStartReadyModelTest}
              />
            )}

            {activeTab === 'hist' && (
              <HistoryView
                history={displayedHistory}
                lifetimeStats={userStats}
                signedIn={Boolean(user)}
                userEmail={user?.email}
                cloudLoading={cloudLoading}
                onClearHistory={() =>
                  setConfirmState({
                    message:
                      'শুধুমাত্র ইতিহাস তালিকার সেশনগুলো মুছে ফেলা হবে (স্টোরেজ বাঁচাতে)। আপনার মোট সেশন কাউন্ট, XP, পদ, স্ট্রিক ও অর্জনগুলো সুরক্ষিত থাকবে। নিশ্চিত?',
                    confirmLabel: 'তালিকা মুছুন',
                    destructive: true,
                    onConfirm: () => {
                      if (user) {
                        const snapshot = mergeHistoryIntoArchived(
                          cloudArchivedStatsRef.current,
                          cloudHistory,
                        );
                        void saveArchivedStats(user.uid, snapshot)
                          .then(async (savedSnapshot) => {
                            await clearCloudSessions(user.uid);
                            setCloudArchivedStats(savedSnapshot);
                            cloudArchivedStatsRef.current = savedSnapshot;
                            setCloudHistory([]);
                            void syncUserLeaderboard(
                              [],
                              user,
                              undefined,
                              undefined,
                              savedSnapshot,
                            );
                            showToast(
                              'ইতিহাসের তালিকা মুছে ফেলা হয়েছে — সেশন কাউন্ট, পদ ও XP সংরক্ষিত আছে!',
                            );
                          })
                          .catch(() => {
                            showToast('ইতিহাস মুছতে সমস্যা হয়েছে');
                          });
                      } else {
                        persistDB((prev) => ({
                          ...prev,
                          archivedStats: mergeHistoryIntoArchived(
                            prev.archivedStats,
                            prev.history,
                          ),
                          history: [],
                        }));
                        showToast(
                          'ইতিহাসের তালিকা মুছে ফেলা হয়েছে — সেশন কাউন্ট, পদ ও XP সংরক্ষিত আছে!',
                        );
                      }
                    },
                  })
                }
                onStartExam={() => goTab('exam')}
                onBack={() => goTab('profile')}
              />
            )}

            {activeTab === 'rank' && (
              <LeaderboardView
                entries={leaderboard}
                loading={leaderboardLoading}
                currentUserId={user?.uid}
                currentUserXp={userStats.xp}
                currentUserWeeklyXp={userStats.weeklyXp}
                isSignedIn={Boolean(user)}
                onRefresh={() => void refreshLeaderboard()}
                onOpenLogin={() => openLoginModal('login')}
                onChallengePlayer={(entry) => {
                  if (!user) {
                    openLoginModal('login');
                    return;
                  }
                  setChallengeTargetOpponent({
                    uid: entry.uid,
                    displayName: entry.displayName,
                    username: entry.username,
                  });
                  setChallengeModalOpen(true);
                }}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                user={user}
                username={userUsername || undefined}
                stats={userStats}
                userRank={userRank}
                avatarFailed={avatarFailed}
                autoOpenPasswordForm={autoOpenPasswordForm}
                onConsumeAutoOpenPasswordForm={() => setAutoOpenPasswordForm(false)}
                onAvatarError={() => setAvatarFailed(true)}
                onOpenLogin={() => openLoginModal('login')}
                onSignOut={() => {
                  if (!user) return;
                  setConfirmState({
                    message: `${user.email || 'এই একাউন্ট'} থেকে লগআউট করবেন?`,
                    confirmLabel: 'লগআউট',
                    onConfirm: () => void handleSignOut(),
                  });
                }}
                onUpdateDisplayName={handleUpdateDisplayName}
                onClaimUsername={handleClaimUsername}
                onCheckUsernameAvailability={(raw) =>
                  isUsernameAvailable(raw, user?.uid)
                }
                onSendPasswordReset={handleSendResetDirect}
                onChangePasswordWithGoogle={handleProfilePasswordWithGoogle}
                onChangePasswordWithCurrent={handleProfilePasswordWithCurrent}
                onResendVerification={handleResendVerification}
                onRefreshVerification={handleRefreshVerification}
                onGoLeaderboard={() => goTab('rank')}
                onGoExam={() => goTab('exam')}
                onGoHistory={() => goTab('hist')}
                onOpenMistakeNotebook={() => setMistakeModalOpen(true)}
                mistakeCount={mistakeIds.length}
                dueMistakeCount={dueMistakeQuestions.length}
                onOpenFeedback={openFeedbackModal}
                onOpenSyllabus={() => setSyllabusOpen(true)}
                syllabusCoverage={syllabusCoverage}
              />
            )}

            {activeTab === 'up' && isAdmin && !adminPanelUnlocked && (
              <AdminLockScreen
                adminEmail={user?.email || ''}
                hasPassword={hasPasswordProvider(user)}
                hasGoogle={hasGoogleProvider(user)}
                pendingTicketCount={unreadFeedbackCount}
                onUnlock={handleUnlockAdminPanel}
                onSetupPassword={handleSetupAdminPassword}
                onResetWithGoogle={handleResetAdminWithGoogle}
                onSendReset={handleSendResetDirect}
              />
            )}

            {activeTab === 'up' && isAdmin && adminPanelUnlocked && (
              <AdminView
                isAdmin={isAdmin}
                adminEmail={user?.email}
                questions={db.questions}
                sync={db.sync}
                syncing={syncing}
                onLockPanel={() => {
                  setAdminPanelUnlocked(false);
                  showToast('Admin প্যানেল লক করা হয়েছে');
                }}
                onAdminLogout={() => void handleSignOut()}
                onSyncNow={() => void runSync(false)}
                onResetAndResync={() =>
                  setConfirmState({
                    message:
                      'আগে CSV ফাইল নামবে, তারপর সব প্রশ্ন মুছে Sheet থেকে নতুন করে আনা হবে। Sheet-এ কিছু মুছবে না। এগোবেন?',
                    confirmLabel: 'মুছে sync করুন',
                    destructive: true,
                    onConfirm: () => {
                      downloadCsvBackup();
                      persistDB((prev) => ({
                        ...prev,
                        questions: [],
                        sync: { ...prev.sync, queue: [] },
                      }));
                      void runSync(false, true);
                    },
                  })
                }
                onClearAllQuestions={() =>
                  setConfirmState({
                    message: `আগে সব ${db.questions.length}টি প্রশ্নের CSV ফাইল নামবে, তারপর অ্যাপ থেকে মুছবে। Sheet-এ কিছু হবে না। এগোবেন?`,
                    confirmLabel: 'সব মুছুন',
                    destructive: true,
                    onConfirm: () => {
                      downloadCsvBackup();
                      persistDB((prev) => ({ ...prev, questions: [] }));
                      showToast('সব প্রশ্ন মুছে গেছে');
                    },
                  })
                }
                onBackup={handleBackup}
                onAddQuestions={handleAddQuestions}
                onSaveSyncConfig={(url, mirror) => {
                  persistDB((prev) => ({
                    ...prev,
                    sync: { ...prev.sync, url, mirror },
                  }));
                  if (user && isAdmin) {
                    void saveAdminConfig(user.uid, url, mirror).catch(() => {
                      showToast('ক্লাউডে কনফিগ সেভ করা যায়নি');
                    });
                  }
                  window.setTimeout(() => void runSync(false), 50);
                }}
                onUnlinkSync={() =>
                  setConfirmState({
                    message: 'Sync বন্ধ হবে। আগের প্রশ্নগুলো এই browser-এ থেকে যাবে।',
                    confirmLabel: 'বন্ধ করুন',
                    onConfirm: () =>
                      persistDB((prev) => ({
                        ...prev,
                        sync: { ...prev.sync, url: '', last: 0, msg: '' },
                      })),
                  })
                }
                editSheetUrl={editSheetUrl}
                onEditSheetUrlChange={handleEditSheetUrlChange}
                sheetsMeta={sheetsMeta}
                sheetsConnected={Boolean(sheetsMeta && getSheetsAccessToken())}
                sheetsConnecting={sheetsConnecting}
                sheetsError={sheetsError}
                sheetsPushing={sheetsPushing}
                sheetAddFeedback={sheetAddFeedback}
                staleCloudCount={staleCloudIds.length}
                cleaningCloud={cleaningCloud}
                onConnectSheets={(url) => void handleConnectSheets(url)}
                onDisconnectSheets={handleDisconnectSheets}
                onClearCloudQuestions={handleClearCloudQuestions}
                feedbackItems={adminFeedback}
                feedbackLoading={adminFeedbackLoading}
                focusTicketRequest={focusTicketRequest}
                ticketReplies={repliesByTicket}
                loadingRepliesMap={loadingRepliesMap}
                onRefreshFeedback={() => void loadAdminFeedback()}
                onLoadReplies={loadTicketReplies}
                onSendTicketReply={(ticket, msg) =>
                  handleSendTicketReply(ticket, msg, 'admin')
                }
                onUpdateTicketStatus={handleAdminUpdateTicketStatus}
                onReopenTicket={handleAdminReopenTicket}
                onSearchTicketById={handleAdminSearchTicketById}
                onRequestDeletion={handleAdminRequestDeletion}
                onCancelDeletionRequest={handleAdminCancelDeletionRequest}
                mistakeReports={adminMistakeReports}
                mistakeReportsLoading={adminMistakeReportsLoading}
                onRefreshMistakeReports={() => void loadAdminMistakeReports()}
                onJumpToReportedQuestion={handleJumpToReportedQuestion}
                onUpdateMistakeReportStatus={handleUpdateMistakeReportStatus}
                onOpenContestTab={() => setTab('contest')}
                onConfirm={setConfirmState}
                onToast={showToast}
                onApprovedSubmissionsChanged={() => void loadApprovedSubmitted()}
                onApplyAiQuestionUpdate={handleSaveEdit}
                onApproveAiQuestions={handleApproveAiQuestions}
              />
            )}
            </>
            )}

            {/* Mobile & Tablet Text Size Control Bar (kept cleanly below content) */}
            <div className="surface-card no-print mt-6 flex lg:hidden items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs text-ink-muted">
              <span className="font-semibold text-ink">লেখার মাপ</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.1)}
                  className="h-8 px-3 rounded-lg border border-line bg-canvas text-xs font-semibold text-ink hover:border-emerald-brand transition-colors cursor-pointer"
                >
                  A−
                </button>
                <span className="w-11 text-center font-semibold text-ink tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.1)}
                  className="h-8 px-3 rounded-lg border border-line bg-canvas text-xs font-semibold text-ink hover:border-emerald-brand transition-colors cursor-pointer"
                >
                  A+
                </button>
                {zoom !== DEFAULT_ZOOM && (
                  <button
                    type="button"
                    onClick={() => adjustZoom(0, true)}
                    className="ml-1 font-semibold text-emerald-brand hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </main>
        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 rounded-t-3xl border-t border-emerald-brand/15 bg-surface/97 backdrop-blur-md shadow-[0_-8px_28px_rgba(6,78,59,0.09)] dark:border-emerald-brand/20"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        aria-label="Mobile navigation"
      >
        <div className="flex items-stretch divide-x divide-line/45 px-1">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id || (item.id === 'profile' && activeTab === 'hist');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goTab(item.id)}
                className={`relative flex flex-1 min-w-0 min-h-[56px] flex-col items-center justify-center gap-0.5 py-2 px-1 text-[11px] font-bold transition-all duration-150 active:scale-95 cursor-pointer ${
                  active
                    ? 'text-emerald-deep dark:text-[#7de0b7]'
                    : 'text-ink-soft hover:text-ink-muted'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="animate-nav-indicator absolute top-0 h-[3.5px] w-9 rounded-b-full bg-emerald-brand dark:bg-[#5cd8a7]"
                  />
                )}
                <Icon
                  className={`h-[21px] w-[21px] transition-transform duration-200 ${
                    active
                      ? 'animate-nav-pop text-emerald-brand dark:text-[#7de0b7] scale-[1.08]'
                      : 'text-ink-soft'
                  }`}
                />
                <span className="truncate max-w-full leading-tight">
                  {item.mobileBn || item.bn}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Notifications */}
      <LoginModal
        open={loginModalOpen}
        busy={authBusy}
        error={authError}
        notice={authNotice}
        initialMode={loginMode}
        onClose={() => {
          if (!authBusy) setLoginModalOpen(false);
        }}
        onClearFeedback={() => {
          setAuthError('');
          setAuthNotice('');
        }}
        onGoogleSignIn={() => void handleGoogleSignIn()}
        onEmailSignIn={(email, password) => void handleEmailSignIn(email, password)}
        onEmailSignUp={(email, password, displayName, username) =>
          void handleEmailSignUp(email, password, displayName, username)
        }
        onCheckUsernameAvailability={(raw) => isUsernameAvailable(raw)}
        onPasswordReset={(email) => handlePasswordReset(email)}
        onApplyResetCode={(linkOrCode, newPassword) =>
          handleApplyResetCode(linkOrCode, newPassword)
        }
      />

      <GuideBookModal
        open={guideOpen}
        initialCategory={libCat}
        questions={allQuestions}
        onClose={() => setGuideOpen(false)}
        onToast={showToast}
      />

      <FeedbackModal
        open={feedbackOpen}
        user={user}
        username={userUsername || undefined}
        myMessages={myFeedback}
        loadingMessages={myFeedbackLoading}
        ticketReplies={repliesByTicket}
        loadingRepliesMap={loadingRepliesMap}
        onClose={() => setFeedbackOpen(false)}
        onOpenLogin={() => openLoginModal('login')}
        onSubmit={handleSubmitFeedback}
        onLoadReplies={loadTicketReplies}
        onSendReply={(ticket, msg) => handleSendTicketReply(ticket, msg, 'user')}
        onRespondDeletionRequest={handleUserRespondDeletionRequest}
        onDeleteMine={handleDeleteMyFeedback}
        onToast={showToast}
      />

      <ReportMistakeModal
        target={reportTarget}
        user={user}
        username={userUsername || undefined}
        onClose={() => setReportTarget(null)}
        onOpenLogin={() => openLoginModal('login')}
        onSubmit={handleSubmitMistakeReport}
      />

      <SubmitQuestionModal
        open={submitQuestionOpen}
        onClose={() => setSubmitQuestionOpen(false)}
        user={user}
        username={userUsername}
        categories={Object.keys(countCategories(allQuestions))}
        onRequireLogin={() => openLoginModal('login')}
        onRequireUsername={() => goTab('profile')}
        onToast={showToast}
      />

      <ResetPasswordModal
        oobCode={resetOobCode}
        onClose={() => {
          setResetOobCode(null);
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete('mode');
            url.searchParams.delete('oobCode');
            url.searchParams.delete('apiKey');
            url.searchParams.delete('lang');
            window.history.replaceState(null, '', url.pathname + url.search + url.hash);
          } catch {
            // ignore
          }
        }}
        onSuccess={() => {
          showToast('পাসওয়ার্ড পরিবর্তন হয়েছে! এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন।');
        }}
      />

      <AdminNotificationsModal
        open={isAdmin && adminNotifOpen}
        items={adminFeedback}
        seenKeys={seenNotifKeys}
        onClose={() => setAdminNotifOpen(false)}
        onMarkAllSeen={() => {
          markNotifKeysSeen(adminActionableTickets.map(getAdminNotificationKey));
          showToast('সব নোটিফিকেশন দেখা হয়েছে হিসেবে চিহ্নিত');
        }}
        onSelectTicket={(ticket) => {
          markNotifKeysSeen([getAdminNotificationKey(ticket)]);
          setAdminNotifOpen(false);
          setFocusTicketRequest({ id: ticket.id, seq: Date.now() });
          goTab('up');
        }}
        onOpenInbox={() => {
          markNotifKeysSeen(adminActionableTickets.map(getAdminNotificationKey));
          setAdminNotifOpen(false);
          if (adminActionableTickets[0]) {
            setFocusTicketRequest({
              id: adminActionableTickets[0].id,
              seq: Date.now(),
            });
          }
          goTab('up');
        }}
        onToast={showToast}
      />

      <ChallengeModal
        open={challengeModalOpen}
        onClose={() => {
          setChallengeModalOpen(false);
          setChallengeTargetOpponent(null);
        }}
        questions={allQuestions}
        creatorName={sanitizePublicDisplayName(user?.displayName || userUsername || 'বন্ধু')}
        user={user}
        username={userUsername || undefined}
        targetOpponent={challengeTargetOpponent}
        onClearTargetOpponent={() => setChallengeTargetOpponent(null)}
        onRequireLogin={() => openLoginModal('login')}
        onStartChallenge={(picked, label, room) => {
          if (room) {
            void handleStartLiveRoom(room);
            return;
          }
          setActiveRoom(null);
          setActiveRoomId(null);
          setActiveChallenge({
            c: sanitizePublicDisplayName(user?.displayName || userUsername || 'বন্ধু'),
            ids: picked.map((q) => stableQuestionId(q.cat, q.q)),
            t: picked.length,
            l: label,
          });
          startSession(picked, {
            ...setup,
            mode: 'exam',
            n: String(picked.length),
            min: String(Math.max(5, Math.ceil(picked.length * 0.75))),
            neg: '0.25',
            shuf: false,
            sopt: true,
          });
        }}
        onOpenScorecard={(roomId, rm) => openScorecard(roomId, rm || null, true)}
        onToast={showToast}
      />

      <LiveScorecardModal
        open={scorecardModal.open}
        roomId={scorecardModal.roomId}
        initialRoom={scorecardModal.room}
        user={user}
        onClose={() =>
          setScorecardModal({ open: false, roomId: null, room: null, fromList: false })
        }
        onBackToList={
          scorecardModal.fromList
            ? () => {
                setScorecardModal({ open: false, roomId: null, room: null, fromList: false });
                setChallengeModalOpen(true);
              }
            : undefined
        }
        onRequireLogin={() => openLoginModal('login')}
        onPlayRoom={(rm) => {
          void handleStartLiveRoom(rm);
        }}
        onToast={showToast}
      />

      <SyllabusTrackerModal
        open={syllabusOpen}
        onClose={() => setSyllabusOpen(false)}
        history={displayedHistory}
        questions={allQuestions}
        onStartTopicPractice={handleStartTopicPractice}
        onToast={showToast}
      />

      {/* Incoming Live Challenge Accept Banner */}
      {(activeChallenge || activeRoomId) &&
        (!session || !session.live) &&
        activeTab !== 'exam' &&
        allQuestions.length > 0 && (
          <div className="fixed bottom-[76px] left-3 right-3 z-40 mx-auto max-w-lg rounded-2xl border border-brass-line bg-surface p-3.5 shadow-xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-brass">
                {activeRoom ? `লাইভ চ্যালেঞ্জ · #${activeRoom.code}` : 'লাইভ চ্যালেঞ্জ আমন্ত্রণ!'}
              </p>
              <p className="truncate text-xs text-ink-muted">
                {activeRoom
                  ? `${activeRoom.creatorName} · ${activeRoom.questionCount}টি প্রশ্ন`
                  : activeChallenge
                    ? `${activeChallenge.c} · ${activeChallenge.ids.length}টি প্রশ্ন${typeof activeChallenge.sc === 'number' ? ` (স্কোর: ${activeChallenge.sc})` : ''}`
                    : 'লাইভ চ্যালেঞ্জ রুমে যোগ দিন'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {(activeRoomId || activeRoom) && (
                <button
                  type="button"
                  onClick={() => {
                    const id = activeRoom?.id || activeRoomId;
                    if (id) openScorecard(id, activeRoom || null, false);
                  }}
                  className="btn-soft !min-h-0 h-8 px-2.5 text-xs"
                >
                  স্কোরকার্ড
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (activeRoom) {
                    void handleStartLiveRoom(activeRoom);
                    return;
                  }
                  if (activeRoomId && !user) {
                    openLoginModal('login');
                    return;
                  }
                  if (activeChallenge) {
                    const matched = matchChallengeQuestions(activeChallenge.ids);
                    if (!matched.length) {
                      showToast('এই লিংকটি পুরোনো — নতুন চ্যালেঞ্জ লিংক পাঠিয়ে আবার চেষ্টা করুন।');
                      return;
                    }
                    startSession(matched, {
                      ...setup,
                      mode: 'exam',
                      n: String(matched.length),
                      min: String(Math.max(5, Math.ceil(matched.length * 0.75))),
                      neg: '0.25',
                      shuf: false,
                      sopt: true,
                    });
                  }
                }}
                className="btn-brass !min-h-0 h-8 px-3 text-xs"
              >
                খেলুন
              </button>
              <button
                type="button"
                onClick={clearActiveChallengeAll}
                className="rounded-lg p-1.5 text-ink-soft hover:bg-surface-subtle hover:text-ink cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

      <ConfirmModal
        state={confirmState}
        onClose={() => setConfirmState(null)}
      />

      <Toast message={toastMsg} />
    </div>
  );
}
