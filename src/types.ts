export type TabId = 'lib' | 'exam' | 'contest' | 'blog' | 'anim' | 'games' | 'hist' | 'rank' | 'profile' | 'up';

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  username?: string;
  xp: number;
  streak: number;
  accuracy: number;
  sessionsCount: number;
  correctTotal: number;
  weeklyXp?: number;
  weeklyKey?: string;
  updatedAtMs?: number;
}

export type FeedbackCategory = 'suggestion' | 'correction' | 'bug' | 'contact';
export type FeedbackStatus = 'new' | 'reviewed' | 'resolved' | 'closed';

export interface TicketReply {
  id: string;
  feedbackId: string;
  senderUid: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  senderUsername?: string;
  message: string;
  createdAtMs?: number;
}

export interface FeedbackMessage {
  id: string;
  ticketId: string;
  senderUid: string;
  senderName: string;
  senderUsername?: string;
  senderEmail: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  refTicketId?: string;
  refTicketDocId?: string;
  status: FeedbackStatus;
  adminReply?: string;
  replyCount: number;
  lastReplyBy?: 'user' | 'admin';
  closedAtMs?: number;
  reopenedAtMs?: number;
  reopenCount?: number;
  deletionRequested?: boolean;
  deletionRequestReason?: string;
  deletionRequestedAtMs?: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type MistakeReportType =
  | 'wrong_answer'
  | 'typo'
  | 'explanation'
  | 'options'
  | 'other';

export type MistakeReportSource = 'library' | 'practice' | 'exam' | 'review';

export type MistakeReportStatus = 'open' | 'resolved';

export interface MistakeReport {
  id: string;
  reporterUid: string;
  reporterName: string;
  reporterUsername?: string;
  questionId: string;
  questionCat: string;
  questionText: string;
  questionRef: string;
  mistakeType: MistakeReportType;
  comment: string;
  source: MistakeReportSource;
  status: MistakeReportStatus;
  adminNote?: string;
  resolvedAtMs?: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

/**
 * Intentionally excludes answer index and explanation so answers can NEVER
 * be revealed or leaked during a live exam.
 */
export interface ReportMistakeTarget {
  questionId: string;
  questionCat: string;
  questionText: string;
  questionRef: string;
  source: MistakeReportSource;
}

export interface Question {
  id: string;
  cat: string;
  q: string;
  opts: string[];
  ans: number;
  exp: string;
  src?: 'sheet' | 'cloud' | 'submitted';
  auto?: boolean;
  submittedBy?: string;
  submissionSource?: string;
  excludeFromContests?: boolean;
}

// ==================== Feature 2: Submitted Questions ====================

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface SubmittedQuestion {
  id: string;
  submitterUid: string;
  submitterName: string;
  submitterUsername: string;
  dhakaDate: string; // YYYY-MM-DD in Asia/Dhaka
  cat: string;
  q: string;
  opts: string[]; // exactly 4 options
  ans: number; // 0..3
  exp: string;
  source: string;
  status: SubmissionStatus;
  adminNote?: string;
  approvedAtMs?: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

// ==================== Features 3–9: Contests, Registration, Exam, Results, Print ====================

export type ContestType = 'weekly' | 'monthly' | 'special' | 'model';
export type ContestStatus = 'draft' | 'published' | 'trashed';

export interface Contest {
  id: string;
  title: string;
  description?: string;
  type: ContestType;
  status: ContestStatus;
  trashedFromStatus?: 'draft' | 'published';
  trashedAtMs?: number;
  questionCount: 30 | 50;
  durationMinutes?: number;
  marksPerQuestion: number;
  negativeMark: number;
  startAtMs: number;
  endAtMs: number;
  resultAtMs: number;
  regDeadlineMs: number;
  resultsPublished: boolean;
  resultsPublishedAtMs?: number;
  paperPublished?: boolean;
  paperPublishedAtMs?: number;
  autoRepeatWeekly: boolean;
  secretCount: number;
  bankCount: number;
  copiedFromId?: string;
  nextRepeatCreated?: boolean;
  createdBy: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

/**
 * Exam question item WITHOUT answer index or explanation.
 * Safe to serve to approved registered candidates strictly during the live window.
 */
export interface ContestQuestionPublic {
  idx: number; // 0..questionCount-1
  cat: string;
  q: string;
  opts: string[];
}

/**
 * Admin-only full contest question with answer, explanation & origin.
 */
export interface ContestQuestionFull extends ContestQuestionPublic {
  ans: number;
  exp: string;
  origin: 'secret' | 'bank';
}

export interface ContestAnswerKeyItem {
  idx: number;
  ans: number;
  exp: string;
}

export interface ContestRollProfile {
  uid: string;
  fullName: string;
  username?: string;
  roll: string; // permanent unique 6-digit string e.g. "100001"
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type RegistrationStatus = 'pending' | 'approved' | 'rejected';

export interface ContestRegistration {
  uid: string;
  contestId: string;
  fullName: string;
  username?: string;
  roll: string; // 6-digit permanent roll
  status: RegistrationStatus;
  addedByAdmin?: boolean;
  registeredAtMs?: number;
  updatedAtMs?: number;
}

export type ContestSubmitReason =
  | 'manual'
  | 'auto_timeout'
  | 'auto_tab_leave';

export interface ContestAttempt {
  uid: string;
  contestId: string;
  roll: string;
  fullName: string;
  username?: string;
  setCode: string; // ক / খ / গ / ঘ
  /** displayIdx -> picked originalOptIdx (or displayOptIdx stored directly matching originalQuestionIndex!) */
  answers: Record<string, number>; // key = String(originalQuestionIndex), value = originalOptionIndex
  agreedToRules: boolean;
  status: 'in_progress' | 'submitted';
  tabWarnings: number;
  submitReason?: ContestSubmitReason;
  retryCount: number;
  lastRetryNote?: string;
  startedAtMs?: number;
  submittedAtMs?: number;
  updatedAtMs?: number;
}

export interface ContestResultEntry {
  uid: string;
  contestId: string;
  roll: string;
  fullName: string;
  username?: string;
  setCode: string;
  score: number;
  fullMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  secsTaken: number;
  rank: number;
  certSerial: string;
  submittedAtMs?: number;
  publishedAtMs?: number;
}

export interface CertificateVerification {
  id: string; // `${contestId}-${roll}`
  name: string;
  contestTitle: string;
  rank: number;
  serial: string;
  issuedDateMs?: number;
}

export interface HistoryEntry {
  id?: string;
  d: number;
  mode: 'exam' | 'practice';
  total: number;
  c: number;
  w: number;
  s: number;
  score: number;
  neg: number;
  secs: number;
  cm: Record<string, [number, number]>;
}

export interface SyncOp {
  t: 'add' | 'update' | 'del';
  key?: { cat: string; q: string };
  row?: {
    cat: string;
    q: string;
    opts: string[];
    ans: number;
    exp: string;
  };
}

export interface SyncState {
  url: string;
  mirror: boolean;
  last: number;
  msg: string;
  script: string;
  token: string;
  queue: SyncOp[];
  pushErr: string;
  holdUntil: number;
}

export interface ArchivedStats {
  sessionsCount: number;
  examSessions: number;
  correctTotal: number;
  wrongTotal: number;
  totalQuestions: number;
  totalTimeSecs: number;
  bestPct: number;
  bestStreak: number;
  lastStreak: number;
  lastActiveDay: string;
  subjectTotals: Record<string, [number, number]>;
}

export interface AppDB {
  questions: Question[];
  history: HistoryEntry[];
  archivedStats?: ArchivedStats;
  sync: SyncState;
}

export interface ExamSetup {
  cats: string[];
  mode: 'practice' | 'exam';
  n: string;
  min: string;
  neg: string;
  shuf: boolean;
  sopt: boolean;
}

export interface ActiveSession {
  live: boolean;
  done: boolean;
  exam: boolean;
  qs: Question[];
  pick: number[];
  flagged: boolean[];
  i: number;
  showExp: boolean;
  neg: number;
  total: number;
  start: number;
  secs: number;
  c: number;
  w: number;
  s: number;
  score: number;
  max: number;
  cm: Record<string, [number, number]>;
}

export interface ConfirmModalState {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}


