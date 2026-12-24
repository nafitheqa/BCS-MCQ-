import { initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getAuth,
  linkWithCredential,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { cleanExplanationText } from './parser';
import {
  normalizeUsername,
  sanitizeArchivedStats,
  sanitizePublicDisplayName,
  validateUsername,
} from './gamification';
import type {
  ArchivedStats,
  FeedbackCategory,
  FeedbackMessage,
  FeedbackStatus,
  HistoryEntry,
  LeaderboardEntry,
  MistakeReport,
  MistakeReportSource,
  MistakeReportStatus,
  MistakeReportType,
  Question,
  TicketReply,
} from '../types';

export const OWNER_ADMIN_EMAIL = 'nafitheqa@gmail.com';

const app = initializeApp(firebaseConfig);
// Pass explicit firestoreDatabaseId per provisioned Enterprise database + auto-detect long-polling for restricted networks/iframes
export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  firebaseConfig.firestoreDatabaseId,
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const sheetsProvider = new GoogleAuthProvider();
sheetsProvider.addScope(SHEETS_SCOPE);
sheetsProvider.setCustomParameters({
  login_hint: OWNER_ADMIN_EMAIL,
});

// Strictly in-memory token cache (never stored in localStorage or sessionStorage)
let cachedSheetsAccessToken: string | null = null;

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export function clearSheetsAccessToken(): void {
  cachedSheetsAccessToken = null;
}

export function isOwnerAdmin(user: User | null): boolean {
  if (!user) return false;
  return (
    user.emailVerified === true &&
    (user.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL
  );
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। আবার যাচাই করুন।';
    case 'auth/user-not-found':
      return 'এই ইমেইলে কোনো একাউন্ট পাওয়া যায়নি।';
    case 'auth/email-already-in-use':
      return 'এই ইমেইল দিয়ে আগে থেকেই একাউন্ট খোলা আছে। লগইন করুন।';
    case 'auth/weak-password':
      return 'পাসওয়ার্ড অন্তত ৮ অক্ষরের (এবং শক্তিশালী) হতে হবে।';
    case 'auth/invalid-email':
      return 'সঠিক ইমেইল ঠিকানা দিন।';
    case 'auth/too-many-requests':
      return 'অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    case 'auth/operation-not-allowed':
      return 'Firebase Console-এ Email/Password লগইন চালু নেই। Authentication → Sign-in method থেকে চালু করুন।';
    case 'auth/requires-recent-login':
      return 'নিরাপত্তার জন্য আবার লগইন করে চেষ্টা করুন।';
    case 'auth/provider-already-linked':
      return 'এই একাউন্টে আগেই পাসওয়ার্ড সেট করা আছে।';
    case 'auth/expired-action-code':
      return 'রিসেট লিংকের মেয়াদ শেষ হয়ে গেছে। নতুন লিংক নিন অথবা প্রোফাইল থেকে সরাসরি পাসওয়ার্ড পরিবর্তন করুন।';
    case 'auth/invalid-action-code':
      return 'এই রিসেট লিংকটি অবৈধ বা আগে থেকেই ব্যবহৃত/বাতিল হয়ে গেছে।';
    case 'auth/user-disabled':
      return 'এই একাউন্টটি সাময়িকভাবে বন্ধ আছে।';
    case 'auth/popup-closed-by-user':
      return '';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'প্রক্রিয়াটি সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।';
  }
}

const PENDING_USERNAME_PREFIX = 'bcs_pending_username_';

export function savePendingUsername(uid: string, rawUsername: string): void {
  const clean = normalizeUsername(rawUsername);
  if (!uid || validateUsername(clean)) return;
  try {
    localStorage.setItem(`${PENDING_USERNAME_PREFIX}${uid}`, clean);
  } catch {
    // ignore
  }
}

export function consumePendingUsername(uid: string): string {
  if (!uid) return '';
  try {
    const key = `${PENDING_USERNAME_PREFIX}${uid}`;
    const val = localStorage.getItem(key) || '';
    localStorage.removeItem(key);
    return normalizeUsername(val);
  } catch {
    return '';
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
  desiredUsername?: string,
): Promise<{ user: User; claimedUsername: string }> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const safeName = sanitizePublicDisplayName(displayName, 'শিক্ষার্থী');
  await updateProfile(cred.user, { displayName: safeName });
  await upsertUserProfile(cred.user, safeName).catch(() => {
    // Will retry on auth sync
  });
  let claimedUsername = '';
  if (desiredUsername && !validateUsername(desiredUsername)) {
    try {
      claimedUsername = await claimUsername(cred.user, desiredUsername);
    } catch {
      savePendingUsername(cred.user.uid, desiredUsername);
    }
  }
  return { user: cred.user, claimedUsername };
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(): Promise<void> {
  const current = auth.currentUser;
  if (!current) throw new Error('আগে লগইন করুন।');
  await sendEmailVerification(current);
}

export async function refreshCurrentUser(): Promise<User | null> {
  const current = auth.currentUser;
  if (!current) return null;
  await current.reload();
  return auth.currentUser;
}

export function hasPasswordProvider(user: User | null): boolean {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

export function hasGoogleProvider(user: User | null): boolean {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'google.com');
}

/**
 * Verifies the owner-admin's separate password directly against Firebase Auth servers.
 * Zero hardcoded or locally-stored passwords/hashes.
 */
export async function verifyAdminPassword(password: string): Promise<void> {
  const current = auth.currentUser;
  if (!current || !isOwnerAdmin(current) || !current.email) {
    throw new Error('শুধুমাত্র যাচাইকৃত Admin একাউন্ট থেকে আনলক করা যাবে।');
  }
  const credential = EmailAuthProvider.credential(current.email, password);
  await reauthenticateWithCredential(current, credential);
}

/**
 * Allows a Google-only verified owner-admin to set a separate password once
 * using Firebase Auth's linkWithCredential (stored securely by Firebase servers).
 */
export async function setAdminPasswordForGoogleUser(
  newPassword: string,
): Promise<void> {
  const current = auth.currentUser;
  if (!current || !isOwnerAdmin(current) || !current.email) {
    throw new Error('শুধুমাত্র যাচাইকৃত Admin একাউন্টে পাসওয়ার্ড সেট করা যাবে।');
  }
  if (newPassword.length < 8) {
    throw new Error('পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।');
  }
  const credential = EmailAuthProvider.credential(current.email, newPassword);
  await linkWithCredential(current, credential);
}

/**
 * Lets any signed-in Google-linked user (including the Admin) immediately set or reset
 * their password after a fresh Google popup reauthentication — bypassing email links entirely.
 */
export async function changePasswordWithGoogleReauth(
  newPassword: string,
): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('আগে একাউন্টে লগইন করুন।');
  }
  if (newPassword.length < 8) {
    throw new Error('নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।');
  }
  const verifyProvider = new GoogleAuthProvider();
  verifyProvider.setCustomParameters({
    prompt: 'select_account',
    login_hint: current.email,
  });
  await reauthenticateWithPopup(current, verifyProvider);
  if (hasPasswordProvider(current)) {
    await updatePassword(current, newPassword);
  } else {
    const cred = EmailAuthProvider.credential(current.email, newPassword);
    await linkWithCredential(current, cred);
  }
}

