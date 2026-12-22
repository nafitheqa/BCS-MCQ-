export type TabId = 'lib' | 'exam' | 'hist' | 'rank' | 'profile' | 'up';

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  username?: string;
  xp: number;
  streak: number;
  accuracy: number;
  sessionsCount: number;
  correctTotal: number;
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

export interface Question {
  id: string;
  cat: string;
  q: string;
  opts: string[];
  ans: number;
  exp: string;
  src?: 'sheet' | 'cloud';
  auto?: boolean;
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

export interface AppDB {
  questions: Question[];
  history: HistoryEntry[];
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