/**
 * Lets an Email/Password user change their password in-app after verifying their current password.
 */
export async function changePasswordWithCurrent(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('আগে একাউন্টে লগইন করুন।');
  }
  if (newPassword.length < 8) {
    throw new Error('নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।');
  }
  const cred = EmailAuthProvider.credential(current.email, currentPassword);
  await reauthenticateWithCredential(current, cred);
  await updatePassword(current, newPassword);
}

export async function verifyResetCode(oobCode: string): Promise<string> {
  return verifyPasswordResetCode(auth, oobCode);
}

export async function confirmResetPassword(
  oobCode: string,
  newPassword: string,
): Promise<void> {
  await confirmPasswordReset(auth, oobCode, newPassword);
}

export function extractOobCode(rawInput: string): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    const code = url.searchParams.get('oobCode');
    if (code) return code.trim();
  } catch {
    // Not a full URL; check query pattern or bare code
  }
  const match = trimmed.match(/[?&]oobCode=([^&\s]+)/);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed;
}

export async function applyPasswordResetFromInput(
  rawLinkOrCode: string,
  newPassword: string,
): Promise<string> {
  const code = extractOobCode(rawLinkOrCode);
  if (!code || code.length < 12) {
    throw new Error('ইমেইলে পাওয়া সঠিক রিসেট লিংক বা কোড পেস্ট করুন।');
  }
  if (newPassword.length < 8) {
    throw new Error('নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।');
  }
  const email = await verifyPasswordResetCode(auth, code);
  await confirmPasswordReset(auth, code, newPassword);
  return email;
}

export async function updateUserDisplayName(
  user: User,
  newName: string,
): Promise<string> {
  const safeName = sanitizePublicDisplayName(newName, 'শিক্ষার্থী');
  await updateProfile(user, { displayName: safeName });
  await upsertUserProfile(user, safeName);
  return safeName;
}

/**
 * Requests Google Sheets permission exclusively for the verified owner admin
 * so new questions can be appended directly to their Google Sheet without Apps Script.
 */
export async function connectGoogleSheetsAdmin(): Promise<string> {
  const current = auth.currentUser;
  if (!current || !isOwnerAdmin(current)) {
    throw new Error('শুধুমাত্র Admin একাউন্ট থেকে Google Sheet সংযুক্ত করা যাবে।');
  }
  const result = await reauthenticateWithPopup(current, sheetsProvider).catch(
    () => signInWithPopup(auth, sheetsProvider),
  );
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google Sheets অনুমতি পাওয়া যায়নি। আবার চেষ্টা করুন।');
  }
  cachedSheetsAccessToken = credential.accessToken;
  return credential.accessToken;
}

export async function signOutUser(): Promise<void> {
  cachedSheetsAccessToken = null;
  await signOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function upsertUserProfile(
  user: User,
  overrideName?: string,
): Promise<void> {
  if (!user.email) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeName = (
    overrideName ||
    user.displayName ||
    user.email.split('@')[0] ||
    'Learner'
  ).slice(0, 120);
  const safeEmail = user.email.slice(0, 254);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await setDoc(
        ref,
        {
          uid: user.uid,
          displayName: safeName,
          email: safeEmail,
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      await setDoc(ref, {
        uid: user.uid,
        displayName: safeName,
        email: safeEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserPrivateData(
  userId: string,
): Promise<{ username?: string; archivedStats?: ArchivedStats } | null> {
  const path = `users/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    const raw = typeof data.username === 'string' ? normalizeUsername(data.username) : '';
    const archivedStats =
      data.archivedStats && typeof data.archivedStats === 'object'
        ? sanitizeArchivedStats(data.archivedStats as Partial<ArchivedStats>)
        : undefined;
    return {
      username: raw && !validateUsername(raw) ? raw : undefined,
      archivedStats,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveArchivedStats(
  userId: string,
  stats: ArchivedStats,
): Promise<ArchivedStats> {
  const path = `users/${userId}`;
  const clean = sanitizeArchivedStats(stats);
  try {
    await updateDoc(doc(db, 'users', userId), {
      archivedStats: clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function isUsernameAvailable(
  rawUsername: string,
  currentUid?: string,
): Promise<{
  clean: string;
  validError: string | null;
  available: boolean;
  ownedByMe: boolean;
}> {
  const clean = normalizeUsername(rawUsername);
  const validError = validateUsername(clean);
  if (validError) {
    return { clean, validError, available: false, ownedByMe: false };
  }
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    if (!snap.exists()) {
      return { clean, validError: null, available: true, ownedByMe: false };
    }
    const ownedByMe = Boolean(currentUid && snap.data()?.uid === currentUid);
    return {
      clean,
      validError: null,
      available: ownedByMe,
      ownedByMe,
    };
  } catch {
    return { clean, validError: null, available: false, ownedByMe: false };
  }
}

export async function claimUsername(
  user: User,
  rawUsername: string,
  previousUsername?: string,
  stats?: {
    xp: number;
    streak: number;
    accuracy: number;
    sessionsCount: number;
    correctTotal: number;
    weeklyXp?: number;
    weeklyKey?: string;
  },
): Promise<string> {
  if (!user.email) {
    throw new Error('ইউজারনেম সেট করতে আগে লগইন করুন।');
  }
  const clean = normalizeUsername(rawUsername);
  const validError = validateUsername(clean);
  if (validError) {
    throw new Error(validError);
  }

  const targetRef = doc(db, 'usernames', clean);
  const userRef = doc(db, 'users', user.uid);
  const lbRef = doc(db, 'leaderboard', user.uid);

  try {
    const [targetSnap, userSnap, lbSnap] = await Promise.all([
      getDoc(targetRef),
      getDoc(userRef),
      getDoc(lbRef),
    ]);

    if (targetSnap.exists() && targetSnap.data()?.uid !== user.uid) {
      throw new Error(`@${clean} ইউজারনেমটি আগেই নেওয়া হয়ে গেছে। অন্য একটি বেছে নিন।`);
    }

    const oldFromProfile =
      typeof userSnap.data()?.username === 'string'
        ? normalizeUsername(userSnap.data()?.username)
        : '';
    const oldClean = normalizeUsername(previousUsername || oldFromProfile);

    let oldSnap = null;
    if (oldClean && oldClean !== clean && !validateUsername(oldClean)) {
      oldSnap = await getDoc(doc(db, 'usernames', oldClean));
    }

    const batch = writeBatch(db);
    batch.set(targetRef, {
      uid: user.uid,
      updatedAt: serverTimestamp(),
    });

    if (oldSnap?.exists() && oldSnap.data()?.uid === user.uid) {
      batch.delete(oldSnap.ref);
    }

    if (userSnap.exists()) {
      batch.update(userRef, {
        username: clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      const safeName = (user.displayName || user.email.split('@')[0] || 'Learner').slice(0, 120);
      batch.set(userRef, {
        uid: user.uid,
        displayName: safeName,
        email: user.email.slice(0, 254),
        username: clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (lbSnap.exists()) {
      batch.update(lbRef, {
        username: clean,
        updatedAt: serverTimestamp(),
      });
    } else if (stats) {
      const publicName = sanitizePublicDisplayName(
        user.displayName || user.email.split('@')[0],
        'শিক্ষার্থী',
      );
      const weeklyPayload =
        typeof stats.weeklyXp === 'number' &&
        typeof stats.weeklyKey === 'string' &&
        /^[0-9]{4}-W[0-9]{2}$/.test(stats.weeklyKey)
          ? {
              weeklyXp: Math.max(0, Math.min(1000000, Math.round(stats.weeklyXp))),
              weeklyKey: stats.weeklyKey,
            }
          : {};
      batch.set(lbRef, {
        uid: user.uid,
        displayName: publicName,
        username: clean,
        xp: Math.max(0, Math.min(1000000, Math.round(stats.xp || 0))),
        streak: Math.max(0, Math.min(10000, Math.round(stats.streak || 0))),
        accuracy: Math.max(0, Math.min(100, Math.round(stats.accuracy || 0))),
        sessionsCount: Math.max(0, Math.min(100000, Math.round(stats.sessionsCount || 0))),
        correctTotal: Math.max(0, Math.min(1000000, Math.round(stats.correctTotal || 0))),
        ...weeklyPayload,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return clean;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('@')) {
      throw error;
    }
    if (error instanceof Error && error.message.includes('ইউজারনেম')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `usernames/${clean}`);
  }
}

function sanitizeCategoryMap(
  cm: Record<string, [number, number]>,
): Record<string, [number, number]> {
  const clean: Record<string, [number, number]> = {};
  Object.entries(cm || {})
    .slice(0, 60)
    .forEach(([k, v]) => {
      const key = String(k).slice(0, 120);
      if (Array.isArray(v) && v.length === 2) {
        clean[key] = [
          Math.max(0, Math.min(2000, Number(v[0]) || 0)),
          Math.max(0, Math.min(2000, Number(v[1]) || 0)),
        ];
      }
    });
  return clean;
}

export async function saveCloudSession(
  userId: string,
  entry: HistoryEntry,
): Promise<string> {
  const sessionId = `s_${entry.d}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${userId}/sessions/${sessionId}`;
  const ref = doc(db, 'users', userId, 'sessions', sessionId);

  const safeTotal = Math.max(1, Math.min(2000, Math.round(entry.total)));
  const safeC = Math.max(0, Math.min(safeTotal, Math.round(entry.c)));
  const safeW = Math.max(0, Math.min(safeTotal - safeC, Math.round(entry.w)));
  const safeS = Math.max(0, safeTotal - safeC - safeW);

  const payload = {
    ownerId: userId,
    mode: entry.mode === 'exam' ? 'exam' : 'practice',
    total: safeTotal,
    c: safeC,
    w: safeW,
    s: safeS,
    score: Math.max(-2000, Math.min(2000, Number(entry.score) || 0)),
    neg: Math.max(0, Math.min(10, Number(entry.neg) || 0)),
    secs: Math.max(0, Math.min(86400, Math.round(entry.secs) || 0)),
    d: Number(entry.d) > 0 ? Number(entry.d) : Date.now(),
    cm: sanitizeCategoryMap(entry.cm),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return sessionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchCloudSessions(userId: string): Promise<HistoryEntry[]> {
  const colPath = `users/${userId}/sessions`;
  try {
    const q = query(
      collection(db, 'users', userId, 'sessions'),
      where('ownerId', '==', userId),
      limit(100),
    );
    const snap = await getDocs(q);
    const items: HistoryEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        d: Number(data.d) || Date.now(),
        mode: data.mode === 'exam' ? 'exam' : 'practice',
        total: Number(data.total) || 0,
        c: Number(data.c) || 0,
        w: Number(data.w) || 0,
        s: Number(data.s) || 0,
        score: Number(data.score) || 0,
        neg: Number(data.neg) || 0,
        secs: Number(data.secs) || 0,
        cm: (data.cm && typeof data.cm === 'object' ? data.cm : {}) as Record<
          string,
          [number, number]
        >,
      };
    });
    return items.sort((a, b) => b.d - a.d).slice(0, 100);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function clearCloudSessions(userId: string): Promise<void> {
  const colPath = `users/${userId}/sessions`;
  try {
    const q = query(
      collection(db, 'users', userId, 'sessions'),
      where('ownerId', '==', userId),
      limit(100),
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

export async function fetchAdminConfig(): Promise<{
  sheetUrl: string;
  mirror: boolean;
  editSheetUrl: string;
} | null> {
  const path = 'appConfig/main';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'main'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      sheetUrl: typeof data.sheetUrl === 'string' ? data.sheetUrl : '',
      mirror: Boolean(data.mirror),
      editSheetUrl: typeof data.editSheetUrl === 'string' ? data.editSheetUrl : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAdminConfig(
  adminUid: string,
  sheetUrl: string,
  mirror: boolean,
  editSheetUrl?: string,
): Promise<void> {
  const path = 'appConfig/main';
  const safeUrl = sheetUrl.trim().slice(0, 1000);
  if (safeUrl && !safeUrl.startsWith('https://')) return;
  const payload: Record<string, unknown> = {
    sheetUrl: safeUrl,
    mirror: Boolean(mirror),
    updatedBy: adminUid,
    updatedAt: serverTimestamp(),
  };
  if (typeof editSheetUrl === 'string') {
    const safeEdit = editSheetUrl.trim().slice(0, 1000);
    if (
      safeEdit === '' ||
      safeEdit.startsWith('https://docs.google.com/spreadsheets/')
    ) {
      payload.editSheetUrl = safeEdit;
    }
  }
  try {
    await setDoc(doc(db, 'appConfig', 'main'), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- Direct Cloud Question Bank (No Apps Script Needed) ----------
function makeSafeQuestionId(rawId?: string): string {
  const cleaned = (rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length >= 1 && cleaned.length <= 128) return cleaned;
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeQuestionPayload(q: Question) {
  const opts = (Array.isArray(q.opts) ? q.opts : [])
    .map((o) => String(o ?? '').trim())
    .filter(Boolean)
    .slice(0, 6);
  const ans = Math.max(0, Math.min(Math.max(0, opts.length - 1), Math.floor(Number(q.ans) || 0)));
  return {
    cat: String(q.cat || 'Uncategorized').trim().slice(0, 120) || 'Uncategorized',
    q: String(q.q || '').trim().slice(0, 2000),
    opts,
    ans,
    exp: cleanExplanationText(String(q.exp || '')).slice(0, 4000),
  };
}

export async function fetchCloudQuestions(): Promise<Question[]> {
  const colPath = 'questions';
  try {
    const q = query(collection(db, 'questions'), limit(2000));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const opts = Array.isArray(data.opts) ? data.opts.map((x) => String(x)) : [];
        if (!data.q || opts.length < 2) return null;
        return {
          id: d.id,
          cat: String(data.cat || 'Uncategorized'),
          q: String(data.q),
          opts,
          ans: Math.max(0, Math.min(opts.length - 1, Number(data.ans) || 0)),
          exp: typeof data.exp === 'string' ? cleanExplanationText(data.exp) : '',
          src: 'cloud' as const,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveCloudQuestionsBatch(questions: Question[]): Promise<Question[]> {
  const colPath = 'questions';
  const saved: Question[] = [];
  const chunkSize = 400;
  try {
    for (let i = 0; i < questions.length; i += chunkSize) {
      const slice = questions.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      slice.forEach((rawQ) => {
        const id = makeSafeQuestionId(rawQ.id);
        const payload = sanitizeQuestionPayload(rawQ);
        if (!payload.q || payload.opts.length < 2) return;
        const ref = doc(db, 'questions', id);
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        saved.push({
          ...rawQ,
          ...payload,
          id,
          src: 'cloud',
        });
      });
      await batch.commit();
    }
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

export async function updateCloudQuestion(q: Question): Promise<void> {
  const id = makeSafeQuestionId(q.id);
  const path = `questions/${id}`;
  const payload = sanitizeQuestionPayload(q);
  if (!payload.q || payload.opts.length < 2) return;
  try {
    await updateDoc(doc(db, 'questions', id), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudQuestion(id: string): Promise<void> {
  const safeId = makeSafeQuestionId(id);
  const path = `questions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'questions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCloudQuestionsBatch(ids: string[]): Promise<void> {
  const colPath = 'questions';
  const chunkSize = 400;
  try {
    for (let i = 0; i < ids.length; i += chunkSize) {
      const slice = ids.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      slice.forEach((id) => batch.delete(doc(db, 'questions', makeSafeQuestionId(id))));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

// ---------- Public Non-PII Leaderboard (/leaderboard/{userId}) ----------
export async function upsertLeaderboardEntry(
  user: User,
  stats: {
    xp: number;
    streak: number;
    accuracy: number;
    sessionsCount: number;
    correctTotal: number;
    weeklyXp?: number;
    weeklyKey?: string;
  },
  overrideName?: string,
  overrideUsername?: string,
): Promise<void> {
  const path = `leaderboard/${user.uid}`;
  const lbRef = doc(db, 'leaderboard', user.uid);
  const publicName = sanitizePublicDisplayName(
    overrideName || user.displayName || user.email?.split('@')[0],
    'শিক্ষার্থী',
  );

  let resolvedUsername =
    overrideUsername && !validateUsername(overrideUsername)
      ? normalizeUsername(overrideUsername)
      : '';

  if (!resolvedUsername) {
    try {
      const existing = await getDoc(lbRef);
      const prev = existing.exists() ? existing.data()?.username : '';
      if (typeof prev === 'string' && !validateUsername(prev)) {
        resolvedUsername = normalizeUsername(prev);
      }
    } catch {
      // Non-fatal
    }
  }

  const payload: Record<string, unknown> = {
    uid: user.uid,
    displayName: publicName,
    xp: Math.max(0, Math.min(1000000, Math.round(stats.xp || 0))),
    streak: Math.max(0, Math.min(10000, Math.round(stats.streak || 0))),
    accuracy: Math.max(0, Math.min(100, Math.round(stats.accuracy || 0))),
    sessionsCount: Math.max(0, Math.min(100000, Math.round(stats.sessionsCount || 0))),
    correctTotal: Math.max(0, Math.min(1000000, Math.round(stats.correctTotal || 0))),
    updatedAt: serverTimestamp(),
  };
  if (
    typeof stats.weeklyXp === 'number' &&
    typeof stats.weeklyKey === 'string' &&
    /^[0-9]{4}-W[0-9]{2}$/.test(stats.weeklyKey)
  ) {
    payload.weeklyXp = Math.max(0, Math.min(1000000, Math.round(stats.weeklyXp)));
    payload.weeklyKey = stats.weeklyKey;
  }
  if (resolvedUsername) {
    payload.username = resolvedUsername;
  }

  try {
    await setDoc(lbRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchLeaderboard(max = 50): Promise<LeaderboardEntry[]> {
  const colPath = 'leaderboard';
  try {
    const q = query(
      collection(db, 'leaderboard'),
      orderBy('xp', 'desc'),
      limit(Math.max(1, Math.min(100, max))),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.updatedAt as { toMillis?: () => number } | undefined;
      const rawUsername =
        typeof data.username === 'string' ? normalizeUsername(data.username) : '';
      return {
        uid: String(data.uid || d.id),
        displayName: sanitizePublicDisplayName(String(data.displayName || ''), 'শিক্ষার্থী'),
        username: rawUsername && !validateUsername(rawUsername) ? rawUsername : undefined,
        xp: Math.max(0, Number(data.xp) || 0),
        streak: Math.max(0, Number(data.streak) || 0),
        accuracy: Math.max(0, Math.min(100, Number(data.accuracy) || 0)),
        sessionsCount: Math.max(0, Number(data.sessionsCount) || 0),
        correctTotal: Math.max(0, Number(data.correctTotal) || 0),
        weeklyXp: typeof data.weeklyXp === 'number' ? Math.max(0, data.weeklyXp) : undefined,
        weeklyKey:
          typeof data.weeklyKey === 'string' && /^[0-9]{4}-W[0-9]{2}$/.test(data.weeklyKey)
            ? data.weeklyKey
            : undefined,
        updatedAtMs: typeof ts?.toMillis === 'function' ? ts.toMillis() : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

// ---------- User Support Tickets & Feedback (/feedback/{feedbackId}) ----------
const TICKET_CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateTicketId(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += TICKET_CODE_CHARS.charAt(
      Math.floor(Math.random() * TICKET_CODE_CHARS.length),
    );
  }
  return `PRG-${code}`;
}

export function normalizeTicketCode(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

function mapFeedbackDoc(id: string, data: Record<string, unknown>): FeedbackMessage {
  const createdTs = data.createdAt as { toMillis?: () => number } | undefined;
  const updatedTs = data.updatedAt as { toMillis?: () => number } | undefined;
  const closedTs = data.closedAt as { toMillis?: () => number } | undefined;
  const reopenedTs = data.reopenedAt as { toMillis?: () => number } | undefined;
  const rawCat = String(data.category || 'suggestion');
  const category: FeedbackCategory =
    rawCat === 'correction' || rawCat === 'bug' || rawCat === 'contact'
      ? rawCat
      : 'suggestion';
  const rawStatus = String(data.status || 'new');
  const status: FeedbackStatus =
    rawStatus === 'reviewed' || rawStatus === 'resolved' || rawStatus === 'closed'
      ? rawStatus
      : 'new';
  const rawUsername =
    typeof data.senderUsername === 'string' ? normalizeUsername(data.senderUsername) : '';
  const ticketId =
    typeof data.ticketId === 'string' && /^[A-Z0-9-]{5,24}$/.test(data.ticketId)
      ? data.ticketId
      : `TKT-${id.slice(-6).toUpperCase()}`;
  const legacyReply = typeof data.adminReply === 'string' ? data.adminReply : undefined;
  const replyCount =
    typeof data.replyCount === 'number' && Number.isFinite(data.replyCount)
      ? Math.max(0, data.replyCount)
      : legacyReply?.trim()
        ? 1
        : 0;
  const lastReplyBy =
    data.lastReplyBy === 'user' || data.lastReplyBy === 'admin'
      ? data.lastReplyBy
      : undefined;

  return {
    id,
    ticketId,
    senderUid: String(data.senderUid || ''),
    senderName: sanitizePublicDisplayName(String(data.senderName || ''), 'শিক্ষার্থী'),
    senderUsername: rawUsername && !validateUsername(rawUsername) ? rawUsername : undefined,
    senderEmail: String(data.senderEmail || ''),
    category,
    subject: String(data.subject || ''),
    message: String(data.message || ''),
    refTicketId:
      typeof data.refTicketId === 'string' && /^[A-Z0-9-]{5,24}$/.test(data.refTicketId)
        ? data.refTicketId
        : undefined,
    refTicketDocId:
      typeof data.refTicketDocId === 'string' && data.refTicketDocId
        ? data.refTicketDocId
        : undefined,
    status,
    adminReply: legacyReply,
    replyCount,
    lastReplyBy,
    closedAtMs: typeof closedTs?.toMillis === 'function' ? closedTs.toMillis() : undefined,
    reopenedAtMs:
      typeof reopenedTs?.toMillis === 'function' ? reopenedTs.toMillis() : undefined,
    reopenCount:
      typeof data.reopenCount === 'number' && Number.isFinite(data.reopenCount)
        ? Math.max(0, Math.floor(data.reopenCount))
        : 0,
    deletionRequested: Boolean(data.deletionRequested),
    deletionRequestReason:
      typeof data.deletionRequestReason === 'string' ? data.deletionRequestReason : undefined,
    deletionRequestedAtMs:
      typeof (data.deletionRequestedAt as { toMillis?: () => number })?.toMillis === 'function'
        ? (data.deletionRequestedAt as { toMillis?: () => number }).toMillis!()
        : undefined,
    createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : undefined,
    updatedAtMs: typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : undefined,
  };
}

export async function submitUserFeedback(
  user: User,
  input: {
    category: FeedbackCategory;
    subject: string;
    message: string;
    senderUsername?: string;
    refTicketId?: string;
  },
): Promise<FeedbackMessage> {
  if (!user.email) {
    throw new Error('মতামত পাঠাতে আগে লগইন করুন।');
  }
  const cleanSubject = String(input.subject || '').trim().slice(0, 120);
  const cleanMessage = String(input.message || '').trim().slice(0, 2000);
  if (cleanSubject.length < 2) {
    throw new Error('বিষয় (Subject) কমপক্ষে ২ অক্ষরের হতে হবে।');
  }
  if (cleanMessage.length < 5) {
    throw new Error('বার্তা কমপক্ষে ৫ অক্ষরের হতে হবে।');
  }

  let resolvedRefCode: string | undefined;
  let resolvedRefDocId: string | undefined;
  const rawRef = normalizeTicketCode(input.refTicketId || '');
  if (rawRef) {
    if (!/^[A-Z0-9-]{5,24}$/.test(rawRef)) {
      throw new Error('সঠিক রেফারেন্স Ticket ID লিখুন (যেমন: PRG-XXXXXX)।');
    }
    const mineSnap = await getDocs(
      query(
        collection(db, 'feedback'),
        where('senderUid', '==', user.uid),
        limit(100),
      ),
    );
    const mineList = mineSnap.docs.map((d) =>
      mapFeedbackDoc(d.id, d.data() as Record<string, unknown>),
    );
    const refTicket = mineList.find(
      (t) => t.ticketId.toUpperCase() === rawRef,
    );
    if (!refTicket) {
      throw new Error(
        `Ticket #${rawRef} আপনার একাউন্টে পাওয়া যায়নি। সঠিক Ticket ID কপি করে দিন।`,
      );
    }
    if (refTicket.status !== 'closed') {
      const statusText =
        refTicket.status === 'resolved'
          ? 'সমাধান হয়েছে — কিন্তু এখনো Closed হয়নি'
          : refTicket.status === 'reviewed'
            ? 'দেখা হয়েছে — এখনো চলমান'
            : 'অপেক্ষমান — এখনো চলমান';
      throw new Error(
        `Ticket #${refTicket.ticketId} রেফারেন্স করে নতুন ইস্যু খোলা যাবে না (${statusText})। শুধুমাত্র অ্যাডমিন সম্পূর্ণ বন্ধ (Closed) করলে রেফারেন্স করা যায় — অনুগ্রহ করে ওই টিকেটেই রিপ্লাই দিন।`,
      );
    }
    resolvedRefCode = refTicket.ticketId;
    resolvedRefDocId = refTicket.id;
  }

  const feedbackId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ticketId = generateTicketId();
  const path = `feedback/${feedbackId}`;
  const safeName = sanitizePublicDisplayName(
    user.displayName || user.email.split('@')[0],
    'শিক্ষার্থী',
  ).slice(0, 80);
  const cleanUsername =
    input.senderUsername && !validateUsername(input.senderUsername)
      ? normalizeUsername(input.senderUsername)
      : '';

  const payload: Record<string, unknown> = {
    ticketId,
    senderUid: user.uid,
    senderName: safeName,
    senderEmail: user.email.slice(0, 254),
    category: input.category,
    subject: cleanSubject,
    message: cleanMessage,
    status: 'new',
    replyCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanUsername) {
    payload.senderUsername = cleanUsername;
  }
  if (resolvedRefCode && resolvedRefDocId) {
    payload.refTicketId = resolvedRefCode;
    payload.refTicketDocId = resolvedRefDocId;
  }

  try {
    await setDoc(doc(db, 'feedback', feedbackId), payload);
    return {
      id: feedbackId,
      ticketId,
      senderUid: user.uid,
      senderName: safeName,
      senderUsername: cleanUsername || undefined,
      senderEmail: user.email.slice(0, 254),
      category: input.category,
      subject: cleanSubject,
      message: cleanMessage,
      refTicketId: resolvedRefCode,
      refTicketDocId: resolvedRefDocId,
      status: 'new',
      replyCount: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMyFeedback(userId: string): Promise<FeedbackMessage[]> {
  const colPath = 'feedback';
  try {
    const q = query(
      collection(db, 'feedback'),
      where('senderUid', '==', userId),
      limit(80),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapFeedbackDoc(d.id, d.data() as Record<string, unknown>))
      .sort(
        (a, b) =>
          (b.updatedAtMs || b.createdAtMs || 0) -
          (a.updatedAtMs || a.createdAtMs || 0),
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchAllFeedbackAdmin(): Promise<FeedbackMessage[]> {
  const colPath = 'feedback';
  try {
    const q = query(
      collection(db, 'feedback'),
      orderBy('updatedAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapFeedbackDoc(d.id, d.data() as Record<string, unknown>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export function subscribeAdminFeedback(
  onData: (items: FeedbackMessage[]) => void,
  onError?: (errInfo: FirestoreErrorInfo) => void,
): () => void {
  const colPath = 'feedback';
  const q = query(
    collection(db, 'feedback'),
    orderBy('updatedAt', 'desc'),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) =>
        mapFeedbackDoc(d.id, d.data() as Record<string, unknown>),
      );
      onData(items);
    },
    (error) => {
      const errInfo: FirestoreErrorInfo = {
        error: error instanceof Error ? error.message : String(error),
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
          emailVerified: auth.currentUser?.emailVerified,
          isAnonymous: auth.currentUser?.isAnonymous,
          tenantId: auth.currentUser?.tenantId,
          providerInfo:
            auth.currentUser?.providerData?.map((provider) => ({
              providerId: provider.providerId,
              email: provider.email,
            })) || [],
        },
        operationType: OperationType.LIST,
        path: colPath,
      };
      console.error('Firestore Listener Error:', JSON.stringify(errInfo));
      onError?.(errInfo);
    },
  );
}

export async function searchFeedbackByTicketIdAdmin(
  rawCode: string,
): Promise<FeedbackMessage[]> {
  const cleanCode = normalizeTicketCode(rawCode);
  if (!/^[A-Z0-9-]{5,24}$/.test(cleanCode)) return [];
  const colPath = 'feedback';
  try {
    const q = query(
      collection(db, 'feedback'),
      where('ticketId', '==', cleanCode),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapFeedbackDoc(d.id, d.data() as Record<string, unknown>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchTicketReplies(
  feedbackId: string,
): Promise<TicketReply[]> {
  const safeId = feedbackId.replace(/[^a-zA-Z0-9_-]/g, '');
  const colPath = `feedback/${safeId}/replies`;
  try {
    const q = query(
      collection(db, 'feedback', safeId, 'replies'),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const createdTs = data.createdAt as { toMillis?: () => number } | undefined;
      const rawUsername =
        typeof data.senderUsername === 'string'
          ? normalizeUsername(data.senderUsername)
          : '';
      return {
        id: d.id,
        feedbackId: String(data.feedbackId || safeId),
        senderUid: String(data.senderUid || ''),
        senderRole: data.senderRole === 'admin' ? 'admin' : 'user',
        senderName: sanitizePublicDisplayName(
          String(data.senderName || ''),
          data.senderRole === 'admin' ? 'Admin' : 'শিক্ষার্থী',
        ),
        senderUsername:
          rawUsername && !validateUsername(rawUsername) ? rawUsername : undefined,
        message: String(data.message || ''),
        createdAtMs:
          typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function sendTicketReply(
  user: User,
  ticket: FeedbackMessage,
  rawMessage: string,
  role: 'user' | 'admin',
  senderUsername?: string,
): Promise<{ reply: TicketReply; nextStatus: FeedbackStatus }> {
  if (!user.email) {
    throw new Error('রিপ্লাই পাঠাতে আগে লগইন করুন।');
  }
  if (ticket.status === 'closed') {
    throw new Error('এই টিকেটটি সম্পূর্ণ বন্ধ (Closed) করা হয়েছে। আর কোনো রিপ্লাই পাঠানো যাবে না।');
  }
  if (role === 'admin' && !isOwnerAdmin(user)) {
    throw new Error('শুধুমাত্র যাচাইকৃত Admin এই ভূমিকা থেকে উত্তর দিতে পারবেন।');
  }
  const cleanMsg = String(rawMessage || '').trim().slice(0, 2000);
  if (!cleanMsg) {
    throw new Error('রিপ্লাই বার্তা ফাঁকা রাখা যাবে না।');
  }

  const safeId = ticket.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const replyId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `feedback/${safeId}/replies/${replyId}`;

  const safeName =
    role === 'admin'
      ? 'প্রজ্ঞাচর্চা অ্যাডমিন'
      : sanitizePublicDisplayName(
          user.displayName || user.email.split('@')[0],
          'শিক্ষার্থী',
        ).slice(0, 80);
  const cleanUsername =
    senderUsername && !validateUsername(senderUsername)
      ? normalizeUsername(senderUsername)
      : '';

  const replyPayload: Record<string, unknown> = {
    feedbackId: safeId,
    senderUid: user.uid,
    senderRole: role,
    senderName: safeName,
    message: cleanMsg,
    createdAt: serverTimestamp(),
  };
  if (cleanUsername) {
    replyPayload.senderUsername = cleanUsername;
  }

  const nextStatus: FeedbackStatus =
    role === 'admin' && ticket.status === 'new' ? 'reviewed' : ticket.status;

  const ticketUpdate: Record<string, unknown> = {
    replyCount: increment(1),
    lastReplyBy: role,
    updatedAt: serverTimestamp(),
  };
  if (role === 'admin' && nextStatus !== ticket.status) {
    ticketUpdate.status = nextStatus;
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'feedback', safeId, 'replies', replyId), replyPayload);
    batch.update(doc(db, 'feedback', safeId), ticketUpdate);
    await batch.commit();

    return {
      reply: {
        id: replyId,
        feedbackId: safeId,
        senderUid: user.uid,
        senderRole: role,
        senderName: safeName,
        senderUsername: cleanUsername || undefined,
        message: cleanMsg,
        createdAtMs: Date.now(),
      },
      nextStatus,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFeedbackStatusAdmin(
  ticket: FeedbackMessage,
  status: FeedbackStatus,
): Promise<void> {
  if (ticket.status === 'closed') {
    throw new Error('বন্ধ (Closed) টিকেটের অবস্থা আর পরিবর্তন করা যাবে না।');
  }
  if (status === 'closed' && ticket.status !== 'resolved') {
    throw new Error(
      'টিকেট সম্পূর্ণ বন্ধ করার আগে অবশ্যই সমাধান হয়েছে (Resolved) হিসেবে চিহ্নিত করুন।',
    );
  }
  const safeId = ticket.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `feedback/${safeId}`;
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (status === 'closed') {
    payload.closedAt = serverTimestamp();
  }
  try {
    await updateDoc(doc(db, 'feedback', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reopenFeedbackTicketAdmin(
  user: User,
  ticket: FeedbackMessage,
  rawNote?: string,
  senderUsername?: string,
): Promise<{ reply?: TicketReply; nextReopenCount: number }> {
  if (!isOwnerAdmin(user)) {
    throw new Error('শুধুমাত্র যাচাইকৃত Admin বন্ধ টিকেট পুনরায় খুলতে পারবেন।');
  }
  if (ticket.status !== 'closed') {
    throw new Error('শুধুমাত্র বন্ধ (Closed) টিকেট পুনরায় খোলা যায়।');
  }

  const safeId = ticket.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `feedback/${safeId}`;
  const cleanNote = String(rawNote || '').trim().slice(0, 2000);
  const nextReopenCount = (ticket.reopenCount || 0) + 1;
  const cleanUsername =
    senderUsername && !validateUsername(senderUsername)
      ? normalizeUsername(senderUsername)
      : '';

  const ticketUpdate: Record<string, unknown> = {
    status: 'reviewed',
    closedAt: deleteField(),
    reopenedAt: serverTimestamp(),
    reopenCount: nextReopenCount,
    updatedAt: serverTimestamp(),
  };

  let createdReply: TicketReply | undefined;

  try {
    const batch = writeBatch(db);
    if (cleanNote) {
      const replyId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const replyPayload: Record<string, unknown> = {
        feedbackId: safeId,
        senderUid: user.uid,
        senderRole: 'admin',
        senderName: 'প্রজ্ঞাচর্চা অ্যাডমিন',
        message: cleanNote,
        createdAt: serverTimestamp(),
      };
      if (cleanUsername) {
        replyPayload.senderUsername = cleanUsername;
      }
      ticketUpdate.replyCount = increment(1);
      ticketUpdate.lastReplyBy = 'admin';
      batch.set(doc(db, 'feedback', safeId, 'replies', replyId), replyPayload);
      createdReply = {
        id: replyId,
        feedbackId: safeId,
        senderUid: user.uid,
        senderRole: 'admin',
        senderName: 'প্রজ্ঞাচর্চা অ্যাডমিন',
        senderUsername: cleanUsername || undefined,
        message: cleanNote,
        createdAtMs: Date.now(),
      };
    }
    batch.update(doc(db, 'feedback', safeId), ticketUpdate);
    await batch.commit();
    return { reply: createdReply, nextReopenCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFeedbackMessage(id: string): Promise<void> {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `feedback/${safeId}`;
  try {
    await deleteDoc(doc(db, 'feedback', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Admin cannot unilaterally delete a ticket (so audit records cannot be destroyed).
 * Instead, admin can issue a formal deletion request with a reason to the user.
 */
export async function requestFeedbackDeletionAdmin(
  user: User,
  ticket: FeedbackMessage,
  reason: string,
): Promise<void> {
  if (!isOwnerAdmin(user)) {
    throw new Error('শুধুমাত্র অনুমোদিত Admin মুছে ফেলার অনুরোধ পাঠাতে পারেন।');
  }
  const safeId = ticket.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `feedback/${safeId}`;
  const cleanReason = (
    reason || 'সমস্যা সমাধান হওয়ায় টিকেটটি মুছে ফেলার অনুরোধ করা হলো।'
  )
    .trim()
    .slice(0, 1000);
  try {
    await updateDoc(doc(db, 'feedback', safeId), {
      deletionRequested: true,
      deletionRequestReason: cleanReason,
      deletionRequestedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Admin cancels a pending deletion request.
 */
export async function cancelFeedbackDeletionAdmin(
  user: User,
  ticket: FeedbackMessage,
): Promise<void> {
  if (!isOwnerAdmin(user)) {
    throw new Error('শুধুমাত্র অনুমোদিত Admin এই অনুরোধ প্রত্যাহার করতে পারেন।');
  }
  const safeId = ticket.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `feedback/${safeId}`;
  try {
    await updateDoc(doc(db, 'feedback', safeId), {
      deletionRequested: false,
      deletionRequestReason: deleteField(),
      deletionRequestedAt: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * User responds to an admin deletion request:
 * - If accepted: user deletes the ticket from their end (permitted by Firestore rules).
 * - If declined: user resets the deletion request flag, keeping the ticket intact as proof.
 */
export async function respondToDeletionRequestUser(
  user: User,
  ticket: FeedbackMessage,
  accept: boolean,
): Promise<void> {
  if (!user || user.uid !== ticket.senderUid) {
    throw new Error('শুধুমাত্র টিকেট প্রেরণকারী শিক্ষার্থী এই অনুরোধে সাড়া দিতে পারেন।');
  }
  const safeId = ticket.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `feedback/${safeId}`;
  if (accept) {
    try {
      await deleteDoc(doc(db, 'feedback', safeId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  } else {
    try {
      await updateDoc(doc(db, 'feedback', safeId), {
        deletionRequested: false,
        deletionRequestReason: deleteField(),
        deletionRequestedAt: deleteField(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

// ---------- Question Mistake Reports (/mistakeReports/{reportId}) ----------

function mapMistakeReportDoc(id: string, data: Record<string, unknown>): MistakeReport {
  const createdTs = data.createdAt as { toMillis?: () => number } | undefined;
  const updatedTs = data.updatedAt as { toMillis?: () => number } | undefined;
  const resolvedTs = data.resolvedAt as { toMillis?: () => number } | undefined;
  const rawType = String(data.mistakeType || 'other');
  const mistakeType: MistakeReportType =
    rawType === 'wrong_answer' ||
    rawType === 'typo' ||
    rawType === 'explanation' ||
    rawType === 'options'
      ? rawType
      : 'other';
  const rawSource = String(data.source || 'library');
  const source: MistakeReportSource =
    rawSource === 'practice' || rawSource === 'exam' || rawSource === 'review'
      ? rawSource
      : 'library';
  const rawStatus = String(data.status || 'open');
  const status: MistakeReportStatus = rawStatus === 'resolved' ? 'resolved' : 'open';
  const rawUsername =
    typeof data.reporterUsername === 'string'
      ? normalizeUsername(data.reporterUsername)
      : '';

  return {
    id,
    reporterUid: String(data.reporterUid || ''),
    reporterName: sanitizePublicDisplayName(String(data.reporterName || ''), 'শিক্ষার্থী'),
    reporterUsername: rawUsername && !validateUsername(rawUsername) ? rawUsername : undefined,
    questionId: String(data.questionId || ''),
    questionCat: String(data.questionCat || ''),
    questionText: String(data.questionText || ''),
    questionRef: String(data.questionRef || ''),
    mistakeType,
    comment: String(data.comment || ''),
    source,
    status,
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : undefined,
    resolvedAtMs: typeof resolvedTs?.toMillis === 'function' ? resolvedTs.toMillis() : undefined,
    createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : undefined,
    updatedAtMs: typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : undefined,
  };
}

export async function submitMistakeReport(
  user: User,
  input: {
    questionId: string;
    questionCat: string;
    questionText: string;
    questionRef: string;
    mistakeType: MistakeReportType;
    comment: string;
    source: MistakeReportSource;
  },
  username?: string,
): Promise<MistakeReport> {
  const cleanComment = input.comment.trim().slice(0, 1500);
  if (cleanComment.length < 5) {
    throw new Error('ভুলের বিবরণ অন্তত ৫ অক্ষরের হতে হবে।');
  }
  const cleanName = sanitizePublicDisplayName(user.displayName || '', 'শিক্ষার্থী').slice(0, 80);
  const cleanUsername = username ? normalizeUsername(username) : '';
  const hasValidUsername = Boolean(cleanUsername && !validateUsername(cleanUsername));
  const cleanQuestionId = (input.questionId || 'unknown').trim().slice(0, 128);
  const cleanQuestionCat = (input.questionCat || 'Uncategorized').trim().slice(0, 120);
  const cleanQuestionText = (input.questionText || '').trim().slice(0, 1000);
  const cleanQuestionRef = (input.questionRef || cleanQuestionCat).trim().slice(0, 200);

  if (!cleanQuestionText) {
    throw new Error('প্রশ্নের তথ্য পাওয়া যায়নি।');
  }

  const ref = doc(collection(db, 'mistakeReports'));
  const path = `mistakeReports/${ref.id}`;
  const payload: Record<string, unknown> = {
    reporterUid: user.uid,
    reporterName: cleanName,
    questionId: cleanQuestionId,
    questionCat: cleanQuestionCat,
    questionText: cleanQuestionText,
    questionRef: cleanQuestionRef,
    mistakeType: input.mistakeType,
    comment: cleanComment,
    source: input.source,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (hasValidUsername) {
    payload.reporterUsername = cleanUsername;
  }

  try {
    await setDoc(ref, payload);
    const now = Date.now();
    return {
      id: ref.id,
      reporterUid: user.uid,
      reporterName: cleanName,
      reporterUsername: hasValidUsername ? cleanUsername : undefined,
      questionId: cleanQuestionId,
      questionCat: cleanQuestionCat,
      questionText: cleanQuestionText,
      questionRef: cleanQuestionRef,
      mistakeType: input.mistakeType,
      comment: cleanComment,
      source: input.source,
      status: 'open',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAdminMistakeReports(): Promise<MistakeReport[]> {
  const path = 'mistakeReports';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapMistakeReportDoc(d.id, d.data() as Record<string, unknown>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeAdminMistakeReports(
  onData: (reports: MistakeReport[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'mistakeReports';
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) =>
          mapMistakeReportDoc(d.id, d.data() as Record<string, unknown>),
        ),
      );
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Mistake reports subscription error:', error);
    },
  );
}

export async function updateMistakeReportStatusAdmin(
  user: User,
  report: MistakeReport,
  status: MistakeReportStatus,
  adminNote?: string,
): Promise<void> {
  if (!isOwnerAdmin(user)) {
    throw new Error('শুধুমাত্র অনুমোদিত Admin রিপোর্টের অবস্থা পরিবর্তন করতে পারেন।');
  }
  const safeId = report.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `mistakeReports/${safeId}`;
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (typeof adminNote === 'string') {
    const trimmed = adminNote.trim().slice(0, 500);
    payload.adminNote = trimmed;
  }
  if (status === 'resolved') {
    payload.resolvedAt = serverTimestamp();
  } else {
    payload.resolvedAt = deleteField();
  }
  try {
    await updateDoc(doc(db, 'mistakeReports', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}


